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
 'Earnings margin': 'Share of annual revenue kept as earnings', 'Assumed valuation': 'annual earnings times the assumed earnings multiple',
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
        ok(pg.evaluate('document.documentElement.scrollWidth') <= vp['width'] + 1, T + ' no horizontal overflow with captions')
        pg.locator('#results').screenshot(path=f'/tmp/bda_results_{name.split()[0]}.png')
        # ---------- home: demo ----------
        pg.goto(BASE + '/', wait_until='networkidle')
        ok(pg.locator('#demo-wrap').count() == 1 and not pg.locator('#demo').is_visible(), T + ' demo is collapsed by default (no hero clutter)')
        pg.click('.demo-toggle'); ok(pg.locator('#demo').is_visible(), T + ' "Watch 1-Click Import Demo" opens the demo')
        dt = pg.inner_text('#demo')
        ok('example listing' in dt.lower() and 'Established Commercial HVAC Service Business' in dt and all(x in dt for x in ('$850,000', '$1,420,000', '$310,000', '$45,000', '2014')), T + ' example listing with the five sample figures')
        ok('not a real listing' in dt and 'not affiliated with BizBuySell, Flippa' in dt, T + ' labeled illustrative, no affiliation claimed')
        ok(pg.locator('#demo-popup-btn').inner_text() == 'Import to Deal Analyzer' and pg.locator('#demo-run').inner_text() == 'Run 1-Click Demo', T + ' simulated popup button + Run 1-Click Demo')
        ok(pg.inner_text('#demo-status').startswith('Click'), T + ' idle state before click')
        t0 = time.time(); pg.click('#demo-run')
        pg.wait_for_selector('#demo-step-1[data-state=done]', timeout=4000); s1 = time.time() - t0
        pg.wait_for_selector('#demo-step-2[data-state=done]', timeout=4000)
        pg.wait_for_selector('#demo-result', state='visible', timeout=4000); dur = time.time() - t0
        ok(1.2 <= dur <= 3.0 and s1 < dur, T + f' animation plays step by step in ~2s ({dur:.1f}s)')
        ok(all(pg.get_attribute(f'#demo-step-{i}', 'data-state') == 'done' for i in (1, 2, 3)), T + ' all 3 steps done')
        sc = pg.inner_text('#demo-score')
        ok(all(x in sc for x in ('Debt coverage (DSCR)', 'Monthly cash flow', 'SBA 7(a) loan payment', 'Price / cash flow multiple', 'Deal Rating')), T + ' scorecard: DSCR, monthly cash flow, SBA payment, multiple, Deal Rating', sc)
        ok(pg.inner_text('#demo-score .verdict strong') in ('Bad Deal', 'OK Deal', 'Good Deal', 'Amazing Deal'), T + ' demo scorecard shows a Deal Rating tier', pg.inner_text('#demo-score .verdict strong'))
        ok('DSCR' in pg.inner_text('#demo-why') and all(s.lower() in pg.inner_text('#demo .demo-disclaimer').lower() for s in DISC), T + ' demo shows rating reason + disclaimer')
        wait_price(pg)
        ok([pg.input_value('#revenue'), pg.input_value('#earnings')] == ['1,420,000', '310,000'], T + ' live calculator auto-filled with the sample')
        ok(pg.locator('#sample-banner').is_visible() and 'Sample listing loaded' in pg.inner_text('#sample-banner') and 'edit any number or' in pg.inner_text('#sample-banner'), T + ' sample banner visible')
        time.sleep(1.0)
        ok(pg.evaluate("(() => { const r = document.getElementById('key-numbers').getBoundingClientRect(); return r.top > -50 && r.top < window.innerHeight; })()"), T + ' smooth-scrolled to the populated calculator')
        calc_dscr = [c for c in pg.locator('#results .metric').all_inner_texts() if c.startswith('Debt coverage')][0]
        demo_dscr = pg.inner_text('#demo-score .demo-tile').split('\n')[-1]
        ok(demo_dscr in calc_dscr, T + ' demo scorecard matches the live calculator DSCR', (demo_dscr, calc_dscr[:40]))
        ok(pg.inner_text('#rating .rating-pill') == pg.inner_text('#demo-score .verdict strong'), T + ' demo rating matches the calculator rating')
        ok(pg.get_attribute('#demo-install', 'href') == CWS and pg.get_attribute('#demo-install', 'target') == '_blank' and 'noopener' in pg.get_attribute('#demo-install', 'rel') and 'Install Free Chrome Extension' in pg.inner_text('#demo-install'), T + ' demo links straight to the Chrome Web Store (new tab)')
        pg.click('#sample-clear')
        ok(pg.input_value('#price') == '' and not pg.locator('#sample-banner').is_visible(), T + ' clear sample empties the key numbers and hides the banner')
        ok('Enter asking price' in pg.inner_text('#results'), T + ' calculator asks for the user\'s own numbers after clearing')
        # popup button also runs it
        pg.click('.demo-toggle') if not pg.locator('#demo').is_visible() else None
        pg.click('#demo-popup-btn'); wait_price(pg)
        ok(True, T + ' simulated "Import to Deal Analyzer" button runs the demo too')
        pg.goto(BASE + '/?demo=1', wait_until='networkidle'); wait_price(pg)
        ok(pg.locator('#sample-banner').is_visible() and '?demo' not in pg.url, T + ' /?demo=1 loads the sample in the full calculator')
        # ---------- extension page ----------
        pg.goto(BASE + '/extension/', wait_until='networkidle')
        ok(pg.locator('#demo').is_visible() and 'See it work in 2 seconds' in pg.inner_text('#demo-h'), T + ' /extension/ shows the demo')
        t0 = time.time(); pg.click('#demo-run'); pg.wait_for_selector('#demo-result', state='visible', timeout=4000); dur = time.time() - t0
        ok(1.2 <= dur <= 3.0, T + f' /extension/ animation ~2s ({dur:.1f}s)')
        ok('Deal Rating' in pg.inner_text('#demo-score') and 'SBA 7(a) loan payment' in pg.inner_text('#demo-score'), T + ' /extension/ instant scorecard preview')
        ok(pg.get_attribute('#demo-install', 'href') == CWS and pg.get_attribute('#demo-install', 'target') == '_blank', T + ' /extension/ Install Free Chrome Extension -> store')
        ok(pg.get_attribute('#demo-open', 'href') == '/?demo=1' and 'Open this sample in the full calculator' in pg.inner_text('#demo-open'), T + ' /extension/ Open this sample in the full calculator -> /?demo=1')
        ok(pg.evaluate('document.documentElement.scrollWidth') <= vp['width'] + 1, T + ' /extension/ demo: no horizontal overflow')
        pg.locator('#demo').screenshot(path=f'/tmp/bda_demo_{name.split()[0]}.png')
        pg.click('#demo-open'); wait_price(pg)
        ok(pg.url.rstrip('/').endswith(BASE.split('//')[1].split('/')[0]) or '#calculator' in pg.url, T + ' open-in-calculator lands on / with the sample loaded')
        ok(errs == [], T + ' no console errors (incl. CSP)', errs[:3])
        ctx.close()
    # ---------- all 12 industry pages ----------
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}); pg = ctx.new_page()
    for slug in SLUGS:
        pg.goto(f'{BASE}/{slug}/', wait_until='networkidle'); T = f'[{slug}]'
        setv(pg, dict(BASEVALS, price='400000', revenue='900000', earnings='160000'))
        a = tier_row(pg); setv(pg, dict(earnings='45000')); bd = tier_row(pg)
        dis = pg.inner_text('#rating + .rating-disclaimer').lower()
        ok(a == 'Amazing Deal' and bd == 'Bad Deal' and all(s.lower() in dis for s in DISC) and pg.locator('#results .metric-desc').count() == 11 and 'How the Deal Rating works' in pg.inner_text('.rating-how summary'), T + ' rating tiers + disclaimer + 11 captions', (a, bd))
        ok(pg.locator('#demo').count() == 0, T + ' no demo clutter on industry pages')
    ctx.close(); b.close()
print(f'DEMO/RATING E2E: {passed} passed, {failed} failed'); sys.exit(1 if failed else 0)
