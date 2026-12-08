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

  SPECS.forEach(function (s) {
    var l = document.createElement('label'); l.setAttribute('for', s[0]); l.textContent = s[1];
    var i = document.createElement('input'); i.type = 'text'; i.id = s[0]; i.inputMode = 'decimal'; i.value = defaults[s[0]];
    l.append(i); $('fields').append(l);
  });
  var read = function () { var o = {}; SPECS.forEach(function (s) { var raw = String($(s[0]).value).replace(/[\s,$]/g, ''); o[s[0]] = raw === '' ? NaN : Number(raw); }); return o; };
  var setVals = function (v) { SPECS.forEach(function (s) { if (v[s[0]] != null) $(s[0]).value = v[s[0]]; }); SPECS.forEach(function (s) { if (typeof lastGood !== 'undefined') lastGood[s[0]] = $(s[0]).value; }); };

  function tr(cells, th) { var r = document.createElement('tr'); cells.forEach(function (c) { var td = document.createElement(th ? 'th' : 'td'); td.textContent = c; r.append(td); }); return r; }

  function calc() {
    var a = read(), m = C.model(a); last = m;
    if (m.error) { $('results').textContent = m.error; $('projection').replaceChildren(); $('amort').replaceChildren(); $('risk').textContent = ''; return; }
    var rows = [['Annual cash after debt', F.money(m.cash)], ['Monthly debt payment', F.money(m.monthly)], ['Total cash invested', F.money(m.equity)],
      ['Cash-on-cash return', isFinite(m.cashOnCash) ? F.ratio(m.cashOnCash) + '%' : 'N/A'], ['Debt coverage (DSCR)', isFinite(m.dscr) ? F.ratio(m.dscr) + 'x' : 'N/A'],
      ['Price / earnings', isFinite(m.priceToEarnings) ? F.ratio(m.priceToEarnings) + 'x' : 'N/A'], ['Earnings margin', isFinite(m.margin) ? F.ratio(m.margin) + '%' : 'N/A'],
      ['Assumed valuation', F.money(m.valuation)], ['Stress cash flow', F.money(m.downside)], ['Target-return offer ceiling', F.money(m.maxOffer)],
      ['Payback years', isFinite(m.payback) ? F.ratio(m.payback) : 'N/A']];
    m.rows = rows;
    $('results').replaceChildren.apply($('results'), rows.map(function (r) {
      var b = document.createElement('div'); b.className = 'metric'; b.textContent = r[0]; var t = document.createElement('strong'); t.textContent = r[1]; b.append(t); return b;
    }));
    $('risk').textContent = m.notes.join(' ');
    $('projection').replaceChildren.apply($('projection'), m.projection.map(function (p) { return tr([p.year, F.money(p.revenue), F.money(p.cash)]); }));
    $('amort').replaceChildren.apply($('amort'), m.amort.map(function (p) { return tr([p.year, F.money(p.payment), F.money(p.interest), F.money(p.principal), F.money(p.balance)]); }));
  }
  $('fields').addEventListener('input', calc);

  // Listing helper: opens the original listing, parses text the user pastes or sends with the bookmark button. No scraping, no fetching.
  var URL_NOTE = 'We can\'t read listing links automatically. Follow the steps below: open the listing, select all, copy, and paste its text here.';
  var I = window.DealImport;
  var say = function (t) { $('status').textContent = t; };
  var money = function (n) { return '$' + Number(n).toLocaleString('en-US'); };
  function httpUrl(raw) {
    raw = String(raw || '').trim();
    try { var u = new URL(/^www\./i.test(raw) ? 'https://' + raw : raw); return ['https:', 'http:'].indexOf(u.protocol) < 0 ? '' : u.href; } catch (e) { return ''; }
  }
  // Clear step-by-step prompt shown when the paste box or the URL box holds only a link.
  function showLinkHelp(linkText) {
    var box = $('link-help'); if (!box) return;
    var u = httpUrl(linkText) || httpUrl($('url').value) || httpUrl(I.classify($('paste').value).urls[0]);
    var a = $('prompt-open');
    if (u) { a.href = u; a.hidden = false; } else { a.hidden = true; a.removeAttribute('href'); }
    box.hidden = false;
  }
  function hideLinkHelp() { var box = $('link-help'); if (box) box.hidden = true; }
  function rememberLink(txt) {
    var c = I.classify(txt);
    if (c.urls.length && $('url').type === 'url' && !$('url').value) { var u = httpUrl(c.urls[0]); if (u) $('url').value = u; }
  }
  function linkNote() { say(URL_NOTE); showLinkHelp(''); }
  function doImport(txt, fromUrlBox) {
    var c = I.classify(txt);
    if (c.isUrlOnly) { rememberLink(txt); linkNote(); showLinkHelp(c.urls[0]); return false; }   // a link: change nothing in the calculator
    if (!String(txt || '').trim()) { hideLinkHelp(); say('Paste listing text first (asking price, cash flow/SDE, revenue), or type the numbers below.'); return false; }
    hideLinkHelp();
    var src = c.urls.length ? c.rest : txt;
    var found = I.extract(src), det = I.extractDetailed ? I.extractDetailed(src) : found, names = [];
    var labels = { price: 'purchase price', revenue: 'revenue', earnings: 'earnings / cash flow', multiple: 'earnings multiple' };
    ['price', 'revenue', 'earnings', 'multiple'].forEach(function (k) { if (found[k] != null && $(k)) { $(k).value = found[k]; names.push(labels[k]); } });
    if (c.urls.length === 1 && !fromUrlBox && !$('url').value) { var u = httpUrl(c.urls[0]); if (u) $('url').value = u; }
    var extras = [];
    if (found.ffe != null) extras.push('FF&E ' + money(found.ffe));
    if (found.inventory != null) extras.push('inventory ' + money(found.inventory));
    if (found.established != null) extras.push('established ' + found.established);
    if (found.employees != null) extras.push('employees ' + found.employees);
    if (names.length) {
      say('Imported: ' + names.join(', ') + '.' + (extras.length ? ' Also on the listing: ' + extras.join(', ') + '.' : '')
        + ((det.notes && det.notes.length) ? ' ' + det.notes.join(' ') : '')
        + ' Verify amounts, annual periods and earnings basis; unmatched fields remain unchanged.' + (c.urls.length ? ' (Numbers inside the link were ignored.)' : ''));
    } else {
      if (c.urls.length) showLinkHelp(c.urls[0]);
      say(c.urls.length ? URL_NOTE : 'No labeled numbers found. Include labels such as "Asking price", "Revenue" and "Cash flow" before the amounts, or type the numbers below.');
    }
    calc();
    return names.length > 0;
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
    el.addEventListener('paste', function () { setTimeout(function () { checkBox(el); }, 0); });
    el.addEventListener('input', function () {
      if (I.looksLikeUrl(el.value)) { rememberLink(el.value); linkNote(); showLinkHelp(I.classify(el.value).urls[0]); }
      else if (!I.looksLikeUrl($('paste').value) && !I.looksLikeUrl($('url').value)) hideLinkHelp();
    });
  });

  // Bookmark-button import: #import=<encoded listing text>[&src=<encoded listing url>]. The fragment never reaches our server.
  function importFromHash() {
    var got = I.parseImportHash ? I.parseImportHash(location.hash) : null;
    if (!got) return false;
    try { history.replaceState(null, '', location.pathname + location.search + '#calculator'); } catch (e) { }
    if (got.src) { var su = httpUrl(got.src); if (su) $('url').value = su; }   // the page the bookmark button was tapped on
    $('paste').value = got.text;
    var ok = doImport(got.text, false);
    if (ok) say('Bookmark button: ' + $('status').textContent);
    var sec = $('calculator'); if (sec) sec.scrollIntoView({ block: 'start' });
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
