/* Listing import: paste-only. Detects pasted listing links (never fetched or scraped) and extracts labeled figures from listing text
   the visitor pasted or sent with the bookmark button (URL fragment, never sent to our server). */
(function (root) {
  'use strict';
  var URL_RE = /(?:https?:\/\/|www\.)[^\s<>"']+/i;
  var URL_G = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;

  // Label catalog. Longer / more specific labels are listed first only for readability; overlaps are resolved by span length.
  var LABELS = [
    ['price', 'asking\\s*price|purchase\\s*price|list(?:ing)?\\s*price|sale\\s*price|(?<!in\\s)(?<!in\\sthe\\s)\\bprice\\b(?!\\s+(?:includes?|included|is\\s+negotiable|negotiable|reduced))'],
    ['earnings_m', '(?:(?:average|avg\\.?)\\s+)?monthly\\s+(?:net\\s+)?(?:profit|cash\\s*flow|earnings|income)'],
    ['revenue_m', '(?:(?:average|avg\\.?)\\s+)?monthly\\s+(?:gross\\s+)?(?:revenue|sales)'],
    ['multiple', '(?:profit|earnings|cash\\s*flow|sde)\\s*multiple|\\bmultiple\\b(?!\\s*(?:of|locations|units))'],
    ['revenue_multiple', 'revenue\\s*multiple'],
    ['earnings', 'cash\\s*flow|owner(?:\'s|\u2019s)?\\s*benefit|seller(?:\'s|\u2019s)?\\s*discretionary\\s*earnings|discretionary\\s*earnings|adjusted\\s*earnings|annual\\s*(?:net\\s+)?profit|net\\s*profit|net\\s*income|\\bprofit\\b(?!\\s*(?:multiple|margin|and\\s+loss))|\\bsde\\b|\\bebitda\\b'],
    ['revenue', 'annual\\s*(?:gross\\s*)?(?:revenue|sales)|gross\\s*(?:revenue|sales|income)|total\\s*(?:revenue|sales)|yearly\\s*(?:revenue|sales)|\\brevenue\\b|\\bsales\\b'],
    ['ffe', 'ff\\s*&\\s*e|\\bffe\\b|furniture,?\\s*fixtures\\s*(?:&|and)\\s*equipment'],
    ['inventory', '\\binventory\\b'],
    ['established', '(?:year\\s*|date\\s*)?established|\\best\\.\\s*(?=\\d{4})'],
    ['employees', '(?:number\\s+of\\s+)?employees|\\bstaff\\b(?=\\s*[:\\n])']
  ];
  var LABEL_RE = new RegExp(LABELS.map(function (l, i) { return '(?<L' + i + '>' + l[1] + ')'; }).join('|'), 'gi');
  // Values: money (with $/USD/commas/k/M), multiples like 1.7x, plain numbers.
  var VALUE_RE = /(?:\bUSD\s*|\bUS\s*)?\$\s*[0-9][0-9,]*(?:\.[0-9]+)?\s*(?:k\b|m\b|thousand\b|million\b)?|\b[0-9][0-9,]*(?:\.[0-9]+)?\s*(?:k\b|m\b|thousand\b|million\b)|\b[0-9]+(?:\.[0-9]+)?\s*x\b|\b[0-9][0-9,]*(?:\.[0-9]+)?\b/gi;

  function toNum(s) {
    var m = /([0-9][0-9,]*(?:\.[0-9]+)?)\s*(k\b|m\b|thousand\b|million\b)?/i.exec(s);
    if (!m) return NaN;
    var n = Number(m[1].replace(/,/g, ''));
    if (m[2]) { var x = m[2].toLowerCase(); n *= (x.charAt(0) === 'k' || x === 'thousand') ? 1000 : 1000000; }
    return n;
  }
  function classify(text) {
    var t = String(text || '');
    var urls = t.match(URL_G) || [];
    var rest = t.replace(URL_G, ' ').replace(/\s+/g, ' ').trim();
    return { urls: urls, rest: rest, isUrlOnly: urls.length > 0 && rest.length < 3 };
  }
  function lineOf(t, i) { var a = t.lastIndexOf('\n', i - 1) + 1, b = t.indexOf('\n', i); return t.slice(a, b < 0 ? t.length : b); }
  function lineStart(t, i) { return t.lastIndexOf('\n', i - 1) + 1; }

  function tokens(t) {
    var out = [], m;
    LABEL_RE.lastIndex = 0;
    while ((m = LABEL_RE.exec(t)) !== null) {
      var kind = null;
      for (var i = 0; i < LABELS.length; i++) if (m.groups['L' + i] != null) { kind = LABELS[i][0]; break; }
      // A label only counts when it starts a line or is a "Label:" style field; prose like "the price includes" is ignored.
      var before = t.slice(lineStart(t, m.index), m.index);
      var after = t.slice(m.index + m[0].length, m.index + m[0].length + 60);
      var atStart = /^\s*(?:[-*\u2022]\s*)?$/.test(before) || /[|\t\u2022]\s*$/.test(before) || /\s{3,}$/.test(before);
      var fieldLike = /^\s*(?:\([^)\n]{0,30}\))?\s*[:=\-\u2013]?\s*(?:\n\s*)?(?:(?:USD|US)\s*)?\$?\s*[0-9]/i.test(after) && /^\s*[:=\-\u2013]/.test(after.replace(/^\s*\([^)\n]{0,30}\)/, ''));
      var nextLineValue = /^\s*(?:\([^)\n]{0,30}\))?\s*[:=\-\u2013]?\s*\n/.test(after);
      // a label in the middle of a line must have its amount on the same line ("| Revenue: $5 |"), not on a later line
      var midLineNextLineOnly = !atStart && !fieldLike && nextLineValue && !/^\s*(?:\([^)\n]{0,30}\))?\s*[:=\-\u2013]?\s*(?:(?:USD|US)\s*)?\$?\s*[0-9]/i.test(after.split('\n')[0]);
      if ((atStart || fieldLike || nextLineValue) && !midLineNextLineOnly) out.push({ t: 'L', kind: kind, s: m.index, e: m.index + m[0].length, text: m[0] });
      if (m[0].length === 0) LABEL_RE.lastIndex++;
    }
    VALUE_RE.lastIndex = 0;
    while ((m = VALUE_RE.exec(t)) !== null) {
      var raw = m[0], money = /\$|usd|\bk\b|\bm\b|thousand|million/i.test(raw), mult = /x\s*$/i.test(raw);
      out.push({ t: 'V', s: m.index, e: m.index + raw.length, text: raw, money: money, mult: mult, n: toNum(raw) });
    }
    out.sort(function (a, b) { return a.s - b.s || (a.t === 'L' ? -1 : 1) || (b.e - b.s) - (a.e - a.s); });
    // drop overlaps (e.g. a value inside a label, "revenue" inside "revenue multiple", "profit" inside "monthly profit")
    var res = [], end = -1;
    out.forEach(function (x) { if (x.s >= end) { res.push(x); end = x.e; } else if (x.t === res[res.length - 1].t && x.e > end && x.s === res[res.length - 1].s) { /* same start, longer kept */ } });
    return res;
  }

  var MONEY_KINDS = { price: 1, earnings: 1, revenue: 1, earnings_m: 1, revenue_m: 1, ffe: 1, inventory: 1 };
  function valueFits(label, v) {
    if (label === 'multiple' || label === 'revenue_multiple') return v.mult || (!v.money && v.n > 0 && v.n < 100);
    if (label === 'established') return !v.money && /^(?:1[6-9]|20)\d{2}$/.test(v.text.trim());
    if (label === 'employees') return !v.money && /^\d{1,5}$/.test(v.text.trim());
    if (MONEY_KINDS[label]) return !v.mult && isFinite(v.n) && v.n > 0;
    return false;
  }
  function onlySeparators(s) { return /^[\s:=\-\u2013|\u2022,.]*$/.test(s); }

  // Extract labeled figures. Returns calculator fields (price, revenue, earnings, multiple) plus extras (ffe, inventory, established, employees)
  // and notes (e.g. monthly figures converted to annual).
  function extractDetailed(text) {
    var t = String(text || '').replace(URL_G, ' ').replace(/\u00a0/g, ' ').replace(/\r/g, '');
    var tk = tokens(t), found = {}, rank = {}, notes = [], labelsSeen = {}, monthlySrc = {};
    function put(kind, v, why) {
      var key = kind, val = v.n, r = 2;
      if (kind === 'earnings_m') { key = 'earnings'; val = Math.round(v.n * 12 * 100) / 100; r = 1; }
      if (kind === 'revenue_m') { key = 'revenue'; val = Math.round(v.n * 12 * 100) / 100; r = 1; }
      if (kind === 'revenue_multiple') return;
      if (kind === 'earnings') r = /ebitda/i.test(why || '') ? 1.5 : 2;
      if (found[key] != null && rank[key] >= r) return;
      found[key] = val; rank[key] = r; labelsSeen[key] = (why || '').trim();
      monthlySrc[key] = (kind === 'earnings_m' || kind === 'revenue_m') ? v.n : null;
    }
    var i = 0;
    while (i < tk.length) {
      if (tk[i].t !== 'L') { i++; continue; }
      // run of labels separated only by separators / line breaks
      var labels = [tk[i]], j = i + 1;
      while (j < tk.length && tk[j].t === 'L' && onlySeparators(t.slice(labels[labels.length - 1].e, tk[j].s))) { labels.push(tk[j]); j++; }
      // run of values after them, separated only by separators
      var values = [], k = j, prevEnd = labels[labels.length - 1].e;
      if (k < tk.length && tk[k].t === 'V' && onlySeparators(t.slice(prevEnd, tk[k].s).replace(/\([^)\n]{0,30}\)/, ''))) {
        while (k < tk.length && tk[k].t === 'V' && (values.length === 0 || onlySeparators(t.slice(prevEnd, tk[k].s)))) { values.push(tk[k]); prevEnd = tk[k].e; k++; }
      }
      if (values.length) {
        if (labels.length === 1 && values.length >= 1) {
          var L = labels[0], v = values.filter(function (x) { return valueFits(L.kind, x); })[0];
          if (v) put(L.kind, v, L.text);
        } else {
          // grid layout: N labels followed by N values, pair in order
          var vi = 0;
          labels.forEach(function (L) {
            while (vi < values.length && !valueFits(L.kind, values[vi])) vi++;
            if (vi < values.length) { put(L.kind, values[vi], L.text); vi++; }
          });
        }
        i = k;
      } else i = j;
    }
    // Earnings: prefer SDE / cash flow over EBITDA when both appear
    if (found.earnings != null && /ebitda/i.test(labelsSeen.earnings || '')) {
      var sde = sdeOnly(t, tk);
      if (sde != null) found.earnings = sde;
    }
    ['earnings', 'revenue'].forEach(function (k) {
      if (monthlySrc[k] != null) notes.push((k === 'earnings' ? 'Monthly profit' : 'Monthly revenue') + ' of $' + monthlySrc[k].toLocaleString('en-US') + ' was multiplied by 12 to get an annual figure.');
    });
    found.notes = notes;
    return found;
  }
  // If EBITDA was picked first but an SDE / cash flow figure exists, use SDE.
  function sdeOnly(t, tk) {
    for (var i = 0; i < tk.length; i++) {
      if (tk[i].t === 'L' && (tk[i].kind === 'earnings') && !/ebitda/i.test(tk[i].text)) {
        var nx = tk[i + 1];
        if (nx && nx.t === 'V' && onlySeparators(t.slice(tk[i].e, nx.s).replace(/\([^)\n]{0,30}\)/, '')) && valueFits('earnings', nx)) return nx.n;
      }
    }
    return null;
  }
  function extract(text) {
    var d = extractDetailed(text), out = {};
    ['price', 'revenue', 'earnings', 'multiple', 'ffe', 'inventory', 'established', 'employees'].forEach(function (k) { if (d[k] != null) out[k] = d[k]; });
    return out;
  }
  function looksLikeUrl(text) { var c = classify(text); return c.isUrlOnly; }

  // Bookmark-button import: #import=<encoded text>[&src=<encoded listing url>]. Fragments are never sent to the server.
  function parseImportHash(hash) {
    var h = String(hash || '').replace(/^#/, '');
    if (!/(^|&)import=/.test(h)) return null;
    var p;
    try { p = new URLSearchParams(h); } catch (e) { return null; }
    var text = p.get('import') || '', src = p.get('src') || '';
    if (src && !/^https?:\/\//i.test(src)) src = '';
    return { text: text, src: src };
  }
  // Bookmark button (bookmarklet): runs in the visitor's own browser on the listing page, reads the visible text and opens the
  // analyzer with it in the URL fragment (#import=...), which browsers never send to the server. No network requests.
  var IMPORT_MAX_CHARS = 30000;
  function bookmarkletSource(analyzerUrl) {
    var base = String(analyzerUrl || '').split('#')[0];
    return "javascript:(function(){try{var t=(document.body&&document.body.innerText)||'';if(t.length>" + IMPORT_MAX_CHARS + "){t=t.slice(0," + IMPORT_MAX_CHARS + ");}"
      + "var u=" + JSON.stringify(base) + "+'#import='+encodeURIComponent(t)+'&src='+encodeURIComponent(location.href);"
      + "var w=null;try{w=window.open(u,'_blank');}catch(e){}if(!w){location.href=u;}}catch(e){}})();";
  }
  var api = { bookmarkletSource: bookmarkletSource, IMPORT_MAX_CHARS: IMPORT_MAX_CHARS, classify: classify, extract: extract, extractDetailed: extractDetailed, looksLikeUrl: looksLikeUrl, isUrl: function (t) { return URL_RE.test(String(t || '')); }, parseImportHash: parseImportHash };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DealImport = api;
})(typeof window !== 'undefined' ? window : globalThis);
