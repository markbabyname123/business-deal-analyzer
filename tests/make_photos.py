"""Makes phone-camera-like test photos from the listing mockups: big JPEG, EXIF-rotated JPEG, HEIC."""
import random
from PIL import Image, ImageFilter, ImageChops, ImageDraw
S = 'tests/fixtures/screens/'; O = 'tests/fixtures/photos/'
random.seed(4)
def photo(src, size, tilt=0):
    im = Image.open(S + src).convert('RGB')
    W, H = size
    bg = Image.new('RGB', size, (70, 62, 55))
    sc = min(W * .92 / im.width, H * .92 / im.height)
    im = im.resize((int(im.width * sc), int(im.height * sc)), Image.LANCZOS)
    if tilt: im = im.rotate(tilt, expand=True, resample=Image.BICUBIC, fillcolor=(70, 62, 55))
    bg.paste(im, ((W - im.width) // 2, (H - im.height) // 2))
    bg = bg.filter(ImageFilter.GaussianBlur(1.1))
    noise = Image.effect_noise(size, 14).convert('RGB')
    return ImageChops.add(bg, noise, scale=1, offset=-128)
# 1) landscape 12 MP camera photo of a desktop listing, slight tilt
a = photo('bbs_desktop.png', (4032, 3024), tilt=1.5); a.save(O + 'cam_big.jpg', quality=92)
# 2) portrait phone photo of a phone screenshot: pixels stored sideways, EXIF Orientation 6 (what iPhones/Androids write)
p = photo('bbs_phone.png', (3024, 4032)); sideways = p.rotate(90, expand=True)   # stored landscape
ex = Image.Exif(); ex[0x0112] = 6
sideways.save(O + 'cam_exif6.jpg', quality=90, exif=ex)
# 3) HEIC of the same portrait photo
try:
    import pillow_heif; pillow_heif.register_heif_opener()
    p.resize((3024 // 2, 4032 // 2)).save(O + 'cam.heic', quality=80)
except Exception as e: print('no heic:', e)
# 4) small 640px blurry-ish thumbnail screenshot
Image.open(S + 'bbs_desktop.png').convert('RGB').resize((640, 380)).save(O + 'small.jpg', quality=70)
# 5) a listing split over three phone screens (for the several-screenshots test); screen 2 disagrees on the asking price
from PIL import ImageFont
def screen(lines, name):
    im = Image.new('RGB', (1170, 1100), 'white'); d = ImageDraw.Draw(im)
    try: f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 58); fb = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 64)
    except Exception: f = fb = ImageFont.load_default()
    y = 80
    for lab, val in lines:
        d.text((70, y), lab, fill=(60, 60, 60), font=f); d.text((70, y + 80), val, fill=(10, 10, 10), font=fb); y += 220
    im.save(O + name)
screen([('Asking Price', '$450,000'), ('Gross Revenue', '$412,000'), ('Location', 'Mesa, AZ')], 'split1.png')
screen([('Cash Flow (SDE)', '$138,500'), ('Asking Price', '$440,000'), ('Employees', '4')], 'split2.png')
screen([('Inventory', '$5,000'), ('Year Established', '2009')], 'split3.png')
