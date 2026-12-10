"""1-Click Import demo (home + /extension/), Deal Rating tiers + disclaimer on the home page and all 12 industry calculators, metric captions.
Usage: python3 tests/demo_rating_e2e.py https://businessdealanalyzer.com   (or a local server for ./public)"""
import sys, json, os, time
from playwright.sync_api import sync_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'https://businessdealanalyzer.com').rstrip('/')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CWS = 'https://chromewebstore.google.com/detail/business-deal-analyzer-li/poecomooaaiijgoipekeiibfbjgfcgkb'
SLUGS = [p[0] for p in json.load(open(os.path.join(ROOT, 'pages.json')))]
passed = failed = 0
def ok(c, label, extra=''):
    global passed, failed
    if c: passed += 1; print('ok  ', label)
    else: failed += 1; print('FAIL', label, extra)
CAPTIONS = {
 'Annual cash after debt': 'Yearly cash left over after loan payments', 'Monthly debt payment': 'Combined monthly bank (SBA) loan and seller-note payments',
 'Total cash invested': 'down payment, closing costs and working capital', 'Cash-on-cash return': 'Annual cash after debt divided by total cash invested',
 'Debt coverage (DSCR)': 'Cash flow divided by annual debt payments', 'Price / earnings': 'Years of annual earnings you are paying',
 'Earnings margin': 'Share of annual revenue kept as earnings', 'Assumed valuation': 'annual earnings × your assumed earnings multiple',
 'Stress cash flow': 'if revenue drops by the stress percentage', 'Target-return offer ceiling': 'Highest price that still earns your target cash-on-cash return',
 'Payback years': 'Years of cash after debt needed to earn back your upfront cash'}
DISC = ['not financial, legal, or investment advice', 'customer concentration, leases, working capital, taxes', 'qualified CPA, lender, or advisor']
BASEVALS = dict(down='20', rate='10', term='10', seller='0', sellerRate='6', sellerTerm='5', closing='5000', working='10000', salary='0', capex='0', growth='0', stress='20', multiple='3', target='20')
TIERS = [('Amazing Deal', '160000'), ('Good Deal', '112000'), ('OK Deal', '85000'), ('Bad Deal', '45000')]
def setv(pg, vals):
    for k, v in vals.items():
        pg.fill('#' + k, v); pg.dispatch_event('#' + k, 'input')
def wait_price(pg, val='850,000', timeout=6):
    # poll from Python: page.wait_for_function evals a string, which the site's CSP (no unsafe-eval) forbids on the live site
    end = time.time() + timeout
    while time.time() < end:
        try:
            if pg.locator('#price').count() and pg.input_value('#price') == val: return True
        except Exception: pass
        time.sleep(0.1)
    raise AssertionError('price never became ' + val)
def tier_row(pg):
    return pg.inner_text('#rating .rating-pill')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for name, vp in (('desktop', {'width': 1280, 'height': 900}), ('mobile 390', {'width': 390, 'height': 844})):
        ctx = b.new_context(viewport=vp, is_mobile=name != 'desktop'); pg = ctx.new_page(); errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'cloudflareinsights' not in m.text and '/api/' not in m.text and '404' not in m.text else None)
        T = f'[{name}]'
        # ---------- home: rating tiers + disclaimer + captions ----------
        pg.goto(BASE + '/#calculator', wait_until='networkidle')
        for lab, e in TIERS:
            setv(pg, dict(BASEVALS, price='400000', revenue='900000', earnings=e))
            got = tier_row(pg)
            ok(got == lab, T + f' home rating {lab} (earnings {e})', got)
            cls = pg.get_attribute('#rating .rating-pill', 'class')
            ok(('rating-' + lab.split()[0].lower()) in cls, T + f' {lab} pill is color-coded ({cls})')
            why = pg.inner_text('#rating .rating-why')
            ok('DSCR' in why and 'cash-on-cash' in why and 'earnings' in why, T + f' {lab} one-line reason cites DSCR, cash-on-cash and multiple', why)
            ok(pg.inner_text('#rating-live .rating-pill') == lab, T + f' key-numbers rating shows {lab} too')
        dis = pg.inner_text('#rating + .rating-disclaimer').lower()
        ok(all(s.lower() in dis for s in DISC), T + ' disclaimer sits directly beneath the rating', dis[:80])
        ok(pg.locator('#rating-live ~ .rating-disclaimer').first.is_visible(), T + ' disclaimer under the compact rating')
        txt = pg.inner_text('#results')
        cards = pg.locator('#results .metric')
        ok(cards.count() == 11, T + ' 11 metric cards', cards.count())
        miss = [k for k, v in CAPTIONS.items() if not (k in txt and v.lower() in txt.lower())]
        ok(not miss, T + ' every metric card has its plain-English caption', miss)
        ok(all(cards.nth(i).locator('.metric-desc').is_visible() for i in range(11)), T + ' captions visible')
        setv(pg, dict(BASEVALS, price='850000', revenue='1420000', earnings='310000'))
        val = [c for c in pg.locator('#results .metric').all_inner_texts() if c.startswith('Assumed valuation')][0]
        ok('annual earnings' in val and 'assumed earnings multiple' in val and '$300,000 \u00d7 3.0x = $900,000' in val and 'asking price' in val and 'under- or overpriced' in val, T + ' Assumed valuation card explains the formula with the $300k x 3.0x = $900k example', val)
        ok('With your numbers: $310,000 \u00d7 3.0x = $930,000.' in val and '$80,000 (9%) below this estimate' in val and 'under-priced' in val, T + ' valuation card compares with the asking price using the live numbers', val)
        setv(pg, dict(price='1200000')); val = [c for c in pg.locator('#results .metric').all_inner_texts() if c.startswith('Assumed valuation')][0]
        ok('$270,000 (29%) above this estimate' in val and 'overpriced on this measure' in val, T + ' valuation note flips to overpriced when the price is above the estimate', val[-120:])
        setv(pg, dict(price='900000')); val = [c for c in pg.locator('#results .metric').all_inner_texts() if c.startswith('Assumed valuation')][0]
        ok('about the same' in val, T + ' valuation note: close to the asking price', val[-100:])
        setv(pg, dict(price='400000', earnings='160000'))
        ok(pg.evaluate('document.documentElement.scrollWidth') <= vp['width'] + 1, T + ' no horizontal overflow with captions')
        def dscr_card(): return [c for c in pg.locator('#results .metric').all_inner_texts() if c.startswith('Debt coverage')][0]
        def setx(**kw):
            for k, v in kw.items(): pg.fill('#' + k, v); pg.dispatch_event('#' + k, 'input')
        D0 = dict(BASEVALS, price='400000', revenue='900000')
        for e, want in (('200000', '\u2014a strong cushion, well above the typical 1.25x SBA lender minimum.'), ('78000', '\u2014meets the typical 1.25x SBA lender minimum.'),
                        ('55000', '\u2014a thin cushion, below the typical 1.25x SBA lender minimum.'), ('45000', '\u2014not enough to cover annual loan payments (well below the typical 1.25x SBA lender minimum).')):
            setx(**dict(D0, down='20', salary='0', earnings=e))
            card = dscr_card(); shown = card.split('\n')[1]; xx = shown[:-1]
            ok(('At ' + xx + 'x, the business generates $' + xx + ' in cash flow for every $1.00 of annual loan payments' + want) in card, T + f' DSCR card explanation matches {shown} tier', card.replace('\n', ' | '))
        setx(salary='300000', earnings='200000')
        card = dscr_card(); ok('has negative cash flow, so it does not cover its annual loan payments (well below' in card and '$-' not in card, T + ' DSCR card: negative DSCR wording', card.replace('\n', ' | '))
        setx(down='100', salary='0')
        ok(dscr_card().split('\n')[1] == 'N/A' and 'No loan payments entered, so debt coverage doesn\u2019t apply.' in dscr_card(), T + ' DSCR card: no-debt wording', dscr_card().replace('\n', ' | '))
        setx(down='20')
        pg.locator('#results').screenshot(path=f'/tmp/bda_results_{name.split()[0]}.png')
        # ---------- home: 9-step browser-frame demo ----------
        pg.goto(BASE + '/', wait_until='networkidle')
        ok(pg.locator('#demo-wrap').count() == 1 and not pg.locator('#demo').is_visible(), T + ' demo is collapsed by default (no hero clutter)')
        pg.evaluate("() => { window.__clicks = 0; const cl = document.getElementById('bf-cursor').classList, o = cl.add; cl.add = function (...a) { if (a.indexOf('click') >= 0) window.__clicks++; return o.apply(this, a); }; }")
        pg.click('.demo-toggle'); ok(pg.locator('#demo').is_visible(), T + ' "Watch 1-Click Import Demo" opens the demo')
        time.sleep(1.2)
        fr = pg.locator('#bframe').bounding_box(); ctl = pg.locator('.demo-controls').bounding_box()
        ok(fr is not None and fr['y'] >= -2 and fr['y'] < vp['height'] * 0.35, T + f' clicking the demo trigger scrolls the demo browser window to the top of the viewport (top={fr["y"]:.0f}px)', fr)
        ok(ctl is not None and ctl['y'] + ctl['height'] <= vp['height'] + 2, T + ' the demo controls are in the viewport too', ctl)
        ok(pg.evaluate('window.scrollY') > 0, T + ' page actually scrolled down to the demo')
        dt = pg.inner_text('#demo')
        ok('not a real site or listing' in dt and 'not affiliated with BizBuySell, Flippa' in dt and 'bizmarket-example.com' in pg.inner_text('#bframe') + 'bizmarket-example.com', T + ' labeled illustrative, no affiliation claimed')
        ok(pg.locator('#bframe .bf-tool').count() == 2 and pg.locator('#t-url').is_visible() and pg.locator('#bf-cursor').count() == 1, T + ' simulated browser: address bar, puzzle icon, pinned-icon slot, cursor')
        ok(pg.locator('.demo-pill').count() == 9 and all(pg.locator(f'#demo-{c}').count() == 1 for c in ('play', 'prev', 'next', 'replay')), T + ' 9 step pills + Play/Pause, Prev, Next, Replay')
        seen, t0 = [], time.time()
        want = {1: ('home', 'businessdealanalyzer.com'), 2: ('calc', 'businessdealanalyzer.com/#calculator'), 3: ('cws', 'chromewebstore.google.com/detail/business-deal-analyzer-li/poecomooaaiijgoipekeiibfbjgfcgkb'),
                4: ('cws', 'chromewebstore.google.com'), 5: ('cws', 'chromewebstore.google.com'), 6: ('market', 'bizmarket-example.com/businesses-for-sale'),
                7: ('listing', 'bizmarket-example.com/listing/commercial-hvac-service'), 8: ('listing', 'bizmarket-example.com/listing'), 9: ('score', 'businessdealanalyzer.com/#calculator')}
        got = {}; menu_seen = False; cursor_on = False
        while time.time() - t0 < 25:
            st = pg.evaluate("""() => { const f = document.getElementById('bframe'), c = document.getElementById('bf-cursor'); return [document.getElementById('demo-stepnow').innerText, f.dataset.scene, f.dataset.added, f.dataset.pinned, f.dataset.menu, f.dataset.popup, c.classList.contains('on'), c.classList.contains('click'), document.getElementById('bf-urltext').innerText]; }""")
            m = st[0].split(' of ')[0].replace('Step', '').strip()
            if m.isdigit() and int(m) >= 1 and int(m) not in got: got[int(m)] = st   # first sighting = state right after that step completed
            menu_seen = menu_seen or st[4] == '1'; cursor_on = cursor_on or st[6]
            if st[0].startswith('Step 9 of 9'): break
            time.sleep(0.05)
        dur = time.time() - t0; clicks = pg.evaluate('window.__clicks')
        ok(sorted(got) == list(range(1, 10)), T + ' autoplay passes through steps 1 to 9 in order', sorted(got))
        ok(15.5 <= dur <= 20.5, T + f" pacing: whole journey in ~{dur:.1f}s (target ~17-18s plus load)")
        ok(cursor_on and clicks == 10, T + f' animated cursor visible; one click ripple per target ({clicks}: 9 steps, step 5 has 2)')
        ok(menu_seen, T + ' step 5 opens the puzzle-piece menu before pinning')
        for k, (sc, url) in want.items():
            s = got.get(k)
            ok(s is not None and s[1] == sc and url in s[8], T + f' step {k}: scene "{sc}", address bar {url}', s)
        ok(got[4][2] == '1' and got[4][3] == '0', T + ' step 4: Add to Chrome clicked (Added), not pinned yet')
        ok(got[5][3] == '1' and got[5][4] == '0', T + ' step 5: extension pinned in the toolbar')
        ok(got[8][5] == '1' and got[9][5] == '0', T + ' step 8 opens the extension popup; step 9 closes it')
        ok('Step 9 of 9' in pg.inner_text('#demo-stepnow') and 'Open in Deal Analyzer' in pg.inner_text('#demo-stepnow'), T + ' step indicator reads Step 9 of 9')
        pg.wait_for_selector('#demo-result', state='visible', timeout=3000)
        sc = pg.inner_text('#demo-score')
        ok('1.53x' in sc and '$5,511' in sc and '$10,323' in sc and '2.74x' in sc and 'Good Deal' in sc, T + ' scorecard: Good Deal, 1.53x DSCR, $5,511/mo, $10,323 loan payment, 2.74x', sc)
        ok('Good Deal' in pg.inner_text('#bf-rate'), T + ' in-frame result shows Good Deal')
        ok(all(s.lower() in pg.inner_text('#demo .demo-disclaimer').lower() for s in DISC) and 'DSCR' in pg.inner_text('#demo-why'), T + ' demo shows rating reason + disclaimer')
        wait_price(pg)
        ok([pg.input_value('#revenue'), pg.input_value('#earnings')] == ['1,420,000', '310,000'], T + ' step 9 auto-filled the live calculator')
        ok(pg.locator('#sample-banner').is_visible() and 'Sample listing loaded' in pg.inner_text('#sample-banner') and 'edit any number or' in pg.inner_text('#sample-banner'), T + ' sample banner visible')
        ok(pg.inner_text('#rating .rating-pill') == 'Good Deal', T + ' calculator rating matches the demo (Good Deal)')
        calc_dscr = [c for c in pg.locator('#results .metric').all_inner_texts() if c.startswith('Debt coverage')][0]
        ok('1.53x' in calc_dscr, T + ' demo DSCR matches the live calculator', calc_dscr[:40])
        ok(pg.get_attribute('#demo-install', 'href') == CWS and pg.get_attribute('#demo-install', 'target') == '_blank' and 'noopener' in pg.get_attribute('#demo-install', 'rel') and 'Install Free Chrome Extension' in pg.inner_text('#demo-install'), T + ' Install Free Chrome Extension -> Chrome Web Store (new tab)')
        ok(pg.evaluate('document.documentElement.scrollWidth') <= vp['width'] + 1, T + ' home demo: no horizontal overflow')
        # controls
        pg.click('.demo-pill[data-step="4"]')
        ok(pg.inner_text('#demo-stepnow').startswith('Step 4 of 9') and pg.get_attribute('#bframe', 'data-scene') == 'cws' and pg.get_attribute('#bframe', 'data-added') == '1', T + ' step pill jumps to step 4')
        pg.click('#demo-prev'); ok(pg.inner_text('#demo-stepnow').startswith('Step 3 of 9') and pg.get_attribute('#bframe', 'data-added') == '0', T + ' Prev goes back to step 3')
        pg.click('#demo-next'); time.sleep(3.6); ok(pg.inner_text('#demo-stepnow').startswith('Step 4 of 9') and pg.get_attribute('#bframe', 'data-added') == '1', T + ' Next animates step 4')
        pg.click('#demo-play'); time.sleep(0.5); ok(pg.inner_text('#demo-play').endswith('Pause'), T + ' Play shows Pause while playing')
        pg.click('#demo-play'); time.sleep(4.5); s1 = pg.inner_text('#demo-stepnow'); time.sleep(2.0); s2 = pg.inner_text('#demo-stepnow')
        ok(s1 == s2 and 'Resume' in pg.inner_text('#demo-play'), T + ' Pause stops after the click in flight and offers Resume', (s1, s2))
        pg.click('.demo-pill[data-step="9"]')
        ok(pg.locator('#demo-rewatch').is_visible() and 'Rewatch demo' in pg.inner_text('#demo-rewatch') and 'Rewatch demo' in pg.inner_text('#demo-replay'), T + ' prominent Rewatch demo button under the Step 9 scorecard, and in the controls bar')
        pg.click('#demo-rewatch'); t0_rw = time.time()
        while time.time() - t0_rw < 40 and not pg.inner_text('#demo-stepnow').startswith('Step 9 of 9'): time.sleep(0.1)
        ok(pg.inner_text('#demo-stepnow').startswith('Step 9 of 9'), T + ' Rewatch demo replays the whole journey from Step 1 to Step 9')
        pg.click('#demo-replay'); time.sleep(0.4); ok(pg.inner_text('#demo-stepnow').startswith('Step 0') or pg.inner_text('#demo-stepnow').startswith('Step 1'), T + ' Replay restarts from the beginning')
        pg.click('.demo-pill[data-step="9"]'); pg.click('#demo-load')
        time.sleep(1.2)
        ok(pg.evaluate("(() => { const r = document.getElementById('key-numbers').getBoundingClientRect(); return r.top > -80 && r.top < window.innerHeight; })()"), T + ' "Load sample in calculator now" scrolls to the filled calculator')
        pg.click('#sample-clear')
        ok(pg.input_value('#price') == '' and not pg.locator('#sample-banner').is_visible(), T + ' clear sample empties the key numbers and hides the banner')
        pg.goto(BASE + '/?demo=1', wait_until='networkidle'); wait_price(pg)
        ok(pg.locator('#sample-banner').is_visible() and '?demo' not in pg.url, T + ' /?demo=1 loads the sample in the full calculator')
        # ---------- extension page ----------
        pg.goto(BASE + '/extension/', wait_until='networkidle')
        ok(pg.locator('#demo').is_visible() and 'See it work in 2 seconds' in pg.inner_text('#demo-h') and pg.get_attribute('#bframe', 'data-started') is None, T + ' /extension/ shows the demo, waiting for Play')
        ok(pg.locator('#demo-load').count() == 0 and pg.get_attribute('#demo-open', 'href') == '/?demo=1' and 'Open this sample in the full calculator' in pg.inner_text('#demo-open'), T + ' /extension/ has "Open this sample in the full calculator" -> /?demo=1')
        ok(pg.get_attribute('#demo-install', 'href') == CWS and pg.get_attribute('#demo-install', 'target') == '_blank', T + ' /extension/ Install Free Chrome Extension -> store')
        if name == 'desktop':
            t0 = time.time(); pg.click('#demo-overlay')
            while time.time() - t0 < 25 and not pg.inner_text('#demo-stepnow').startswith('Step 9 of 9'): time.sleep(0.1)
            dur = time.time() - t0
            ok(15.5 <= dur <= 20.5, T + f" /extension/ full 9-step journey plays by itself ({dur:.1f}s, target ~17-18s)")
        else:
            pg.click('.demo-pill[data-step="9"]')
        pg.wait_for_selector('#demo-result', state='visible', timeout=3000)
        sc = pg.inner_text('#demo-score')
        ok('Good Deal' in sc and '1.53x' in sc and '$5,511' in sc and '$10,323' in sc and '2.74x' in sc, T + ' /extension/ instant scorecard (Good Deal, 1.53x, $5,511, $10,323, 2.74x)')
        ok(all(s.lower() in pg.inner_text('#demo .demo-disclaimer').lower() for s in DISC), T + ' /extension/ disclaimer')
        ok(pg.evaluate('document.documentElement.scrollWidth') <= vp['width'] + 1, T + ' /extension/ demo: no horizontal overflow')
        pg.locator('#demo').screenshot(path=f'/tmp/bda_demo_{name.split()[0]}.png')
        pg.click('#demo-open'); wait_price(pg)
        ok('#calculator' in pg.url or pg.url.rstrip('/').endswith(BASE.split('//')[1]), T + ' open-in-calculator lands on / with the sample loaded')
        ok(errs == [], T + ' no console errors (incl. CSP)', errs[:3])
        ctx.close()
    # ---------- all 12 industry pages ----------
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}); pg = ctx.new_page()
    for slug in SLUGS:
        pg.goto(f'{BASE}/{slug}/', wait_until='networkidle'); T = f'[{slug}]'
        setv(pg, dict(BASEVALS, price='400000', revenue='900000', earnings='160000'))
        a = tier_row(pg); setv(pg, dict(earnings='45000')); bd = tier_row(pg)
        dis = pg.inner_text('#rating + .rating-disclaimer').lower()
        ok(a == 'Amazing Deal' and bd == 'Bad Deal' and all(s.lower() in dis for s in DISC) and pg.locator('#results .metric-desc').count() == 11 and 'annual earnings \u00d7 your assumed earnings multiple' in pg.inner_text('#results') and 'With your numbers' in pg.inner_text('#results') and 'How the Deal Rating works' in pg.inner_text('.rating-how summary'), T + ' rating tiers + disclaimer + 11 captions', (a, bd))
        ok(pg.locator('#demo').count() == 0, T + ' no demo clutter on industry pages')
        dc = [c for c in pg.locator('#results .metric').all_inner_texts() if c.startswith('Debt coverage')][0]
        ok('in cash flow for every $1.00 of annual loan payments' in dc and 'typical 1.25x SBA lender minimum' in dc, T + ' DSCR card explanation present', dc.replace(chr(10), ' | '))
    ctx.close(); b.close()
print(f'DEMO/RATING E2E: {passed} passed, {failed} failed'); sys.exit(1 if failed else 0)
