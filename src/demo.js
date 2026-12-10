/* 1-Click Import demo: a simulated browser window that walks through the whole journey in 9 clicks (animated cursor).
   Pure client-side, no network requests. On the home page, reaching step 9 also fills the live calculator (BDA.loadSample). */
(function () {
  'use strict';
  var root = document.getElementById('demo'); if (!root) return;
  var C = window.DealCalc;
  var mode = root.getAttribute('data-mode') || 'home';
  var $ = function (s) { return root.querySelector(s); }, $$ = function (s) { return Array.prototype.slice.call(root.querySelectorAll(s)); };
  var frame = $('#bframe'), cursor = $('#bf-cursor');
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var SAMPLE = { price: 850000, revenue: 1420000, earnings: 310000 };
  // Illustrative loan terms: SBA 7(a)-style, 10% down, 10 years, a hired manager replaces the owner. Not a lender quote.
  var ASSUME = { down: 10, rate: 10.5, term: 10, seller: 0, sellerRate: 6, sellerTerm: 5, closing: 5000, working: 10000, salary: 120000, capex: 0, growth: 0, stress: 20, multiple: 3, target: 20 };
  var CAPTION = ['', 'Open businessdealanalyzer.com', 'Click "Try the calculator"', 'Click "1-Click Chrome Extension"', 'Click "Add to Chrome" on the Chrome Web Store', 'Pin the extension from the puzzle-piece menu',
    'Go to a business-for-sale marketplace (illustrative example site)', 'Click a listing', 'Click the pinned extension icon', 'Click "Open in Deal Analyzer": instant scorecard'];
  var CWS = 'chromewebstore.google.com/detail/business-deal-analyzer-li/poecomooaaiijgoipekeiibfbjgfcgkb';
  // Final state after each step (0 = before the first click).
  var STATE = [
    { scene: 'start', url: 'Search or type a URL', tab: 'New Tab', added: 0, pinned: 0, popup: 0 },
    { scene: 'home', url: 'businessdealanalyzer.com', tab: 'Business Deal Analyzer: free business acquisition calculator', added: 0, pinned: 0, popup: 0 },
    { scene: 'calc', url: 'businessdealanalyzer.com/#calculator', tab: 'Business Deal Analyzer: free business acquisition calculator', added: 0, pinned: 0, popup: 0 },
    { scene: 'cws', url: CWS, tab: 'Business Deal Analyzer: Listing Import - Chrome Web Store', added: 0, pinned: 0, popup: 0 },
    { scene: 'cws', url: CWS, tab: 'Business Deal Analyzer: Listing Import - Chrome Web Store', added: 1, pinned: 0, popup: 0 },
    { scene: 'cws', url: CWS, tab: 'Business Deal Analyzer: Listing Import - Chrome Web Store', added: 1, pinned: 1, popup: 0 },
    { scene: 'market', url: 'bizmarket-example.com/businesses-for-sale', tab: 'Businesses for Sale - BizMarket Example (demo)', added: 1, pinned: 1, popup: 0 },
    { scene: 'listing', url: 'bizmarket-example.com/listing/commercial-hvac-service', tab: 'Established Commercial HVAC Service Business - BizMarket Example (demo)', added: 1, pinned: 1, popup: 0 },
    { scene: 'listing', url: 'bizmarket-example.com/listing/commercial-hvac-service', tab: 'Established Commercial HVAC Service Business - BizMarket Example (demo)', added: 1, pinned: 1, popup: 1 },
    { scene: 'score', url: 'businessdealanalyzer.com/#calculator', tab: 'Business Deal Analyzer: free business acquisition calculator', added: 1, pinned: 1, popup: 0 }
  ];
  // Cursor targets per step; "pre" is applied the moment the click lands.
  var ACTS = [null,
    [{ t: '#t-link' }], [{ t: '#t-try' }], [{ t: '#t-ext' }], [{ t: '#t-add', pre: { added: 1 } }],
    [{ t: '#t-puzzle', pre: { menu: 1 }, rest: 110 }, { t: '#t-pin', pre: { pinned: 1 }, rest: 180 }],
    [{ t: '#t-url' }], [{ t: '#t-listing' }], [{ t: '#t-pinicon', pre: { popup: 1 } }], [{ t: '#t-open' }]];
  var money = function (n) { return '$' + Math.round(n).toLocaleString('en-US'); };
  var token = 0, playing = false, cur = 0, filled = false;

  function scorecard() {
    var a = {}; Object.keys(ASSUME).forEach(function (k) { a[k] = ASSUME[k]; });
    a.price = SAMPLE.price; a.revenue = SAMPLE.revenue; a.earnings = SAMPLE.earnings;
    var m = C.model(a); if (m.error) return null;
    var rt = C.rate(m);
    return { m: m, verdict: rt.label, tone: rt.tier, why: rt.why, multiple: a.price / a.earnings };
  }
  function tile(label, value, cls) {
    var d = document.createElement('div'); d.className = 'demo-tile' + (cls ? ' ' + cls : ''); d.textContent = label;
    var s = document.createElement('strong'); s.textContent = value; d.append(s); return d;
  }
  function renderScore() {
    var r = scorecard(), box = $('#demo-score'); if (!r || !box) return;
    var m = r.m;
    box.replaceChildren(
      tile('Debt coverage (DSCR)', m.dscr.toFixed(2) + 'x'),
      tile('Monthly cash flow after the loan', money(m.cash / 12)),
      tile('SBA 7(a) loan payment, per month', money(m.monthly)),
      tile('Price / cash flow multiple', r.multiple.toFixed(2) + 'x'),
      tile('Deal Rating', r.verdict, 'verdict rating-' + r.tone));
    var why = $('#demo-why'); if (why) why.textContent = r.why;
    var rate = $('#bf-rate');
    if (rate) {
      var pill = document.createElement('span'); pill.className = 'rating-pill rating-' + r.tone; pill.textContent = r.verdict;
      var t = document.createElement('span'); t.textContent = m.dscr.toFixed(2) + 'x DSCR, ' + money(m.cash / 12) + '/mo cash flow';
      rate.replaceChildren(pill, t);
    }
  }
  function setData(k, v) { frame.setAttribute('data-' + k, String(v)); }
  function status(t) { var s = $('#demo-status'); if (s) s.textContent = t; }
  function updateUi() {
    var line = $('#demo-stepnow');
    if (line) line.replaceChildren.apply(line, (function () {
      var a = document.createElement('strong'), b = document.createElement('span');
      if (cur === 0) { a.textContent = 'Step 0 of 9'; b.textContent = 'Press Play: 9 clicks, about 18 seconds.'; }
      else { a.textContent = 'Step ' + cur + ' of 9'; b.textContent = CAPTION[cur]; }
      return [a, b];
    })());
    $$('.demo-pill').forEach(function (p) {
      var k = Number(p.getAttribute('data-step'));
      if (k === cur) p.setAttribute('aria-current', 'step'); else p.removeAttribute('aria-current');
      p.classList.toggle('done', k < cur);
    });
    $$('.demo-rewatch').forEach(function (b) { b.hidden = cur < 9; });
    var play = $('#demo-play');
    if (play) play.textContent = playing ? '\u275A\u275A Pause' : (cur >= 9 ? '\u21BB Play again' : cur > 0 ? '\u25B6 Resume' : '\u25B6 Play');
    $('#demo-prev').disabled = cur <= 0; $('#demo-next').disabled = cur >= 9;
  }
  function render(n, keepCursor) {
    var s = STATE[n]; cur = n; if (n === 0) filled = false;
    setData('scene', s.scene); setData('added', s.added); setData('pinned', s.pinned); setData('popup', s.popup); setData('menu', 0);
    $('#bf-urltext').textContent = s.url; $('#bf-tab').textContent = s.tab;
    if (!keepCursor) cursor.classList.remove('on', 'click');
    $$('.hot').forEach(function (e) { e.classList.remove('hot'); });
    var res = $('#demo-result'); if (res) res.hidden = n < 9;
    if (n >= 1) setData('started', 1);
    if (n === 9) { renderScore(); fillCalculator(false); status(mode === 'home' ? 'Done. The live calculator below is filled with this example: edit any number or clear it.' : 'Done. This is an example only.'); }
    else status('');
    updateUi();
  }
  function fillCalculator(scroll) {
    if (mode !== 'home' || !window.BDA || !window.BDA.loadSample) return;
    if (!scroll && filled) return;
    filled = true; window.BDA.loadSample({ scroll: !!scroll });
  }
  function wait(ms, t) { return new Promise(function (res) { setTimeout(function () { res(t === token); }, reduce ? Math.min(ms, 60) : ms); }); }
  function centre(el) {
    var fr = frame.getBoundingClientRect(), r = el.getBoundingClientRect();
    return { x: r.left - fr.left + Math.min(r.width * 0.5, 120), y: r.top - fr.top + r.height * 0.55 };
  }
  function place(x, y) { cursor.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)'; }
  async function animateTo(n, t) {
    if (!cursor.classList.contains('on')) {
      var fr = frame.getBoundingClientRect(); cursor.style.transition = 'none'; place(fr.width * 0.8, fr.height * 0.85); void cursor.offsetWidth; cursor.style.transition = ''; cursor.classList.add('on');
      if (!(await wait(60, t))) return false;
    }
    var acts = ACTS[n];
    for (var i = 0; i < acts.length; i++) {
      var a = acts[i], el = $(a.t); if (!el) break;
      var p = centre(el); place(p.x, p.y); el.classList.add('hot');
      if (!(await wait(810, t))) return false;
      cursor.classList.remove('click'); void cursor.offsetWidth; cursor.classList.add('click');
      if (!(await wait(215, t))) return false;
      el.classList.remove('hot');
      if (a.pre) Object.keys(a.pre).forEach(function (k) { setData(k, a.pre[k]); });
      if (!(await wait(a.rest || 560, t))) return false;
    }
    render(n, true);
    return wait(260, t);
  }
  function stop() { token++; playing = false; }
  async function loop(t) {
    while (playing && t === token && cur < 9) { if (!(await animateTo(cur + 1, t))) return; }
    if (t === token) { playing = false; updateUi(); }
  }
  function play() {
    if (playing) { playing = false; updateUi(); return; }   // pause: the click in flight finishes, then it stops
    if (cur >= 9) render(0);
    else render(cur, true);
    setData('started', 1); playing = true; updateUi(); loop(token);
  }
  function jump(n) { stop(); render(n); }
  $('#demo-play').addEventListener('click', play);
  $('#demo-overlay').addEventListener('click', play);
  $('#demo-prev').addEventListener('click', function () { var n = Math.max(cur - 1, 0); jump(n); });
  $('#demo-next').addEventListener('click', function () { stop(); var t = token; render(cur, true); if (cur < 9) { updateUi(); animateTo(cur + 1, t); } });
  $$('#demo-replay, .demo-rewatch').forEach(function (b) { b.addEventListener('click', function () { stop(); render(0); play(); }); });
  $$('.demo-pill').forEach(function (p) { p.addEventListener('click', function () { jump(Number(p.getAttribute('data-step'))); }); });
  var load = $('#demo-load'); if (load) load.addEventListener('click', function () { fillCalculator(true); });
  var wrap = document.getElementById('demo-wrap');
  // When the demo is opened, bring the simulated browser window (and its controls) into view right away.
  function stickyOffset() {
    var off = 0;
    Array.prototype.forEach.call(document.querySelectorAll('body *'), function (el) {
      if (el.closest && el.closest('#demo')) return;
      var cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.position === 'sticky') { var r = el.getBoundingClientRect(); if (r.top <= 1 && r.height > 0 && r.bottom > off && r.width > window.innerWidth * 0.5) off = r.bottom; }
    });
    return off;
  }
  function scrollDemoIntoView() {
    var target = frame;   // the simulated browser window
    var off = stickyOffset() + 12;
    var top = target.getBoundingClientRect().top + window.pageYOffset - off;
    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    try { window.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' }); } catch (e) { window.scrollTo(0, Math.max(0, top)); }
  }
  if (wrap) wrap.addEventListener('toggle', function () {
    if (!wrap.open) return;
    requestAnimationFrame(function () { scrollDemoIntoView(); });
    if (cur === 0 && !playing) play();
  });
  render(0);
})();
