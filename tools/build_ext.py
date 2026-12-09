"""Builds the browser extension: icons, per-browser manifests and the downloadable / store zips.
Chrome and Edge share one zip (Edge Add-ons takes Chrome MV3 packages). Firefox gets its own manifest with a gecko id.
Output: public/extension/*.zip (served on the site) and dist-ext/ (unpacked folders used by the tests)."""
import json, shutil, zipfile, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'extension'; OUT = ROOT / 'public' / 'extension'; UNPACKED = ROOT / 'ext-unpacked'
TEAL = (18, 100, 92, 255)

def icon(size):
    from PIL import Image, ImageDraw   # only needed to redraw the icons (python tools/build_ext.py --icons); the site build uses the committed icons
    s = 4  # draw big, shrink smooth
    S = size * s; im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    pad = int(S * (0.06 if size <= 32 else 0.08)); r = int(S * 0.22)
    d.rounded_rectangle([pad, pad, S - pad, S - pad], r, fill=TEAL)
    # three rising bars + an arrow: "deal numbers going in"
    bw = (S - 2 * pad) * 0.16; base = S - pad - (S - 2 * pad) * 0.2; x0 = pad + (S - 2 * pad) * 0.2
    for i, h in enumerate([0.22, 0.38, 0.56]):
        x = x0 + i * bw * 1.45
        d.rounded_rectangle([x, base - (S - 2 * pad) * h, x + bw, base], int(bw * 0.25), fill=(255, 255, 255, 255))
    ax = x0 + 3 * bw * 1.45 - bw * 0.2; ay = pad + (S - 2 * pad) * 0.24
    d.polygon([(ax - bw * 1.2, ay), (ax + bw * 0.5, ay), (ax + bw * 0.5, ay + bw * 1.7)], fill=(255, 255, 255, 255))
    return im.resize((size, size), Image.LANCZOS)

SIZES = (16, 32, 48, 128)


def build(redraw=False):
    # Icons are committed. Redraw them only when asked or when one is missing, so the site build (and the scheduled
    # GitHub refresh) needs no extra Python packages.
    want = SIZES
    if redraw or any(not (SRC / 'icons' / ('icon%d.png' % n)).exists() for n in want):
        (SRC / 'icons').mkdir(exist_ok=True)
        for n in want: icon(n).save(SRC / 'icons' / ('icon%d.png' % n))
    base = json.loads((SRC / 'manifest.json').read_text())
    variants = {
        'chrome': base,   # also used for Edge
        'firefox': dict(base, browser_specific_settings={'gecko': {'id': 'deal-analyzer@businessdealanalyzer.com', 'strict_min_version': '140.0',
                                                                   'data_collection_permissions': {'required': ['none']}}}),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    if UNPACKED.exists(): shutil.rmtree(UNPACKED)
    files = ['popup.html', 'popup.css', 'popup.js', 'icons/icon16.png', 'icons/icon32.png', 'icons/icon48.png', 'icons/icon128.png']
    for name, man in variants.items():
        d = UNPACKED / name; (d / 'icons').mkdir(parents=True)
        for f in files: shutil.copy(SRC / f, d / f)
        shutil.copy(ROOT / 'src' / 'import.js', d / 'import.js')   # the website's own listing parser, bundled (no remote code)
        (d / 'manifest.json').write_text(json.dumps(man, indent=2) + '\n')
        zips = {'chrome': ['business-deal-analyzer-chrome.zip', 'business-deal-analyzer-edge.zip'], 'firefox': ['business-deal-analyzer-firefox.zip']}[name]
        for z in zips:
            with zipfile.ZipFile(OUT / z, 'w', zipfile.ZIP_DEFLATED) as zf:
                for f in sorted(p for p in d.rglob('*') if p.is_file()):
                    info = zipfile.ZipInfo(str(f.relative_to(d)), date_time=(2026, 1, 1, 0, 0, 0)); info.compress_type = zipfile.ZIP_DEFLATED
                    zf.writestr(info, f.read_bytes())
    for f in ('screenshot-1.png', 'screenshot-2.png'):
        if (SRC / 'store' / f).exists(): shutil.copy(SRC / 'store' / f, OUT / f)
    return base['version']

if __name__ == '__main__':
    import sys
    print('extension', build(redraw='--icons' in sys.argv))
