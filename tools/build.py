"""Static site builder. Reads src/, data/, site.config.json and tools/industries.py, writes public/.
baseUrl is a single config value (site.config.json): change it and rebuild to move to a custom domain."""
import json, shutil, subprocess, sys, html, datetime
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
from industries import INDUSTRIES

CFG = json.loads((ROOT / 'site.config.json').read_text())
BASE = CFG['baseUrl'].rstrip('/'); NAME = CFG['siteName']
OUT = ROOT / 'public'
_rel = __import__('pathlib').Path(__file__).with_name('related.html')
RELATED_HOME = _rel.read_text(encoding='utf-8').strip() if _rel.exists() else ''  # homepage-only block

esc = lambda s: html.escape(str(s), quote=True)
BUILD_DATE = (ROOT / 'data' / 'rates.json').exists() and json.loads((ROOT / 'data' / 'rates.json').read_text()).get('date') or datetime.date.today().isoformat()

if OUT.exists(): shutil.rmtree(OUT)
OUT.mkdir()
import hashlib
# Self-hosted open-source OCR (Tesseract.js): runs in the visitor's browser, no third party.
# It lives in a folder named after a hash of its contents, so a phone or the Cloudflare edge can never mix old and new files.
_oh = hashlib.sha256()
for _f in sorted((ROOT / 'src' / 'ocr').rglob('*')):
    if _f.is_file(): _oh.update(str(_f.relative_to(ROOT)).encode()); _oh.update(_f.read_bytes())
OCRDIR = 'ocr-' + _oh.hexdigest()[:10]
shutil.copytree(ROOT / 'src' / 'ocr', OUT / OCRDIR)
shutil.copytree(ROOT / 'src' / 'ocr', OUT / 'ocr')   # old address, kept for any page still open from before
# Scripts and styles get content-hashed names (app.1a2b3c4d5e.js) and are cached forever; the HTML is never cached,
# so every visit picks up the newest code. Plain names are still written (uncached) for anything that links to them directly.
ASSET = {}
for f in ['style.css', 'calc.js', 'import.js', 'shot.js', 'common.js', 'app.js', 'account.js', 'extpage.js', 'demo.js', 'redeem.js']:
    data = (ROOT / 'src' / f).read_text()
    if f == 'shot.js': data = data.replace('/ocr/', '/%s/' % OCRDIR)
    stem, ext = f.rsplit('.', 1)
    ASSET[f] = '%s.%s.%s' % (stem, hashlib.sha256(data.encode()).hexdigest()[:10], ext)
    (OUT / f).write_text(data); (OUT / ASSET[f]).write_text(data)
(OUT / 'data').mkdir()
if (ROOT / 'data' / 'rates.json').exists(): shutil.copy(ROOT / 'data' / 'rates.json', OUT / 'data' / 'rates.json')
if (ROOT / 'src' / 'og.png').exists(): shutil.copy(ROOT / 'src' / 'og.png', OUT / 'og.png')
if (ROOT / 'src' / 'favicon.svg').exists(): shutil.copy(ROOT / 'src' / 'favicon.svg', OUT / 'favicon.svg')

def calc_example(values):
    js = "const c=require('%s/src/calc.js');const a=%s;console.log(JSON.stringify(c.model(a)))" % (ROOT, json.dumps(values))
    return json.loads(subprocess.check_output(['node', '-e', js]))
money = lambda x: ('-' if round(x) < 0 else '') + '${:,.0f}'.format(abs(x))
ratio = lambda x: '{:.2f}'.format(x)

HEADER = '''<a class="skip" href="#main">Skip to content</a><header class="top"><a class="brand" href="/">Deal Analyzer</a><nav aria-label="Main"><a href="/#calculators">Calculators</a><a href="/extension/" class="nav-ext">Extension</a><a href="/pricing/">Pricing</a><a href="/account/" id="nav-account" hidden>My deals</a><button type="button" class="linkbtn" id="nav-login" data-auth="login">Log in</button><button type="button" class="btn small" id="nav-signup" data-auth="signup">Sign up free</button><button type="button" class="linkbtn" id="nav-logout" hidden>Log out</button><button type="button" class="btn small nav-saved" id="nav-saved" hidden aria-haspopup="dialog" aria-controls="saved-drawer">Saved deals <span class="count-badge" id="saved-count">0</span></button></nav></header>
<div class="drawer-backdrop" id="drawer-backdrop" hidden></div>
<aside class="drawer" id="saved-drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-h" hidden><div class="drawer-head"><h2 id="drawer-h">Saved deals</h2><button type="button" class="drawer-close" id="drawer-close" aria-label="Close saved deals">&times;</button></div><p class="muted small" id="drawer-note">Saved deals stay in this browser on this device.</p><div id="drawer-list" class="drawer-list"></div></aside>'''
def footer():
    links = ''.join('<a href="/%s/">%s</a>' % (i['slug'], esc(i['short'])) for i in INDUSTRIES)
    return ('<footer><nav class="foot-links" aria-label="All calculators">%s</nav><p>Educational estimates only. Not financial, legal or tax advice. Listing data is unverified. '
            'Not affiliated with BizBuySell, Flippa or any marketplace. Treasury data: US Department of the Treasury. '
            '<a href="https://chromewebstore.google.com/detail/business-deal-analyzer-li/poecomooaaiijgoipekeiibfbjgfcgkb" target="_blank" rel="noopener">Add to Chrome (Free)</a> · <a href="/extension/">Extension &amp; bookmark button</a> · <a href="/pricing/">Pricing</a> · <a href="/redeem/">Redeem code</a> · <a href="/privacy/">Privacy</a> · <a href="/terms/">Terms</a></p></footer>') % links

GA_TAG = ('<script async src="https://www.googletagmanager.com/gtag/js?id=G-LKMJJCFH9L"></script>'
          "<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-LKMJJCFH9L');</script>")
def head(title, desc, path, extra_ld=None, noindex=False, js=()):
    url = BASE + path
    ld = ''.join('<script type="application/ld+json">%s</script>' % json.dumps(x, separators=(',', ':')).replace('</', '<\\/') for x in (extra_ld or []))
    robots = '<meta name="robots" content="noindex,nofollow">' if noindex else ''
    return ('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        '<title>%s</title><meta name="description" content="%s"><link rel="canonical" href="%s">%s'
        '<meta property="og:type" content="website"><meta property="og:site_name" content="%s"><meta property="og:title" content="%s"><meta property="og:description" content="%s"><meta property="og:url" content="%s"><meta property="og:image" content="%s/og.png">'
        '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="%s"><meta name="twitter:description" content="%s"><meta name="twitter:image" content="%s/og.png">'
        '<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/%s">%s' + GA_TAG + '</head><body>') % (
        esc(title), esc(desc), esc(url), robots, esc(NAME), esc(title), esc(desc), esc(url), BASE, esc(title), esc(desc), BASE, ASSET['style.css'], ld)

def scripts(*names): return ''.join('<script src="/%s" defer></script>' % ASSET.get(n, n) for n in names)

from demo_markup import demo_block, CWS_URL

def calc_block(preset, demo=False):
    p = json.dumps(preset, separators=(',', ':')).replace('</', '<\\/')
    DEMO_HTML = ('<details class="demo-wrap" id="demo-wrap"><summary class="demo-toggle">&#9654; Watch 1-Click Import Demo <span>or try a sample listing</span></summary>' + demo_block('home') + '</details>\n') if demo else ''
    return ('''<script type="application/json" id="preset">%s</script>
<section id="calculator" aria-labelledby="calc-h"><h2 id="calc-h">1. Add your deal: pick the easiest way</h2>
<p class="muted">Choose one. Each fills the same boxes in step 2, and the results update as you go. Your screenshot, text and numbers stay in your browser.</p>
<div class="methods">
<a class="method method-ext" id="ext-option" href="https://chromewebstore.google.com/detail/business-deal-analyzer-li/poecomooaaiijgoipekeiibfbjgfcgkb" target="_blank" rel="noopener"><strong>1-Click Chrome Extension (Fastest)</strong><span>Import listings in 1 click from sites like BizBuySell, Flippa, and more</span></a>
<div class="method-tabs" role="tablist" aria-label="How do you want to add the deal?">
<button type="button" role="tab" class="method" id="tab-shot" aria-controls="panel-shot" aria-selected="true"><strong>Screenshot</strong><span>Drop, paste or take a photo of the listing</span></button>
<button type="button" role="tab" class="method" id="tab-text" aria-controls="panel-text" aria-selected="false" tabindex="-1"><strong>Paste text</strong><span>Copy the listing text and paste it in</span></button>
<button type="button" role="tab" class="method" id="tab-type" aria-controls="panel-type" aria-selected="false" tabindex="-1"><strong>Type numbers</strong><span>Just three boxes. Nothing to upload</span></button>
</div>
</div>
@@DEMO@@<input type="file" id="shot-file" class="vh" accept="image/*" multiple tabindex="-1" aria-hidden="true"><input type="file" id="shot-cam-file" class="vh" accept="image/*" capture="environment" tabindex="-1" aria-hidden="true">
<div id="panel-shot" class="panel" role="tabpanel" aria-labelledby="tab-shot">
<div id="drop" class="drop" tabindex="0" role="button" aria-label="Drop, paste or choose a screenshot of the listing">
<strong class="drop-h">Drop or paste screenshots of the listing</strong>
<span class="drop-sub">Drag images here, or press <kbd>Ctrl</kbd>+<kbd>V</kbd> (<kbd>Cmd</kbd>+<kbd>V</kbd> on a Mac) to paste one. On a phone, tap a button to pick a photo or take one.</span>
<span class="row"><label for="shot-file" class="btn big" id="shot-pick" role="button" tabindex="0">Choose screenshots or photos</label><label for="shot-cam-file" class="btn big ghost" id="shot-cam" role="button" tabindex="0" hidden>Take a photo</label></span>
</div>
<div id="shot-progress" class="shot-progress" hidden><img id="shot-preview" alt="Your screenshot" width="120"><div class="shot-info"><p id="shot-stage" class="shot-stage" role="status">Reading</p><progress id="shot-bar" max="100" value="0"></progress> <span id="shot-pct" class="muted">0%%</span><p class="muted small">Reading happens on your device. Nothing is uploaded.</p></div></div>
<div id="shot-queue" class="shot-queue" hidden><p class="shot-qh"><strong>Your images</strong> <span id="shot-count" class="muted small"></span></p><ul id="shot-list" class="shot-list"></ul><p class="row"><label for="shot-file" class="btn ghost small" id="shot-more" role="button" tabindex="0">Add another screenshot</label><label for="shot-cam-file" class="btn ghost small" id="shot-more-cam" role="button" tabindex="0" hidden>Take another photo</label><button type="button" class="linkbtn" id="shot-clear">Start over</button></p><p id="shot-sources" class="muted small"></p><p class="muted small">Listing spread over several screens? Add up to 10 images. Each box uses the first image that shows that number.</p></div>
<div id="shot-error" class="shot-fail" role="alert" hidden><p><strong id="shot-err-msg">We could not read that image.</strong></p><p class="small">Error code: <span class="code" id="shot-err-code">E0</span>. You can still use <strong>Paste text</strong> or <strong>Type numbers</strong> above, they always work.</p></div><p id="shot-diag" class="diag" hidden></p>
<details class="more"><summary>How do I take a screenshot?</summary><ul><li><strong>iPhone:</strong> press the side button and volume up together.</li><li><strong>Android:</strong> press power and volume down together.</li><li><strong>Windows:</strong> press <kbd>Win</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd>, drag over the listing, then paste here.</li><li><strong>Mac:</strong> press <kbd>Cmd</kbd>+<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>4</kbd>, drag over the listing, then paste here.</li></ul><p class="muted small">Include the asking price and the financial details (cash flow, revenue) in the picture.</p></details>
</div>
<div id="panel-text" class="panel" role="tabpanel" aria-labelledby="tab-text" hidden>
<label>Paste the listing text<textarea id="paste" rows="5" placeholder="Asking Price: $250,000&#10;Gross Revenue: $400,000&#10;Cash Flow (SDE): $100,000"></textarea></label><button type="button" class="btn big" id="parse">Fill in my numbers</button>
<div id="link-help" class="link-help" role="region" aria-labelledby="link-help-h" hidden>
<p class="link-help-h" id="link-help-h"><strong>That is a listing link. To fill in the numbers, paste the listing&#39;s text instead.</strong></p>
<p>We never open or read listing sites for you. You copy what you see on the listing, and it stays in your browser.</p>
<ol class="steps">
<li><strong>Open the listing</strong> in a new tab (use the button below).</li>
<li><strong>Select all the text</strong> on the listing page. Computer: press <kbd>Ctrl</kbd>+<kbd>A</kbd> (Windows) or <kbd>Cmd</kbd>+<kbd>A</kbd> (Mac). Phone: long-press on the page, then tap <strong>Select All</strong>.</li>
<li><strong>Copy it.</strong> Computer: <kbd>Ctrl</kbd>+<kbd>C</kbd> or <kbd>Cmd</kbd>+<kbd>C</kbd>. Phone: tap <strong>Copy</strong>.</li>
<li><strong>Come back here and paste</strong> into the <strong>Paste the listing text</strong> box. The price, revenue and cash flow fill in automatically.</li>
</ol>
<p class="muted">Easier on a phone? Take a screenshot of the listing and use the <strong>Screenshot</strong> choice instead.</p>
<div class="row"><a class="btn" id="prompt-open" href="#" target="_blank" rel="noopener noreferrer" hidden>Open listing</a><a class="btn ghost" href="#bookmark-setup">Or use the bookmark button</a></div>
</div>
<label>Listing link (optional)<input id="url" type="url" placeholder="https://www.example.com/listing" autocomplete="off"></label><button type="button" class="btn ghost" id="open">Open original listing</button>
<details id="bookmark-setup" class="bookmark-setup more"><summary>Advanced: one-tap bookmark button</summary>
<p>Save this button as a bookmark. Then, while you are looking at a listing in your own browser, tap the bookmark. It takes the text shown on that page and opens this analyzer with the text after the <code>#</code> in the address, so it never passes through our server. The fields fill in automatically.</p>
<p class="row"><a class="btn bookmarklet" id="bookmarklet" draggable="true" href="#">Analyze this listing</a><button type="button" class="btn ghost" id="copy-bm">Copy button code</button></p>
<p id="bm-msg" class="muted" role="status">Drag the button to your bookmarks bar, or follow the steps for your device.</p>
<details><summary>Computer (Chrome, Edge, Firefox, Safari)</summary><ol>
<li>Show the bookmarks bar (Chrome: <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd> on Windows, <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd> on Mac).</li>
<li>Drag <strong>Analyze this listing</strong> onto the bookmarks bar. If dragging does not work, right-click the bookmarks bar, choose Add page, name it, and paste the button code as the URL.</li>
<li>Open a listing, then click <strong>Analyze this listing</strong> on the bookmarks bar.</li>
</ol></details>
<details><summary>iPhone or iPad (Safari)</summary><ol>
<li>Tap <strong>Copy button code</strong> above.</li>
<li>Tap the Share button, then <strong>Add Bookmark</strong>, and save it.</li>
<li>Open your bookmarks, tap <strong>Edit</strong>, tap the new bookmark, and replace its web address with the copied code. Tap Done.</li>
<li>Open a listing in Safari, open your bookmarks and tap <strong>Analyze this listing</strong>.</li>
</ol></details>
<details><summary>Android (Chrome)</summary><ol>
<li>Tap <strong>Copy button code</strong> above.</li>
<li>Bookmark this page (menu, then the star icon). Open menu, then <strong>Bookmarks</strong>, tap the three dots next to it, choose <strong>Edit</strong>, and replace the URL with the copied code. Save.</li>
<li>Open a listing, tap the address bar, type <strong>Analyze</strong>, and tap the bookmark in the suggestions. Chrome for Android runs bookmark buttons from the address bar.</li>
<li>If nothing happens, use a screenshot or copy and paste instead. They always work.</li>
</ol></details>
<p class="muted small">Some listing sites block bookmark buttons with their own security settings. If the button does nothing on a site, use a screenshot or copy and paste the listing text instead.</p>
</details>
</div>
<div id="panel-type" class="panel" role="tabpanel" aria-labelledby="tab-type" hidden><p><strong>Type your numbers in the three big boxes in step 2.</strong> You can type 450000, $450,000, 450k or 1.2M. The results update as you type.</p></div>
<p id="status" role="status" class="status muted">Nothing is read from any website. Verify all figures.</p></section>
<p class="view-listing-row" id="view-listing-row" hidden><a class="view-listing" id="view-listing" href="#" target="_blank" rel="noopener noreferrer">View original listing &#8599;</a></p>
<section id="key-numbers" aria-labelledby="key-h"><h2 id="key-h">2. Your three key numbers</h2>
<p id="sample-banner" class="callout sample-banner" role="status" hidden><strong>Sample listing loaded:</strong> edit any number or <button type="button" class="linkbtn" id="sample-clear">clear it to analyze your own deal</button>. This is an illustrative example, not a real listing.</p>
<p id="example-note" class="callout">These start as <strong>example numbers</strong>. Replace them with your deal using one of the three ways above.</p>
<div id="key-fields" class="keygrid"></div>
<div id="live" class="live" aria-live="polite"></div>
<div id="rating-live" class="rating" aria-live="polite"></div>
<p class="rating-disclaimer"><strong>Disclaimer:</strong> For informational and educational purposes only. Not financial, legal, or investment advice. This automated rating is a rough estimate based solely on the numbers entered and does not account for customer concentration, leases, working capital, taxes, or full due diligence. Always verify financials with a qualified CPA, lender, or advisor.</p>
<p class="muted small">Using example loan terms from step 3 (change them there). Educational estimates only.</p>
<div id="found-card" class="found-card" hidden><img id="found-img" alt="Your screenshot, to compare with the numbers" width="140"><div><p><strong>Compare with your listing.</strong> Fix any box that is wrong; the results update as you type.</p>
<div class="extras"><label hidden>EBITDA<input id="x-ebitda" type="text" autocomplete="off"></label><label hidden>Inventory<input id="x-inventory" type="text" autocomplete="off"></label><label hidden>FF&amp;E<input id="x-ffe" type="text" autocomplete="off"></label><label hidden>Rent<input id="x-rent" type="text" autocomplete="off"></label><label hidden>Established<input id="x-established" type="text" autocomplete="off"></label><label hidden>Employees<input id="x-employees" type="text" autocomplete="off"></label></div>
<p class="muted small">Extra details found on the listing are shown for your notes. They are not used in the math.</p></div></div>
<p class="after-live"><button type="button" class="btn big" id="looks-right">Looks right. See the full results</button></p></section>
<section aria-labelledby="as-h"><h2 id="as-h">3. Loan terms and other assumptions</h2><div id="fields" class="grid"></div>
<label for="basis">Earnings basis<select id="basis"><option>SDE / owner benefit</option><option>EBITDA</option><option>Net operating cash flow</option></select></label>
<p class="muted">Enter annual earnings before acquisition debt and taxes. Avoid double-counting expenses already included. All amounts USD. <button type="button" class="linkbtn" id="reset">Reset to example numbers</button></p></section>
<section aria-labelledby="an-h"><h2 id="an-h">4. Deal analysis</h2><div id="rating" class="rating rating-big" aria-live="polite"></div>
<p class="rating-disclaimer"><strong>Disclaimer:</strong> For informational and educational purposes only. Not financial, legal, or investment advice. This automated rating is a rough estimate based solely on the numbers entered and does not account for customer concentration, leases, working capital, taxes, or full due diligence. Always verify financials with a qualified CPA, lender, or advisor.</p>
<details class="more rating-how"><summary>How the Deal Rating works</summary><ul><li><strong>Amazing Deal:</strong> debt coverage (DSCR) of 1.6x or more, cash-on-cash return of 35%% or more, price of 3.0x earnings or less, and positive cash flow after debt.</li><li><strong>Good Deal:</strong> DSCR 1.35x or more, cash-on-cash 20%% or more, and price of 3.75x earnings or less.</li><li><strong>OK Deal:</strong> positive cash flow after debt and DSCR of at least 1.15x, but short of Good.</li><li><strong>Bad Deal:</strong> negative cash flow after debt, DSCR under 1.15x, price over 5x earnings, or cash-on-cash return under 5%%.</li></ul><p class="muted small">Price multiple is price divided by the annual earnings you entered. These cut-offs are simple rules of thumb for a first screen, not lender rules.</p></details>
<div id="results" class="grid" aria-live="polite"></div><p id="risk" class="muted"></p>
<h3>Five-year projection</h3><div class="scroll"><table><thead><tr><th>Year</th><th>Revenue</th><th>Cash after debt</th></tr></thead><tbody id="projection"></tbody></table></div>
<details><summary>Loan amortization by year (bank loan plus seller note)</summary><div class="scroll"><table><thead><tr><th>Year</th><th>Payments</th><th>Interest</th><th>Principal</th><th>Ending balance</th></tr></thead><tbody id="amort"></tbody></table></div></details>
<h3>Due diligence</h3><ul><li>Reconcile three years of tax returns, bank statements and financials.</li><li>Verify add-backs, owner workload, customer concentration and recurring revenue.</li><li>Check lease assignment, licenses, liabilities, inventory and working capital.</li><li>For digital assets, verify traffic, churn, source code rights and platform dependencies.</li></ul>
<div class="actions"><button type="button" class="btn" id="save-quick">Save deal</button><button type="button" class="btn ghost" id="export">Export CSV</button><button type="button" class="btn ghost" id="print">Print / save PDF</button><span id="save-quick-msg" class="saved-flash" role="status"></span></div><p class="print-url" id="print-url" hidden></p></section>
<section aria-labelledby="sv-h"><h2 id="sv-h">5. Save and compare deals</h2>
<div class="savebox"><label for="deal-name">Deal name<input id="deal-name" maxlength="100" placeholder="e.g. Oak Street laundromat" autocomplete="off"></label><button type="button" class="btn" id="save">Save deal</button></div><p id="save-msg" class="muted" role="status"></p>
<p id="guest-hint" class="callout" data-guest-only>Saved on this device only. <button type="button" class="linkbtn" data-auth="signup">Create a free account</button> to keep deals on any device, compare them side by side and opt in to free Treasury rate alerts. No credit card.</p>
<p id="account-link" hidden><a href="/account/">Open My deals to compare saved deals</a></p>
<h3 id="saved-title">Saved deals</h3><div id="saved"></div></section>
<section aria-labelledby="ec-h"><h2 id="ec-h">Free economic context</h2><p id="macro">Loading official Treasury rate context…</p>
<p><a href="https://data.sba.gov/" rel="noopener">SBA open data</a> · <a href="https://www.bls.gov/data/" rel="noopener">BLS wage data</a> · <a href="https://data.census.gov/" rel="noopener">Census industry data</a></p>
<p class="muted">Economic context is not a private-business valuation benchmark or a lender quote.</p></section>
<aside id="ad-slot" hidden aria-label="Advertisement"></aside>''' % p).replace('@@DEMO@@', DEMO_HTML if demo else '')

def page(path, title, desc, body, ld=None, js=('calc.js', 'import.js', 'common.js'), noindex=False):
    d = OUT / path.strip('/'); d.mkdir(parents=True, exist_ok=True)
    out = head(title, desc, path, ld, noindex) + HEADER + '<main id="main">' + body + '</main>' + (RELATED_HOME if path == '/' else '') + footer() + scripts(*js) + '</body></html>'
    (d / 'index.html' if path != '/' else OUT / 'index.html').write_text(out)

def faq_ld(faq): return {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in faq]}
def app_ld(name, desc, path): return {'@context': 'https://schema.org', '@type': 'WebApplication', 'name': name, 'description': desc, 'url': BASE + path, 'applicationCategory': 'FinanceApplication', 'operatingSystem': 'Any (web browser)', 'browserRequirements': 'Requires JavaScript', 'isAccessibleForFree': True, 'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'USD'}, 'publisher': {'@type': 'Organization', 'name': NAME, 'url': BASE + '/'}}
def crumbs(items): return {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': BASE + p} for i, (n, p) in enumerate(items)]}

by = {i['slug']: i for i in INDUSTRIES}
CALCS_GRID = '<div class="cards" id="calculators">' + ''.join('<a class="card" href="/%s/"><strong>%s</strong><span>%s</span></a>' % (i['slug'], esc(i['short']), esc(i['intro'][:110].rstrip(' ,.') + '…')) for i in INDUSTRIES) + '</div>'

# ---------- Home ----------
HOME_FAQ = [('Is the Business Acquisition Deal Analyzer free?', 'Yes. Every calculator is free to use with no registration. A free account, with no credit card, adds saved deals in the cloud, side-by-side comparison and optional Treasury rate alerts.'),
 ('Does it use real listing data?', 'No. You enter the numbers, or paste listing text you are permitted to use. The tool does not scrape BizBuySell, Flippa or any marketplace.'),
 ('What does the analyzer calculate?', 'Monthly debt payment, annual cash after debt, cash-on-cash return, debt service coverage, payback, a five-year projection, a downside stress case, a target-return offer ceiling and a yearly loan amortization schedule.'),
 ('Where does the interest rate context come from?', 'The 10-year yield shown on the page comes from the US Department of the Treasury daily par yield curve. It is context only, not a lender quote.')]
home_body = '''<section class="hero"><h1>Know the numbers before you buy a business.</h1>
<p class="lede">Free deal calculators for laundromats, car washes, restaurants, SaaS, websites, e-commerce, franchises, HVAC, plumbing and accounting firms. Model seller financing and bank loans, debt coverage and downside risk in seconds.</p>
<div class="cta" data-guest-only><button type="button" class="btn big" data-auth="signup">Create your free account</button><a class="btn big ghost" href="#calculator">Try the calculator, no sign-up</a></div>
<div class="cta" data-user-only hidden><a class="btn big" href="/account/">Open My deals</a><a class="btn big ghost" href="#calculator">Analyze a new deal</a></div>
<p class="muted">Free forever for the analyzer. No credit card. No marketplace scraping. Your numbers stay in your browser until you choose to save a deal.</p>
<ul class="feat"><li><strong>Save and name deals</strong><span>Keep every deal you analyze and come back to it from any device.</span></li><li><strong>Compare side by side</strong><span>Line up two to four saved deals on cash flow, coverage and payback.</span></li><li><strong>Free rate alerts</strong><span>Opt in to Treasury 10-year yield change alerts when you create an account.</span></li></ul></section>
''' + calc_block({'industry': ''}, True) + '''
<section aria-labelledby="all-h"><h2 id="all-h">Free acquisition calculators by industry</h2><p>Each calculator uses the same transparent math with example numbers, valuation notes and a checklist for that kind of business.</p>''' + CALCS_GRID + '''</section>
<section class="pro" aria-labelledby="pro-h"><h2 id="pro-h">Simple pricing — Free calculator, Lifetime Pro available</h2><p>The acquisition calculators, Chrome extension, and basic side-by-side compare stay 100% free. Upgrade for executive underwriting reports, weighted multi-deal scoring, and broker-branded PDF &amp; CSV exports.</p><div class="pricing-grid">
<div class="price-card">
  <h3>Free</h3>
  <div class="price-amount">$0 <span>forever</span></div>
  <p class="muted small">Core acquisition calculator &amp; Chrome extension.</p>
  <ul>
    <li>All 12 industry acquisition calculators</li>
    <li>Free Chrome, Edge &amp; Firefox listing import extension</li>
    <li>Up to 50 cloud-saved deals (free account)</li>
    <li>Side-by-side deal comparison (up to 4 deals)</li>
    <li>Standard CSV export &amp; Treasury rate alerts</li>
  </ul>
  <a class="btn ghost" href="/#calculator">Use Free Calculator</a>
</div>
<div class="price-card featured">
  <span class="price-badge">Lifetime Deal</span>
  <h3>Pro Lifetime</h3>
  <div class="price-amount">$49 <span>one-time</span></div>
  <p class="muted small">Pay once, unlock every Pro report and export forever.</p>
  <ul>
    <li>Everything in Free, forever</li>
    <li>Advanced Executive Underwriting Reports (DSCR cushion, SBA 1.25x check, -10%/-20%/-30% stress scenarios &amp; risk flags)</li>
    <li>Enhanced multi-deal comparison with Weighted Deal Scorecard (0–100)</li>
    <li>Broker-branded PDF &amp; CSV exports (your firm logo, name &amp; contact footer)</li>
  </ul>
  <a class="btn" href="/api/checkout?plan=lifetime">Get Lifetime Pro — $49</a>
</div>
<div class="price-card">
  <h3>Pro Monthly</h3>
  <div class="price-amount">$19 <span>/ month</span></div>
  <p class="muted small">Flexible monthly subscription, cancel anytime.</p>
  <ul>
    <li>Everything in Free</li>
    <li>Advanced Executive Underwriting Reports &amp; risk flags</li>
    <li>Weighted Multi-Deal Comparison Scorecard</li>
    <li>Broker-branded PDF &amp; CSV exports</li>
  </ul>
  <a class="btn ghost" href="/api/checkout?plan=monthly">Subscribe — $19/mo</a>
</div>
</div>
<p class="muted small">Have an AppSumo or partner lifetime code? <a href="/redeem/">Redeem your code here (no credit card required) &rarr;</a></p></section>
<section aria-labelledby="faq-h"><h2 id="faq-h">Frequently asked questions</h2>''' + ''.join('<h3>%s</h3><p>%s</p>' % (esc(q), esc(a)) for q, a in HOME_FAQ) + '</section>'
page('/', 'Business Acquisition Deal Analyzer | Free ROI, DSCR and Seller Financing Calculator',
     'Free business acquisition calculator. Model price, bank and seller financing, cash flow after debt, DSCR and payback, then save and compare deals with a free account.',
     home_body, [app_ld('Business Acquisition Deal Analyzer', 'Free business acquisition deal calculator with saved deals and comparison.', '/'), faq_ld(HOME_FAQ)], ('calc.js', 'import.js', 'shot.js', 'common.js', 'app.js', 'demo.js'))

# ---------- Industry pages ----------
for i in INDUSTRIES:
    m = calc_example(i['values']); v = i['values']; path = '/%s/' % i['slug']
    down_amt = v['price'] * v['down'] / 100
    ex = '''<table><tbody>
<tr><th scope="row">Purchase price</th><td>%s</td></tr><tr><th scope="row">Down payment (%s%%)</th><td>%s</td></tr>
<tr><th scope="row">Bank loan (%s%% for %s years)</th><td>%s</td></tr><tr><th scope="row">Seller note (%s%% for %s years)</th><td>%s</td></tr>
<tr><th scope="row">Monthly debt payment</th><td>%s</td></tr><tr><th scope="row">Annual earnings after owner salary and capex</th><td>%s</td></tr>
<tr><th scope="row">Annual cash after debt</th><td>%s</td></tr><tr><th scope="row">Debt coverage (DSCR)</th><td>%sx</td></tr>
<tr><th scope="row">Total cash invested</th><td>%s</td></tr><tr><th scope="row">Cash-on-cash return</th><td>%s%%</td></tr>
<tr><th scope="row">Stress case (revenue down %s%%)</th><td>%s a year</td></tr></tbody></table>''' % (
        money(v['price']), v['down'], money(down_amt), v['rate'], v['term'], money(m['bank']), v['sellerRate'], v['sellerTerm'], money(v['seller']),
        money(m['monthly']), money(m['adjEarnings']), money(m['cash']), ratio(m['dscr']), money(m['equity']), ratio(m['cashOnCash']), v['stress'], money(m['downside']))
    verdict = ('The stress case turns cash flow negative, which means this structure would leave no cushion if sales fell by that much.' if m['downside'] < 0 else 'Cash flow stays positive in the stress case, though always check the assumptions against your own verified numbers.')
    refs = ''.join('<li><a href="%s" rel="noopener">%s</a></li>' % (esc(u), esc(t)) for t, u in i['refs'])
    rel = ''.join('<a class="card" href="/%s/"><strong>%s</strong><span>%s</span></a>' % (r, esc(by[r]['short']), esc(by[r]['intro'][:90].rstrip(' ,.') + '…')) for r in i['related'])
    body = '''<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <span>%(short)s</span></nav>
<h1>%(h1)s</h1><p class="lede">%(intro)s</p>
<p class="callout">Free, no sign-up needed. <span data-guest-only><button type="button" class="linkbtn" data-auth="signup">Create a free account</button> to save, name and compare deals.</span><span data-user-only hidden><a href="/account/">Open My deals</a> to compare saved deals.</span> The numbers below are an illustrative example, not market data. Replace every field with your own verified figures.</p>
%(calc)s
<section aria-labelledby="hv-h"><h2 id="hv-h">How to value a %(lname)s</h2>%(how)s</section>
<section aria-labelledby="dr-h"><h2 id="dr-h">What affects the value of a %(lname)s</h2><ul>%(drivers)s</ul></section>
<section aria-labelledby="we-h"><h2 id="we-h">Worked example</h2><p>These are <strong>illustrative example inputs, not market data or typical results</strong>. They are the numbers pre-loaded in the calculator above, so you can edit any of them and watch the results change.</p>%(ex)s<p>%(verdict)s</p>
<p><a class="btn small" href="#calculator">Edit these numbers in the calculator</a></p></section>
<section aria-labelledby="dd-h"><h2 id="dd-h">%(name)s due diligence checklist</h2><ul>%(checks)s</ul></section>
<section aria-labelledby="fq-h"><h2 id="fq-h">%(name)s acquisition FAQ</h2>%(faq)s</section>
<section aria-labelledby="rf-h"><h2 id="rf-h">Free public sources</h2><ul>%(refs)s</ul><p class="muted">These links are provided for general information. Rules and terms change, so confirm current details with the source and a qualified professional.</p></section>
<section aria-labelledby="rl-h"><h2 id="rl-h">Related calculators</h2><div class="cards">%(rel)s</div><p><a href="/">See all business acquisition calculators</a></p></section>''' % dict(
        short=esc(i['short']), h1=esc(i['h1']), intro=esc(i['intro']), calc=calc_block({'industry': i['slug'], 'values': i['values']}),
        lname=esc(i['name'].lower() if i['name'] not in ('SaaS', 'E-commerce', 'HVAC', 'SBA loan') else i['name']) + ' business' if i['slug'] not in ('seller-financing', 'sba-loan', 'accounting') else esc({'seller-financing': 'deal with seller financing', 'sba-loan': 'deal financed by an SBA-style loan', 'accounting': 'accounting practice'}[i['slug']]),
        how=''.join('<p>%s</p>' % x for x in i['value_how']), drivers=''.join('<li>%s</li>' % esc(x) for x in i['drivers']), ex=ex, verdict=verdict,
        name=esc(i['name']), checks=''.join('<li>%s</li>' % x for x in i['checks']), faq=''.join('<h3>%s</h3><p>%s</p>' % (esc(q), esc(a)) for q, a in i['faq']), refs=refs, rel=rel)
    ld = [app_ld(i['h1'], i['desc'], path), crumbs([('Home', '/'), (i['short'], path)]), faq_ld(i['faq'])]
    page(path, i['title'], i['desc'], body, ld, ('calc.js', 'import.js', 'shot.js', 'common.js', 'app.js'))

# ---------- Account, privacy, terms, 404 ----------
acct = '''<h1>My deals</h1>
<section id="acct-guest" hidden><p class="lede">Log in or create a free account to save and name deals, revisit them from any device, compare them side by side and opt in to Treasury rate alerts. No credit card.</p><div class="cta"><button type="button" class="btn big" data-auth="signup">Create free account</button><button type="button" class="btn big ghost" data-auth="login">Log in</button></div></section>
<div id="acct-app"><div id="acct-main" hidden>
<p class="muted">Signed in as <strong id="acct-email"></strong> <span id="acct-plan-badge" class="plan-badge free">Free</span> · <a href="/#calculator">Analyze a new deal</a> · <a href="/pricing/">Plans</a> · <a href="/redeem/">Redeem code</a></p>
<section id="acct-upgrade-banner" class="callout no-print" hidden><strong>Upgrade to Pro Lifetime ($49 one-time)</strong> for Executive Underwriting PDF Reports, Weighted Multi-Deal Scorecards, and Broker-Branded Exports. <a class="btn small" href="/api/checkout?plan=lifetime">Get Lifetime Pro — $49</a> <a class="btn small ghost" href="/redeem/">Redeem code</a></section>
<section id="import-box" class="callout" hidden>You have <strong id="import-n">0</strong> deal(s) saved only on this device. <button type="button" class="btn small" id="import-go">Move them to my account</button></section>
<section aria-labelledby="sd-h"><h2 id="sd-h">Saved deals <span id="deal-count" class="muted small"></span></h2><div id="deal-list"></div><button type="button" class="btn ghost small" id="csv-all">Export all deals (CSV)</button></section>
<section aria-labelledby="cp-h"><h2 id="cp-h">Compare deals</h2><div id="compare"></div></section>
<section aria-labelledby="ra-h"><h2 id="ra-h">Free Treasury rate alerts</h2><p>Get an email when the 10-year Treasury yield moves by at least the amount you choose. Free, and you can switch it off any time. <strong>Status:</strong> your preference is saved now; the alert emails themselves are being switched on, and nothing is sent until then.</p>
<label class="inline"><input type="checkbox" id="al-on"> Email me when the 10-year yield changes</label>
<label>Minimum move<select id="al-bps"><option value="5">5 basis points</option><option value="10">10 basis points</option><option value="25">25 basis points</option><option value="50">50 basis points</option></select></label>
<button type="button" class="btn" id="al-save">Save alert preference</button> <span id="al-msg" class="muted" role="status"></span></section>
<section aria-labelledby="st-h"><h2 id="st-h">Settings</h2><label>Name<input id="acct-name" maxlength="80" autocomplete="name"></label><button type="button" class="btn small" id="name-save">Save name</button> <span id="name-msg" class="muted" role="status"></span>
<h3>Change password</h3><label>Current password<input id="pw-cur" type="password" autocomplete="current-password"></label><label>New password (8+ characters)<input id="pw-new" type="password" autocomplete="new-password" minlength="8"></label><button type="button" class="btn small" id="pw-save">Change password</button> <span id="pw-msg" class="muted" role="status"></span>
<h3>Delete account</h3><p class="muted">Removes your account, saved deals and alert settings permanently.</p><button type="button" class="btn small danger" id="del-acct">Delete my account</button> <span id="del-msg" class="muted" role="status"></span></section>
<section aria-labelledby="br-h" class="no-print"><h2 id="br-h">Broker-branded exports (Pro)</h2>
<div id="branding-lock" class="callout"><p>Add your brokerage or buyer logo, firm name, and contact footer to every printable PDF report and CSV export. <a href="/api/checkout?plan=lifetime">Get Lifetime Pro — $49</a> or <a href="/redeem/">redeem a code</a>.</p></div>
<div id="branding-pro-fields" hidden>
  <label>Firm or brokerage name<input id="br-firm" maxlength="120" placeholder="e.g. Summit Business Advisors"></label>
  <label>Contact footer line<input id="br-contact" maxlength="200" placeholder="e.g. deals@summitadvisors.com · (555) 123-4567"></label>
  <label>Firm logo (PNG/JPG/WebP/SVG, under 110 KB)<input id="br-logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml"></label>
  <div class="row"><img id="br-preview" class="brand-logo" alt="Firm logo preview" hidden><button type="button" class="btn small ghost" id="br-clear-logo">Remove logo</button></div>
  <button type="button" class="btn small" id="br-save">Save broker branding</button> <span id="br-msg" class="muted" role="status"></span>
</div></section>
<dialog id="pro-report-dialog" class="report-dialog"><div id="pro-report-body"></div></dialog>
</div></div>'''
page('/account/', 'My deals | ' + NAME, 'Your saved business acquisition deals, comparison and free alert settings.', acct, None, ('calc.js', 'common.js', 'account.js'), noindex=True)

# ---------- Pricing & Redeem ----------
PRICING_FAQ = [
  ('Does the free calculator or Chrome extension ever expire?', 'No. All 12 industry calculators, the Chrome extension, and basic saved-deal comparison stay free forever.'),
  ('What is the difference between Pro Lifetime ($49) and Pro Monthly ($19/mo)?', 'Both unlock the exact same Pro features: Advanced Executive Underwriting Reports, Weighted Multi-Deal Scorecards, and Broker-Branded PDF & CSV exports. Pro Lifetime is a single $49 one-time payment with no recurring billing.'),
  ('How do I redeem an AppSumo code?', 'Open the Redeem page, enter your name, email, password, and redemption code (no credit card required), and Lifetime Pro unlocks immediately.')
]
pricing_body = '''<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <span>Pricing</span></nav>
<h1>Pricing — Free Calculator &amp; Pro Lifetime Deal</h1>
<p class="lede">Keep the acquisition calculators and Chrome extension free forever. Upgrade to Pro for executive underwriting reports, weighted deal comparisons, and broker-branded PDF &amp; CSV exports.</p>
''' + "<div class=\"pricing-grid\">\n<div class=\"price-card\">\n  <h3>Free</h3>\n  <div class=\"price-amount\">$0 <span>forever</span></div>\n  <p class=\"muted small\">Core acquisition calculator &amp; Chrome extension.</p>\n  <ul>\n    <li>All 12 industry acquisition calculators</li>\n    <li>Free Chrome, Edge &amp; Firefox listing import extension</li>\n    <li>Up to 50 cloud-saved deals (free account)</li>\n    <li>Side-by-side deal comparison (up to 4 deals)</li>\n    <li>Standard CSV export &amp; Treasury rate alerts</li>\n  </ul>\n  <a class=\"btn ghost\" href=\"/#calculator\">Use Free Calculator</a>\n</div>\n<div class=\"price-card featured\">\n  <span class=\"price-badge\">Lifetime Deal</span>\n  <h3>Pro Lifetime</h3>\n  <div class=\"price-amount\">$49 <span>one-time</span></div>\n  <p class=\"muted small\">Pay once, unlock every Pro report and export forever.</p>\n  <ul>\n    <li>Everything in Free, forever</li>\n    <li>Advanced Executive Underwriting Reports (DSCR cushion, SBA 1.25x check, -10%/-20%/-30% stress scenarios &amp; risk flags)</li>\n    <li>Enhanced multi-deal comparison with Weighted Deal Scorecard (0–100)</li>\n    <li>Broker-branded PDF &amp; CSV exports (your firm logo, name &amp; contact footer)</li>\n  </ul>\n  <a class=\"btn\" href=\"/api/checkout?plan=lifetime\">Get Lifetime Pro — $49</a>\n</div>\n<div class=\"price-card\">\n  <h3>Pro Monthly</h3>\n  <div class=\"price-amount\">$19 <span>/ month</span></div>\n  <p class=\"muted small\">Flexible monthly subscription, cancel anytime.</p>\n  <ul>\n    <li>Everything in Free</li>\n    <li>Advanced Executive Underwriting Reports &amp; risk flags</li>\n    <li>Weighted Multi-Deal Comparison Scorecard</li>\n    <li>Broker-branded PDF &amp; CSV exports</li>\n  </ul>\n  <a class=\"btn ghost\" href=\"/api/checkout?plan=monthly\">Subscribe — $19/mo</a>\n</div>\n</div>\n<p class=\"muted small\">Have an AppSumo or partner lifetime code? <a href=\"/redeem/\">Redeem your code here (no credit card required) &rarr;</a></p>" + '''
<section aria-labelledby="pfaq-h"><h2 id="pfaq-h">Pricing FAQ</h2>''' + ''.join('<h3>%s</h3><p>%s</p>' % (esc(q), esc(a)) for q, a in PRICING_FAQ) + '</section>'
page('/pricing/', 'Pricing — Pro Lifetime ($49) & Monthly ($19/mo) | ' + NAME,
     'Business Deal Analyzer pricing: Free calculators and Chrome extension, Pro Lifetime for $49 one-time, or Pro Monthly for $19/month.',
     pricing_body, [crumbs([('Home', '/'), ('Pricing', '/pricing/')]), faq_ld(PRICING_FAQ)], ('calc.js', 'common.js'))

redeem_body = '''<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <span>Redeem Code</span></nav>
<h1>Business Deal Analyzer — Redeem Lifetime Pro Code</h1>
<p class="lede">Enter your AppSumo or partner redemption code below to unlock <strong>Pro Lifetime</strong> immediately. No credit card or phone number required.</p>
<div class="redeem-box">
  <div id="rd-tabs" class="redeem-tabs" role="group" aria-label="Account mode">
    <button type="button" class="btn small ghost" id="rd-tab-signup" aria-pressed="true">Create account &amp; redeem</button>
    <button type="button" class="btn small ghost" id="rd-tab-login" aria-pressed="false">Sign in &amp; redeem</button>
  </div>
  <p id="rd-signed-in" class="muted" hidden>Signed in as <strong id="rd-user-email"></strong>. Enter your code to upgrade this account to Pro Lifetime.</p>
  <form id="redeem-form" novalidate>
    <div id="rd-auth-fields">
      <label id="rd-name-wrap">Full name<input id="rd-name" autocomplete="name" maxlength="80" placeholder="Your name"></label>
      <label>Email address<input id="rd-email" type="email" autocomplete="email" required maxlength="200" placeholder="you@company.com"></label>
      <label>Password<input id="rd-pw" type="password" autocomplete="new-password" required minlength="8" maxlength="200" placeholder="At least 8 characters"></label>
      <p id="rd-pw-hint" class="muted small">Minimum 8 characters. No credit card required.</p>
    </div>
    <label>Redemption code<input id="rd-code" autocomplete="off" autocapitalize="characters" spellcheck="false" required maxlength="64" placeholder="e.g. BDANHCB36STMGWF"></label>
    <p id="rd-err" class="err" role="alert"></p>
    <button type="submit" class="btn big" id="rd-submit">Create account &amp; unlock Lifetime Pro</button>
  </form>
  <div id="rd-ok" hidden>
    <h2>Pro Lifetime unlocked</h2>
    <p>Your account now has full lifetime access to Advanced Executive Underwriting Reports, Weighted Multi-Deal Scorecards, and Broker-Branded PDF &amp; CSV exports.</p>
    <p><a class="btn big" href="/account/">Open My Deals &amp; Pro Reports</a></p>
  </div>
</div>'''
page('/redeem/', 'Redeem Lifetime Code | ' + NAME,
     'Redeem your AppSumo or partner code to unlock Business Deal Analyzer Pro Lifetime with no credit card required.',
     redeem_body, None, ('calc.js', 'common.js', 'redeem.js'), noindex=True)


# ---------- browser extension + bookmark button ----------
EXT_BODY = """<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <span>Browser extension</span></nav>
<h1>Get the free browser extension</h1>
<p class="lead">Looking at a business for sale? Click the Deal Analyzer button in your browser toolbar. It reads the listing you are looking at, shows you the asking price, revenue, cash flow and more to check, then opens the analyzer with everything filled in.</p>
<p><img class="shot-wide" src="/extension/screenshot-1.png" width="1280" height="800" alt="The extension popup showing the asking price, revenue and cash flow it found on a listing, with an Open in Deal Analyzer button" loading="lazy"></p>
<div class="ext-dl"><a class="btn big" href="https://chromewebstore.google.com/detail/business-deal-analyzer-li/poecomooaaiijgoipekeiibfbjgfcgkb" target="_blank" rel="noopener" id="dl-chrome">Add to Chrome (Free)</a></div>
<p class="muted small">Free. No account. Version %(ver)s. Works on any listing page you open yourself: it reads only that page, only when you click.</p>
<!--DEMO-->
<section aria-labelledby="inst-h"><h2 id="inst-h">Install it (about a minute)</h2>
<p>The extension is live on the Chrome Web Store. Install it straight from the store, with no downloads or manual setup:</p>
<ol>
<li>Click <a href="https://chromewebstore.google.com/detail/business-deal-analyzer-li/poecomooaaiijgoipekeiibfbjgfcgkb" target="_blank" rel="noopener"><strong>Add to Chrome (Free)</strong></a> to open the Chrome Web Store listing.</li>
<li>Click <strong>Add to Chrome</strong>, then <strong>Add extension</strong>.</li>
<li>Click the puzzle-piece icon in the toolbar and pin <strong>Business Deal Analyzer</strong> so the button is always visible.</li>
</ol>
<p class="muted small">Works in Google Chrome and other Chromium browsers such as Microsoft Edge and Brave, on Windows, Mac and Chromebook. On Safari, or if you would rather not install anything, use the bookmark button below.</p>
<h3>Using it</h3><ol><li>Open a business-for-sale listing in your browser, on any site.</li><li>Click the <strong>Deal Analyzer</strong> button in the toolbar.</li><li>Check the numbers it found and fix any that are wrong.</li><li>Click <strong>Open in Deal Analyzer</strong>. Your results appear straight away.</li></ol>
</section>
<section aria-labelledby="bm-h" id="bookmarklet-steps"><h2 id="bm-h">No extension? Use the bookmark button</h2>
<p>Works in Safari on Mac, iPhone and iPad, and in any other browser, with nothing to install. Save it as a bookmark, then tap it while you are looking at a listing. It reads that page's text only when you tap it and opens the analyzer with the numbers filled in.</p>
<p class="row"><a class="btn bookmarklet" id="bm2" draggable="true" href="#">Import to Deal Analyzer</a><button type="button" class="btn ghost" id="bm2-copy">Copy bookmark code</button></p>
<p id="bm2-msg" class="muted" role="status">Drag the button to your bookmarks bar, or follow the steps for your device.</p>
<details class="more" open><summary><strong>iPhone or iPad</strong> (Safari)</summary><ol>
<li>Tap <strong>Copy bookmark code</strong> above.</li>
<li>Tap the Share button (the square with an arrow), then <strong>Add Bookmark</strong>. Name it <strong>Import to Deal Analyzer</strong> and tap Save.</li>
<li>Tap the Bookmarks button (the open book), then <strong>Edit</strong>. Tap the bookmark you just saved.</li>
<li>Tap the web address under the name, clear it, and paste the copied code. Tap Done.</li>
<li>Open a listing in Safari. Tap the Bookmarks button and tap <strong>Import to Deal Analyzer</strong>.</li>
</ol></details>
<details class="more"><summary><strong>Mac</strong> (Safari, Chrome, Edge, Firefox)</summary><ol>
<li>Show the bookmarks bar: Safari, View &gt; Show Favorites Bar (<kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd>); Chrome or Edge, <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd>.</li>
<li>Drag <strong>Import to Deal Analyzer</strong> onto the bar.</li>
<li>Open a listing and click it on the bar.</li>
</ol></details>
<details class="more"><summary><strong>Windows</strong> (Chrome, Edge, Firefox)</summary><ol>
<li>Show the bookmarks bar with <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd>.</li>
<li>Drag <strong>Import to Deal Analyzer</strong> onto the bar. If dragging does not work, right-click the bar, choose Add page, and paste the copied code as the URL.</li>
<li>Open a listing and click it on the bar.</li>
</ol></details>
<details class="more"><summary><strong>Android</strong> (Chrome)</summary><ol>
<li>Tap <strong>Copy bookmark code</strong>, then bookmark this page (menu, then the star).</li>
<li>Menu, <strong>Bookmarks</strong>, the three dots next to the new bookmark, <strong>Edit</strong>: rename it <strong>Import to Deal Analyzer</strong> and paste the code as the URL.</li>
<li>On a listing, tap the address bar, type <strong>Import</strong> and tap the bookmark in the suggestions.</li>
</ol></details>
<p class="muted small">A few sites block bookmark buttons with their own security settings. If nothing happens, use the extension, a screenshot, or copy and paste the listing text on the <a href="/#calculator">analyzer</a>.</p>
</section>
<section aria-labelledby="priv-h"><h2 id="priv-h">Privacy, in short</h2>
<ul><li>It reads a page only when you click the button, and only the page you are looking at. It never runs in the background and never visits other pages.</li>
<li>It does not collect, store or send your data anywhere. The numbers travel to our analyzer in the part of the address after <code>#</code>, which browsers never send to any server.</li>
<li>No analytics, no ads, no tracking, no account. Permissions: <strong>activeTab</strong> and <strong>scripting</strong> only, so it cannot see any site until you click it.</li>
<li>We do not scrape or crawl BizBuySell, Flippa or any other site. You open the listing; the extension reads what is on your screen.</li></ul>
<p><a href="/extension/privacy/">Full extension privacy policy</a></p></section>"""
page('/extension/', 'Free browser extension: import business listings | ' + NAME, 'Free Chrome, Edge and Firefox extension and Safari bookmark button: one click on a business-for-sale listing fills the Business Deal Analyzer. No account, no tracking.',
     (EXT_BODY % {'ver': json.loads((ROOT / 'extension' / 'manifest.json').read_text())['version']}).replace('<!--DEMO-->', '<section aria-labelledby="demo-h" id="try-demo"><h2 id="demo-h">See it work in 2 seconds</h2><p>Press play and follow the whole journey, click by click: open the site, add the extension, pin it, import a listing and see the scorecard.</p>' + demo_block('ext') + '</section>'), None, ('calc.js', 'import.js', 'common.js', 'extpage.js', 'demo.js'))
page('/extension/privacy/', 'Extension privacy policy | ' + NAME, 'Privacy policy for the Business Deal Analyzer browser extension and bookmark button: reads the page you click on, sends nothing, stores nothing.', """<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/extension/">Browser extension</a> › <span>Privacy</span></nav>
<h1>Browser extension privacy policy</h1><p>Last updated December 8, 2026. Applies to the Business Deal Analyzer: Listing Import extension for Chrome, Edge and Firefox, and to the Import to Deal Analyzer bookmark button.</p>
<h2>What it reads</h2><p>Only when you click the toolbar button (or tap the bookmark), it reads the visible text, main heading and address of the tab you are looking at. It uses the browser's <strong>activeTab</strong> permission, which allows this one read on that one tab after your click. It has no access to any site at any other time, does not run in the background, and never opens, crawls or reads other pages.</p>
<h2>What it does with it</h2><p>The text is processed inside your browser to find figures such as asking price, revenue, cash flow, EBITDA, inventory, FF&amp;E, year established, employees, location and title. You can review and edit them. When you click <strong>Open in Deal Analyzer</strong>, those figures (not the page text) and the listing address are placed after the <code>#</code> in a businessdealanalyzer.com address. Browsers do not send that part of an address to any server, including ours. The bookmark button works the same way, passing the page text after the <code>#</code>.</p>
<h2>What it does not do</h2><ul><li>No data is collected, stored, sold or shared. The extension has no storage, no account and makes no network requests.</li><li>No analytics, advertising, tracking or remote code. All code ships inside the extension and can be read in the download.</li><li>No scraping or crawling of any website.</li></ul>
<h2>On businessdealanalyzer.com</h2><p>Once the analyzer opens, the <a href="/privacy/">site privacy policy</a> applies. The figures stay in your browser unless you choose to save a deal to a free account.</p>
<h2>Contact</h2><p>Questions: <a href="mailto:daniel@drvstaffing.com">daniel@drvstaffing.com</a>.</p><p><a href="/extension/">Back to the extension page</a></p>""")

page('/privacy/', 'Privacy | ' + NAME, 'How the Business Deal Analyzer handles your data: calculator inputs, optional free accounts, saved deals, alert preferences and cookies.', '''<h1>Privacy</h1>
<p>Last updated December 8, 2026.</p>
<h2>Using the calculators</h2><p>The calculators run in your browser. Numbers you type are not sent to us unless you choose to save a deal to your account. Deals saved without an account stay in your browser's local storage on that device until you delete them.</p>
<h2>If you create a free account</h2><p>We store your email address, an optional name, a salted password hash (we never store your password), the deals you save (names, numbers, optional listing URL and notes) and your alert preferences. We use a single session cookie, strictly necessary to keep you logged in. We do not sell your data and do not use it for advertising. You can delete your account and all of its data at any time from the My deals page.</p>
<h2>Rate alerts</h2><p>If you opt in to Treasury rate alerts, your email address and the minimum move you choose are used only for that alert. You can switch it off in My deals.</p>
<h2>Analytics and advertising</h2><p>This version runs no advertising scripts and no third-party analytics. Hosting provider Cloudflare may collect routine access logs. This policy will be updated before advertising or analytics is enabled.</p>
<h2>Contact</h2><p>Questions or requests: <a href="mailto:daniel@drvstaffing.com">daniel@drvstaffing.com</a>.</p><p><a href="/">Return to the analyzer</a></p>''')
page('/terms/', 'Terms | ' + NAME, 'Terms of use for the free Business Deal Analyzer: educational estimates only, not financial, legal or tax advice, and no marketplace affiliation.', '''<h1>Terms of use</h1><p>Last updated December 8, 2026.</p>
<p>The Business Deal Analyzer provides educational estimates based on numbers you enter. It is not financial, investment, legal or tax advice, and no result is a valuation, lender quote or recommendation. Verify every figure and consult qualified professionals before buying a business.</p>
<p>The tool is provided free and as is, without warranties. We are not liable for decisions made using it. Do not upload content you do not have the right to use. We are not affiliated with BizBuySell, Flippa or any marketplace, and the tool does not scrape any listing site.</p>
<p>You are responsible for keeping your account password secure. We may remove accounts that abuse the service. You can delete your account at any time from the My deals page.</p><p><a href="/">Return to the analyzer</a></p>''')
(OUT / '404.html').write_text(head('Page not found | ' + NAME, 'Page not found.', '/404', None, True) + HEADER + '<main id="main"><h1>Page not found</h1><p><a href="/">Back to the analyzer</a></p></main>' + footer() + scripts('calc.js', 'common.js') + '</body></html>')

# ---------- sitemap, robots, headers ----------
urls = ['/'] + ['/%s/' % i['slug'] for i in INDUSTRIES] + ['/pricing/', '/extension/', '/extension/privacy/', '/privacy/', '/terms/']
lastmod = BUILD_DATE
(OUT / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join('<url><loc>%s%s</loc><lastmod>%s</lastmod></url>\n' % (BASE, u, lastmod) for u in urls) + '</urlset>\n')
(OUT / 'robots.txt').write_text('User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /account/\n\nSitemap: %s/sitemap.xml\n' % BASE)
(OUT / 'd252f4123a00cd250ca1311694aeca41.txt').write_text('d252f4123a00cd250ca1311694aeca41')  # IndexNow key file
(OUT / 'googlea5fec50d95725a24.html').write_text('google-site-verification: googlea5fec50d95725a24.html\n')  # Search Console
(OUT / '_routes.json').write_text('{"version":1,"include":["/","/api/*"],"exclude":[]}')  # Functions: old-address 301 on / and the API only
# Cache rules: pages and plain-named files are always re-checked; hashed files never change, so they are kept for a year.
# The OCR worker gets its own narrow CSP (it can load nothing from other sites; eval is allowed only inside the worker so older iPhones can run WebAssembly).
CACHE_RULES = ''.join('/%s\n  Cache-Control: no-cache\n' % f for f in ASSET) + ''.join('/%s\n  Cache-Control: public, max-age=31536000, immutable\n' % v for v in ASSET.values()) + (
    '/%(d)s/*\n  Cache-Control: public, max-age=31536000, immutable\n  ! Content-Security-Policy\n'
    "  Content-Security-Policy: default-src 'none'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'; connect-src 'self' data: blob:\n"
    '/ocr/heic/*\n  ! Content-Security-Policy\n'
    "  Content-Security-Policy: default-src 'none'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; connect-src data: blob:\n") % {'d': OCRDIR}
(OUT / '_headers').write_text('''/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'sha256-WT5OCwsiDFe3xo6Rx3+ATzWkCKfiTsXrCRQiKvdzX+k=' https://www.googletagmanager.com; worker-src 'self'; style-src 'self'; img-src 'self' data: blob: https://*.google-analytics.com https://*.googletagmanager.com; connect-src 'self' data: blob: https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'
/api/*
  Cache-Control: no-store
/data/*
  Cache-Control: public, max-age=300
/ocr/*
  Cache-Control: no-cache
/*.html
  Cache-Control: no-cache
''' + CACHE_RULES)
print('built', len(list(OUT.rglob('*.html'))), 'html pages; base', BASE)
# browser extension zips (public/extension/*.zip) and the unpacked copies used by the tests
import sys as _sys; _sys.path.insert(0, str(ROOT / 'tools')); import build_ext; build_ext.build()
