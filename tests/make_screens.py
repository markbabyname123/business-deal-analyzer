"""Renders realistic listing-page mockups (our own sample text, not copied from any site) to PNG with headless Chrome.
Used by tests/screenshot_e2e.py. Usage: python3 tests/make_screens.py"""
import json, os
from playwright.sync_api import sync_playwright
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures', 'screens')

CSS = """body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#222;background:#fff}
.hdr{background:#0b3d62;color:#fff;padding:14px 24px;font-weight:700;font-size:20px}
.wrap{padding:22px 28px}h1{font-size:28px;margin:6px 0}.loc{color:#555;margin-bottom:14px}
.price{font-size:34px;font-weight:700;color:#0b3d62;margin:10px 0}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:6px 40px;max-width:900px}
.grid div{display:flex;justify-content:space-between;border-bottom:1px solid #ddd;padding:7px 0;font-size:18px}
.grid b{font-weight:700}.desc{max-width:900px;line-height:1.5;font-size:16px;margin-top:18px;color:#333}
.stack div{border-bottom:1px solid #ddd;padding:10px 0}.stack small{display:block;color:#666;font-size:15px}.stack b{font-size:22px}
.card{border:1px solid #ccc;border-radius:10px;padding:18px;max-width:760px;margin:12px 0}
.dark{background:#15181d;color:#e8e8e8}.dark .hdr{background:#222831}.dark .price{color:#7fd0ff}.dark .grid div{border-color:#444}
"""
def page(body, cls=''): return f'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>{CSS}</style></head><body class="{cls}">{body}</body></html>'

DESC = '<p class="desc">Well established route serving offices, gyms and clinics across the Treasure Coast. The owner works about 15 hours a week and a part time driver handles restocking. Price includes all machines, inventory on hand, the route list and a two week training period. Seller is retiring and will consider reasonable offers. Monthly sales average about $8,000.</p>'

SAMPLES = {}
# 1. BizBuySell-style desktop: two-column financial grid
SAMPLES['bbs_desktop'] = dict(w=1280, h=760, scale=1, html=page(f'''<div class="hdr">Business Marketplace</div><div class="wrap"><h1>Soda and Snack Vending Machines Route</h1><div class="loc">Port St. Lucie, FL</div>
<div class="price">Asking Price: $85,000</div>
<div class="grid"><div><span>Cash Flow (SDE):</span><b>$32,500</b></div><div><span>Gross Revenue:</span><b>$96,000</b></div><div><span>EBITDA:</span><b>Not Disclosed</b></div><div><span>FF&amp;E:</span><b>$40,000</b></div><div><span>Inventory:</span><b>$3,000</b></div><div><span>Rent:</span><b>$1,200 /month</b></div><div><span>Established:</span><b>2015</b></div><div><span>Employees:</span><b>1</b></div></div>{DESC}</div>'''),
  expect=dict(price=85000, revenue=96000, earnings=32500, ffe=40000, inventory=3000, rent=1200, established=2015, employees=1))
# 2. BizBuySell-style phone screenshot (390 css px at 3x), label above value
SAMPLES['bbs_phone'] = dict(w=390, h=1100, scale=3, html=page('''<div class="hdr" style="font-size:17px">Business Marketplace</div><div class="wrap" style="padding:16px"><h1 style="font-size:23px">Profitable Laundromat with Wash-Dry-Fold</h1><div class="loc">Tampa, FL</div>
<div class="stack"><div><small>Asking Price</small><b>$450,000</b></div><div><small>Cash Flow</small><b>$138,500</b></div><div><small>Gross Revenue</small><b>$412,000</b></div><div><small>EBITDA</small><b>$126,000</b></div><div><small>FF&amp;E</small><b>$300,000</b></div><div><small>Inventory</small><b>$5,000</b></div><div><small>Established</small><b>2009</b></div><div><small>Employees</small><b>4</b></div></div></div>'''),
  expect=dict(price=450000, revenue=412000, earnings=138500, ffe=300000, inventory=5000, established=2009, employees=4, ebitda=126000))
# 3. Flippa-style desktop card, monthly figures
SAMPLES['flippa_desktop'] = dict(w=1100, h=560, scale=1, html=page('''<div class="hdr">Online Marketplace</div><div class="wrap"><h1>Content Website | Home Improvement Niche</h1>
<div class="card"><div class="stack"><div><small>Asking price</small><b>USD $24,000</b></div><div><small>Average monthly profit</small><b>USD $1,200</b></div><div><small>Average monthly revenue</small><b>USD $1,650</b></div><div><small>Profit multiple</small><b>1.7x</b></div><div><small>Site age</small><b>3 years</b></div></div></div></div>'''),
  expect=dict(price=24000, revenue=19800, earnings=14400, multiple=1.7))
# 4. Flippa-style phone with K/M style amounts
SAMPLES['flippa_phone'] = dict(w=390, h=760, scale=3, html=page('''<div class="hdr" style="font-size:17px">Online Marketplace</div><div class="wrap" style="padding:16px"><h1 style="font-size:22px">Shopify Store | Pet Supplies</h1>
<div class="stack"><div><small>Asking price</small><b>$450K</b></div><div><small>Net profit (monthly)</small><b>$9,500</b></div><div><small>Revenue (monthly)</small><b>$41,000</b></div><div><small>Profit multiple</small><b>3.9x</b></div></div></div>'''),
  expect=dict(price=450000, revenue=492000, earnings=114000, multiple=3.9))
# 5. Dark mode phone screenshot, "$1.2M" and written-out numbers
SAMPLES['dark_phone'] = dict(w=390, h=900, scale=3, cls='dark', html=page('''<div class="hdr" style="font-size:17px">Business Marketplace</div><div class="wrap" style="padding:16px"><h1 style="font-size:22px">HVAC and Plumbing Service Company</h1><div class="loc" style="color:#aaa">Orlando, FL</div>
<div class="price">Asking Price: $1,200,000</div>
<div class="stack"><div><small style="color:#aaa">Cash Flow</small><b>$410,000</b></div><div><small style="color:#aaa">Gross Revenue</small><b>$2,350,000</b></div><div><small style="color:#aaa">Inventory</small><b>$60,000</b></div><div><small style="color:#aaa">Established</small><b>2004</b></div><div><small style="color:#aaa">Employees</small><b>14</b></div></div></div>''', 'dark'),
  expect=dict(price=1200000, revenue=2350000, earnings=410000, inventory=60000, established=2004, employees=14))
# 6. Long listing with lots of prose, financials in the middle (a full-page style screenshot)
SAMPLES['bbs_long'] = dict(w=1000, h=1050, scale=1, html=page(f'''<div class="hdr">Business Marketplace</div><div class="wrap"><h1>Established Car Wash with Real Estate Option</h1><div class="loc">Jacksonville, FL</div>
{DESC}<div class="price" style="font-size:28px;margin-top:20px">Asking Price: $1,850,000</div>
<div class="grid" style="grid-template-columns:1fr"><div><span>Cash Flow:</span><b>$512,000</b></div><div><span>Gross Revenue:</span><b>$1,420,000</b></div><div><span>EBITDA:</span><b>$468,000</b></div><div><span>FF&amp;E:</span><b>$650,000</b></div><div><span>Inventory:</span><b>$18,000</b></div><div><span>Rent:</span><b>$9,500 per month</b></div><div><span>Established:</span><b>1998</b></div><div><span>Employees:</span><b>12</b></div></div>
<p class="desc">The facility has four self-serve bays and one automatic tunnel. Growth opportunities include a membership program and fleet accounts. Reason for selling: the owner is relocating.</p></div>'''),
  expect=dict(price=1850000, revenue=1420000, earnings=512000, ffe=650000, inventory=18000, rent=9500, established=1998, employees=12, ebitda=468000))

def main():
    os.makedirs(OUT, exist_ok=True); exp = {}
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for name, s in SAMPLES.items():
            ctx = b.new_context(viewport={'width': s['w'], 'height': s['h']}, device_scale_factor=s['scale'])
            pg = ctx.new_page(); pg.set_content(s['html']); pg.wait_for_timeout(150)
            pg.screenshot(path=os.path.join(OUT, name + '.png'), full_page=True); ctx.close()
            exp[name] = s['expect']
        b.close()
    json.dump(exp, open(os.path.join(OUT, 'expected.json'), 'w'), indent=1)
    print('wrote', len(SAMPLES), 'screenshots to', OUT)
main()
