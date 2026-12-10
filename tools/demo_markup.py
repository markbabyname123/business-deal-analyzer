"""Markup for the interactive end-to-end demo (simulated browser window, 9 steps). Pure HTML; behaviour is in src/demo.js, style in src/style.css."""
CWS_URL = 'https://chromewebstore.google.com/detail/business-deal-analyzer-li/poecomooaaiijgoipekeiibfbjgfcgkb'
DISC = ('For informational and educational purposes only. Not financial, legal, or investment advice. This automated rating is a rough estimate based solely on the numbers entered '
        'and does not account for customer concentration, leases, working capital, taxes, or full due diligence. Always verify financials with a qualified CPA, lender, or advisor.')
STEPS = ['Open businessdealanalyzer.com', 'Click "Try the calculator"', 'Click "1-Click Chrome Extension"', 'Click "Add to Chrome" on the Chrome Web Store',
         'Pin the extension from the puzzle-piece menu', 'Go to a business-for-sale marketplace (illustrative example site)', 'Click a listing',
         'Click the pinned extension icon', 'Click "Open in Deal Analyzer": instant scorecard']
PUZZLE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M20.5 11H19V7a2 2 0 0 0-2-2h-4V3.5a2.5 2.5 0 0 0-5 0V5H4a2 2 0 0 0-2 2v3.8h1.5a2.7 2.7 0 0 1 0 5.4H2V20a2 2 0 0 0 2 2h3.8v-1.5a2.7 2.7 0 0 1 5.4 0V22H17a2 2 0 0 0 2-2v-4h1.5a2.5 2.5 0 0 0 0-5z"/></svg>'
PIN = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M16 9V4h1a1 1 0 0 0 0-2H7a1 1 0 0 0 0 2h1v5a3 3 0 0 1-3 3v2h5.2v7l.8 1 .8-1v-7H19v-2a3 3 0 0 1-3-3z"/></svg>'
ICON = '<span class="bf-ico" aria-hidden="true">D</span>'
CURSOR = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M3 2l17 8.5-7.2 2L9.6 20z" fill="#142b35" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>'

def demo_block(mode):
    """mode: 'home' (loads the sample into the live calculator) or 'ext' (links to /?demo=1)."""
    pills = ''.join('<button type="button" class="demo-pill" data-step="%d" aria-label="Go to step %d: %s">%d</button>' % (i + 1, i + 1, s.replace('"', '&quot;'), i + 1) for i, s in enumerate(STEPS))
    extra = ('<button type="button" class="btn big ghost" id="demo-load">Load sample in calculator now</button>' if mode == 'home'
             else '<a class="btn big ghost" href="/?demo=1" id="demo-open">Open this sample in the full calculator</a>')
    h = """<div class="demo" id="demo" data-mode="@MODE@">
<p class="demo-label"><strong>Illustrative example.</strong> Everything inside the browser window below is a simulation made for this demo. The marketplace and listing are made up: not a real site or listing, and we are not affiliated with BizBuySell, Flippa or any marketplace. The extension works on listing pages from sites like those.</p>
<div class="bframe" id="bframe" data-scene="start" data-added="0" data-pinned="0" data-menu="0" data-popup="0">
<div class="bf-top"><span class="bf-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="bf-tab" id="bf-tab">New Tab</span></div>
<div class="bf-bar"><span class="bf-nav" aria-hidden="true">&#8249; &#8250; &#8635;</span><span class="bf-url" id="t-url"><span class="bf-lock" aria-hidden="true">&#128274;</span><span id="bf-urltext">Search or type a URL</span></span>
<span class="bf-tools"><span class="bf-tool" id="t-puzzle" title="Extensions">@PUZZLE@</span><span class="bf-tool bf-pinicon" id="t-pinicon" title="Business Deal Analyzer">@ICON@</span></span>
<div class="bf-menu" id="bf-menu"><div class="bf-menu-h">Extensions</div><div class="bf-menu-row">@ICON@<span class="bf-menu-name">Business Deal Analyzer</span><span class="bf-pinbtn" id="t-pin" title="Pin">@PIN@</span></div></div>
<div class="bf-popup" id="bf-popup"><div class="bf-popup-h">Business Deal Analyzer</div><p class="bf-popup-s">Found on this listing:</p>
<ul class="bf-found"><li><span>Asking price</span><strong>$850,000</strong></li><li><span>Revenue</span><strong>$1,420,000</strong></li><li><span>Cash flow</span><strong>$310,000</strong></li><li><span>Inventory</span><strong>$45,000</strong></li><li><span>Established</span><strong>2014</strong></li></ul>
<span class="bf-btn bf-btn-main" id="t-open">Open in Deal Analyzer</span></div></div>
<div class="bf-view" id="bf-view" aria-hidden="true">
<section class="bscene bscene-start"><div class="nt-box">free business acquisition calculator</div><div class="nt-result" id="t-link"><span class="nt-url">businessdealanalyzer.com</span><strong>Business Deal Analyzer: free business acquisition calculator</strong><span>Model price, bank and seller financing, DSCR and payback in seconds.</span></div></section>
<section class="bscene bscene-home"><div class="bs-head"><b>Deal Analyzer</b><span>Calculators &nbsp; Extension</span></div><h4>Know the numbers before you buy a business.</h4><p>Free deal calculators for laundromats, HVAC, restaurants, SaaS and more.</p><span class="bf-btn bf-btn-main" id="t-try">Try the calculator</span></section>
<section class="bscene bscene-calc"><h4>1. Add your deal: pick the easiest way</h4><div class="bs-cards"><div class="bs-card bs-card-ext" id="t-ext"><b>1-Click Chrome Extension (Fastest)</b><span>Import listings in 1 click from sites like BizBuySell, Flippa, and more</span></div><div class="bs-card"><b>Screenshot</b><span>Drop, paste or take a photo</span></div><div class="bs-card"><b>Paste text</b><span>Copy the listing text</span></div><div class="bs-card"><b>Type numbers</b><span>Just three boxes</span></div></div></section>
<section class="bscene bscene-cws"><div class="cws-head">Chrome Web Store</div><div class="cws-body">@ICON@<div><h4>Business Deal Analyzer: Listing Import</h4><p>Free &middot; Productivity &middot; Offered by businessdealanalyzer.com</p></div></div><span class="bf-btn bf-btn-main" id="t-add"><span class="add-no">Add to Chrome</span><span class="add-yes">&#10003; Added to Chrome</span></span><div class="cws-toast">Extension added. Pin it to keep the button in your toolbar.</div></section>
<section class="bscene bscene-market"><div class="mk-head"><b>BizMarket Example</b><span>Businesses for Sale</span></div><p class="mk-note">Illustrative demo site. Not a real marketplace.</p>
<div class="mk-row" id="t-listing"><b>Established Commercial HVAC Service Business</b><span>$850,000 asking &middot; $1.42M rev &middot; $310k SDE</span></div>
<div class="mk-row"><b>Neighborhood Laundromat, 6 Years Established</b><span>$390,000 asking &middot; $610k rev &middot; $140k SDE</span></div>
<div class="mk-row"><b>Mobile Pet Grooming Franchise, 3 Vans</b><span>$215,000 asking &middot; $480k rev &middot; $95k SDE</span></div></section>
<section class="bscene bscene-listing"><div class="mk-head"><b>BizMarket Example</b><span>Listing</span></div><h4>Established Commercial HVAC Service Business</h4>
<dl class="ls-facts"><div><dt>Asking Price</dt><dd>$850,000</dd></div><div><dt>Gross Revenue</dt><dd>$1,420,000</dd></div><div><dt>Cash Flow (SDE)</dt><dd>$310,000</dd></div><div><dt>Inventory</dt><dd>$45,000</dd></div><div><dt>Established</dt><dd>2014</dd></div></dl><p class="mk-note">Made-up sample listing for illustration.</p></section>
<section class="bscene bscene-score"><div class="bs-head"><b>Deal Analyzer</b><span>Sample listing loaded</span></div><p class="sc-banner"><strong>Sample listing loaded:</strong> edit any number or clear it to analyze your own deal.</p>
<div class="sc-fields"><div><span>Asking price</span><b>$850,000</b></div><div><span>Annual revenue</span><b>$1,420,000</b></div><div><span>Annual cash flow / SDE</span><b>$310,000</b></div></div><div class="sc-rate" id="bf-rate"></div></section>
</div>
<div class="bf-cursor" id="bf-cursor" aria-hidden="true">@CURSOR@</div>
<button type="button" class="bf-play" id="demo-overlay" aria-label="Play the demo">&#9654; Play the 9-step demo</button>
</div>
<p class="demo-stepnow" id="demo-stepnow" role="status" aria-live="polite"><strong>Step 0 of 9</strong> <span>Press Play: 9 clicks, about 18 seconds.</span></p>
<div class="demo-pills" role="group" aria-label="Jump to a step">@PILLS@</div>
<div class="demo-controls" role="group" aria-label="Demo controls"><button type="button" class="btn" id="demo-play">&#9654; Play</button><button type="button" class="btn ghost" id="demo-prev">&#8249; Prev</button><button type="button" class="btn ghost" id="demo-next">Next &#8250;</button><button type="button" class="btn ghost" id="demo-replay">&#8635; Rewatch demo</button></div>
<p class="demo-ctas"><a class="btn big" href="@CWS@" target="_blank" rel="noopener" id="demo-install">Install Free Chrome Extension</a>@EXTRA@</p>
<p id="demo-status" class="demo-status" role="status" aria-live="polite"></p>
<div id="demo-result" class="demo-result" hidden>
<h3>Instant scorecard <span class="muted small">(example)</span></h3>
<div id="demo-score" class="demo-tiles"></div>
<p id="demo-why" class="rating-why-line"></p>
<p class="rating-disclaimer demo-disclaimer"><strong>Disclaimer:</strong> @DISC@</p>
<p class="demo-rewatch-row"><button type="button" class="btn big demo-rewatch" id="demo-rewatch" hidden>&#8635; Rewatch demo</button></p>
<p class="muted small">Example assumptions: SBA 7(a)-style loan, 10% down, 10 years at 10.5%, $5,000 closing costs, $10,000 working capital, a $120,000 manager hired to replace the owner. Not a lender quote and not advice.@HOMENOTE@</p>
</div>
</div>"""
    note = ' The live calculator on this page has been filled with the sample: edit any number or clear it.' if mode == 'home' else ''
    for k, v in (('@MODE@', mode), ('@PUZZLE@', PUZZLE), ('@PIN@', PIN), ('@ICON@', ICON), ('@CURSOR@', CURSOR), ('@PILLS@', pills), ('@CWS@', CWS_URL), ('@EXTRA@', extra), ('@DISC@', DISC), ('@HOMENOTE@', note)):
        h = h.replace(k, v)
    return h
