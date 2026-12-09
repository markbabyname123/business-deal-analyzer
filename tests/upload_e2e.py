"""Real upload flow on a live site: click the button, answer the real file chooser, wait for OCR, read the filled boxes.
Usage: python3 tests/upload_e2e.py https://businessdealanalyzer.com [chromium|webkit|all]"""
import sys, time, json, re
from playwright.sync_api import sync_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'https://businessdealanalyzer.com').rstrip('/')
ONLY = sys.argv[2] if len(sys.argv) > 2 else 'all'
P = 'tests/fixtures/photos/'; S = 'tests/fixtures/screens/'
EXP = json.load(open(S + 'expected.json'))
CASES = [  # (label, file, button, expected key numbers, may-fail-reason)
 ('PNG screenshot via Choose button', S + 'bbs_desktop.png', '#shot-pick', 'bbs_desktop'),
 ('Phone screenshot (tall) via Choose button', S + 'bbs_phone.png', '#shot-pick', 'bbs_phone'),
 ('Camera photo 12MP JPEG via Take a photo', P + 'cam_big.jpg', '#shot-cam', 'bbs_desktop'),
 ('Camera photo EXIF-rotated (portrait) via Take a photo', P + 'cam_exif6.jpg', '#shot-cam', 'bbs_phone'),
 ('HEIC photo via Take a photo', P + 'cam.heic', '#shot-cam', 'bbs_phone'),
 ('Retina-size PNG (2880px) via Choose button', P + 'retina.png', '#shot-pick', 'bbs_desktop'),
 ('Phone screenshot via the Screenshot choice at the top', S + 'bbs_phone.png', '#tab-shot', 'bbs_phone'),
 ('Small low-res JPEG via Choose button', P + 'small.jpg', '#shot-pick', 'bbs_desktop'),
]
passed = failed = 0
def ok(c, label, extra=''):
    global passed, failed
    if c: passed += 1; print('ok  ', label)
    else: failed += 1; print('FAIL', label, extra)
def num(v): 
    try: return float(str(v).replace(',', '').replace('$', ''))
    except: return None
def run(pw, engine, name, ctxargs, touch):
    b = getattr(pw, engine).launch(**({'executable_path': '/usr/bin/google-chrome', 'args': ['--no-sandbox']} if engine == 'chromium' else {}))
    for label, f, btn, exp in CASES:
        tag = f'[{name}] {label}'
        ctx = b.new_context(**ctxargs); pg = ctx.new_page(); errs = []; fails = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'cloudflareinsights' not in m.text else None)
        pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e)))
        pg.on('requestfailed', lambda r: fails.append(r.url + ' ' + str(r.failure)) if 'cloudflareinsights' not in r.url else None)
        pg.on('response', lambda r: fails.append(f'{r.status} {r.url}') if r.status >= 400 and 'cloudflareinsights' not in r.url else None)
        pg.goto(BASE + '/#calculator', wait_until='networkidle')
        t0 = time.time()
        cam_visible = pg.locator('#shot-cam').is_visible()
        if btn == '#shot-cam':
            ok(cam_visible == touch, tag + f': Take a photo button {"shown" if touch else "hidden"} on this device type')
            if not cam_visible: ctx.close(); continue
        try:
            with pg.expect_file_chooser(timeout=5000) as fc: (pg.tap(btn) if touch else pg.click(btn))
            ok(True, tag + ': file chooser opens')
            fc.value.set_files(f)
        except Exception as e:
            ok(False, tag + ': file chooser opens', str(e)[:120]); ctx.close(); continue
        seen = False
        for _ in range(360):
            if pg.locator('#shot-progress').is_visible(): seen = True
            st = pg.inner_text('#status').lower()
            if st.startswith('imported') or 'could not' in st or 'not an image' in st: break
            time.sleep(0.25)
        dt = time.time() - t0
        got = {k: pg.input_value('#' + k) if pg.locator('#' + k).count() else None for k in ['price', 'revenue', 'earnings']}
        e = EXP[exp]
        good = all(num(got[k]) == e[k] for k in ['price', 'revenue', 'earnings'])
        ok(seen, tag + ': progress shown')
        ok(good, tag + f': boxes filled correctly in {dt:.0f}s', f'got {got} want { {k: e[k] for k in ["price","revenue","earnings"]} } status={pg.inner_text("#status")[:160]!r}')
        if errs or fails: print('   console/network problems:', errs[:3], fails[:3])
        ok(pg.locator('#shot-diag').is_visible() and 'filled 3/3' in pg.inner_text('#shot-diag'), tag + ': on-screen check line shows the steps', pg.inner_text('#shot-diag') if pg.locator('#shot-diag').count() else '')
        ctx.close()
    # error codes are visible on screen
    for f, code in [('/tmp/bda_bad.jpg', 'E3'), ('/tmp/bda_blank.png', 'E7')]:
        ctx = b.new_context(**ctxargs); pg = ctx.new_page(); pg.goto(BASE + '/#calculator', wait_until='networkidle')
        with pg.expect_file_chooser(timeout=5000) as fc: (pg.tap('#shot-pick') if touch else pg.click('#shot-pick'))
        fc.value.set_files(f)
        for _ in range(240):
            if pg.locator('#shot-error').is_visible(): break
            time.sleep(0.25)
        ok(pg.locator('#shot-error').is_visible() and pg.inner_text('#shot-err-code') == code, f'[{name}] bad file shows error code {code} on screen', pg.inner_text('#shot-diag'))
        ctx.close()
    b.close()
open('/tmp/bda_bad.jpg', 'wb').write(b'not really a picture' * 50)
from PIL import Image as _I; _I.new('RGB', (900, 600), 'white').save('/tmp/bda_blank.png')
with sync_playwright() as pw:
    if ONLY in ('all', 'chromium'):
        run(pw, 'chromium', 'desktop chrome', {'viewport': {'width': 1280, 'height': 900}}, False)
        run(pw, 'chromium', 'android chrome 390', {'viewport': {'width': 390, 'height': 844}, 'is_mobile': True, 'has_touch': True, 'device_scale_factor': 3,
            'user_agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36'}, True)
    if ONLY in ('all', 'webkit'):
        run(pw, 'webkit', 'iPhone safari', dict(pw.devices['iPhone 14']), True)
        run(pw, 'webkit', 'desktop safari', {'viewport': {'width': 1280, 'height': 900}}, False)
print(f'UPLOAD E2E: {passed} passed, {failed} failed')
