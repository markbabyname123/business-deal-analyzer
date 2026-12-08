"""Regression: listing links pasted into the import box, URL box or a calculator field never break the calculator.
Usage: python3 tests/url_paste_e2e.py <base-url>. Only drives the page in a browser; never fetches BizBuySell/Flippa."""
import sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1].rstrip('/')
URLS = ['https://www.bizbuysell.com/business-opportunity/laundromat-for-sale/123456/',
        'https://www.bizbuysell.com/listings/BusinessListing.aspx?q=abc&bh=$1,234&revenue=5',
        'https://www.bizbuysell.com/business-opportunity/laundromat-for-sale-in-florida-cash-flow-150000/2400115/',
        'www.bizbuysell.com/business-opportunity/x/99/']
NOTE = "We can't read listing links automatically"
passed = failed = 0
def ok(c, label, extra=''):
    print(('ok   ' if c else 'FAIL ') + label + (' ' + str(extra) if (extra != '' and not c) else ''), flush=True)
    global passed, failed
    if c: passed += 1
    else: failed += 1; print('FAIL:', label, extra)

def vals(pg): return [pg.input_value('#' + f) for f in ('price', 'revenue', 'earnings')]
def results(pg): return pg.inner_text('#results')
def healthy(pg): r = results(pg); return 'Annual cash after debt' in r and 'NaN' not in r and 'Check inputs' not in r and 'Enter a number' not in r

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for w, h in ((1200, 900), (390, 844)):
        tag = f'W{w}'
        ctx = b.new_context(viewport={'width': w, 'height': h}, bypass_csp=True, )
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        for path in ('/', '/hvac/', '/sba-loan/'):
            pg.goto(BASE + path + '#calculator', wait_until='load')
            ok(healthy(pg), f'{tag} {path} calculator renders')
            for u in URLS:
                pg.click('#reset'); v0, r0 = vals(pg), results(pg)
                pg.fill('#paste', u); pg.click('#parse')
                ok(NOTE in pg.inner_text('#status'), f'{tag} {path} paste box url note', pg.inner_text('#status'))
                ok(vals(pg) == v0 and results(pg) == r0, f'{tag} {path} paste box url leaves numbers unchanged')
                pg.fill('#url', u)
                with pg.expect_popup() as pop: pg.click('#open')
                pop.value.close()
                ok(vals(pg) == v0 and healthy(pg) and pg.input_value('#url') == u, f'{tag} {path} url box + open button opens listing, calculator unchanged')
                # live typing in the paste box
                pg.fill('#paste', ''); pg.type('#paste', u, delay=2)
                ok(NOTE in pg.inner_text('#status'), f'{tag} {path} typing url in paste box shows note')
                # url into a number field by real clipboard paste
                pg.evaluate('''t=>{const dt=new DataTransfer();dt.setData('text/plain',t);const e=document.getElementById('price');e.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}))&&(e.value=e.value)}''', u)
                ok(pg.input_value('#price') == v0[0] and healthy(pg), f'{tag} {path} clipboard paste url into price keeps number', pg.input_value('#price'))
                # url typed key by key into a number field
                for f in ('price', 'revenue', 'earnings'):
                    pg.click('#reset'); v0 = vals(pg)
                    pg.focus('#' + f); pg.keyboard.press('End'); pg.keyboard.type(u, delay=1); pg.keyboard.press('Tab')
                    ok(pg.input_value('#' + f) == v0[['price', 'revenue', 'earnings'].index(f)] and healthy(pg), f'{tag} {path} typing url into {f} keeps number', pg.input_value('#' + f))
            # listing text still auto-fills
            pg.click('#reset'); pg.fill('#paste', 'Asking Price: $325,000\nGross Revenue: $410K\nCash Flow: $98,500'); pg.click('#parse')
            ok(vals(pg) == ['325000', '410000', '98500'], f'{tag} {path} text paste fills fields', vals(pg))
            pg.fill('#paste', 'Asking Price: $250k\nGross Sales: $400,000\nSDE: $110,000 ' + URLS[0]); pg.click('#parse')
            ok(vals(pg) == ['250000', '400000', '110000'], f'{tag} {path} text + url fills from text only', vals(pg))
            # instant recalc still works after all that
            before = results(pg); pg.fill('#price', '500000'); ok(results(pg) != before and healthy(pg), f'{tag} {path} instant recalc after import')
            pg.fill('#earnings', '120000'); ok(healthy(pg), f'{tag} {path} recalc earnings')
            ok(pg.evaluate('document.documentElement.scrollWidth') <= w + 1, f'{tag} {path} no horizontal overflow')
            # calculator section reachable by #calculator
            ok(pg.locator('#calculator').count() == 1, f'{tag} {path} #calculator anchor exists')
        ok(not errs, f'{tag} no js errors', errs[:2])
        ctx.close()
    b.close()
print(f'url-paste e2e: {passed} passed, {failed} failed'); sys.exit(1 if failed else 0)
