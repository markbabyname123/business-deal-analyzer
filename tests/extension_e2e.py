"""Loads the unpacked extension in Playwright's Chromium and runs it on local listing fixtures, then follows "Open in Deal Analyzer"
to the site and checks the calculator was prefilled. Usage: python3 tests/extension_e2e.py https://businessdealanalyzer.com [extra listing URLs...]
Automation cannot click the toolbar button (which is what grants activeTab), so the test copy adds a host permission and opens the
popup as a page with ?tab=<id>. The shipped manifest is checked separately: activeTab + scripting only."""
import sys, json, hashlib, os, shutil, threading, http.server, functools, time, tempfile, re
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = (sys.argv[1] if len(sys.argv) > 1 else 'https://businessdealanalyzer.com').rstrip('/')
EXTRA_URLS = sys.argv[2:]
passed = failed = 0
def ok(c, label, extra=''):
    global passed, failed
    if c: passed += 1; print('ok  ', label)
    else: failed += 1; print('FAIL', label, extra)
# 1. shipped manifests: least privilege
for b in ('chrome', 'firefox'):
    m = json.load(open(os.path.join(ROOT, 'ext-unpacked', b, 'manifest.json')))
    ok(m['manifest_version'] == 3 and sorted(m['permissions']) == ['activeTab', 'scripting'] and 'host_permissions' not in m and 'background' not in m and 'content_scripts' not in m, f'{b} manifest: MV3, activeTab + scripting only, no hosts/background/content scripts')
    src = ''.join(open(os.path.join(ROOT, 'ext-unpacked', b, f)).read() for f in ('popup.js', 'popup.html'))
    ok(not re.search(r'fetch\(|XMLHttpRequest|sendBeacon|WebSocket|eval\(|new Function|<script src="http', src), f'{b}: no network calls or remote code in popup')
ff = json.load(open(os.path.join(ROOT, 'ext-unpacked', 'firefox', 'manifest.json')))
ok(ff['browser_specific_settings']['gecko']['id'].endswith('@businessdealanalyzer.com'), 'firefox manifest has gecko id')
# 2. test copy
tmp = tempfile.mkdtemp(); ext = os.path.join(tmp, 'ext'); shutil.copytree(os.path.join(ROOT, 'ext-unpacked', 'chrome'), ext)
m = json.load(open(os.path.join(ext, 'manifest.json'))); m['host_permissions'] = ['<all_urls>']; json.dump(m, open(os.path.join(ext, 'manifest.json'), 'w'))
pj = os.path.join(ext, 'popup.js'); _src = open(pj).read(); open(pj, 'w').write(_src.replace("'https://businessdealanalyzer.com/'", repr(SITE + '/')))
ext = os.path.realpath(ext); EXT_ID = ''.join(chr(ord('a') + int(c, 16)) for c in hashlib.sha256(ext.encode()).hexdigest()[:32])
# local fixtures
FIX = os.path.join(ROOT, 'tests', 'fixtures', 'listings')
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=FIX)); http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start(); L = f'http://127.0.0.1:{srv.server_port}/'
EXP = {
 'bbs_dl.html': dict(price=1850000, revenue=1420000, earnings=512000, ebitda=468000, ffe=650000, inventory=18000, established=1998, employees=12, location='Mesa, AZ', title='Profitable Express Car Wash, Absentee Owner'),
 'flippa_grid.html': dict(price=450000, revenue=492000, earnings=114000, title='Amazon FBA pet supplies brand, 4 years old'),
 'table_listing.html': dict(price=325000, revenue=410000, earnings=98500, established=2011, employees=2, location='Tampa, Florida', title='Coin Laundry in Growing Suburb'),
 'prose.html': dict(price=1200000, revenue=2350000, earnings=410000, inventory=60000, established=2004, employees=14, location='Denver, CO', title='Established HVAC Service Company'),
 'cards_stacked.html': dict(price=85000, revenue=96000, earnings=32500, ffe=40000, employees=1, location='Port St. Lucie, FL', title='Soda and Snack Vending Machines Route'),
}
def n(v): 
    try: return float(str(v).replace(',', '').replace('$', ''))
    except: return None
def run_popup(ctx, url):
    pg = ctx.new_page(); pg.goto(url, wait_until='load')
    probe = ctx.new_page(); probe.goto(f'chrome-extension://{EXT_ID}/popup.html', wait_until='load')
    tid = probe.evaluate("u => chrome.tabs.query({}).then(t => (t.find(x => (x.url || '') === u) || {}).id)", pg.url)
    probe.on('console', lambda m_: print('   popup console:', m_.text)); probe.on('pageerror', lambda e: print('   popup error:', e))
    probe.goto(f'chrome-extension://{EXT_ID}/popup.html?tab={tid}', wait_until='load')
    try: probe.locator('#form').wait_for(state='visible', timeout=10000)
    except Exception: print('   DEBUG tid', tid, probe.url, probe.inner_text('body')[:200]); raise
    return pg, probe
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), channel='chromium', headless=True, viewport={'width': 1280, 'height': 900},
        args=[f'--disable-extensions-except={ext}', f'--load-extension={ext}'])
    errs = []
    for name, exp in EXP.items():
        pg, pop = run_popup(ctx, L + name)
        pop.on('console', lambda m_: errs.append(m_.text) if m_.type == 'error' else None)
        got = {k: pop.input_value('#f-' + k) for k in exp}
        bad = {k: (got[k], v) for k, v in exp.items() if (n(got[k]) != v if isinstance(v, (int, float)) else got[k] != v)}
        ok(not bad, f'[{name}] popup found the right values', bad)
        # user edits one value, then opens the analyzer
        pop.fill('#f-price', '999,000')
        with ctx.expect_page() as newp: pop.click('#open')
        site = newp.value; site.wait_for_load_state('networkidle')
        for _ in range(40):
            if site.input_value('#price').replace(',', '') == '999000': break
            time.sleep(0.25)
        vals = {k: site.input_value('#' + k).replace(',', '') for k in ('price', 'revenue', 'earnings')}
        ok(vals == {'price': '999000', 'revenue': str(exp['revenue']), 'earnings': str(exp['earnings'])}, f'[{name}] analyzer prefilled (with the edited price)', vals)
        ok('Annual cash after debt' in site.inner_text('#results') and 'NaN' not in site.inner_text('#results'), f'[{name}] results calculated')
        ok(site.url.endswith('#calculator'), f'[{name}] hash cleaned to #calculator', site.url)
        if exp.get('title'): ok(exp['title'] in site.input_value('#deal-name'), f'[{name}] deal name set from listing title', site.input_value('#deal-name'))
        for k in ('ebitda', 'inventory', 'ffe', 'established', 'employees'):
            if k in exp: ok(str(exp[k]) in site.input_value('#x-' + k).replace(',', '').replace('$', ''), f'[{name}] extra {k} shown on site', site.input_value('#x-' + k))
        site.close(); pop.close(); pg.close()
    # no numbers page
    pg, pop = run_popup(ctx, L + 'no_numbers.html')
    ok('No asking price' in pop.inner_text('#status') and pop.input_value('#f-price') == '', 'page without numbers: friendly message, empty boxes')
    pop.fill('#f-price', '250000'); pop.fill('#f-revenue', '400k'); pop.fill('#f-earnings', '$100,000')
    with ctx.expect_page() as newp: pop.click('#open')
    site = newp.value; site.wait_for_load_state('networkidle'); time.sleep(1)
    ok([site.input_value('#' + k).replace(',', '') for k in ('price', 'revenue', 'earnings')] == ['250000', '400000', '100000'], 'typed-in values (400k, $100,000) reach the analyzer')
    site.close(); pop.close(); pg.close()
    # restricted page
    pg = ctx.new_page(); pg.goto('chrome://version'); probe = ctx.new_page(); probe.goto(f'chrome-extension://{EXT_ID}/popup.html')
    tid = probe.evaluate("() => chrome.tabs.query({}).then(t => (t.find(x => (x.url || '').startsWith('chrome://version')) || {}).id)")
    probe.goto(f'chrome-extension://{EXT_ID}/popup.html?tab={tid}'); probe.locator('#form').wait_for(state='visible', timeout=10000)
    ok('cannot be read' in probe.inner_text('#status'), 'browser page: clear "cannot be read" message')
    probe.close(); pg.close()
    # live listing pages given on the command line
    for u in EXTRA_URLS:
        try:
            pg, pop = run_popup(ctx, u)
            got = {k: pop.input_value('#f-' + k) for k in ('title', 'location', 'price', 'revenue', 'earnings', 'ebitda', 'inventory', 'ffe', 'established', 'employees')}
            print('LIVE', u, json.dumps(got)); ok(any(got[k] for k in ('price', 'revenue', 'earnings')), f'live page read: {u}', pop.inner_text('#status'))
            with ctx.expect_page() as newp: pop.click('#open')
            site = newp.value; site.wait_for_load_state('networkidle'); time.sleep(1)
            ok(site.input_value('#price').replace(',', '') == (got['price'].replace(',', '') or site.input_value('#price').replace(',', '')), f'live page → analyzer prefilled: {u}', {k: site.input_value('#' + k) for k in ('price', 'revenue', 'earnings')})
            site.close(); pop.close(); pg.close()
        except Exception as e: ok(False, f'live page {u}', str(e)[:200])
    ok(not errs, 'no console errors in popup', errs[:3])
    ctx.close()
srv.shutdown()
print(f'EXTENSION E2E: {passed} passed, {failed} failed')
