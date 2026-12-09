"""Store listing images for the extension (Chrome Web Store / Edge / Firefox): 1280x800 screenshots and a 440x280 promo tile.
Runs the real extension in Playwright's Chromium on a local listing fixture. Usage: python3 tools/make_store_assets.py <site-base-url>"""
import sys, os, json, hashlib, shutil, tempfile, threading, http.server, functools, time
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ROOT, 'extension', 'store')
SITE = (sys.argv[1] if len(sys.argv) > 1 else 'https://businessdealanalyzer.com').rstrip('/')
F = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'; FB = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
TEAL = (18, 100, 92)
tmp = tempfile.mkdtemp(); ext = os.path.join(tmp, 'ext'); shutil.copytree(os.path.join(ROOT, 'ext-unpacked', 'chrome'), ext)
m = json.load(open(os.path.join(ext, 'manifest.json'))); m['host_permissions'] = ['<all_urls>']; json.dump(m, open(os.path.join(ext, 'manifest.json'), 'w'))
pj = os.path.join(ext, 'popup.js'); s = open(pj).read(); open(pj, 'w').write(s.replace("'https://businessdealanalyzer.com/'", repr(SITE + '/')))
ext = os.path.realpath(ext); EID = ''.join(chr(ord('a') + int(c, 16)) for c in hashlib.sha256(ext.encode()).hexdigest()[:32])
http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=os.path.join(ROOT, 'tests', 'fixtures', 'listings')))
threading.Thread(target=srv.serve_forever, daemon=True).start(); L = f'http://127.0.0.1:{srv.server_port}/'
def shadow(img, r=24):
    w, h = img.size; sh = Image.new('RGBA', (w + r * 2, h + r * 2), (0, 0, 0, 0)); d = ImageDraw.Draw(sh)
    d.rounded_rectangle([r, r + 6, w + r, h + r + 6], 12, fill=(0, 0, 0, 90)); sh = sh.filter(ImageFilter.GaussianBlur(r / 2)); sh.paste(img, (r, r)); return sh
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), channel='chromium', headless=True, viewport={'width': 1280, 'height': 800}, device_scale_factor=1,
                                               args=[f'--disable-extensions-except={ext}', f'--load-extension={ext}'])
    pg = ctx.new_page(); pg.goto(L + 'bbs_dl.html'); pg.add_style_tag(content='body{font-size:18px;padding:30px 40px;max-width:760px;margin:0} h1{color:#223} dd{font-weight:700;margin:0 0 10px} dt{color:#555}')
    pg.screenshot(path=os.path.join(tmp, 'listing.png'))
    pop = ctx.new_page(); pop.set_viewport_size({'width': 360, 'height': 800}); pop.goto(f'chrome-extension://{EID}/popup.html')
    tid = pop.evaluate("u => chrome.tabs.query({}).then(t => (t.find(x => (x.url || '') === u) || {}).id)", pg.url)
    pop.goto(f'chrome-extension://{EID}/popup.html?tab={tid}'); pop.locator('#form').wait_for(state='visible'); time.sleep(0.3)
    pop.locator('body').screenshot(path=os.path.join(tmp, 'popup.png'))
    with ctx.expect_page() as np_: pop.click('#open')
    site = np_.value; site.set_viewport_size({'width': 1280, 'height': 800}); site.wait_for_load_state('networkidle'); time.sleep(1.5)
    site.evaluate("document.getElementById('key-numbers').scrollIntoView({block:'start'})"); time.sleep(0.5); site.evaluate('window.scrollBy(0,-20)')
    site.screenshot(path=os.path.join(tmp, 'site.png'))
    ctx.close()
srv.shutdown()
os.makedirs(OUT, exist_ok=True)
listing = Image.open(os.path.join(tmp, 'listing.png')).convert('RGBA'); popup = Image.open(os.path.join(tmp, 'popup.png')).convert('RGBA')
if popup.height > 700: popup = popup.resize((int(popup.width * 700 / popup.height), 700), Image.LANCZOS)
# 1) the popup over the listing, as it looks in the browser
bar = Image.new('RGBA', (1280, 800), (255, 255, 255, 255)); d = ImageDraw.Draw(bar)
d.rectangle([0, 0, 1280, 44], fill=(222, 228, 231)); d.rounded_rectangle([120, 8, 1120, 36], 14, fill=(255, 255, 255)); d.text((140, 13), 'example-listings.com/business/profitable-express-car-wash', fill=(90, 90, 90), font=ImageFont.truetype(F, 15))
ico = Image.open(os.path.join(ROOT, 'extension', 'icons', 'icon32.png')).convert('RGBA').resize((24, 24)); bar.alpha_composite(ico, (1238, 10))
bar.alpha_composite(listing.crop((0, 0, 1280, 756)), (0, 44)); sp = shadow(popup); bar.alpha_composite(sp, (1280 - sp.width + 6, 30))
bar.convert('RGB').save(os.path.join(OUT, 'screenshot-1.png'))
# 2) the analyzer, prefilled
Image.open(os.path.join(tmp, 'site.png')).convert('RGB').resize((1280, 800)).save(os.path.join(OUT, 'screenshot-2.png'))
# 3) promise slide: popup + three points
s3 = Image.new('RGB', (1280, 800), (237, 245, 243)); d = ImageDraw.Draw(s3)
d.text((80, 120), 'One click on a listing.', fill=TEAL, font=ImageFont.truetype(FB, 52)); d.text((80, 190), 'Check the numbers. Open the analysis.', fill=(29, 42, 51), font=ImageFont.truetype(F, 34))
for i, t in enumerate(['Works on any listing page you open', 'Reads only that page, only when you click', 'Free. No account, no tracking, no data sent']):
    d.ellipse([80, 300 + i * 90, 108, 328 + i * 90], fill=TEAL); d.text((128, 296 + i * 90), t, fill=(29, 42, 51), font=ImageFont.truetype(F, 30))
sp = shadow(popup); s3 = s3.convert('RGBA'); s3.alpha_composite(sp, (1280 - sp.width - 40, max(0, (800 - sp.height) // 2))); s3.convert('RGB').save(os.path.join(OUT, 'screenshot-3.png'))
# promo tile 440x280
t = Image.new('RGB', (440, 280), TEAL); d = ImageDraw.Draw(t)
big = Image.open(os.path.join(ROOT, 'extension', 'icons', 'icon128.png')).convert('RGBA').resize((96, 96)); t.paste(big, (30, 92), big)
d.text((145, 95), 'Deal Analyzer', fill='white', font=ImageFont.truetype(FB, 30)); d.text((145, 140), 'Import any business listing', fill=(220, 240, 236), font=ImageFont.truetype(F, 18)); d.text((145, 166), 'in one click. Free.', fill=(220, 240, 236), font=ImageFont.truetype(F, 18))
t.save(os.path.join(OUT, 'promo-440x280.png'))
Image.open(os.path.join(ROOT, 'extension', 'icons', 'icon128.png')).save(os.path.join(OUT, 'icon-128.png'))
print('store assets in', OUT, sorted(os.listdir(OUT)))
