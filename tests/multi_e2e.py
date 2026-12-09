"""Several screenshots + blank-when-not-found, through the real pickers. Usage: python3 tests/multi_e2e.py https://businessdealanalyzer.com"""
import sys, time, base64
from playwright.sync_api import sync_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'https://businessdealanalyzer.com').rstrip('/')
P = 'tests/fixtures/photos/'
passed = failed = 0
def ok(c, label, extra=''):
    global passed, failed
    if c: passed += 1; print('ok  ', label)
    else: failed += 1; print('FAIL', label, extra)
def v(pg, k): return pg.input_value('#' + k).replace(',', '')
def settle(pg, secs=150):
    t0 = time.time(); time.sleep(0.5)
    while time.time() - t0 < secs:
        st = pg.inner_text('#shot-list') if pg.locator('#shot-list').count() else ''
        if not pg.locator('#shot-progress').is_visible() and 'Waiting' not in st and 'Reading' not in st: return
        time.sleep(0.3)
def choose(pg, sel, files, touch):
    with pg.expect_file_chooser(timeout=5000) as fc: (pg.tap(sel) if touch else pg.click(sel))
    fc.value.set_files(files); settle(pg)
DROP_JS = """async (items) => { const dt = new DataTransfer(); for (const [b64, name] of items) { const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); dt.items.add(new File([bin], name, {type: 'image/png'})); }
  const z = document.getElementById('drop'); for (const t of ['dragenter', 'dragover', 'drop']) z.dispatchEvent(new DragEvent(t, {bubbles: true, cancelable: true, dataTransfer: dt})); }"""
def run(pw, engine, name, ctxargs, touch):
    b = getattr(pw, engine).launch(**({'executable_path': '/usr/bin/google-chrome', 'args': ['--no-sandbox']} if engine == 'chromium' else {}))
    ctx = b.new_context(**ctxargs); pg = ctx.new_page(); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'cloudflareinsights' not in m.text and '/api/' not in m.text and '404' not in m.text else None)
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE + '/#calculator', wait_until='networkidle')
    T = f'[{name}]'
    ok(pg.locator('#shot-file').get_attribute('multiple') is not None, T + ' Choose takes several files (multiple)')
    # 1) one screenshot that lacks cash flow: that box is blank, results ask for it, typing fills results instantly
    choose(pg, '#shot-pick', [P + 'split1.png'], touch)
    ok(v(pg, 'price') == '450000' and v(pg, 'revenue') == '412000', T + ' image found price and revenue', (v(pg, 'price'), v(pg, 'revenue')))
    ok(v(pg, 'earnings') == '', T + ' cash flow not found -> box left blank (no sample number)', v(pg, 'earnings'))
    ok('Not found' in pg.inner_text('#hint-earnings'), T + ' blank box says Not found')
    ok('Enter cash flow to see results' in pg.inner_text('#results') and 'Enter cash flow' in pg.inner_text('#live'), T + ' results prompt instead of numbers', pg.inner_text('#results')[:100])
    t0 = time.time(); (pg.tap('#earnings') if touch else pg.click('#earnings')); pg.keyboard.type('138500')
    ok('Annual cash after debt' in pg.inner_text('#results') and time.time() - t0 < 3, T + ' typing cash flow shows results instantly')
    # 2) two screenshots at once from Choose: each box from the first image that has it, conflict flagged, sources shown
    choose(pg, '#shot-pick', [P + 'split1.png', P + 'split2.png'], touch)
    ok(pg.locator('#shot-list li').count() == 2, T + ' two thumbnails (new pick replaced the old set)', pg.locator('#shot-list li').count())
    ok(v(pg, 'price') == '450000' and v(pg, 'revenue') == '412000' and v(pg, 'earnings') == '138500', T + ' merged: price+revenue from image 1, cash flow from image 2', (v(pg, 'price'), v(pg, 'revenue'), v(pg, 'earnings')))
    hp = pg.inner_text('#hint-price')
    ok('image 2 says $440,000' in hp and 'Image 1 says $450,000' in hp, T + ' conflict on asking price flagged with both images', hp)
    ok('Found in image 2' in pg.inner_text('#hint-earnings'), T + ' hint shows which image cash flow came from', pg.inner_text('#hint-earnings'))
    src = pg.inner_text('#shot-sources'); ok('Cash flow / SDE $138,500 (image 2)' in src and 'Employees 4 (image 2)' in src, T + ' sources line lists image per value', src)
    # 3) add one more: Take another photo on phones, Add another screenshot on computers
    more = '#shot-more-cam' if touch else '#shot-more'
    ok(pg.locator('#shot-more-cam').is_visible() == touch, T + ' "Take another photo" shown only on phones')
    choose(pg, more, [P + 'split3.png'], touch)
    ok(pg.locator('#shot-list li').count() == 3, T + ' third image added to the set', pg.locator('#shot-list li').count())
    ok('5000' in pg.input_value('#x-inventory').replace(',', '') and '2009' in pg.input_value('#x-established'), T + ' extras from image 3 shown', (pg.input_value('#x-inventory'), pg.input_value('#x-established')))
    # 4) remove image 2: cash flow goes blank again and results ask for it
    pg.locator('#shot-list li').nth(1).locator('.shot-rm').click()
    ok(pg.locator('#shot-list li').count() == 2 and v(pg, 'earnings') == '' and 'Enter cash flow to see results' in pg.inner_text('#results'), T + ' removing image 2 clears its numbers', (v(pg, 'earnings'), pg.inner_text('#results')[:60]))
    ok('Not found' in pg.inner_text('#hint-earnings') and 'image' not in pg.inner_text('#hint-price').lower().replace('found in image 1', ''), T + ' conflict note gone after removing image 2', pg.inner_text('#hint-price'))
    # 5) cap at 10
    choose(pg, '#shot-pick', [P + 'split3.png'] * 12, touch)
    ok(pg.locator('#shot-list li').count() == 10 and 'Only the first 10' in pg.inner_text('#status') + ' ' + ''.join(pg.inner_text('#status')), T + ' capped at 10 images', (pg.locator('#shot-list li').count(), pg.inner_text('#status')[:120]))
    # 6) drag and drop two files (computers)
    if not touch:
        pg.goto(BASE + '/#calculator', wait_until='networkidle')
        pg.evaluate(DROP_JS, [[base64.b64encode(open(P + f, 'rb').read()).decode(), f] for f in ('split2.png', 'split1.png')]); settle(pg)
        ok(pg.locator('#shot-list li').count() == 2 and v(pg, 'price') == '440000' and v(pg, 'earnings') == '138500', T + ' drag-and-drop of 2 files: order kept, price from image 1 (440,000)', (v(pg, 'price'), v(pg, 'earnings')))
    ok(not errs, T + ' no console errors', errs[:3])
    ctx.close(); b.close()
with sync_playwright() as pw:
    run(pw, 'chromium', 'desktop', {'viewport': {'width': 1280, 'height': 900}}, False)
    run(pw, 'chromium', 'android 390', {'viewport': {'width': 390, 'height': 844}, 'is_mobile': True, 'has_touch': True, 'device_scale_factor': 3}, True)
    run(pw, 'webkit', 'iPhone 14', dict(pw.devices['iPhone 14']), True)
print(f'MULTI E2E: {passed} passed, {failed} failed')
