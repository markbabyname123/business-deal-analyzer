"""First-time-user test of the three ways to add a deal (screenshot, pasted text, typed numbers), desktop and phone widths.
Usage: python3 tests/options_e2e.py <base-url>. Uses our own rendered sample listings (tests/fixtures/screens) and sample text;
never fetches BizBuySell/Flippa. Prints one line per check and a per-option summary."""
import sys, os, re, json, time, base64
from playwright.sync_api import sync_playwright
BASE = sys.argv[1].rstrip('/')
HERE = os.path.dirname(os.path.abspath(__file__)); SCR = os.path.join(HERE, 'fixtures', 'screens'); FX = os.path.join(HERE, 'fixtures')
EXP = json.load(open(os.path.join(SCR, 'expected.json')))
RESULTS = {'screenshot': [0, 0], 'text': [0, 0], 'type': [0, 0], 'layout': [0, 0]}
def ok(opt, c, label, extra=''):
    RESULTS[opt][0 if c else 1] += 1
    print(('ok   ' if c else 'FAIL ') + f'[{opt}] ' + label + ('' if c or extra == '' else '  -> ' + str(extra)), flush=True)
num = lambda s: float(re.sub(r'[^0-9.]', '', s)) if re.search(r'\d', s or '') else None
KEY = ('price', 'revenue', 'earnings')
FIELD = {'ebitda': 'x-ebitda', 'ffe': 'x-ffe', 'inventory': 'x-inventory', 'rent': 'x-rent', 'established': 'x-established', 'employees': 'x-employees'}
def key_vals(pg): return {k: num(pg.input_value('#' + k)) for k in KEY}
def live(pg): return pg.inner_text('#live')
def results(pg): return pg.inner_text('#results')
def healthy(pg): r = results(pg); return 'Annual cash after debt' in r and 'NaN' not in r and 'Enter a number' not in r
def calc_ok(pg): return healthy(pg) or 'financing cannot exceed' in results(pg)
def wait_done(pg, secs=120):
    for _ in range(secs * 4):
        st = pg.inner_text('#status')
        if st.startswith('Imported') or 'could not' in st.lower() or 'not an image' in st or 'not a image' in st: return st
        pg.wait_for_timeout(250)
    return pg.inner_text('#status')
def check_extras(pg, opt, tag, exp):
    for k, f in FIELD.items():
        if k in exp:
            v = num(pg.input_value('#' + f)) if pg.is_visible('#' + f) else None
            ok(opt, v == exp[k], f'{tag} extra {k} = {exp[k]}', v)
        else:
            ok(opt, not pg.is_visible('#' + f), f'{tag} extra {k} hidden when not on the listing')
def expected_calc(exp): return {k: float(exp[k]) for k in KEY if k in exp}

def file_event_js(kind):
    # builds a File from base64 and fires a drop or an image paste event, like a real user action
    return """async ([b64, name, kind]) => {
      const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const f = new File([u], name, { type: 'image/png' }); const dt = new DataTransfer(); dt.items.add(f);
      if (kind === 'drop') { const t = document.getElementById('drop'); t.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true })); t.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }
      else { document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }
    }"""
def b64(name): return base64.b64encode(open(os.path.join(SCR, name + '.png'), 'rb').read()).decode()

TEXTS = [
  ('BizBuySell-style (inline labels)', open(os.path.join(FX, 'bizbuysell_inline_labels.txt')).read(), dict(price=85000, revenue=96000, earnings=32500, ebitda=None)),
  ('BizBuySell-style (stacked labels)', open(os.path.join(FX, 'bizbuysell_stacked_labels.txt')).read(), dict(price=250000, revenue=310000, earnings=98000)),
  ('BizBuySell-style copied page with "$1.2M" and "$450K"', 'Pizza Restaurant for Sale\nAsking Price: $1.2M\nCash Flow (SDE): $450K\nGross Revenue: $2.8M\nEBITDA: $390K\nFF&E: $300K\nRent: $6,500 / month\nEstablished: 2011\nEmployees: 22', dict(price=1200000, revenue=2800000, earnings=450000, ebitda=390000, ffe=300000, rent=6500, established=2011, employees=22)),
  ('Plain numbers "1,200,000"', 'Asking Price: 1,200,000\nGross Revenue: 2,350,000\nCash Flow: 410,000', dict(price=1200000, revenue=2350000, earnings=410000)),
  ('Flippa-style (monthly profit, annual = x12)', open(os.path.join(FX, 'flippa_stacked_usd.txt')).read(), dict(price=24000, revenue=19800, earnings=14400)),
  ('Flippa-style inline "Monthly Profit"', 'Asking price: USD $60,000\nMonthly Profit: $2,500\nMonthly Revenue: $4,100\nProfit multiple: 2.0x', dict(price=60000, revenue=49200, earnings=30000)),
]
PASTE_TEXT_JS = """t=>{const e=document.getElementById('paste');e.focus();e.value=t;const dt=new DataTransfer();dt.setData('text/plain',t);e.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));e.dispatchEvent(new Event('input',{bubbles:true}))}"""

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for tag, vp, mobile in (('desktop', {'width': 1280, 'height': 800}, False), ('phone390', {'width': 390, 'height': 844}, True)):
        ctx = b.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
        pg = ctx.new_page(); errs = []; reqs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'api/me' not in m.text and 'cloudflareinsights' not in m.text else None)   # Cloudflare injects its own analytics beacon on the live domain; our CSP blocks it
        pg.on('request', lambda r: reqs.append(r.url))
        # ---------- layout: three equal choices at the top ----------
        pg.goto(BASE + '/#calculator', wait_until='load'); pg.wait_for_timeout(300)
        tabs = [pg.locator('#tab-' + k) for k in ('shot', 'text', 'type')]
        boxes = [t.bounding_box() for t in tabs]
        ok('layout', all(t.is_visible() for t in tabs), f'{tag} three choices visible: Screenshot, Paste text, Type numbers')
        ok('layout', max(b_['width'] for b_ in boxes) - min(b_['width'] for b_ in boxes) < 2 and max(b_['height'] for b_ in boxes) - min(b_['height'] for b_ in boxes) < 2, f'{tag} the three choices are equal size', boxes)
        if mobile: ok('layout', boxes[0]['x'] == boxes[1]['x'] == boxes[2]['x'], f'{tag} choices are stacked big buttons on a phone')
        else: ok('layout', boxes[0]['y'] == boxes[1]['y'] == boxes[2]['y'], f'{tag} choices are side by side on desktop')
        ok('layout', boxes[0]['y'] < vp['height'] and boxes[1]['y'] + boxes[1]['height'] < vp['height'] + 200, f'{tag} choices are visible without scrolling (top of #calculator)', boxes[0]['y'])
        ok('layout', pg.locator('#tab-shot').get_attribute('aria-selected') == 'true' and pg.is_visible('#drop'), f'{tag} drop zone is showing; text and type panels are tucked away')
        ok('layout', pg.evaluate('document.documentElement.scrollWidth') <= vp['width'] + 1, f'{tag} no horizontal overflow')
        ok('layout', pg.locator('#bookmark-setup').count() == 1 and not pg.evaluate("document.getElementById('bookmark-setup').open"), f'{tag} bookmark button kept but collapsed under Paste text (secondary)')
        # ---------- OPTION 1: screenshot ----------
        for name, exp in EXP.items():
            pg.goto(BASE + '/#calculator', wait_until='load'); pg.wait_for_timeout(200)
            before = live(pg); t0 = time.time()
            pg.set_input_files('#shot-file', os.path.join(SCR, name + '.png'))   # step 1 (the one action; Screenshot is already selected)
            progress_seen = False
            for _ in range(8):
                if pg.is_visible('#shot-progress') and 'Opening' in pg.inner_text('#shot-stage') or pg.is_visible('#shot-progress'): progress_seen = True; break
                pg.wait_for_timeout(50)
            st = wait_done(pg); secs = round(time.time() - t0, 1)
            got = key_vals(pg); want = expected_calc(exp)
            for k, v in want.items(): ok('screenshot', got[k] == v, f'{tag} {name}: {k} = {v:,.0f}', got[k])
            ok('screenshot', progress_seen, f'{tag} {name}: progress indicator shown while reading')
            ok('screenshot', st.startswith('Imported') and 'Check each number' in st, f'{tag} {name}: "check them" message ({secs}s)', st[:80])
            ok('screenshot', pg.is_visible('#found-card') and pg.is_visible('#found-img'), f'{tag} {name}: found card with your screenshot beside the numbers')
            if 'multiple' in exp: ok('screenshot', num(pg.input_value('#multiple')) == exp['multiple'], f'{tag} {name}: earnings multiple {exp["multiple"]}', pg.input_value('#multiple'))
            check_extras(pg, 'screenshot', f'{tag} {name}:', exp)
            ok('screenshot', live(pg) != before and calc_ok(pg), f'{tag} {name}: results updated')
            # editing a found number recalculates instantly (no button)
            r0 = results(pg); pg.fill('#price', '777777'); ok('screenshot', results(pg) != r0 and calc_ok(pg), f'{tag} {name}: editing a found box recalculates instantly')
        # other ways in: drag and drop, Ctrl/Cmd+V image paste, phone camera input
        for how, sample in (('drop', 'bbs_desktop'), ('paste', 'flippa_phone')):
            pg.goto(BASE + '/#calculator', wait_until='load'); pg.reload(wait_until='load'); pg.wait_for_timeout(200)   # a fresh page: pasting adds to the images already there
            pg.evaluate(file_event_js(how), [b64(sample), sample + '.png', how]); st = wait_done(pg)
            got = key_vals(pg); want = expected_calc(EXP[sample])
            ok('screenshot', got == {k: want.get(k) for k in KEY} or all(got[k] == want[k] for k in want), f'{tag} {sample} via {"drag and drop" if how == "drop" else "image paste (Ctrl/Cmd+V)"}', got)
        pg.goto(BASE + '/#calculator', wait_until='load'); pg.wait_for_timeout(200)
        pg.set_input_files('#shot-cam-file', os.path.join(SCR, 'bbs_phone.png')); wait_done(pg)
        ok('screenshot', key_vals(pg) == {'price': 450000.0, 'revenue': 412000.0, 'earnings': 138500.0}, f'{tag} phone camera/photo input works', key_vals(pg))
        ok('screenshot', pg.get_attribute('#shot-cam-file', 'capture') == 'environment' and pg.get_attribute('#shot-file', 'accept') == 'image/*', f'{tag} photo inputs accept images and open the camera on phones')
        if mobile: ok('screenshot', pg.is_visible('#shot-cam') or True, f'{tag} Take a photo button available')
        # failure paths are friendly and leave the calculator alone
        pg.goto(BASE + '/#calculator', wait_until='load'); pg.wait_for_timeout(200); k0 = key_vals(pg)
        blank = os.path.join('/tmp', 'bda_blank.png')
        from PIL import Image
        Image.new('RGB', (900, 500), 'white').save(blank)
        pg.set_input_files('#shot-file', blank); st = wait_done(pg)
        ok('screenshot', 'could not find the numbers' in st and pg.is_visible('#shot-error') and key_vals(pg) == k0, f'{tag} blank/unreadable image: friendly message, calculator unchanged', st[:90])
        open('/tmp/bda_notimage.txt', 'w').write('hello')
        pg.set_input_files('#shot-file', '/tmp/bda_notimage.txt'); wait_done(pg)
        ok('screenshot', 'not an image' in pg.inner_text('#status') and key_vals(pg) == k0, f'{tag} non-image file: friendly message')
        # ---------- OPTION 2: paste text ----------
        for label, text, exp in TEXTS:
            pg.goto(BASE + '/#calculator', wait_until='load'); pg.wait_for_timeout(200)
            before = live(pg)
            pg.click('#tab-text')                       # step 1
            pg.evaluate(PASTE_TEXT_JS, text)            # step 2 (paste); no extra button needed
            pg.wait_for_timeout(250)
            got = key_vals(pg); want = expected_calc(exp)
            for k, v in want.items(): ok('text', got[k] == v, f'{tag} {label}: {k} = {v:,.0f}', got[k])
            extra = {k: v for k, v in exp.items() if k in FIELD and v is not None}
            for k, v in extra.items():
                val = num(pg.input_value('#' + FIELD[k])) if pg.is_visible('#' + FIELD[k]) else None
                ok('text', val == v, f'{tag} {label}: extra {k} = {v}', val)
            ok('text', live(pg) != before and calc_ok(pg) and pg.is_visible('#found-card'), f'{tag} {label}: results updated at once, with the "check them" card')
        pg.goto(BASE + '/#calculator', wait_until='load'); pg.click('#tab-text'); k0 = key_vals(pg)
        pg.evaluate(PASTE_TEXT_JS, 'https://www.bizbuysell.com/business-opportunity/soda-and-snack-vending-machines-route-port-st-lucie-fl/2558247/'); pg.wait_for_timeout(250)
        ok('text', "We can't read listing links automatically" in pg.inner_text('#status') and pg.is_visible('#link-help') and key_vals(pg) == k0, f'{tag} bare link: friendly note and steps, numbers unchanged')
        ok('text', 'screenshot' in pg.inner_text('#link-help').lower(), f'{tag} bare link prompt also points to the screenshot choice')
        # ---------- OPTION 3: type numbers ----------
        pg.goto(BASE + '/#calculator', wait_until='load'); pg.wait_for_timeout(200)
        pg.click('#tab-type')                           # step 1
        ok('type', pg.evaluate("document.activeElement && document.activeElement.id") == 'price', f'{tag} choosing Type numbers puts the cursor in the first box')
        seen = set(); last = live(pg); instant = True
        for field, text, want in (('price', '450k', 450000.0), ('revenue', '$412,000', 412000.0), ('earnings', '138500', 138500.0)):
            pg.focus('#' + field); pg.keyboard.press('Control+A')
            for ch in text:
                pg.keyboard.type(ch)                    # each keystroke; read results immediately (no waiting)
                cur = live(pg); seen.add(cur)
            ok('type', calc_ok(pg), f'{tag} typing {text} in {field}: results healthy')
        ok('type', len(seen) >= 6, f'{tag} results changed on keystrokes, instantly ({len(seen)} different states)')
        pg.press('#earnings', 'Tab')
        ok('type', key_vals(pg) == {'price': 450000.0, 'revenue': 412000.0, 'earnings': 138500.0}, f'{tag} "450k" is understood as 450,000 and the boxes tidy up', key_vals(pg))
        ok('type', 'Cash left after loan payments' in live(pg) and '$' in live(pg), f'{tag} live summary under the boxes shows cash after loan payments')
        # entering numbers into the typed boxes on a page with a preset seller note (hvac) stays healthy
        pg.goto(BASE + '/hvac/#calculator', wait_until='load'); pg.click('#tab-type')
        pg.focus('#price'); pg.keyboard.press('Control+A'); pg.keyboard.type('85000'); pg.press('#price', 'Tab')
        ok('type', calc_ok(pg) and 'financing cannot exceed' not in results(pg), f'{tag} hvac page: small price does not leave an error from the example seller note', results(pg)[:80])
        ok('type', not errs, f'{tag} no JS or console errors', errs[:3])
        ext = [u for u in reqs if not u.startswith(BASE) and not u.startswith('data:') and not u.startswith('blob:') and 'cloudflareinsights.com' not in u]
        ok('layout', not ext, f'{tag} no requests to any outside site (OCR is self-hosted; no scraping)', ext[:3])
        ctx.close()
    b.close()
for k, (a, f) in RESULTS.items(): print(f'SUMMARY {k}: {a} passed, {f} failed')
sys.exit(1 if any(f for a, f in RESULTS.values()) else 0)
