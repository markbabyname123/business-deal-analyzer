/* Calculator page. Recalculates on every keystroke. Works without an account (local saves). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  if (!$('fields')) return;
  var C = window.DealCalc, F = window.BDA.fmt, SPECS = C.SPECS;
  var preset = {};
  try { preset = JSON.parse(($('preset') || {}).textContent || '{}'); } catch (e) { }
  var industry = preset.industry || '';
  var defaults = {}; SPECS.forEach(function (s) { defaults[s[0]] = preset.values && preset.values[s[0]] != null ? preset.values[s[0]] : s[2]; });
  var last = null;

  var KEY = { price: 'Asking price (purchase price)', revenue: 'Annual revenue (gross sales)', earnings: 'Annual cash flow / SDE (earnings)' };
  SPECS.forEach(function (s) {
    var isKey = KEY[s[0]] && $('key-fields');
    var l = document.createElement('label'); l.setAttribute('for', s[0]);
    var cap = document.createElement('span'); cap.className = 'cap'; cap.textContent = isKey ? KEY[s[0]] : s[1]; l.append(cap);
    var i = document.createElement('input'); i.type = 'text'; i.id = s[0]; i.inputMode = 'decimal'; i.value = defaults[s[0]];
    if (isKey) { l.className = 'big'; i.autocomplete = 'off'; var pre = document.createElement('span'); pre.className = 'pre'; pre.textContent = '$'; var wrap = document.createElement('span'); wrap.className = 'bigwrap'; wrap.append(pre, i); l.append(wrap); var h = document.createElement('span'); h.className = 'hint'; h.id = 'hint-' + s[0]; l.append(h); $('key-fields').append(l); }
    else { l.append(i); $('fields').append(l); }
  });
  var read = function () { var o = {}; SPECS.forEach(function (s) { var raw = String($(s[0]).value).replace(/[\s,$]/g, ''), mm = /^([-+]?(?:\d+\.?\d*|\.\d+))([km])$/i.exec(raw); o[s[0]] = raw === '' ? NaN : mm ? Number(mm[1]) * (mm[2].toLowerCase() === 'k' ? 1e3 : 1e6) : Number(raw); }); return o; };
  var setVals = function (v) { SPECS.forEach(function (s) { if (v[s[0]] != null) $(s[0]).value = v[s[0]]; }); SPECS.forEach(function (s) { if (typeof lastGood !== 'undefined') lastGood[s[0]] = $(s[0]).value; }); };

  function tr(cells, th) { var r = document.createElement('tr'); cells.forEach(function (c) { var td = document.createElement(th ? 'th' : 'td'); td.textContent = c; r.append(td); }); return r; }

  // "With your numbers" line under the Assumed valuation card: same formula as the model (earnings x assumed multiple; no earnings, no value).
  function valuationNote(a, m, F) {
    var e = Math.max(0, a.earnings), x = a.multiple;
    if (!isFinite(e) || !isFinite(x) || !isFinite(a.price) || a.price <= 0) return '';
    var xs = String(Math.round(x * 100) / 100); if (xs.indexOf('.') < 0) xs += '.0';
    var line = 'With your numbers: ' + F.money(e) + ' \u00d7 ' + xs + 'x = ' + F.money(m.valuation) + '. ';
    var diff = m.valuation - a.price, rel = m.valuation > 0 ? Math.abs(diff) / m.valuation : Infinity;
    if (m.valuation <= 0) return line + 'There are no positive earnings to value, so there is no estimate.';
    if (rel <= 0.05) return line + 'The asking price of ' + F.money(a.price) + ' is about the same.';
    var pct = Math.round(rel * 100) + '%';
    return line + 'The asking price of ' + F.money(a.price) + ' is ' + F.money(Math.abs(diff)) + ' (' + pct + ') ' + (diff > 0 ? 'below this estimate, so it looks under-priced on this measure.' : 'above this estimate, so it looks overpriced on this measure.');
  }
  // "At X.XXx ..." line under the Debt coverage (DSCR) card. Tiers are judged on the X.XX value shown on the card.
  function dscrNote(m, F) {
    if (!m.monthly || !isFinite(m.dscr)) return 'No loan payments entered, so debt coverage doesn\u2019t apply.';
    var x = F.ratio(m.dscr);   // the same 2-decimal figure shown as the card value
    if (x === '-0.00') x = '0.00';
    var v = Number(x), tail;
    if (v < 1) tail = '\u2014not enough to cover annual loan payments (well below the typical 1.25x SBA lender minimum).';
    else if (v < 1.25) tail = '\u2014a thin cushion, below the typical 1.25x SBA lender minimum.';
    else if (v < 1.6) tail = '\u2014meets the typical 1.25x SBA lender minimum.';
    else tail = '\u2014a strong cushion, well above the typical 1.25x SBA lender minimum.';
    if (v < 0) return 'At ' + x + 'x, the business has negative cash flow, so it does not cover its annual loan payments (well below the typical 1.25x SBA lender minimum).';
    return 'At ' + x + 'x, the business generates $' + x + ' in cash flow for every $1.00 of annual loan payments' + tail;
  }
  function updateListingLink() {
    var u = httpUrl($('url').value), row = $('view-listing-row'), a = $('view-listing'), pu = $('print-url');
    if (row && a) { row.hidden = !u; if (u) a.href = u; else a.removeAttribute('href'); }
    if (pu) { pu.hidden = !u; pu.textContent = u ? 'Listing URL: ' + u : ''; }
  }
  function renderRating(m) {
    var r = m && !m.error ? C.rate(m) : null;
    ['rating', 'rating-live'].forEach(function (id) {
      var box = $(id); if (!box) return;
      if (!r) { box.replaceChildren(); box.removeAttribute('data-tier'); return; }
      box.setAttribute('data-tier', r.tier);
      var pill = document.createElement('span'); pill.className = 'rating-pill rating-' + r.tier; pill.textContent = r.label;
      var lab = document.createElement('span'); lab.className = 'rating-cap'; lab.textContent = 'Deal rating';
      var why = document.createElement('span'); why.className = 'rating-why'; why.textContent = r.why;
      box.replaceChildren(lab, pill, why);
    });
  }
  function calc() {
    var a = read();
    // Asking price and cash flow are needed for results; until they are typed, show what to enter instead of numbers.
    var need = [['price', 'asking price'], ['earnings', 'cash flow']].filter(function (x) { return !isFinite(a[x[0]]) && String($(x[0]).value).trim() === ''; }).map(function (x) { return x[1]; });
    if (need.length) {
      var msg = 'Enter ' + need.join(' and ') + ' to see results.';
      last = { error: msg };
      updateListingLink(); var pm = document.createElement('p'); pm.className = 'need'; pm.textContent = msg; $('results').replaceChildren(pm); renderRating(null);
      $('projection').replaceChildren(); $('amort').replaceChildren(); $('risk').textContent = '';
      if ($('live')) { var lp = document.createElement('p'); lp.className = 'need'; lp.textContent = msg; $('live').replaceChildren(lp); }
      return;
    }
    if (!isFinite(a.revenue) && String($('revenue').value).trim() === '') a.revenue = 0;   // revenue is optional: margin shows N/A until it is typed
    var m = C.model(a); last = m;
    if (m.error) { renderRating(null); updateListingLink(); $('results').textContent = m.error; $('projection').replaceChildren(); $('amort').replaceChildren(); $('risk').textContent = ''; if ($('live')) $('live').textContent = m.error; return; }
    var rows = [['Annual cash after debt', F.money(m.cash), 'Yearly cash left over after loan payments'],
      ['Monthly debt payment', F.money(m.monthly), 'Combined monthly bank (SBA) loan and seller-note payments'],
      ['Total cash invested', F.money(m.equity), 'Upfront cash needed: down payment, closing costs and working capital'],
      ['Cash-on-cash return', isFinite(m.cashOnCash) ? F.ratio(m.cashOnCash) + '%' : 'N/A', 'Annual cash after debt divided by total cash invested'],
      ['Debt coverage (DSCR)', isFinite(m.dscr) ? F.ratio(m.dscr) + 'x' : 'N/A', 'Cash flow divided by annual debt payments (SBA lenders usually want 1.25x or more)', dscrNote(m, F)],
      ['Price / earnings', isFinite(m.priceToEarnings) ? F.ratio(m.priceToEarnings) + 'x' : 'N/A', 'Years of annual earnings you are paying at this price'],
      ['Earnings margin', isFinite(m.margin) ? F.ratio(m.margin) + '%' : 'N/A', 'Share of annual revenue kept as earnings'],
      ['Assumed valuation', F.money(m.valuation), 'Estimated fair value: annual earnings \u00d7 your assumed earnings multiple (for example, $300,000 \u00d7 3.0x = $900,000). Compare it with the asking price to see if the business looks under- or overpriced.', valuationNote(a, m, F)],
      ['Stress cash flow', F.money(m.downside), 'Annual cash after debt if revenue drops by the stress percentage (costs held fixed)'],
      ['Target-return offer ceiling', F.money(m.maxOffer), 'Highest price that still earns your target cash-on-cash return'],
      ['Payback years', isFinite(m.payback) ? F.ratio(m.payback) : 'N/A', 'Years of cash after debt needed to earn back your upfront cash']];
    m.rows = rows;
    if ($('live')) {
      var lv = [['Cash left after loan payments, per year', F.money(m.cash)], ['Cash-on-cash return', isFinite(m.cashOnCash) ? F.ratio(m.cashOnCash) + '%' : 'N/A'], ['Debt coverage', isFinite(m.dscr) ? F.ratio(m.dscr) + 'x' : 'N/A']];
      $('live').replaceChildren.apply($('live'), lv.map(function (r) { var b = document.createElement('div'); b.className = 'livebox'; b.textContent = r[0]; var t = document.createElement('strong'); t.textContent = r[1]; b.append(t); return b; }));
    }
    $('results').replaceChildren.apply($('results'), rows.map(function (r) {
      var b = document.createElement('div'); b.className = 'metric' + (r[0] === 'Assumed valuation' ? ' metric-wide' : ''); b.textContent = r[0]; var t = document.createElement('strong'); t.textContent = r[1]; b.append(t);
      var d = document.createElement('span'); d.className = 'metric-desc'; d.textContent = r[2]; b.append(d);
      if (r[3]) { var n = document.createElement('span'); n.className = 'metric-note'; n.textContent = r[3]; b.append(n); }
      return b;
    }));
    $('risk').textContent = m.notes.join(' ');
    renderRating(m);
    updateListingLink();
    $('projection').replaceChildren.apply($('projection'), m.projection.map(function (p) { return tr([p.year, F.money(p.revenue), F.money(p.cash)]); }));
    $('amort').replaceChildren.apply($('amort'), m.amort.map(function (p) { return tr([p.year, F.money(p.payment), F.money(p.interest), F.money(p.principal), F.money(p.balance)]); }));
  }
  $('fields').addEventListener('input', calc);
  if ($('url')) { $('url').addEventListener('input', updateListingLink); $('url').addEventListener('change', updateListingLink); }
  if ($('key-fields')) $('key-fields').addEventListener('input', function () { if ($('example-note')) $('example-note').hidden = true; calc(); });

  // ---- Add your deal: three equal ways (screenshot, pasted text, typed numbers), all filling the same boxes ----
  // No listing site is ever fetched or scraped. Screenshots are read in this browser (OCR); nothing is uploaded.
  var URL_NOTE = 'We can\'t read listing links automatically. Follow the steps below: open the listing, select all, copy, and paste its text here. Or take a screenshot instead.';
  var I = window.DealImport, S = window.DealShot;
  var say = function (t) { $('status').textContent = t; };
  var money = function (n) { return '$' + Number(n).toLocaleString('en-US'); };
  var METHODS = ['shot', 'text', 'type'];
  function selectMethod(m, focus) {
    METHODS.forEach(function (k) {
      var tab = $('tab-' + k), panel = $('panel-' + k); if (!tab || !panel) return;
      tab.setAttribute('aria-selected', k === m ? 'true' : 'false'); tab.tabIndex = k === m ? 0 : -1; panel.hidden = k !== m;
    });
    if (focus && m === 'type') { var p = $('price'); if (p) { p.focus({ preventScroll: true }); try { p.select(); } catch (e) { } $('key-numbers').scrollIntoView({ block: 'start', behavior: 'smooth' }); } }
    if (focus && m === 'text') { $('paste').focus({ preventScroll: true }); }
  }
  METHODS.forEach(function (k, idx) {
    var tab = $('tab-' + k); if (!tab) return;
    tab.addEventListener('click', function () { selectMethod(k, true); });
    tab.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0; if (!d) return;
      e.preventDefault(); var n = METHODS[(idx + d + METHODS.length) % METHODS.length]; selectMethod(n, false); $('tab-' + n).focus();
    });
  });

  function httpUrl(raw) {
    raw = String(raw || '').trim();
    try { var u = new URL(/^www\./i.test(raw) ? 'https://' + raw : raw); return ['https:', 'http:'].indexOf(u.protocol) < 0 ? '' : u.href; } catch (e) { return ''; }
  }
  // Clear step-by-step prompt shown when the paste box or the URL box holds only a link.
  function showLinkHelp(linkText) {
    var box = $('link-help'); if (!box) return;
    selectMethod('text', false);
    var u = httpUrl(linkText) || httpUrl($('url').value) || httpUrl(I.classify($('paste').value).urls[0]);
    var a = $('prompt-open');
    if (u) { a.href = u; a.hidden = false; } else { a.hidden = true; a.removeAttribute('href'); }
    box.hidden = false;
  }
  function hideLinkHelp() { var box = $('link-help'); if (box) box.hidden = true; }
  function linkNote() { say(URL_NOTE); showLinkHelp(''); }
  function rememberLink(txt) {
    var c = I.classify(txt);
    if (c.urls.length && $('url').type === 'url' && !$('url').value) { var u = httpUrl(c.urls[0]); if (u) $('url').value = u; }
  }
  // The imported price can be smaller than an example seller note on an industry page; set the note to $0 and say so.
  function fixSeller() {
    var a = read();
    if (isFinite(a.price) && isFinite(a.down) && isFinite(a.seller) && a.seller > 0 && a.seller > a.price * (1 - a.down / 100)) { $('seller').value = 0; if (typeof lastGood !== 'undefined') lastGood.seller = '0'; return true; }
    return false;
  }
  var EXTRA = [['ebitda', 'EBITDA'], ['inventory', 'Inventory'], ['ffe', 'FF&E'], ['rent', 'Rent'], ['established', 'Established'], ['employees', 'Employees']];
  var LABELS3 = { price: 'purchase price', revenue: 'revenue', earnings: 'earnings / cash flow', multiple: 'earnings multiple' };
  // Put what was found into the same boxes whichever way it was added, then ask the visitor to check it.
  var noScroll = false;
  function applyFound(found, notes, source) {
    if ($('sample-banner')) $('sample-banner').hidden = true;
    var names = [], missing = [], keys = ['price', 'revenue', 'earnings'];
    if ($('found-img')) $('found-img').hidden = true;   // shown again only for screenshot imports
    keys.concat(['multiple']).forEach(function (k) {
      var el = $(k), h = $('hint-' + k);
      if (el) el.classList.remove('found');
      if (h) { h.textContent = ''; h.className = 'hint'; }
      if (found[k] != null && el) { el.value = k === 'multiple' ? found[k] : Number(found[k]).toLocaleString('en-US'); if (typeof lastGood !== 'undefined') lastGood[k] = el.value; names.push(LABELS3[k]); if (k !== 'multiple') { el.classList.add('found'); if (h) { h.textContent = 'Found. Check it.'; h.className = 'hint ok'; } } }
      else if (k !== 'multiple' && h) { h.textContent = 'Not found. Please type it.'; h.className = 'hint warn'; missing.push(LABELS3[k]); if (el) { el.value = ''; if (typeof lastGood !== 'undefined') lastGood[k] = ''; } }   // never leave a sample number in a box the listing did not fill
    });
    if (found.basis && $('basis')) $('basis').value = found.basis;
    var extras = [];
    EXTRA.forEach(function (x) {
      var el = $('x-' + x[0]), lab = el && el.closest('label'); if (!el) return;
      if (found[x[0]] != null) {
        el.value = (x[0] === 'established' || x[0] === 'employees') ? String(found[x[0]]) : money(found[x[0]]) + (x[0] === 'rent' && found.rentPeriod ? ' ' + (found.rentPeriod === 'monthly' ? 'per month' : 'per year') : '');
        lab.hidden = false;
        var nm = x[1] === 'FF&E' || x[1] === 'EBITDA' ? x[1] : x[1].toLowerCase();
        extras.push(nm + ' ' + (x[0] === 'established' || x[0] === 'employees' ? found[x[0]] : money(found[x[0]]) + (x[0] === 'rent' && found.rentPeriod === 'monthly' ? ' per month' : '')));
      } else { el.value = ''; lab.hidden = true; }
    });
    var fixed = fixSeller();
    if ($('example-note')) $('example-note').hidden = true;
    if ($('key-h')) $('key-h').textContent = '2. We found these. Check them against your listing';
    var card = $('found-card'); if (card) card.hidden = !names.length;
    if (names.length) {
      say('Imported ' + (source ? 'from ' + source + ': ' : ': ') + names.join(', ') + '.' + (extras.length ? ' Also on the listing: ' + extras.join(', ') + '.' : '')
        + ((notes && notes.length) ? ' ' + notes.join(' ') : '')
        + (missing.length ? ' Not found: ' + missing.join(', ') + '. Please type ' + (missing.length > 1 ? 'them' : 'it') + ' in.' : '')
        + (fixed ? ' The example seller note was set to $0 because it was larger than this price (change it in step 3).' : '')
        + ' Check each number against the listing: unmatched fields remain unchanged.');
    }
    calc();
    var kn = $('key-numbers'); if (kn && names.length && !noScroll) kn.scrollIntoView({ block: 'start', behavior: 'smooth' });
    return names.length > 0;
  }

  // ---- Option 2: pasted text ----
  function doImport(txt, fromUrlBox) {
    var c = I.classify(txt);
    if (c.isUrlOnly) { rememberLink(txt); linkNote(); showLinkHelp(c.urls[0]); return false; }   // a link: change nothing in the calculator
    if (!String(txt || '').trim()) { hideLinkHelp(); say('Paste listing text first (asking price, cash flow/SDE, revenue), or type the numbers below.'); return false; }
    hideLinkHelp();
    var src = c.urls.length ? c.rest : txt;
    var det = I.extractDetailed(src);
    if (c.urls.length === 1 && !fromUrlBox && !$('url').value) { var u = httpUrl(c.urls[0]); if (u) $('url').value = u; }
    var hit = ['price', 'revenue', 'earnings', 'multiple'].some(function (k) { return det[k] != null; });
    if (!hit) {
      if (c.urls.length) showLinkHelp(c.urls[0]);
      say(c.urls.length ? URL_NOTE : 'No labeled numbers found. Include labels such as "Asking price", "Revenue" and "Cash flow" before the amounts. Or try a screenshot, or type the numbers in the boxes below.');
      calc(); return false;
    }
    return applyFound(det, det.notes.concat(c.urls.length ? ['(Numbers inside the link were ignored.)'] : []), '');
  }
  $('open').onclick = function () {
    var raw = $('url').value.trim();
    if (raw && !I.looksLikeUrl(raw)) { doImport(raw, true); return; }
    var u = httpUrl(raw);
    if (u) window.open(u, '_blank', 'noopener,noreferrer'); else say('Enter a valid HTTP(S) URL, or paste listing text.');
  };
  $('parse').onclick = function () { doImport($('paste').value, false); };
  // Pasting listing text fills the fields right away; pasting only a link shows the step-by-step prompt.
  function checkBox(el) {
    var v = el.value;
    if (I.looksLikeUrl(v)) { rememberLink(v); linkNote(); showLinkHelp(I.classify(v).urls[0]); return; }
    if (el.id === 'paste' && String(v).trim()) { doImport(v, false); return; }
    hideLinkHelp();
  }
  ['paste', 'url'].forEach(function (id) {
    var el = $(id); if (!el) return;
    el.addEventListener('paste', function (ev) {
      var cd = ev.clipboardData, files = cd && cd.files && cd.files.length ? cd.files : null;   // an image pasted into a text box goes to the screenshot reader
      if (files && S && S.isImage(files[0]) && !(cd.getData && cd.getData('text'))) { ev.preventDefault(); handleImage(files[0]); return; }
      setTimeout(function () { checkBox(el); }, 0);
    });
    el.addEventListener('input', function () {
      if (I.looksLikeUrl(el.value)) { rememberLink(el.value); linkNote(); showLinkHelp(I.classify(el.value).urls[0]); }
      else if (!I.looksLikeUrl($('paste').value) && !I.looksLikeUrl($('url').value)) hideLinkHelp();
    });
  });
  var bmLink = document.querySelector('#link-help a[href="#bookmark-setup"]');
  if (bmLink) bmLink.addEventListener('click', function (e) { e.preventDefault(); var d = $('bookmark-setup'); d.open = true; d.scrollIntoView({ block: 'center', behavior: 'smooth' }); });

  // ---- Option 1: screenshot (read in the browser with free open-source OCR, never uploaded) ----
  var busy = false, previewUrl = '';
  var KEYS3 = ['price', 'revenue', 'earnings'];
  function setProgress(stage, frac) { $('shot-stage').textContent = stage + '…'; $('shot-bar').value = Math.round(Math.max(0, Math.min(1, frac)) * 100); $('shot-pct').textContent = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%'; }
  // ---- On-screen diagnostics: a short step trail and an error code, so a screenshot of a failure says which step broke ----
  var BUILD = (document.querySelector('script[src*="/shot."]') || {}).src || '';
  BUILD = (BUILD.match(/shot\.([0-9a-f]{6,})\.js/) || [0, 'dev'])[1].slice(0, 6);
  var trail = [];
  function env() {
    var u = navigator.userAgent, m;
    if ((m = u.match(/OS (\d+)[_.](\d+)[^)]*\) AppleWebKit/)) && /iPhone|iPad|iPod/.test(u)) return 'iOS ' + m[1] + '.' + m[2] + (/CriOS/.test(u) ? ' Chrome' : /FxiOS/.test(u) ? ' Firefox' : /GSA|FBAN|FBAV|Instagram|Line\//.test(u) ? ' in-app' : ' Safari');
    if ((m = u.match(/Android (\d+)/))) return 'Android ' + m[1] + (/SamsungBrowser/.test(u) ? ' Samsung' : ' Chrome');
    if (/Edg\//.test(u)) return 'Edge'; if (/Firefox\//.test(u)) return 'Firefox'; if (/Chrome\//.test(u)) return 'Chrome'; if (/Safari\//.test(u)) return 'Safari'; return 'other';
  }
  function diag(t, reset) {
    if (reset) trail = []; trail.push(t); if (trail.length > 9) trail.splice(1, 1);
    var el = $('shot-diag'); if (!el) return;
    el.textContent = 'Check: ' + trail.join(' > ') + ' | ' + env() + ' | v' + BUILD; el.hidden = false;
  }
  var CODES = { E0: 'Something on this page failed to load.', E1: 'No photo came back from the picker.', E2: 'The photo could not be read from your phone.', E3: 'That file could not be opened as an image.', E4: 'The screenshot reader could not load.', E5: 'The screenshot reader took too long.', E6: 'The screenshot reader stopped while reading.', E7: 'No asking price, revenue or cash flow found in that image.' };
  function showFail(code, msg) {
    $('shot-err-code').textContent = code; $('shot-err-msg').textContent = msg || CODES[code] || CODES.E0;
    $('shot-error').hidden = false; diag('ERROR ' + code);
  }
  function hideFail() { $('shot-error').hidden = true; }
  // ---- Several screenshots: each is read in turn on this device; every box takes its number from the first image that has it ----
  var MAX_SHOTS = 10, shots = [], shotSeq = 0;
  var FIELD_NAMES = { price: 'Asking price', revenue: 'Revenue', earnings: 'Cash flow / SDE', ebitda: 'EBITDA', inventory: 'Inventory', ffe: 'FF&E', rent: 'Rent', established: 'Established', employees: 'Employees', multiple: 'Multiple' };
  var MERGE_KEYS = Object.keys(FIELD_NAMES);
  function isPic(file, fromPicker) { return !!file && !!S && (fromPicker && file.size > 0 && !/^(text|application)\//.test(file.type || '') || S.isImage(file)); }
  function shotNo(s) { return shots.indexOf(s) + 1; }
  function fmtVal(k, v) { return k === 'established' || k === 'employees' ? String(v) : k === 'multiple' ? v + 'x' : money(v); }
  function renderShots() {
    var list = $('shot-list'), q = $('shot-queue'); if (!list || !q) return;
    q.hidden = !shots.length; list.replaceChildren();
    shots.forEach(function (s, idx) {
      var li = document.createElement('li'); li.className = 'shot-item' + (s.status === 'error' ? ' bad' : '');
      var im = document.createElement('img'); im.alt = 'Image ' + (idx + 1); im.src = s.url; im.width = 64; im.height = 64;
      im.addEventListener('error', function () { im.hidden = true; ph.hidden = false; });
      var ph = document.createElement('span'); ph.className = 'shot-ph'; ph.textContent = (s.file.name.split('.').pop() || 'IMG').toUpperCase().slice(0, 4); ph.hidden = true;
      var info = document.createElement('span'); info.className = 'shot-meta';
      var t = document.createElement('strong'); t.textContent = 'Image ' + (idx + 1);
      var st = document.createElement('span'); st.className = 'shot-st';
      st.textContent = s.status === 'waiting' ? 'Waiting' : s.status === 'reading' ? 'Reading…' : s.status === 'error' ? 'Could not read (' + s.code + ')' : (s.count ? 'Found ' + s.count + (s.count === 1 ? ' number' : ' numbers') : 'No numbers found');
      info.append(t, st);
      var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'linkbtn shot-rm'; rm.textContent = 'Remove'; rm.setAttribute('aria-label', 'Remove image ' + (idx + 1));
      rm.disabled = s.status === 'reading';
      rm.addEventListener('click', function () { removeShot(s); });
      li.append(im, ph, info, rm); list.append(li);
    });
    var full = shots.length >= MAX_SHOTS;
    ['shot-more', 'shot-more-cam'].forEach(function (id) { var el = $(id); if (el) el.classList.toggle('off', full); });
    if ($('shot-count')) $('shot-count').textContent = shots.length + ' of ' + MAX_SHOTS + ' images';
  }
  function removeShot(s) {
    var k = shots.indexOf(s); if (k < 0 || s.status === 'reading') return;
    shots.splice(k, 1); try { URL.revokeObjectURL(s.url); } catch (e) { }
    diag('removed image ' + (k + 1)); renderShots(); applyMerged();
  }
  function clearShots() { shots.forEach(function (s) { try { URL.revokeObjectURL(s.url); } catch (e) { } }); shots = []; renderShots(); hideFail(); if ($('shot-sources')) $('shot-sources').textContent = ''; }
  // A new pick from the main buttons or drop zone starts a new listing; "Add another", "Take another photo" and pasting add to the current set.
  var appendNext = false, capNote = '';
  function addImages(files, fromPicker, append) {
    selectMethod('shot', false);
    files = Array.prototype.slice.call(files || []);
    var pics = files.filter(function (f) { return isPic(f, fromPicker); });
    if (!pics.length) { say('That file is not an image. Choose a screenshot or photo (PNG, JPG or iPhone HEIC), or use Paste text or Type numbers.'); return; }
    var room = (!append && !busy) ? MAX_SHOTS : MAX_SHOTS - shots.length, skipped = 0;
    if (pics.length > room) { skipped = pics.length - Math.max(0, room); pics = pics.slice(0, Math.max(0, room)); }
    if (!pics.length) { say('You already have ' + MAX_SHOTS + ' images, the most it reads at once. Remove one to add another.'); return; }
    if (!append && !busy && shots.length) { clearShots(); room = MAX_SHOTS; }
    hideLinkHelp(); hideFail();
    pics.forEach(function (f) { shots.push({ id: ++shotSeq, file: f, url: URL.createObjectURL(f), status: 'waiting', found: {}, notes: [], count: 0 }); });
    diag('added ' + pics.length + ' image' + (pics.length > 1 ? 's' : '') + ' (' + pics.map(function (f) { return (f.type || 'no-type').replace('image/', '') + ' ' + (Math.round((f.size || 0) / 10240) / 100) + 'MB'; }).join(', ') + ')');
    capNote = skipped ? 'Only the first ' + MAX_SHOTS + ' images are read; ' + skipped + ' not added.' : '';
    if (capNote) say(capNote);
    renderShots(); pump();
  }
  function handleImage(file, fromPicker) { addImages([file], fromPicker); }
  function pump() {
    if (busy) return;
    var s = shots.filter(function (x) { return x.status === 'waiting'; })[0];
    if (!s) { $('drop').hidden = false; $('shot-progress').hidden = true; finishAll(); return; }
    busy = true; s.status = 'reading'; renderShots();
    var n = shotNo(s), total = shots.length;
    var im = $('shot-preview'); if (im) { im.hidden = false; if (!im.__ok) { im.__ok = 1; im.addEventListener('error', function () { im.hidden = true; }); } im.src = s.url; }
    $('shot-progress').hidden = false; $('drop').hidden = true;   // the progress takes the drop zone's place, so it is always in view
    try { $('shot-progress').scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { }
    var label = total > 1 ? 'Image ' + n + ' of ' + total + ': ' : '';
    var prog = function (stage, frac) { setProgress(label + stage, frac); };
    prog('Opening your image', 0.02); say('Reading ' + (total > 1 ? 'image ' + n + ' of ' + total : 'your screenshot') + ' on this device. Nothing is uploaded.');
    diag('image ' + n);
    S.read(s.file, prog, function (text, pass) {
      var d = I.extractDetailed(I.normalizeOcr(text));
      Object.keys(d).forEach(function (k) { if (k === 'notes') { d.notes.forEach(function (x) { if (s.notes.indexOf(x) < 0) s.notes.push(x); }); } else if (s.found[k] == null) s.found[k] = d[k]; });
      return pass >= 1 && KEYS3.every(function (k) { return s.found[k] != null; });   // two reading passes always (a lone digit is easy to miss), a third only if a key number is still missing
    }, diag).then(function () {
      s.status = 'done'; s.count = MERGE_KEYS.filter(function (k) { return s.found[k] != null; }).length;
      diag('image ' + n + ' found ' + s.count);
    }, function (e) {
      s.status = 'error'; s.code = (e && e.code) || 'E6'; s.msg = e && e.code && e.message ? e.message : CODES[s.code];
      if (e && e.detail) diag('detail ' + e.detail); else if (e && !e.code && e.message) diag('detail ' + String(e.message).slice(0, 80));
      diag('image ' + n + ' ERROR ' + s.code);
    }).then(function () {
      busy = false; renderShots();
      if (shots.indexOf(s) >= 0 && s.status === 'done' && s.count) applyMerged();
      pump();
    });
  }
  function merge() {
    var out = { found: {}, from: {}, conflicts: {}, notes: [] };
    shots.forEach(function (s, idx) {
      if (s.status !== 'done') return;
      MERGE_KEYS.forEach(function (k) {
        var v = s.found[k]; if (v == null) return;
        if (out.found[k] == null) { out.found[k] = v; out.from[k] = idx + 1; if (k === 'earnings' && s.found.basis) out.found.basis = s.found.basis; if (k === 'rent' && s.found.rentPeriod) out.found.rentPeriod = s.found.rentPeriod; }
        else if (Math.abs(Number(v) - Number(out.found[k])) > 0.005 * Math.max(1, Math.abs(Number(out.found[k])))) (out.conflicts[k] = out.conflicts[k] || []).push({ n: idx + 1, v: v });
      });
      s.notes.forEach(function (x) { if (out.notes.indexOf(x) < 0) out.notes.push(x); });
    });
    return out;
  }
  function applyMerged() {
    var m = merge(), done = shots.filter(function (s) { return s.status === 'done'; }).length;
    if (!KEYS3.some(function (k) { return m.found[k] != null; })) return false;
    var cf = Object.keys(m.conflicts);
    var notes = m.notes.slice();
    if (cf.length) notes.push('Images disagree on ' + cf.map(function (k) { return FIELD_NAMES[k].toLowerCase(); }).join(', ') + '. The first image\'s number was used; check it.');
    applyFound(m.found, notes, shots.length > 1 ? done + ' screenshots' : 'your screenshot');
    var first = shots.filter(function (s) { return s.status === 'done' && s.count; })[0];
    if (first && $('found-img')) { var fi = $('found-img'); fi.hidden = false; if (!fi.__ok) { fi.__ok = 1; fi.addEventListener('error', function () { fi.hidden = true; }); } fi.src = first.url; }
    // Say where each number came from, and flag images that disagree.
    KEYS3.forEach(function (k) {
      var h = $('hint-' + k); if (!h || m.found[k] == null) return;
      if (m.conflicts[k]) { h.className = 'hint warn'; h.textContent = 'Image ' + m.from[k] + ' says ' + fmtVal(k, m.found[k]) + '; ' + m.conflicts[k].map(function (c) { return 'image ' + c.n + ' says ' + fmtVal(k, c.v); }).join('; ') + '. Check which is right.'; }
      else if (shots.length > 1) h.textContent = 'Found in image ' + m.from[k] + '. Check it.';
    });
    var src = $('shot-sources');
    if (src) src.textContent = shots.length > 1 ? 'Where each number came from: ' + MERGE_KEYS.filter(function (k) { return m.found[k] != null; }).map(function (k) { return FIELD_NAMES[k] + ' ' + fmtVal(k, m.found[k]) + ' (image ' + m.from[k] + (m.conflicts[k] ? ', differs from image ' + m.conflicts[k].map(function (c) { return c.n; }).join(', ') : '') + ')'; }).join(' · ') : '';
    diag('filled ' + KEYS3.filter(function (k) { return m.found[k] != null; }).length + '/3' + (cf.length ? ' conflicts ' + cf.join(',') : ''));
    return true;
  }
  function finishAll() {
    if (!shots.length) return;
    var cn = capNote; capNote = '';
    var tail = function () { if (cn) say($('status').textContent + ' ' + cn); };
    var m = merge(), errs = shots.filter(function (s) { return s.status === 'error'; });
    if (KEYS3.some(function (k) { return m.found[k] != null; })) {
      if (errs.length) say($('status').textContent + ' ' + errs.length + ' image' + (errs.length > 1 ? 's' : '') + ' could not be read (' + errs.map(function (s) { return 'image ' + shotNo(s) + ': ' + s.code; }).join(', ') + ').');
      tail(); return;
    }
    if (errs.length === shots.length) {
      var e = errs[errs.length - 1]; showFail(e.code, e.msg);
      say((e.msg ? e.msg + ' ' : '') + 'The screenshot could not be read (error ' + e.code + '). Try Paste text or Type numbers instead.');
    } else {
      showFail('E7');
      say('We could not find the numbers in ' + (shots.length > 1 ? 'those images' : 'that image') + '. Try a larger, sharper screenshot that shows the asking price and financials, or use Paste text or Type numbers.');
    }
    tail();
  }
  if ($('drop') && S) {
    var pickInput = $('shot-file'), camInput = $('shot-cam-file');
    var drop = $('drop');
    // "Take a photo" only makes sense on phones and tablets; on a computer the camera input just opens a file picker (or nothing), so it stays hidden.
    try { if ((navigator.maxTouchPoints || 0) > 0 || (window.matchMedia && matchMedia('(pointer:coarse)').matches)) { $('shot-cam').hidden = false; if ($('shot-more-cam')) $('shot-more-cam').hidden = false; } } catch (e) { }
    if ($('shot-clear')) $('shot-clear').addEventListener('click', function () { if (busy) { say('Wait for the current image to finish, then start over.'); return; } clearShots(); diag('start over', true); say('Cleared. Add a screenshot of the next listing.'); });
    [['shot-more', 'shot-file'], ['shot-more-cam', 'shot-cam-file']].forEach(function (x) { var el = $(x[0]); if (el) el.addEventListener('click', function (e) { if (shots.length >= MAX_SHOTS) { e.preventDefault(); say('You already have ' + MAX_SHOTS + ' images. Remove one to add another.'); return; } tapped($(x[1]), x[0]); appendNext = true; }); });
    // The two buttons are <label for=...> elements: the browser itself opens the picker on the tap, which iPhones always allow.
    // Everything else that opens the picker calls input.click() right inside the tap handler (no waiting first), which iPhones also allow.
    var waiting = null;
    function tapped(inp, how) {
      appendNext = false;
      inp.value = ''; hideFail(); diag('tap ' + how, true);
      waiting = { inp: inp, at: Date.now(), left: false };
    }
    function openPicker(inp, how) { tapped(inp, how); try { inp.click(); } catch (e) { diag('click blocked'); showFail('E1', 'The photo picker did not open. Tap "Choose a screenshot or photo" again.'); } }
    $('shot-pick').addEventListener('click', function (e) { e.stopPropagation(); tapped(pickInput, 'choose'); });
    $('shot-cam').addEventListener('click', function (e) { e.stopPropagation(); tapped(camInput, 'camera'); });
    [['shot-pick', pickInput, 'choose'], ['shot-cam', camInput, 'camera']].forEach(function (x) {
      $(x[0]).addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPicker(x[1], x[2] + ' key'); } });
    });
    drop.addEventListener('click', function (e) { if (e.target === drop || e.target.closest('.drop-h, .drop-sub')) openPicker(pickInput, 'drop zone'); });
    drop.addEventListener('keydown', function (e) { if (e.target === drop && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openPicker(pickInput, 'drop zone key'); } });
    // Tapping the "Screenshot" choice at the top opens the picker straight away (people expect it to do something).
    $('tab-shot').addEventListener('click', function () { if (!busy) openPicker(pickInput, 'screenshot tab'); });
    [pickInput, camInput].forEach(function (inp) {
      inp.addEventListener('change', function () { waiting = null; if (inp.files && inp.files[0]) { diag('picked ' + inp.files.length); var ap = appendNext; appendNext = false; addImages(inp.files, true, ap); } else { diag('picker closed, no file'); } });
      inp.addEventListener('cancel', function () { waiting = null; diag('picker cancelled'); });
    });
    // If the page comes back from the picker and no photo arrives, say so (E1) instead of doing nothing.
    function back() {
      if (!waiting || document.hidden) return; var w = waiting;
      setTimeout(function () { if (waiting === w && !(w.inp.files && w.inp.files.length)) { waiting = null; diag('back, no file'); showFail('E1', 'No photo came back from the picker. If you picked one, try again or take a screenshot of it first.'); } }, 1500);
    }
    window.addEventListener('focus', function () { if (waiting && waiting.left) back(); });
    window.addEventListener('blur', function () { if (waiting) { waiting.left = true; diag('picker open'); } });
    document.addEventListener('visibilitychange', function () { if (!waiting) return; if (document.hidden) { waiting.left = true; diag('picker open'); } else back(); });
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
    drop.addEventListener('drop', function (e) { var fs = e.dataTransfer && e.dataTransfer.files; if (fs && fs.length) addImages(fs); else say('Drop an image file (a screenshot or photo).'); });
    // Dropping a file anywhere else on the page must not navigate away from the analyzer.
    window.addEventListener('dragover', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) e.preventDefault(); });
    window.addEventListener('drop', function (e) { if (e.target && e.target.closest && e.target.closest('#drop')) return; var fs = e.dataTransfer && e.dataTransfer.files; if (fs && fs.length) { e.preventDefault(); addImages(fs, false, !!(e.target && e.target.closest && e.target.closest('#shot-queue'))); } });
    // Ctrl/Cmd+V with an image on the clipboard works anywhere on the page.
    document.addEventListener('paste', function (e) {
      if (e.defaultPrevented) return; var cd = e.clipboardData; if (!cd) return;
      var fl = []; if (cd.files && cd.files.length) fl = Array.prototype.slice.call(cd.files); else if (cd.items) { for (var i = 0; i < cd.items.length; i++) if (cd.items[i].kind === 'file' && /^image\//.test(cd.items[i].type)) fl.push(cd.items[i].getAsFile()); }
      fl = fl.filter(function (f) { return f && S.isImage(f); }); if (fl.length) { e.preventDefault(); addImages(fl, false, true); }
    });
  }

  // ---- Option 3: type the numbers (the three big boxes) ----
  if ($('key-fields')) $('key-fields').addEventListener('change', function (ev) {
    var el = ev.target, id = el && el.id, a = id && KEY[id] ? read() : null;
    if (a && isFinite(a[id]) && /[kKmM]\s*$/.test(el.value)) { el.value = a[id]; if (typeof lastGood !== 'undefined') lastGood[id] = String(a[id]); }
    if (fixSeller()) { say('The example seller note in step 3 was set to $0 because it was larger than this price.'); calc(); }
  });
  if ($('looks-right')) $('looks-right').onclick = function () { $('results').scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  // Bookmark-button import (secondary): #import=<encoded listing text>[&src=<encoded listing url>]. The fragment never reaches our server.
  // Browser extension hand-off: #deal=1&price=...&title=... with numbers the visitor already checked in the extension popup.
  function importFromDealHash() {
    var d = I.parseDealHash ? I.parseDealHash(location.hash) : null;
    if (!d) return false;
    try { history.replaceState(null, '', location.pathname + location.search + '#calculator'); } catch (e) { }
    selectMethod('type', false);
    if (d.src) { var su = httpUrl(d.src); if (su) $('url').value = su; }
    var name = [d.title, d.location].filter(Boolean).join(' (') + (d.title && d.location ? ')' : '');
    if (name && $('deal-name')) $('deal-name').value = name.slice(0, 100);
    var found = {}; Object.keys(d).forEach(function (k) { if (typeof d[k] === 'number') found[k] = d[k]; });
    if (found.ebitda && !found.earnings) { found.earnings = found.ebitda; found.basis = 'EBITDA'; }
    var ok = applyFound(found, d.location ? ['Location: ' + d.location + '.'] : [], 'the browser extension');
    if (!ok) { say('The extension did not send an asking price, revenue or cash flow. Type them in below.'); var kn = $('key-numbers'); if (kn) kn.scrollIntoView({ block: 'start' }); }
    return true;
  }
  function importFromHash() {
    if (importFromDealHash()) return true;
    var got = I.parseImportHash ? I.parseImportHash(location.hash) : null;
    if (!got) return false;
    try { history.replaceState(null, '', location.pathname + location.search + '#calculator'); } catch (e) { }
    selectMethod('text', false);
    if (got.src) { var su = httpUrl(got.src); if (su) $('url').value = su; }   // the page the bookmark button was tapped on
    $('paste').value = got.text;
    var ok = doImport(got.text, false);
    if (ok) say('Bookmark button: ' + $('status').textContent);
    if (!ok) { var sec = $('calculator'); if (sec) sec.scrollIntoView({ block: 'start' }); }
    return true;
  }
  window.addEventListener('hashchange', importFromHash);

  // ---- Sample listing (the "1-Click Import" demo on the home page, and /?demo=1) ----
  // Illustrative example only. Fills the same boxes an imported listing would, with example SBA 7(a)-style loan terms.
  var SAMPLE = { title: 'Example: Established Commercial HVAC Service Business', price: 850000, revenue: 1420000, earnings: 310000, inventory: 45000, established: 2014, basis: 'SDE / owner benefit' };
  function loadSample(opts) {
    noScroll = !!(opts && opts.scroll === false);
    selectMethod('type', false);
    setVals(defaults); setVals({ down: 10, rate: 10.5, term: 10, salary: 120000 });
    if ($('deal-name')) $('deal-name').value = SAMPLE.title;
    if ($('url')) $('url').value = '';
    applyFound({ price: SAMPLE.price, revenue: SAMPLE.revenue, earnings: SAMPLE.earnings, inventory: SAMPLE.inventory, established: SAMPLE.established, basis: SAMPLE.basis }, ['This is an illustrative example, not a real listing.'], 'the sample listing');
    if ($('key-h')) $('key-h').textContent = '2. Sample listing loaded. Your three key numbers';
    if ($('sample-banner')) $('sample-banner').hidden = false;
    var kn = $('key-numbers'); if (kn && !noScroll) kn.scrollIntoView({ block: 'start', behavior: 'smooth' });
    noScroll = false;
  }
  function clearSample() {
    setVals(defaults);
    ['price', 'revenue', 'earnings'].forEach(function (k) { $(k).value = ''; $(k).classList.remove('found'); lastGood[k] = ''; var h = $('hint-' + k); if (h) { h.textContent = ''; h.className = 'hint'; } });
    EXTRA.forEach(function (x) { var el = $('x-' + x[0]), lab = el && el.closest('label'); if (el) { el.value = ''; if (lab) lab.hidden = true; } });
    if ($('found-card')) $('found-card').hidden = true;
    if ($('deal-name')) $('deal-name').value = '';
    if ($('sample-banner')) $('sample-banner').hidden = true;
    if ($('key-h')) $('key-h').textContent = '2. Your three key numbers';
    if ($('example-note')) $('example-note').hidden = true;
    say('Sample cleared. Type your own asking price, revenue and cash flow below, or use a screenshot or pasted text.');
    calc(); $('price').focus({ preventScroll: true });
  }
  if ($('sample-clear')) $('sample-clear').onclick = clearSample;
  window.BDA.loadSample = loadSample;

  // Bookmark button setup: the draggable link carries the javascript: code; clicking it here only explains what to do.
  (function () {
    var bm = $('bookmarklet'); if (!bm || !I.bookmarkletSource) return;
    var code = I.bookmarkletSource(location.origin + '/');
    bm.setAttribute('href', code);
    bm.addEventListener('click', function (e) { e.preventDefault(); $('bm-msg').textContent = 'Drag this button to your bookmarks bar, or use "Copy button code" and follow the steps for your device below.'; });
    var cp = $('copy-bm');
    if (cp) cp.onclick = function () {
      var done = function () { $('bm-msg').textContent = 'Button code copied. Now follow the steps for your device below.'; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done, fallback); else fallback();
      function fallback() {
        var t = document.createElement('textarea'); t.value = code; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
        document.body.appendChild(t); t.select(); var okc = false; try { okc = document.execCommand('copy'); } catch (e) { } t.remove();
        if (okc) done(); else $('bm-msg').textContent = 'Copy did not work in this browser. Press and hold the button, or drag it to your bookmarks bar.';
      }
    };
  })();

  // A link dropped into a number field: keep the previous number and explain, so the calculator never goes blank.
  var NUM_NOTE = 'That field takes numbers only, so nothing was changed.';
  var lastGood = {};
  SPECS.forEach(function (s) { lastGood[s[0]] = $(s[0]).value; });
  SPECS.forEach(function (s) {
    var el = $(s[0]), rejectRun = false, rejected = '';
    el.addEventListener('paste', function (ev) {
      var t = (ev.clipboardData || window.clipboardData); t = t ? t.getData('text') : '';
      if (t && !/^\s*[-+]?[\d\s,.$]+\s*$/.test(t)) { ev.preventDefault(); if (I.isUrl(t)) { if (!$('paste').value) $('paste').value = t.trim(); linkNote(); } else say(NUM_NOTE); }
    });
    el.addEventListener('drop', function (ev) {
      var t = ev.dataTransfer ? ev.dataTransfer.getData('text') : '';
      if (t && !/^\s*[-+]?[\d\s,.$]+\s*$/.test(t)) { ev.preventDefault(); I.isUrl(t) ? linkNote() : say(NUM_NOTE); }
    });
    el.addEventListener('beforeinput', function (ev) {
      var d = ev.data;
      if (!d || ev.inputType.indexOf('delete') === 0) return;
      var numeric = /^[\d\s,.$]+$/.test(d), sign = /^[-+]$/.test(d);
      if (!rejectRun && KEY[s[0]] && /^[kKmM]$/.test(d) && /\d[\s]*$/.test(el.value) && !/[kKmM]\s*$/.test(el.value)) { rejectRun = false; rejected = ''; return; }   // 450k and 1.2M are fine in the three key boxes
      if (rejectRun && (/^[\d.$,]$/.test(d) || (sign && rejected !== ''))) { ev.preventDefault(); rejected += d; return; }   // digits/dots that are part of a link or word being typed
      if (numeric || sign) { rejectRun = false; rejected = ''; return; }   // digits, decimal point, separators and a minus sign
      ev.preventDefault(); rejectRun = true; rejected += d;
      if (I.isUrl(rejected) && !$('paste').value) $('paste').value = rejected.trim();
      I.isUrl(rejected) ? linkNote() : say(NUM_NOTE);
    });
    el.addEventListener('blur', function () { rejectRun = false; rejected = ''; if (el.value.trim() === '' || el.value.trim() === '-') { el.value = lastGood[s[0]]; calc(); } });
    el.addEventListener('input', function () {
      var v = el.value, c = v.replace(/[\s,$]/g, '');
      if (I.isUrl(v)) { if (!$('paste').value) $('paste').value = v.trim(); el.value = lastGood[s[0]]; linkNote(); calc(); return; }
      if (KEY[s[0]] && /^[-+]?(\d+\.?\d*|\.\d+)[kKmM]$/.test(c)) return;   // calc() reads the K / M suffix; the box is tidied when you leave it
      if (c !== '' && c !== '-' && c !== '+' && !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(c)) { el.value = lastGood[s[0]]; say(NUM_NOTE); calc(); return; }
      if (c !== v) el.value = c;
    });
    el.addEventListener('change', function () { if (el.value.trim() !== '') lastGood[s[0]] = el.value; });
  });

  // ---- Saved deals (cloud when logged in, otherwise this browser only) ----
  var cloud = [];
  function loadDeal(d) { setVals(d.values); $('url').value = httpUrl(d.url); if ($('deal-name')) $('deal-name').value = d.name || ''; if (d.basis) $('basis').value = d.basis; calc(); $('results').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  function savedList() {
    var user = window.BDA.user;
    return user ? cloud.map(function (d) { return Object.assign({}, d, { local: false }); })
      : window.BDA.localDeals().map(function (d, i) { return Object.assign({}, d, { id: i, name: d.name || d.url || 'Deal ' + (i + 1), local: true }); });
  }
  function dealStats(d) {
    var v = d.values || {}, a = {}; SPECS.forEach(function (sp) { var n = Number(String(v[sp[0]] == null ? '' : v[sp[0]]).replace(/[\s,$]/g, '')); a[sp[0]] = isFinite(n) && String(v[sp[0]]).trim() !== '' ? n : sp[2]; });
    var m = C.model(a); if (m.error) return null;
    return { m: m, rating: C.rate(m) };
  }
  function fmtDate(d) {
    var t = d.savedAt || d.created_at || d.updated_at; if (!t) return '';
    var dt = new Date(typeof t === 'number' && t < 1e12 ? t * 1000 : t); if (isNaN(dt.getTime())) return '';
    return dt.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
  function listingLink(url, text) {
    var u = httpUrl(url); if (!u) return null;
    var a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.className = 'view-listing'; a.textContent = text; return a;
  }
  function deleteSaved(d) {
    if (!d.local) { window.BDA.api('DELETE', 'deals/' + d.id).then(refreshCloud).catch(function (e) { $('save-msg').textContent = e.message; }); }
    else { var x = window.BDA.localDeals(); x.splice(d.id, 1); window.BDA.setLocalDeals(x); renderSaved(); }
  }
  function renderDrawer(list, user) {
    var box = $('drawer-list'); if (!box) return;
    var note = $('drawer-note'); if (note) note.textContent = user ? 'Saved to your account, so you can open them on any device.' : 'Saved deals stay in this browser on this device.';
    var rows = list.map(function (d) {
      var card = document.createElement('article'); card.className = 'deal-card';
      var top = document.createElement('div'); top.className = 'deal-card-top';
      var nm = document.createElement('strong'); nm.className = 'deal-card-name'; nm.textContent = d.name; top.append(nm);
      var st = dealStats(d);
      if (st && st.rating) { var pill = document.createElement('span'); pill.className = 'rating-pill rating-small rating-' + st.rating.tier; pill.textContent = st.rating.label; top.append(pill); }
      card.append(top);
      var meta = document.createElement('dl'); meta.className = 'deal-card-meta';
      var v = d.values || {};
      [['Asking price', v.price != null && v.price !== '' ? F.money(Number(String(v.price).replace(/[\s,$]/g, ''))) : 'N/A'],
       ['SDE / cash flow', v.earnings != null && v.earnings !== '' ? F.money(Number(String(v.earnings).replace(/[\s,$]/g, ''))) : 'N/A'],
       ['DSCR', st && isFinite(st.m.dscr) ? F.ratio(st.m.dscr) + 'x' : 'N/A'],
       ['Saved', fmtDate(d) || 'n/a']].forEach(function (kv) { var w = document.createElement('div'); var dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = kv[0]; dd.textContent = kv[1]; w.append(dt, dd); meta.append(w); });
      card.append(meta);
      var acts = document.createElement('div'); acts.className = 'deal-card-acts';
      var ld = document.createElement('button'); ld.type = 'button'; ld.className = 'btn small'; ld.textContent = 'Load'; ld.onclick = function () { loadDeal(d); closeDrawer(); }; acts.append(ld);
      var del = document.createElement('button'); del.type = 'button'; del.className = 'btn small ghost'; del.textContent = 'Delete'; del.onclick = function () { deleteSaved(d); }; acts.append(del);
      var lk = listingLink(d.url, 'View listing \u2197'); if (lk) acts.append(lk);
      card.append(acts); return card;
    });
    box.replaceChildren.apply(box, rows.length ? rows : [Object.assign(document.createElement('p'), { className: 'muted', textContent: 'No saved deals yet. Use "Save deal" in section 4 to keep the deal you are working on.' })]);
  }
  var drawerOpener = null;
  function openDrawer() {
    var dr = $('saved-drawer'); if (!dr) return;
    drawerOpener = document.activeElement; dr.hidden = false; $('drawer-backdrop').hidden = false; document.body.classList.add('drawer-open');
    renderSaved(); $('drawer-close').focus();
  }
  function closeDrawer() {
    var dr = $('saved-drawer'); if (!dr || dr.hidden) return;
    dr.hidden = true; $('drawer-backdrop').hidden = true; document.body.classList.remove('drawer-open');
    if (drawerOpener && drawerOpener.focus) drawerOpener.focus();
  }
  if ($('nav-saved')) { $('nav-saved').hidden = false; $('nav-saved').onclick = openDrawer; }
  if ($('drawer-close')) $('drawer-close').onclick = closeDrawer;
  if ($('drawer-backdrop')) $('drawer-backdrop').onclick = closeDrawer;
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawer(); });

  function renderSaved() {
    var user = window.BDA.user, box = $('saved');
    var list = savedList();
    $('saved-title').textContent = user ? 'Your saved deals' : 'Saved on this device';
    var rows = list.map(function (d) {
      var row = document.createElement('div'); row.className = 'saved-row';
      var nm = document.createElement('span'); nm.textContent = d.name; row.append(nm);
      var st = dealStats(d);
      if (st && st.rating) { var pill = document.createElement('span'); pill.className = 'rating-pill rating-small rating-' + st.rating.tier; pill.textContent = st.rating.label; row.append(pill); }
      var lk = listingLink(d.url, 'View listing \u2197'); if (lk) row.append(lk);
      var b = document.createElement('button'); b.className = 'btn small ghost'; b.textContent = 'Load'; b.onclick = function () { loadDeal(d); }; row.append(b);
      var del = document.createElement('button'); del.className = 'btn small ghost'; del.textContent = 'Delete'; del.onclick = function () { deleteSaved(d); }; row.append(del); return row;
    });
    box.replaceChildren.apply(box, rows.length ? rows : [Object.assign(document.createElement('p'), { className: 'muted', textContent: 'No saved deals yet.' })]);
    var cnt = $('saved-count'); if (cnt) cnt.textContent = String(list.length);
    var nb = $('nav-saved'); if (nb) nb.setAttribute('aria-label', 'Saved deals (' + list.length + ')');
    renderDrawer(list, user);
    var hint = $('guest-hint'); if (hint) hint.hidden = !!user;
    var acct = $('account-link'); if (acct) acct.hidden = !user;
  }
  function refreshCloud() { return window.BDA.api('GET', 'deals').then(function (j) { cloud = j.deals; renderSaved(); }).catch(function () { cloud = []; renderSaved(); }); }
  function defaultDealName() {
    var p = read().price;
    return 'Deal' + (isFinite(p) && p > 0 ? ' \u00b7 ' + F.money(p) + ' asking' : '') + ' \u00b7 ' + new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  function saveDeal(quick) {
    var msg = $('save-msg'), q = $('save-quick-msg'); msg.textContent = ''; if (q) q.textContent = '';
    if (!last || last.error) { msg.textContent = 'Fix the inputs before saving.'; if (q) q.textContent = 'Enter an asking price and cash flow before saving.'; return; }
    var name = $('deal-name').value.trim() || defaultDealName();
    if ($('deal-name').value.trim() === '') $('deal-name').value = name;
    var body = { name: name, industry: industry, url: httpUrl($('url').value), basis: $('basis').value, values: read() };
    var done = function (t) { msg.textContent = t; if (q) { q.textContent = 'Saved!'; setTimeout(function () { if (q.textContent === 'Saved!') q.textContent = ''; }, 2500); } };
    if (window.BDA.user) {
      window.BDA.api('POST', 'deals', body).then(function () { done('Saved to your account.'); return refreshCloud(); }).catch(function (e) { msg.textContent = e.message; });
    } else {
      var x = window.BDA.localDeals(); x.push({ name: name, url: body.url, basis: body.basis, values: body.values, savedAt: new Date().toISOString() }); window.BDA.setLocalDeals(x);
      done('Saved on this device. Create a free account to keep deals on any device and compare them.'); renderSaved();
    }
  }
  if ($('save-quick')) $('save-quick').onclick = function () { saveDeal(true); };
  $('save').onclick = saveDeal;
  $('deal-name').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); saveDeal(); } });
  window.BDA.onAuth(function (u) { if (u) refreshCloud(); else { cloud = []; renderSaved(); } });

  // ---- Export (CSV) and print ----
  function q(v) { var s = String(v); if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }
  $('export').onclick = function () {
    if (!last || last.error) { $('save-msg').textContent = 'Fix the inputs before exporting.'; return; }
    var rows = [['Business Acquisition Deal Analyzer export'], ['Earnings basis', $('basis').value]];
    var lu = httpUrl($('url').value); if (lu) rows.push(['Listing URL', lu]);
    if ($('deal-name') && $('deal-name').value.trim()) rows.push(['Deal name', $('deal-name').value.trim()]);
    rows.push([], ['Inputs']);
    SPECS.forEach(function (s) { rows.push([s[1], $(s[0]).value]); });
    rows.push([], ['Results']); last.rows.forEach(function (r) { rows.push(r.slice(0, 2)); });
    rows.push([], ['Five-year projection'], ['Year', 'Revenue', 'Cash after debt']); last.projection.forEach(function (p) { rows.push([p.year, Math.round(p.revenue), Math.round(p.cash)]); });
    rows.push([], ['Loan amortization (bank + seller note)'], ['Year', 'Payments', 'Interest', 'Principal', 'Ending balance']); last.amort.forEach(function (p) { rows.push([p.year, Math.round(p.payment), Math.round(p.interest), Math.round(p.principal), Math.round(p.balance)]); });
    rows.push([], ['Educational estimates only. Not financial advice.']);
    var blob = new Blob([rows.map(function (r) { return r.map(q).join(','); }).join('\r\n')], { type: 'text/csv' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'deal-analysis.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  };
  $('print').onclick = function () { window.print(); };
  $('reset').onclick = function () { setVals(defaults); calc(); };

  // ---- Treasury context ----
  fetch('/data/rates.json').then(function (r) { return r.json(); }).then(function (d) {
    if (!d || !isFinite(d.rate)) throw 0;
    var ch = d.change_bps == null ? '' : ' (' + (d.change_bps > 0 ? '+' : '') + d.change_bps + ' bps vs ' + d.prev_date + ')';
    $('macro').textContent = 'US Treasury 10-year yield: ' + d.rate + '% on ' + d.date + ch + '. Source: US Department of the Treasury.';
  }).catch(function () { $('macro').textContent = 'Treasury rate unavailable. Use your actual lender quote.'; });

  // ---- Prefill: ?price=...&revenue=... or a deal chosen on the account page ----
  var qs = new URLSearchParams(location.search);
  SPECS.forEach(function (s) { if (qs.has(s[0]) && isFinite(Number(qs.get(s[0])))) $(s[0]).value = Number(qs.get(s[0])); });
  try { var pend = sessionStorage.getItem('bda_load'); if (pend) { sessionStorage.removeItem('bda_load'); loadDeal(JSON.parse(pend)); } } catch (e) { }
  window.BDA.getModel = function () { return last; };
  calc(); renderSaved();
  importFromHash();
  if (qs.get('demo') === '1') { try { history.replaceState(null, '', location.pathname + '#calculator'); } catch (e) { } loadSample(); }
})();
