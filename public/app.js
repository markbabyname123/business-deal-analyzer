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

  function calc() {
    var a = read(), m = C.model(a); last = m;
    if (m.error) { $('results').textContent = m.error; $('projection').replaceChildren(); $('amort').replaceChildren(); $('risk').textContent = ''; if ($('live')) $('live').textContent = m.error; return; }
    var rows = [['Annual cash after debt', F.money(m.cash)], ['Monthly debt payment', F.money(m.monthly)], ['Total cash invested', F.money(m.equity)],
      ['Cash-on-cash return', isFinite(m.cashOnCash) ? F.ratio(m.cashOnCash) + '%' : 'N/A'], ['Debt coverage (DSCR)', isFinite(m.dscr) ? F.ratio(m.dscr) + 'x' : 'N/A'],
      ['Price / earnings', isFinite(m.priceToEarnings) ? F.ratio(m.priceToEarnings) + 'x' : 'N/A'], ['Earnings margin', isFinite(m.margin) ? F.ratio(m.margin) + '%' : 'N/A'],
      ['Assumed valuation', F.money(m.valuation)], ['Stress cash flow', F.money(m.downside)], ['Target-return offer ceiling', F.money(m.maxOffer)],
      ['Payback years', isFinite(m.payback) ? F.ratio(m.payback) : 'N/A']];
    m.rows = rows;
    if ($('live')) {
      var lv = [['Cash left after loan payments, per year', F.money(m.cash)], ['Cash-on-cash return', isFinite(m.cashOnCash) ? F.ratio(m.cashOnCash) + '%' : 'N/A'], ['Debt coverage', isFinite(m.dscr) ? F.ratio(m.dscr) + 'x' : 'N/A']];
      $('live').replaceChildren.apply($('live'), lv.map(function (r) { var b = document.createElement('div'); b.className = 'livebox'; b.textContent = r[0]; var t = document.createElement('strong'); t.textContent = r[1]; b.append(t); return b; }));
    }
    $('results').replaceChildren.apply($('results'), rows.map(function (r) {
      var b = document.createElement('div'); b.className = 'metric'; b.textContent = r[0]; var t = document.createElement('strong'); t.textContent = r[1]; b.append(t); return b;
    }));
    $('risk').textContent = m.notes.join(' ');
    $('projection').replaceChildren.apply($('projection'), m.projection.map(function (p) { return tr([p.year, F.money(p.revenue), F.money(p.cash)]); }));
    $('amort').replaceChildren.apply($('amort'), m.amort.map(function (p) { return tr([p.year, F.money(p.payment), F.money(p.interest), F.money(p.principal), F.money(p.balance)]); }));
  }
  $('fields').addEventListener('input', calc);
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
  function applyFound(found, notes, source) {
    var names = [], missing = [], keys = ['price', 'revenue', 'earnings'];
    keys.concat(['multiple']).forEach(function (k) {
      var el = $(k), h = $('hint-' + k);
      if (el) el.classList.remove('found');
      if (h) { h.textContent = ''; h.className = 'hint'; }
      if (found[k] != null && el) { el.value = k === 'multiple' ? found[k] : Number(found[k]).toLocaleString('en-US'); if (typeof lastGood !== 'undefined') lastGood[k] = el.value; names.push(LABELS3[k]); if (k !== 'multiple') { el.classList.add('found'); if (h) { h.textContent = 'Found. Check it.'; h.className = 'hint ok'; } } }
      else if (k !== 'multiple' && h) { h.textContent = 'Not found. Please type it.'; h.className = 'hint warn'; missing.push(LABELS3[k]); }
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
    var kn = $('key-numbers'); if (kn && names.length) kn.scrollIntoView({ block: 'start', behavior: 'smooth' });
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
  function handleImage(file, fromPicker) {
    selectMethod('shot', false);
    if (!file || !S || !(fromPicker && file.size > 0 && !/^(text|application)\//.test(file.type || '') || S.isImage(file))) { say('That file is not an image. Choose a screenshot or photo (PNG, JPG or iPhone HEIC), or use Paste text or Type numbers.'); return; }
    if (busy) { say('Still reading the first screenshot. One moment.'); return; }
    busy = true; hideLinkHelp(); diag('file ' + ((file.type || 'no-type').replace('image/', '')) + ' ' + (Math.round((file.size || 0) / 10240) / 100) + 'MB');
    if (previewUrl) { try { URL.revokeObjectURL(previewUrl); } catch (e) { } }
    previewUrl = URL.createObjectURL(file);
    ['shot-preview', 'found-img'].forEach(function (id) { var im = $(id); if (im) { im.hidden = false; if (!im.__ok) { im.__ok = 1; im.addEventListener('error', function () { im.hidden = true; }); } } });   // a HEIC photo cannot be shown by most browsers; hide the broken thumbnail rather than show alt text
    $('shot-preview').src = previewUrl; if ($('found-img')) $('found-img').src = previewUrl;
    $('shot-progress').hidden = false; hideFail(); $('drop').hidden = true;   // the progress takes the drop zone's place, so it is always in view
    try { $('shot-progress').scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { }
    setProgress('Opening your image', 0.02); say('Reading your screenshot on this device. Nothing is uploaded.');
    var merged = {}, notes = [];
    S.read(file, setProgress, function (text, pass) {
      var d = I.extractDetailed(I.normalizeOcr(text));
      Object.keys(d).forEach(function (k) { if (k === 'notes') { d.notes.forEach(function (n) { if (notes.indexOf(n) < 0) notes.push(n); }); } else if (merged[k] == null) merged[k] = d[k]; });
      return pass >= 1 && KEYS3.every(function (k) { return merged[k] != null; });   // two reading passes always (a lone digit is easy to miss), a third only if a key number is still missing
    }, diag).then(function () {
      busy = false; $('drop').hidden = false; $('shot-progress').hidden = true;
      if (!KEYS3.some(function (k) { return merged[k] != null; })) {
        showFail('E7');
        say('We could not find the numbers in that image. Try a larger, sharper screenshot that shows the asking price and financials, or use Paste text or Type numbers.');
        return;
      }
      diag('filled ' + KEYS3.filter(function (k) { return merged[k] != null; }).length + '/3');
      applyFound(merged, notes, 'your screenshot');
    }).catch(function (e) {
      busy = false; $('drop').hidden = false; $('shot-progress').hidden = true;
      var code = (e && e.code) || 'E6'; if (e && e.detail) diag('detail ' + e.detail); else if (e && !e.code && e.message) diag('detail ' + String(e.message).slice(0, 80));
      showFail(code, e && e.code && e.message ? e.message : CODES[code]);
      say((e && e.code && e.message ? e.message + ' ' : '') + 'The screenshot could not be read (error ' + code + '). Try Paste text or Type numbers instead.');
    });
  }
  if ($('drop') && S) {
    var pickInput = $('shot-file'), camInput = $('shot-cam-file');
    var drop = $('drop');
    // "Take a photo" only makes sense on phones and tablets; on a computer the camera input just opens a file picker (or nothing), so it stays hidden.
    try { if ((navigator.maxTouchPoints || 0) > 0 || (window.matchMedia && matchMedia('(pointer:coarse)').matches)) $('shot-cam').hidden = false; } catch (e) { }
    // The two buttons are <label for=...> elements: the browser itself opens the picker on the tap, which iPhones always allow.
    // Everything else that opens the picker calls input.click() right inside the tap handler (no waiting first), which iPhones also allow.
    var waiting = null;
    function tapped(inp, how) {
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
      inp.addEventListener('change', function () { waiting = null; if (inp.files && inp.files[0]) { diag('picked'); handleImage(inp.files[0], true); } else { diag('picker closed, no file'); } });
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
    drop.addEventListener('drop', function (e) { var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) handleImage(f); else say('Drop an image file (a screenshot or photo).'); });
    // Dropping a file anywhere else on the page must not navigate away from the analyzer.
    window.addEventListener('dragover', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) e.preventDefault(); });
    window.addEventListener('drop', function (e) { if (e.target && e.target.closest && e.target.closest('#drop')) return; var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) { e.preventDefault(); if (S.isImage(f)) handleImage(f); } });
    // Ctrl/Cmd+V with an image on the clipboard works anywhere on the page.
    document.addEventListener('paste', function (e) {
      if (e.defaultPrevented) return; var cd = e.clipboardData; if (!cd) return;
      var f = null; if (cd.files && cd.files.length) f = cd.files[0]; else if (cd.items) { for (var i = 0; i < cd.items.length; i++) if (cd.items[i].kind === 'file' && /^image\//.test(cd.items[i].type)) { f = cd.items[i].getAsFile(); break; } }
      if (f && S.isImage(f)) { e.preventDefault(); handleImage(f); }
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
  function importFromHash() {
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
  function loadDeal(d) { setVals(d.values); $('url').value = d.url || ''; if (d.basis) $('basis').value = d.basis; calc(); $('results').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  function renderSaved() {
    var box = $('saved'), user = window.BDA.user;
    var list = user ? cloud : window.BDA.localDeals().map(function (d, i) { return { id: i, name: d.name || d.url || 'Deal ' + (i + 1), values: d.values, url: d.url, basis: d.basis, local: true }; });
    $('saved-title').textContent = user ? 'Your saved deals' : 'Saved on this device';
    var rows = list.map(function (d) {
      var row = document.createElement('div'); row.className = 'saved-row';
      var nm = document.createElement('span'); nm.textContent = d.name; row.append(nm);
      var b = document.createElement('button'); b.className = 'btn small ghost'; b.textContent = 'Load'; b.onclick = function () { loadDeal(d); }; row.append(b);
      var del = document.createElement('button'); del.className = 'btn small ghost'; del.textContent = 'Delete'; del.onclick = function () {
        if (user) { window.BDA.api('DELETE', 'deals/' + d.id).then(refreshCloud).catch(function (e) { $('save-msg').textContent = e.message; }); }
        else { var x = window.BDA.localDeals(); x.splice(d.id, 1); window.BDA.setLocalDeals(x); renderSaved(); }
      }; row.append(del); return row;
    });
    box.replaceChildren.apply(box, rows.length ? rows : [Object.assign(document.createElement('p'), { className: 'muted', textContent: 'No saved deals yet.' })]);
    var hint = $('guest-hint'); if (hint) hint.hidden = !!user;
    var acct = $('account-link'); if (acct) acct.hidden = !user;
  }
  function refreshCloud() { return window.BDA.api('GET', 'deals').then(function (j) { cloud = j.deals; renderSaved(); }).catch(function () { cloud = []; renderSaved(); }); }
  function saveDeal() {
    var msg = $('save-msg'); msg.textContent = '';
    if (!last || last.error) { msg.textContent = 'Fix the inputs before saving.'; return; }
    var name = $('deal-name').value.trim();
    if (!name) { msg.textContent = 'Give the deal a name first.'; $('deal-name').focus(); return; }
    var body = { name: name, industry: industry, url: $('url').value, basis: $('basis').value, values: read() };
    if (window.BDA.user) {
      window.BDA.api('POST', 'deals', body).then(function () { msg.textContent = 'Saved to your account.'; $('deal-name').value = ''; return refreshCloud(); }).catch(function (e) { msg.textContent = e.message; });
    } else {
      var x = window.BDA.localDeals(); x.push({ name: name, url: body.url, basis: body.basis, values: body.values }); window.BDA.setLocalDeals(x);
      msg.textContent = 'Saved on this device. Create a free account to keep deals on any device and compare them.'; $('deal-name').value = ''; renderSaved();
    }
  }
  $('save').onclick = saveDeal;
  $('deal-name').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); saveDeal(); } });
  window.BDA.onAuth(function (u) { if (u) refreshCloud(); else { cloud = []; renderSaved(); } });

  // ---- Export (CSV) and print ----
  function q(v) { var s = String(v); if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }
  $('export').onclick = function () {
    if (!last || last.error) { $('save-msg').textContent = 'Fix the inputs before exporting.'; return; }
    var rows = [['Business Acquisition Deal Analyzer export'], ['Earnings basis', $('basis').value], ['Listing URL', $('url').value], [], ['Inputs']];
    SPECS.forEach(function (s) { rows.push([s[1], $(s[0]).value]); });
    rows.push([], ['Results']); last.rows.forEach(function (r) { rows.push(r); });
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
})();
