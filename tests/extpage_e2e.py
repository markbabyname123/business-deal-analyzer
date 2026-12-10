"""Extension page, privacy page, links, downloads and the Import to Deal Analyzer bookmark button (desktop + iPhone/Android widths).
Usage: python3 tests/extpage_e2e.py https://businessdealanalyzer.com"""
import sys, io, zipfile, json, time, threading, http.server, functools, os, urllib.parse, urllib.request
from playwright.sync_api import sync_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'https://businessdealanalyzer.com').rstrip('/')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
passed = failed = 0
def ok(c, label, extra=''):
    global passed, failed
    if c: passed += 1; print('ok  ', label)
    else: failed += 1; print('FAIL', label, extra)
UA = {'user-agent': 'Mozilla/5.0 extpage-test'}
for z, want in (('chrome', None), ('edge', None), ('firefox', 'gecko')):
    r = urllib.request.urlopen(urllib.request.Request(BASE + f'/extension/business-deal-analyzer-{z}.zip', headers=UA)); data = r.read()
    zf = zipfile.ZipFile(io.BytesIO(data)); names = zf.namelist(); m = json.loads(zf.read('manifest.json'))
    ok(r.status == 200 and 'manifest.json' in names and 'popup.js' in names and 'import.js' in names and m['manifest_version'] == 3 and sorted(m['permissions']) == ['activeTab', 'scripting'] and (want is None or want in m.get('browser_specific_settings', {})),
       f'{z} zip downloads ({len(data)//1024} KB), MV3, activeTab+scripting only' + (' + gecko id' if want else ''))
sm = urllib.request.urlopen(urllib.request.Request(BASE + '/sitemap.xml', headers=UA)).read().decode()
ok('/extension/</loc>' in sm and '/extension/privacy/</loc>' in sm, 'sitemap lists extension page and its privacy page')
http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=os.path.join(ROOT, 'tests', 'fixtures', 'listings')))
threading.Thread(target=srv.serve_forever, daemon=True).start(); L = f'http://127.0.0.1:{srv.server_port}/'
with sync_playwright() as p:
    for engine, name, args in (('chromium', 'desktop', {'viewport': {'width': 1280, 'height': 900}}), ('chromium', 'android 390', {'viewport': {'width': 390, 'height': 844}, 'is_mobile': True, 'has_touch': True}), ('webkit', 'iPhone 14', None)):
        b = getattr(p, engine).launch(**({'executable_path': '/usr/bin/google-chrome', 'args': ['--no-sandbox']} if engine == 'chromium' else {}))
        ctx = b.new_context(**(args or dict(p.devices['iPhone 14']))); pg = ctx.new_page(); errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'cloudflareinsights' not in m.text and '/api/' not in m.text and '404' not in m.text else None)
        T = f'[{name}]'
        CWS = 'https://chromewebstore.google.com/detail/business-deal-analyzer-li/poecomooaaiijgoipekeiibfbjgfcgkb'
        pg.goto(BASE + '/#calculator', wait_until='networkidle')
        ok(pg.locator('header nav a[href="/extension/"]').count() == 1, T + ' nav has the extension link')
        ok(pg.locator('footer a[href="' + CWS + '"][target="_blank"]').inner_text() == 'Add to Chrome (Free)', T + ' footer link "Add to Chrome (Free)" -> Chrome Web Store')
        ok(pg.locator('#ext-option[href="' + CWS + '"][target="_blank"]').is_visible() and 'noopener' in (pg.get_attribute('#ext-option', 'rel') or '') and '1-Click Chrome Extension (Fastest)' in pg.inner_text('#ext-option') and 'BizBuySell, Flippa' in pg.inner_text('#ext-option'), T + ' "1-Click Chrome Extension (Fastest)" card (BizBuySell, Flippa) -> Chrome Web Store, new tab')
        ok(pg.locator('.ext-cta').count() == 0, T + ' no duplicate extension banner beside the options row')
        vis = pg.evaluate("() => [...document.querySelectorAll('.methods .method')].map(e=>{const r=e.getBoundingClientRect();return [Math.round(r.top),Math.round(r.left),e.id]}).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).map(x=>x[2])")
        want = ['ext-option', 'tab-shot'] if name == 'desktop' else ['tab-shot', 'ext-option']
        ok(vis[:2] == want, T + (' desktop: extension card first, before Screenshot' if name == 'desktop' else ' mobile: Screenshot first, extension card below'), vis)
        ok(pg.evaluate("document.documentElement.innerHTML.includes('G-LKMJJCFH9L')"), T + ' GA4 tag G-LKMJJCFH9L present')
        ok(pg.evaluate('document.documentElement.scrollWidth') <= pg.viewport_size['width'] + 1, T + ' calculator: no horizontal overflow with the new nav link')
        pg.locator('header nav a[href="/extension/"]').click(); pg.wait_for_load_state('networkidle')
        ok(pg.url.endswith('/extension/') and 'Get the free browser extension' in pg.inner_text('h1'), T + ' nav link opens the extension page')
        ok(pg.evaluate('document.documentElement.scrollWidth') <= pg.viewport_size['width'] + 1, T + ' extension page: no horizontal overflow')
        CWS = 'https://chromewebstore.google.com/detail/business-deal-analyzer-li/poecomooaaiijgoipekeiibfbjgfcgkb'
        ok(pg.locator('#dl-chrome').is_visible() and pg.get_attribute('#dl-chrome', 'href') == CWS and pg.get_attribute('#dl-chrome', 'target') == '_blank' and 'noopener' in (pg.get_attribute('#dl-chrome', 'rel') or '') and 'Add to Chrome (Free)' in pg.inner_text('#dl-chrome'), T + ' main button: Add to Chrome (Free) -> Chrome Web Store, new tab')
        ok(pg.locator('a[href$=".zip"]').count() == 0, T + ' no ZIP download buttons')
        txt = pg.locator('main').text_content()   # includes the collapsed steps
        ok(CWS in (pg.inner_html('main') or '') and 'Chrome Web Store' in txt and not any(s in txt for s in ('chrome://extensions', 'Load unpacked', 'Developer mode', 'being prepared')), T + ' install steps point to the Chrome Web Store, no unpacked/pending copy')
        ok('Add Bookmark' in txt and 'iPhone or iPad' in txt and 'paste the copied code' in txt, T + ' iPhone Safari bookmark steps')
        ok('activeTab' in txt and 'never send' in txt.replace('never sends', 'never send'), T + ' privacy note on the page')
        ok(pg.locator('img.shot-wide').evaluate('i => i.complete && i.naturalWidth === 1280'), T + ' screenshot image loads')
        code = pg.get_attribute('#bm2', 'href') or ''
        ok(code.startswith('javascript:') and BASE.split('//')[1].split('/')[0] in code, T + ' bookmark button carries code pointing at this site')
        pg.goto(BASE + '/extension/privacy/', wait_until='networkidle'); ok('activeTab' in pg.inner_text('main') and 'No data is collected' in pg.inner_text('main'), T + ' extension privacy policy page')
        # run the bookmark button on a listing, as a tap would
        lp = ctx.new_page(); lp.goto(L + 'table_listing.html')
        with ctx.expect_page() as np_: lp.evaluate(urllib.parse.unquote(code[len('javascript:'):]))
        site = np_.value; site.wait_for_load_state('networkidle'); time.sleep(1)
        vals = [site.input_value('#' + k).replace(',', '') for k in ('price', 'revenue', 'earnings')]
        ok(vals == ['325000', '410000', '98500'] and 'Annual cash after debt' in site.inner_text('#results'), T + ' bookmark button on a listing -> analyzer prefilled + results', vals)
        ok(errs == [], T + ' no console errors', errs[:3])
        ctx.close(); b.close()
srv.shutdown()
print(f'EXTPAGE E2E: {passed} passed, {failed} failed')
