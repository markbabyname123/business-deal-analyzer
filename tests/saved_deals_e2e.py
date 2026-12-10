"""Saved deals (header button + drawer, quick Save deal) and listing URL (View original listing link, sanitizing, saved deals, CSV export).
Usage: python3 tests/saved_deals_e2e.py https://businessdealanalyzer.com"""
import sys, json, os
from playwright.sync_api import sync_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'https://businessdealanalyzer.com').rstrip('/')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SLUGS = [p[0] for p in json.load(open(os.path.join(ROOT, 'pages.json')))]
passed = failed = 0
def ok(c, label, extra=''):
    global passed, failed
    if c: passed += 1; print('ok  ', label)
    else: failed += 1; print('FAIL', label, extra)
def setv(pg, **kw):
    for k, v in kw.items(): pg.fill('#' + k, v); pg.dispatch_event('#' + k, 'input')
def seturl(pg, v):
    pg.evaluate("v => { const u = document.getElementById('url'); u.value = v; u.dispatchEvent(new Event('input', { bubbles: true })); u.dispatchEvent(new Event('change', { bubbles: true })); }", v)
def csv_text(pg):
    with pg.expect_download() as d: pg.click('#export')
    return open(d.value.path(), encoding='utf-8').read()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for name, vp in (('desktop', {'width': 1280, 'height': 900}), ('mobile 390', {'width': 390, 'height': 844})):
        ctx = b.new_context(viewport=vp, is_mobile=name != 'desktop', accept_downloads=True); pg = ctx.new_page(); errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'cloudflareinsights' not in m.text and '/api/' not in m.text and '404' not in m.text else None)
        T = f'[{name}]'
        pg.goto(BASE + '/', wait_until='networkidle')
        pg.evaluate("localStorage.removeItem('deals')"); pg.reload(wait_until='networkidle')
        ok(pg.locator('#nav-saved').is_visible() and pg.inner_text('#saved-count') == '0', T + ' header "Saved deals (0)" button visible')
        ok(not pg.locator('#saved-drawer').is_visible(), T + ' drawer closed by default')
        # ---- listing URL ----
        ok(not pg.locator('#view-listing-row').is_visible(), T + ' no "View original listing" link without a URL')
        seturl(pg, 'https://example.com/listing/123')
        a = pg.locator('#view-listing')
        ok(pg.locator('#view-listing-row').is_visible() and a.get_attribute('href') == 'https://example.com/listing/123' and a.get_attribute('target') == '_blank' and 'noopener' in a.get_attribute('rel') and 'noreferrer' in a.get_attribute('rel') and 'View original listing' in a.inner_text(), T + ' valid https URL shows "View original listing" (new tab, noopener noreferrer)')
        for bad in ('javascript:alert(1)', 'data:text/html,hi', 'ftp://example.com/x'):
            seturl(pg, bad)
            ok(not pg.locator('#view-listing-row').is_visible() and not (a.get_attribute('href') or '').lower().startswith(('javascript', 'data', 'ftp')), T + f' rejects non-http(s) URL: {bad}')
        seturl(pg, 'http://listings.example.org/abc')
        ok(pg.locator('#view-listing-row').is_visible() and a.get_attribute('href') == 'http://listings.example.org/abc', T + ' http URL accepted')
        # extension hand-off uses src=
        pg.goto(BASE + '/#deal=1&price=850000&revenue=1420000&earnings=310000&src=' + 'https%3A%2F%2Fexample.com%2Ffrom-extension', wait_until='networkidle')
        ok(pg.input_value('#url') == 'https://example.com/from-extension' and pg.locator('#view-listing').get_attribute('href') == 'https://example.com/from-extension', T + ' extension hand-off (src=) fills the Listing URL and shows the link')
        # CSV export includes listing URL only when valid
        txt = csv_text(pg)
        ok('"Listing URL","https://example.com/from-extension"' in txt, T + ' CSV export includes the Listing URL when present')
        seturl(pg, 'javascript:alert(1)'); txt = csv_text(pg)
        ok('Listing URL' not in txt and 'javascript' not in txt, T + ' CSV export omits a non-http(s) URL')
        seturl(pg, 'https://example.com/listing/123')
        # ---- save ----
        setv(pg, price='850000', revenue='1420000', earnings='310000', salary='120000', down='10', rate='10.5')
        pg.fill('#deal-name', 'HVAC sample')
        pg.click('#save-quick')
        ok(pg.inner_text('#save-quick-msg') == 'Saved!', T + ' quick "Save deal" in Deal analysis shows "Saved!"')
        ok(pg.inner_text('#saved-count') == '1', T + ' header count badge updates to 1', pg.inner_text('#saved-count'))
        stored = json.loads(pg.evaluate("localStorage.getItem('deals')"))
        ok(len(stored) == 1 and stored[0]['name'] == 'HVAC sample' and stored[0]['url'] == 'https://example.com/listing/123' and stored[0].get('savedAt'), T + ' saved in the existing localStorage "deals" store with name, listing URL and date', stored)
        pg.click('#nav-saved')
        ok(pg.locator('#saved-drawer').is_visible(), T + ' header button opens the Saved deals drawer')
        card = pg.locator('#drawer-list .deal-card').first; ct = card.inner_text()
        ok('HVAC sample' in ct and '$850,000' in ct and '$310,000' in ct and 'DSCR' in ct and 'Saved' in ct, T + ' drawer entry: name, asking price, SDE, DSCR, saved date', ct)
        ok(card.locator('.rating-pill').inner_text() in ('Bad Deal', 'OK Deal', 'Good Deal', 'Amazing Deal'), T + ' drawer entry shows the Deal Rating badge', card.locator('.rating-pill').inner_text())
        lk = card.locator('a.view-listing')
        ok(lk.count() == 1 and lk.get_attribute('href') == 'https://example.com/listing/123' and lk.get_attribute('target') == '_blank' and 'noopener' in lk.get_attribute('rel') and 'View listing' in lk.inner_text(), T + ' drawer entry has "View listing" link')
        ok('stay in this browser' in pg.inner_text('#drawer-note'), T + ' drawer notes saved deals stay in the browser')
        ok(pg.evaluate('document.documentElement.scrollWidth') <= vp['width'] + 1, T + ' no horizontal overflow with drawer open')
        pg.locator('#saved-drawer').screenshot(path=f'/tmp/bda_drawer_{name.split()[0]}.png')
        pg.keyboard.press('Escape'); ok(not pg.locator('#saved-drawer').is_visible(), T + ' Escape closes the drawer')
        # save without a name -> default name
        pg.fill('#deal-name', ''); pg.click('#save-quick')
        names = [d['name'] for d in json.loads(pg.evaluate("localStorage.getItem('deals')"))]
        ok(len(names) == 2 and names[1].startswith('Deal') and 'asking' in names[1], T + ' saving without a name uses a default name', names)
        # persistence across reload
        pg.reload(wait_until='networkidle')
        ok(pg.inner_text('#saved-count') == '2', T + ' saved deals persist across page reload', pg.inner_text('#saved-count'))
        # load restores inputs + url
        setv(pg, price='100000'); seturl(pg, '')
        pg.click('#nav-saved'); pg.locator('#drawer-list .deal-card').first.get_by_role('button', name='Load').click()
        ok(pg.input_value('#price').replace(',', '') == '850000' and pg.input_value('#url') == 'https://example.com/listing/123' and pg.input_value('#deal-name') == 'HVAC sample' and not pg.locator('#saved-drawer').is_visible(), T + ' Load restores inputs, listing URL and name, and closes the drawer', (pg.input_value('#price'), pg.input_value('#url')))
        ok(pg.locator('#view-listing-row').is_visible(), T + ' "View original listing" link restored after Load')
        # delete
        pg.click('#nav-saved'); pg.locator('#drawer-list .deal-card').first.get_by_role('button', name='Delete').click()
        ok(pg.locator('#drawer-list .deal-card').count() == 1 and pg.inner_text('#saved-count') == '1', T + ' Delete removes the saved deal and updates the count')
        pg.reload(wait_until='networkidle'); ok(pg.inner_text('#saved-count') == '1', T + ' deletion persists across reload')
        ok(errs == [], T + ' no console errors (incl. CSP)', errs[:3])
        ctx.close()
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}); pg = ctx.new_page()
    for slug in SLUGS:
        pg.goto(f'{BASE}/{slug}/', wait_until='networkidle')
        ok(pg.locator('#nav-saved').is_visible() and pg.locator('#save-quick').count() == 1 and pg.locator('#view-listing').count() == 1 and pg.locator('#saved-drawer').count() == 1, f'[{slug}] saved-deals button, quick Save deal, listing link present')
    ctx.close(); b.close()
print(f'SAVED DEALS E2E: {passed} passed, {failed} failed'); sys.exit(1 if failed else 0)
