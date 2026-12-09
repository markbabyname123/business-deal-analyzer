/* Business Deal Analyzer: Listing Import.
   Runs only when you click the toolbar button. It reads the visible text of the tab you are looking at (activeTab), finds the
   numbers with the same parser the website uses, lets you check them, then opens businessdealanalyzer.com with them in the URL
   fragment (#deal=...), which browsers never send to any server. No storage, no network requests, no remote code. */
(function () {
  'use strict';
  var api = (typeof browser !== 'undefined' && browser.tabs) ? browser : chrome;
  var SITE = 'https://businessdealanalyzer.com/';
  var I = window.DealImport;
  var MONEY = 'money', INT = 'int', TEXT = 'text';
  var FIELDS = [
    ['title', 'Listing title', TEXT], ['location', 'Location', TEXT],
    ['price', 'Asking price', MONEY], ['revenue', 'Annual revenue (gross sales)', MONEY], ['earnings', 'Annual cash flow / SDE', MONEY],
    ['ebitda', 'EBITDA', MONEY, 1], ['inventory', 'Inventory', MONEY, 1], ['ffe', 'FF&E (equipment)', MONEY, 1],
    ['established', 'Year established', INT, 1], ['employees', 'Employees', INT, 1]
  ];
  var KEY3 = ['price', 'revenue', 'earnings'];
  var $ = function (id) { return document.getElementById(id); };
  function status(t, cls) { var s = $('status'); s.textContent = t; s.className = 'status' + (cls ? ' ' + cls : ''); }

  // This function is injected into the page you clicked on, once, and returns its visible text. It changes nothing on the page.
  function grab() {
    var t = (document.body && document.body.innerText) || '';
    if (t.length > 30000) t = t.slice(0, 30000);
    var h = document.querySelector('h1'), og = document.querySelector('meta[property="og:title"]');
    return { text: t, h1: h ? (h.innerText || '').trim() : '', og: og ? (og.getAttribute('content') || '') : '', title: document.title || '', url: location.href };
  }
  function pickTitle(p) {
    var ok = function (s) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length >= 4 && s.length <= 140 ? s : ''; };
    var t = ok(p.h1) || ok(p.og) || ok(String(p.title || '').split(/\s[|\u2013\u2014-]\s/)[0]);
    return t.slice(0, 100);
  }
  function fmt(k, v) { if (v == null || v === '') return ''; var f = FIELDS.filter(function (x) { return x[0] === k; })[0]; return f && f[2] === MONEY ? Number(v).toLocaleString('en-US') : String(v); }
  function render(found) {
    var box = $('fields'); box.textContent = '';
    var grid = null;
    FIELDS.forEach(function (f) {
      var k = f[0], wrap = document.createElement('div');
      var lab = document.createElement('label'); lab.htmlFor = 'f-' + k; lab.textContent = f[1];
      var row = document.createElement('div'); row.className = 'row';
      if (f[2] === MONEY) { var s = document.createElement('span'); s.textContent = '$'; row.appendChild(s); }
      var inp = document.createElement('input'); inp.id = 'f-' + k; inp.name = k; inp.autocomplete = 'off';
      inp.inputMode = f[2] === TEXT ? 'text' : 'decimal'; if (f[2] === TEXT) inp.maxLength = k === 'title' ? 100 : 80;
      inp.value = fmt(k, found[k]); row.appendChild(inp);
      wrap.appendChild(lab); wrap.appendChild(row);
      if (found[k] != null && found[k] !== '') wrap.className = 'found';
      if (KEY3.indexOf(k) >= 0) { var h = document.createElement('p'); h.className = 'hint' + (found[k] == null ? ' warn' : ''); h.textContent = found[k] == null ? 'Not found. Please type it.' : 'Found. Check it.'; wrap.appendChild(h); }
      if (f[3]) { if (!grid) { grid = document.createElement('div'); grid.className = 'grid'; box.appendChild(grid); } grid.appendChild(wrap); } else box.appendChild(wrap);
    });
    $('form').hidden = false;
  }
  function num(v) { var m = String(v || '').replace(/[$,\s]/g, '').match(/^(\d+(?:\.\d+)?)(k|m)?$/i); if (!m) return ''; var n = Number(m[1]); if (m[2]) n *= m[2].toLowerCase() === 'k' ? 1e3 : 1e6; return n > 0 ? Math.round(n * 100) / 100 : ''; }
  var pageUrl = '';
  $('form').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = { src: /^https?:/i.test(pageUrl) ? pageUrl : '' };
    FIELDS.forEach(function (f) { var raw = $('f-' + f[0]).value; v[f[0]] = f[2] === TEXT ? raw.trim() : num(raw); });
    var url = SITE + I.dealHash(v);
    Promise.resolve(api.tabs.create({ url: url })).then(function () { try { window.close(); } catch (x) { } }, function () { status('Could not open a new tab. Try again.', 'err'); });
  });

  function tabId() {
    var q = new URLSearchParams(location.search).get('tab');   // used only by the automated tests, which open this popup as a page
    if (q) return Promise.resolve(Number(q));
    return Promise.resolve(api.tabs.query({ active: true, currentWindow: true })).then(function (t) { return t && t[0] && t[0].id; });
  }
  tabId().then(function (id) {
    if (id == null) throw new Error('no tab');
    return api.scripting.executeScript({ target: { tabId: id }, func: grab });
  }).then(function (res) {
    var p = res && res[0] && res[0].result; if (!p) throw new Error('nothing');
    pageUrl = p.url || '';
    // Pages often run a label straight into its number ("EMPLOYEES1"); put a space back before reading.
    var text = String(p.text || '').replace(/\b(employees|staff|established|founded|year established)(\d)/gi, '$1 $2');
    var d = I.extractDetailed(text);
    var found = {};
    ['price', 'revenue', 'earnings', 'ebitda', 'inventory', 'ffe', 'established', 'employees'].forEach(function (k) { if (d[k] != null) found[k] = d[k]; });
    found.title = pickTitle(p); found.location = I.extractLocation(text);
    render(found);
    var n = KEY3.filter(function (k) { return found[k] != null; }).length;
    if (n === 3) status('Found all 3 key numbers. Check them against the listing, then open.');
    else if (n) status('Found ' + n + ' of 3 key numbers. Type the missing one' + (n === 2 ? '' : 's') + ', then open.', 'warn');
    else status('No asking price, revenue or cash flow found on this page. You can type them here.', 'warn');
    if (d.notes && d.notes.length) status($('status').textContent + ' ' + d.notes.join(' '), n === 3 ? '' : 'warn');
  }).catch(function () {
    render({});
    status('This page cannot be read (browser pages and add-on stores are off-limits). Open a listing page and click the button again, or type the numbers here.', 'err');
  });
})();
