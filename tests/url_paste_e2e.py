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

# Industry presets can carry an example seller note larger than a cheap imported price; the calculator then explains the conflict.
def outputs_ok(pg):
    r = results(pg)
    return healthy(pg) or 'financing cannot exceed purchase price' in r
def go(pg, url, **kw):
    """Open a page and pick the 'Paste text' choice (the paste box lives there), unless the page itself picks a choice."""
    pg.goto(url, **kw)
    if '#import=' not in url and pg.locator('#tab-text').count(): pg.click('#tab-text')

def vals(pg): return [pg.input_value('#' + f).replace(',', '') for f in ('price', 'revenue', 'earnings')]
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
            go(pg, BASE + path + '#calculator', wait_until='load')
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
            before = results(pg); pg.fill('#price', '500000'); ok(results(pg) != before and outputs_ok(pg), f'{tag} {path} instant recalc after import', results(pg)[:80])
            pg.fill('#earnings', '120000'); ok(healthy(pg), f'{tag} {path} recalc earnings')
            ok(pg.evaluate('document.documentElement.scrollWidth') <= w + 1, f'{tag} {path} no horizontal overflow')
            # calculator section reachable by #calculator
            ok(pg.locator('#calculator').count() == 1, f'{tag} {path} #calculator anchor exists')
        ok(not errs, f'{tag} no js errors', errs[:2])
        ctx.close()
    b.close()

# ---- Copy-paste prompt, bookmark button and #import fragment (Daniel's BizBuySell link test) ----
import os, urllib.parse
FX = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures')
def fx(n): return open(os.path.join(FX, n), encoding='utf-8').read()
DANIEL = 'https://www.bizbuysell.com/business-opportunity/soda-and-snack-vending-machines-route-port-st-lucie-fl/2558247/'
BBS = fx('bizbuysell_inline_labels.txt'); FLIP = fx('flippa_stacked_usd.txt')
PASTE_JS = """([sel,t])=>{const e=document.querySelector(sel);e.focus();e.value=t;const dt=new DataTransfer();dt.setData('text/plain',t);e.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));e.dispatchEvent(new Event('input',{bubbles:true}))}"""

def prompt_ok(pg):
    if not pg.is_visible('#link-help'): return False
    t = pg.inner_text('#link-help')
    return all(x in t for x in ('Open the listing', 'Select all', 'Ctrl', 'Cmd', 'long-press', 'Select All', 'Copy', 'paste', 'Paste the listing text'))

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for w, h in ((1200, 900), (390, 844)):
        tag = f'W{w}'
        ctx = b.new_context(viewport={'width': w, 'height': h})
        pg = ctx.new_page(); errs = []; reqs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('request', lambda r: reqs.append(r.url))
        for path in ('/', '/hvac/'):
            go(pg, BASE + path + '#calculator', wait_until='load'); pg.click('#reset')
            v0 = vals(pg)
            # 1. pasting only the BizBuySell link: clear step-by-step prompt, Open listing button, calculator unchanged
            pg.evaluate(PASTE_JS, ['#paste', DANIEL]); pg.wait_for_timeout(150)
            ok(prompt_ok(pg), f'{tag} {path} pasted link shows step-by-step copy/paste prompt')
            ok(pg.is_visible('#prompt-open') and pg.get_attribute('#prompt-open', 'href') == DANIEL and pg.get_attribute('#prompt-open', 'target') == '_blank', f'{tag} {path} prompt has Open listing button for the pasted link')
            ok(vals(pg) == v0 and healthy(pg), f'{tag} {path} pasted link leaves calculator unchanged')
            if w == 390:
                bb = pg.locator('#link-help').bounding_box()
                ok(bb and bb['width'] <= 390 and bb['x'] >= 0, f'{tag} {path} prompt fits 390px width', bb)
                fs = pg.evaluate("parseFloat(getComputedStyle(document.querySelector('#link-help .link-help-h')).fontSize)")
                ok(fs >= 17, f'{tag} {path} prompt heading is prominent on mobile', fs)
            # link typed/pasted in the URL box
            go(pg, BASE + path + '#calculator', wait_until='load')
            pg.evaluate(PASTE_JS, ['#url', DANIEL]); pg.wait_for_timeout(150)
            ok(prompt_ok(pg), f'{tag} {path} link in URL box shows prompt')
            # 2. pasting listing text fills fields and outputs update instantly (no button click)
            go(pg, BASE + path + '#calculator', wait_until='load'); pg.click('#reset')
            r0 = results(pg)
            pg.evaluate(PASTE_JS, ['#paste', BBS]); pg.wait_for_timeout(150)
            ok(vals(pg) == ['85000', '96000', '32500'], f'{tag} {path} pasted BizBuySell-style text auto-fills on paste', vals(pg))
            ok(results(pg) != r0 and outputs_ok(pg), f'{tag} {path} outputs update after text paste', results(pg)[:80])
            ok(not pg.is_visible('#link-help'), f'{tag} {path} prompt hidden after listing text pasted')
            st = pg.inner_text('#status')
            ok('FF&E $40,000' in st and 'established 2015' in st and 'employees 1' in st, f'{tag} {path} extras (FF&E, established, employees) reported', st)
            before = results(pg); pg.fill('#price', '950000'); ok(results(pg) != before and outputs_ok(pg), f'{tag} {path} instant recalc after import', results(pg)[:80])
            # 3. bookmark-button fragment auto-fills
            frag = '#import=' + urllib.parse.quote(FLIP, safe='') + '&src=' + urllib.parse.quote('https://flippa.com/12345678-content-site', safe='')
            pg.goto('about:blank'); go(pg, BASE + path + frag, wait_until='load'); pg.wait_for_timeout(300)
            ok([pg.input_value('#' + f).replace(',', '') for f in ('price', 'revenue', 'earnings', 'multiple')] == ['24000', '19800', '14400', '1.7'], f'{tag} {path} #import Flippa-style text auto-fills (monthly x12)', [pg.input_value('#' + f).replace(',', '') for f in ('price', 'revenue', 'earnings', 'multiple')])
            ok(pg.input_value('#paste').strip() == FLIP.strip(), f'{tag} {path} #import fills the paste box')
            ok(pg.input_value('#url') == 'https://flippa.com/12345678-content-site', f'{tag} {path} #import sets listing URL from src', pg.input_value('#url'))
            ok(pg.evaluate('location.hash') == '#calculator', f'{tag} {path} imported text removed from address bar', pg.evaluate('location.hash'))
            ok(outputs_ok(pg), f'{tag} {path} results update after #import (or explain financing conflict)', results(pg)[:80])
            # same-document hash change (analyzer already open)
            go(pg, BASE + path, wait_until='load'); pg.click('#reset')
            pg.evaluate("t=>{location.hash='import='+encodeURIComponent(t)}", BBS); pg.wait_for_timeout(300)
            ok(vals(pg) == ['85000', '96000', '32500'], f'{tag} {path} #import via hashchange auto-fills', vals(pg))
            # fragment that is only a link: prompt, no change
            pg.goto('about:blank'); go(pg, BASE + path + '#calculator', wait_until='load'); pg.click('#reset'); v0 = vals(pg)
            go(pg, BASE + path + '#import=' + urllib.parse.quote(DANIEL, safe=''), wait_until='load'); pg.wait_for_timeout(300)
            ok(prompt_ok(pg) and vals(pg) == v0 and healthy(pg), f'{tag} {path} #import with only a link shows prompt, calculator unchanged')
            # 4. bookmark button
            href = pg.get_attribute('#bookmarklet', 'href') or ''
            ok(href.startswith('javascript:') and 'document.body.innerText' in href and '#import=' in href, f'{tag} {path} bookmark button carries bookmarklet code')
            ok(not any(x in href for x in ('fetch(', 'XMLHttpRequest', 'sendBeacon')), f'{tag} {path} bookmarklet has no network calls')
            ok(pg.locator('#bookmark-setup details').count() == 3, f'{tag} {path} setup instructions for computer, iPhone/iPad, Android')
            ok(pg.evaluate('document.documentElement.scrollWidth') <= w + 1, f'{tag} {path} no horizontal overflow')
        ext = [u for u in reqs if not u.startswith(BASE) and not u.startswith('data:') and 'cloudflareinsights.com' not in u]   # Cloudflare adds its own analytics beacon on the live domain
        ok(not ext, f'{tag} no requests to outside sites (no scraping)', ext[:3])
        ok(not errs, f'{tag} no js errors', errs[:2])
        ctx.close()
    b.close()
print(f'url-paste e2e: {passed} passed, {failed} failed'); sys.exit(1 if failed else 0)
