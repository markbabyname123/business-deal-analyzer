/* 1-Click Import demo: an illustrative example listing, a simulated extension popup and a 3-step animation.
   Pure client-side, no network requests. On the home page it also loads the sample into the live calculator (BDA.loadSample). */
(function () {
  'use strict';
  var root = document.getElementById('demo'); if (!root) return;
  var C = window.DealCalc;
  var mode = root.getAttribute('data-mode') || 'home';
  var $ = function (s) { return root.querySelector(s); }, $$ = function (s) { return Array.prototype.slice.call(root.querySelectorAll(s)); };
  var SAMPLE = { price: 850000, revenue: 1420000, earnings: 310000, inventory: 45000, established: 2014 };
  // Illustrative loan terms: SBA 7(a)-style, 10% down, 10 years. Not a lender quote.
  var ASSUME = { down: 10, rate: 10.5, term: 10, seller: 0, sellerRate: 6, sellerTerm: 5, closing: 5000, working: 10000, salary: 120000, capex: 0, growth: 0, stress: 20, multiple: 3, target: 20 };
  var money = function (n) { return '$' + Math.round(n).toLocaleString('en-US'); };
  var running = false, timers = [];

  function scorecard() {
    var a = {}; Object.keys(ASSUME).forEach(function (k) { a[k] = ASSUME[k]; });
    a.price = SAMPLE.price; a.revenue = SAMPLE.revenue; a.earnings = SAMPLE.earnings;
    var m = C.model(a); if (m.error) return null;
    var rt = C.rate(m);
    var verdict = rt.label, tone = rt.tier;
    return { m: m, verdict: verdict, tone: tone, why: rt.why, multiple: a.price / a.earnings };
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
  }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }
  function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
  function setStep(i, state) { var li = $('#demo-step-' + i); if (li) li.setAttribute('data-state', state); }
  function hit(keys, on) { keys.forEach(function (k) { var e = $('[data-f="' + k + '"]'); if (e) e.classList.toggle('hit', on); }); }
  function popRow(keys) { keys.forEach(function (k) { var e = $('[data-p="' + k + '"]'); if (e) e.hidden = false; }); }
  function status(t) { var s = $('#demo-status'); if (s) s.textContent = t; }

  function reset() {
    clearTimers(); [1, 2, 3].forEach(function (i) { setStep(i, 'idle'); });
    hit(['price', 'revenue', 'earnings', 'inventory', 'established'], false);
    $$('[data-p]').forEach(function (e) { e.hidden = true; });
    var res = $('#demo-result'); if (res) res.hidden = true;
    root.removeAttribute('data-done');
  }
  function run() {
    if (running) return; running = true; reset();
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches, gap = reduce ? 120 : 600;
    $$('.demo-run').forEach(function (b) { b.disabled = true; });
    root.setAttribute('data-running', '1');
    setStep(1, 'active'); hit(['price', 'revenue', 'earnings'], true); popRow(['price', 'revenue', 'earnings']);
    status('Step 1 of 3: reading the asking price, revenue and cash flow from the listing page.');
    later(function () {
      setStep(1, 'done'); setStep(2, 'active'); hit(['inventory', 'established'], true); popRow(['inventory', 'established']);
      status('Step 2 of 3: extracting the fields automatically. No screenshots, no typing.');
    }, gap);
    later(function () {
      setStep(2, 'done'); setStep(3, 'active'); renderScore();
      status(mode === 'home' ? 'Step 3 of 3: filling in the live calculator below and building the scorecard.' : 'Step 3 of 3: building the instant scorecard.');
    }, gap * 2);
    later(function () {
      setStep(3, 'done'); var res = $('#demo-result'); if (res) res.hidden = false;
      root.setAttribute('data-done', '1'); root.removeAttribute('data-running');
      $$('.demo-run').forEach(function (b) { b.disabled = false; b.textContent = b.getAttribute('data-again') || b.textContent; });
      running = false;
      status('Done. Example only: edit any number or clear it to analyze your own deal.');
      if (mode === 'home' && window.BDA && window.BDA.loadSample) later(function () { window.BDA.loadSample(); }, reduce ? 50 : 500);
    }, gap * 3);
  }
  $$('.demo-run').forEach(function (b) { b.addEventListener('click', run); });
  var again = $('#demo-again'); if (again) again.addEventListener('click', function () { run(); });
})();
