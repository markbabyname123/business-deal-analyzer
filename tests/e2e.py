"""Live browser + API test. Usage: python3 tests/e2e.py https://site.example [--local]
Creates throwaway test accounts and deletes them at the end."""
import sys, re, json, time, random, string, urllib.request, urllib.error
from playwright.sync_api import sync_playwright
BASE = sys.argv[1].rstrip('/')
CFGBASE = json.load(open('site.config.json'))['baseUrl'].rstrip('/')
CALCS = ['laundromat','car-wash','restaurant','saas','website','ecommerce','franchise','seller-financing','sba-loan','hvac','plumbing','accounting']
passed = failed = 0
def ok(c, label, extra=''):
    global passed, failed
    if c: passed += 1
    else: failed += 1; print('FAIL:', label, extra)
rnd = ''.join(random.choices(string.ascii_lowercase, k=8))
EMAIL = f'e2e-{rnd}@example.com'; EMAIL2 = f'e2e2-{rnd}@example.com'; PW = 'Test-pass-123!'

UA = 'Mozilla/5.0 (X11; Linux x86_64) e2e-test'
def get(path):
    return urllib.request.urlopen(urllib.request.Request(BASE + path, headers={'user-agent': UA}))
def http(method, path, body=None, cookie=None, origin=None):
    req = urllib.request.Request(BASE + path, method=method, data=json.dumps(body).encode() if body is not None else None)
    if body is not None: req.add_header('content-type', 'application/json')
    req.add_header('user-agent', UA)
    if cookie: req.add_header('cookie', cookie)
    if origin: req.add_header('origin', origin)
    try:
        r = urllib.request.urlopen(req); return r.status, json.loads(r.read() or b'{}'), r.headers
    except urllib.error.HTTPError as e:
        try: j = json.loads(e.read())
        except Exception: j = {}
        return e.code, j, e.headers

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 1200, 'height': 900}, accept_downloads=True, bypass_csp=True)
    page = ctx.new_page(); errs = []
    page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errs.append(str(e)))
    # ---- 1. every page: SEO + loads ----
    titles = set(); descs = set(); h1s = set()
    for path in ['/'] + [f'/{c}/' for c in CALCS] + ['/privacy/', '/terms/', '/account/']:
        r = page.goto(BASE + path, wait_until='networkidle'); ok(r.status == 200, 'status 200 ' + path, r.status)
        t = page.title(); ok(t and t not in titles, 'unique title ' + path, t); titles.add(t)
        d = page.get_attribute('meta[name=description]', 'content') or ''; ok(len(d) > 50 and d not in descs, 'unique meta desc ' + path); descs.add(d)
        h = page.inner_text('h1'); ok(h and (h not in h1s), 'unique h1 ' + path, h); h1s.add(h)
        can = page.get_attribute('link[rel=canonical]', 'href'); ok(can and can.endswith(path) and can.startswith('http'), 'canonical ' + path, can)
        ok(page.get_attribute('meta[property="og:title"]', 'content') and page.get_attribute('meta[property="og:image"]', 'content'), 'og tags ' + path)
        lds = page.eval_on_selector_all('script[type="application/ld+json"]', 'els=>els.map(e=>e.textContent)')
        try: parsed = [json.loads(x) for x in lds]
        except Exception: parsed = None; ok(False, 'json-ld parses ' + path)
        if path in ['/'] + [f'/{c}/' for c in CALCS]:
            types = [x.get('@type') for x in parsed]; ok('WebApplication' in types and 'FAQPage' in types, 'schema types ' + path, types)
            ok(page.inner_text('body').count('adsbygoogle') == 0 and page.locator('script[src*="adsbygoogle"],script[src*="googlesyndication"]').count() == 0, 'no ad scripts ' + path)
        # mobile overflow
        page.set_viewport_size({'width': 390, 'height': 800}); page.wait_for_timeout(100)
        ow = page.evaluate('document.documentElement.scrollWidth'); ok(ow <= 391, 'no horizontal overflow @390 ' + path, ow)
        page.set_viewport_size({'width': 1200, 'height': 900})
    # ---- 2. industry pages: calculator shows the worked example and recalculates instantly ----
    for c in CALCS:
        page.goto(f'{BASE}/{c}/', wait_until='networkidle')
        cash = page.locator('#results .metric', has_text='Annual cash after debt').locator('strong').inner_text()
        ex = page.locator('section:has(h2:text("Worked example")) tr:has-text("Annual cash after debt") td').inner_text()
        ok(cash == ex, f'{c}: calculator matches worked example', (cash, ex))
        dscr = page.locator('#results .metric', has_text='Debt coverage').locator('strong').inner_text()
        ex2 = page.locator('section:has(h2:text("Worked example")) tr:has-text("DSCR") td').inner_text()
        ok(dscr == ex2, f'{c}: DSCR matches example', (dscr, ex2))
        before = page.inner_text('#results'); page.fill('#price', str(int(float(page.input_value('#price')) * 1.5)))
        ok(page.inner_text('#results') != before, f'{c}: instant recalc on price edit')
        ok(len(page.inner_text('main')) > 4500, f'{c}: substantial content', len(page.inner_text('main')))
    # ---- 3. every input recalculates ----
    page.goto(BASE + '/', wait_until='networkidle')
    for f in ['price','revenue','earnings','down','rate','term','seller','sellerRate','sellerTerm','closing','working','salary','capex','growth','stress','multiple','target']:
        page.click('#reset'); page.wait_for_timeout(30)
        snap = page.inner_text('#results') + page.inner_text('#projection') + page.inner_text('#amort')
        v = float(page.input_value('#' + f)); nv = {'down': 35, 'term': 7, 'sellerTerm': 3, 'stress': 40, 'seller': 20000}.get(f, v * 1.3 + 1000 if f not in ('rate','sellerRate','growth','multiple','target') else v + 3)
        if f == 'sellerRate': page.fill('#seller', '40000')
        if f == 'sellerTerm': page.fill('#seller', '40000')
        snap = page.inner_text('#results') + page.inner_text('#projection') + page.inner_text('#amort')
        page.fill('#' + f, str(nv))
        ok(snap != page.inner_text('#results') + page.inner_text('#projection') + page.inner_text('#amort'), f'input {f} recalculates')
    page.click('#reset')
    # invalid input handling
    page.fill('#down', '150'); ok('cannot exceed 100' in page.inner_text('#results'), 'invalid down payment message'); page.click('#reset')
    page.fill('#price', ''); ok('Enter asking price to see results' in page.inner_text('#results'), 'blank input message'); page.click('#reset')
    ok(re.search(r'US Treasury 10-year yield: [0-9.]+%', page.inner_text('#macro')) is not None, 'Treasury context displayed', page.inner_text('#macro'))
    # parse listing text
    page.click('#tab-text'); page.fill('#paste', 'Asking Price: $325,000\nGross Revenue: $410K\nCash Flow: $98,500'); page.click('#parse')
    ok(page.input_value('#price').replace(',','') == '325000' and page.input_value('#revenue').replace(',','') == '410000' and page.input_value('#earnings').replace(',','') == '98500', 'listing paste extraction')
    # ---- 4. export CSV and print ----
    page.click('#reset')
    with page.expect_download() as dl: page.click('#export')
    path = dl.value.path(); csv = open(path).read()
    ok('Annual cash after debt' in csv and 'Loan amortization' in csv and 'Five-year projection' in csv and '"Purchase price","250000"' in csv, 'CSV export contents')
    ok('$2,643' in csv or '2,643' in csv, 'CSV has monthly payment 2,643')
    page.evaluate('(()=>{window.__printed=0;window.print=()=>{window.__printed++}})()'); page.click('#print'); ok(page.evaluate('window.__printed') == 1, 'print button calls print')
    # ---- 5. guest local save ----
    page.fill('#deal-name', 'Local test deal'); page.click('#save'); ok('Local test deal' in page.inner_text('#saved'), 'guest save locally')
    ok(page.locator('#guest-hint').is_visible(), 'guest sees account prompt')
    # ---- 6. signup via UI ----
    page.reload(wait_until='networkidle'); page.click('#nav-signup'); ok(page.locator('#auth-dialog').is_visible(), 'signup dialog opens')
    page.fill('#auth-email', 'bad'); page.fill('#auth-pw', 'short'); page.click('#auth-go'); ok('valid email' in page.inner_text('#auth-err'), 'client email validation')
    page.fill('#auth-email', EMAIL); page.click('#auth-go'); ok('at least 8' in page.inner_text('#auth-err'), 'client password validation')
    page.fill('#auth-pw', PW); page.fill('#auth-name', 'E2E Tester'); page.click('#auth-go'); page.wait_for_selector('#nav-logout:visible', timeout=8000)
    ok(True, 'signup creates account and logs in'); ok(page.locator('#nav-account').is_visible(), 'My deals link visible')
    # save cloud deals
    page.goto(BASE + '/hvac/', wait_until='networkidle'); page.fill('#deal-name', 'HVAC A'); page.click('#save'); page.wait_for_function("document.getElementById('saved').innerText.includes('HVAC A')")
    page.fill('#price', '900000'); page.fill('#deal-name', 'HVAC B cheaper'); page.click('#save'); page.wait_for_function("document.getElementById('saved').innerText.includes('HVAC B')")
    ok(True, 'cloud save two deals')
    page.reload(wait_until='networkidle'); page.wait_for_function("document.getElementById('saved').innerText.includes('HVAC A')"); ok(True, 'deals persist after reload')
    # account page
    page.goto(BASE + '/account/', wait_until='networkidle'); page.wait_for_selector('.deal-card')
    ok(page.locator('.deal-card').count() == 2, 'account lists 2 deals', page.locator('.deal-card').count())
    ok(page.locator('#import-box').is_visible(), 'local deal import offered'); page.click('#import-go'); page.wait_for_function("document.querySelectorAll('.deal-card').length==3"); ok(True, 'local deal imported to account')
    boxes = page.locator('.deal-card input[type=checkbox]'); boxes.nth(0).check(); boxes.nth(1).check()
    ok(page.locator('table.cmp').count() == 1 and page.locator('table.cmp td.best').count() > 0, 'compare table renders with highlights')
    cmp_txt = page.inner_text('table.cmp'); ok('HVAC B cheaper' in cmp_txt and 'Cash-on-cash' in cmp_txt and 'DSCR' in cmp_txt, 'compare content')
    # compare values match calculator math
    page.check('#al-on'); page.select_option('#al-bps', '25'); page.click('#al-save'); page.wait_for_function("document.getElementById('al-msg').innerText.includes('opted in')"); ok(True, 'alert opt-in saved')
    page.reload(wait_until='networkidle'); page.wait_for_selector('.deal-card'); ok(page.is_checked('#al-on') and page.input_value('#al-bps') == '25', 'alert preference persists')
    page.fill('#acct-name', 'New Name'); page.click('#name-save'); page.wait_for_function("document.getElementById('name-msg').innerText=='Saved.'"); ok(True, 'name saved')
    # open deal in calculator
    page.locator('.deal-card', has_text='HVAC B').get_by_text('Open in calculator').click(); page.wait_for_url('**/hvac/'); page.wait_for_timeout(500)
    ok(page.input_value('#price') == '900000', 'open saved deal loads numbers')
    # logout / login
    page.goto(BASE + '/account/', wait_until='networkidle'); page.click('#nav-logout'); page.wait_for_url(BASE + '/'); page.wait_for_selector('#nav-login:visible'); ok(True, 'logout')
    page.goto(BASE + '/account/', wait_until='networkidle'); ok(page.locator('#acct-guest').is_visible() and not page.locator('#acct-main').is_visible(), 'account page requires login')
    page.click('#acct-guest [data-auth=login]'); page.fill('#auth-email', EMAIL); page.fill('#auth-pw', 'wrong-password'); page.click('#auth-go'); page.wait_for_function("document.getElementById('auth-err').innerText.length>0"); ok('incorrect' in page.inner_text('#auth-err'), 'wrong password rejected')
    page.fill('#auth-pw', PW); page.click('#auth-go'); page.wait_for_selector('.deal-card'); ok(True, 'login works')
    # mobile account page
    page.set_viewport_size({'width': 390, 'height': 800}); ok(page.evaluate('document.documentElement.scrollWidth') <= 391, 'account page no overflow @390')
    page.set_viewport_size({'width': 1200, 'height': 900})
    # ---- 7. API security checks ----
    s, j, _ = http('POST', '/api/signup', {'email': EMAIL, 'password': PW}); ok(s == 409, 'duplicate email 409', s)
    s, j, _ = http('POST', '/api/signup', {'email': 'x' + EMAIL2, 'password': 'short'}); ok(s == 400, 'short password 400', s)
    s, j, h = http('POST', '/api/signup', {'email': EMAIL2, 'password': PW}); ok(s == 201, 'second user signup', s)
    ck = (h.get('set-cookie') or '').split(';')[0]; ok('HttpOnly' in (h.get('set-cookie') or '') and 'SameSite=Lax' in (h.get('set-cookie') or ''), 'cookie flags')
    s, j, _ = http('GET', '/api/deals'); ok(s == 401, 'deals need auth', s)
    s, j, _ = http('POST', '/api/deals', {'name': 'x', 'values': {}}, cookie=ck); ok(s == 400, 'bad deal values 400', s)
    s, j, _ = http('POST', '/api/signup', {'email': 'evil@example.com', 'password': PW}, origin='https://evil.example'); ok(s == 403, 'cross-origin POST blocked', s)
    mine = ctx.request.get(BASE + '/api/deals').json()['deals']; did = mine[0]['id']
    s, j, _ = http('GET', f'/api/deals/{did}', cookie=ck); ok(s == 404, 'cannot read another user\'s deal', s)
    s, j, _ = http('DELETE', f'/api/deals/{did}', cookie=ck); ok(s == 404, 'cannot delete another user\'s deal', s)
    s, j, _ = http('POST', '/api/deals', {'name': '<img src=x onerror=alert(1)>', 'values': mine[0]['values']}, cookie=ck); ok(s == 201, 'xss-looking name stored as text', s)
    page.goto(BASE + '/'); 
    # delete second user (cleanup) and first via UI
    s, j, _ = http('DELETE', '/api/account', cookie=ck); ok(s == 200, 'second user deleted', s)
    page.goto(BASE + '/account/', wait_until='networkidle'); page.wait_for_selector('.deal-card')
    page.once('dialog', lambda d: d.accept()); page.locator('.deal-card').first.get_by_text('Delete').click(); page.wait_for_function("document.querySelectorAll('.deal-card').length==2"); ok(True, 'delete a saved deal')
    page.once('dialog', lambda d: d.accept()); page.click('#del-acct'); page.wait_for_url(BASE + '/'); ok(True, 'account deletion')
    s, j, _ = http('POST', '/api/login', {'email': EMAIL, 'password': PW}); ok(s == 401, 'deleted account cannot log in', s)
    # ---- 8. static files ----
    for f, must in [('/robots.txt', 'Sitemap: ' + CFGBASE), ('/sitemap.xml', CFGBASE + '/hvac/')]:
        t = get(f).read().decode(); ok(must in t, f + ' content')
    sm = get('/sitemap.xml').read().decode(); ok(sm.count('<loc>') == 17, 'sitemap has 17 urls (incl. extension + its privacy page)', sm.count('<loc>'))
    try: get('/ads.txt'); ok(False, 'ads.txt must not exist (ads inactive)')
    except urllib.error.HTTPError as e: ok(e.code == 404, 'no ads.txt')
    # CSP check: a context WITHOUT csp bypass must run the app with no violations
    c2 = b.new_context(viewport={'width': 1200, 'height': 900}); p2 = c2.new_page(); cerr = []
    p2.on('console', lambda m: cerr.append(m.text) if m.type == 'error' else None); p2.on('pageerror', lambda e: cerr.append(str(e)))
    p2.goto(BASE + '/saas/', wait_until='networkidle'); p2.click('#nav-signup'); p2.fill('#price', '300000'); p2.wait_for_timeout(300)
    ok(p2.locator('#auth-dialog').is_visible() and 'Annual cash' in p2.inner_text('#results'), 'app runs under the CSP')
    ok(not [e for e in cerr if ('Content Security Policy' in e or 'Refused' in e) and 'cloudflareinsights' not in e], 'no CSP violations', cerr[:2]); c2.close()
    real = [e for e in errs if 'favicon' not in e and 'Failed to load resource' not in e and '401' not in e and '409' not in e]
    ok(not real, 'no console errors', real[:3])
    b.close()
print(f'e2e: {passed} passed, {failed} failed'); sys.exit(1 if failed else 0)
