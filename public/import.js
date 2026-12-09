/* Listing import: never fetches or scrapes any listing site. Works on text the visitor pasted, on text read from the visitor's own
   screenshot (OCR runs in their browser), or on text sent by the bookmark button (URL fragment, never sent to our server). */
(function (root) {
  'use strict';
  var URL_RE = /(?:https?:\/\/|www\.)[^\s<>"']+/i;
  var URL_G = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;
  var SEPC = '[:=\\-\\u2013\\u2014*]';                       // separator characters between a label and its value
  var WORDSEP = '(?:of|is|was|at|about|approx\\.?|approximately)\\b';
  var PAREN = '\\([^)\\n]{0,45}\\)';
  var PERIOD = '(?:(?:ttm|ltm|t12m)|last\\s*12\\s*months?|trailing\\s*(?:12|twelve)\\s*months?)';

  // Label catalog (order matters only for readability; the earliest/longest match wins).
  var LABELS = [
    ['price', 'asking\\s*price|purchase\\s*price|list(?:ing)?\\s*price|sale\\s*price|(?<!in\\s)(?<!in\\sthe\\s)\\bprice\\b(?!\\s+(?:includes?|included|is\\s+negotiable|negotiable|reduced))'],
    ['earnings_m', '(?:(?:average|avg\\.?)\\s+)?monthly\\s+(?:net\\s+)?(?:profit|cash\\s*flow|earnings|income)|(?:net\\s+)?(?:profit|earnings|income)\\s*\\((?:avg\\.?\\s*)?(?:monthly|per\\s*month)\\)'],
    ['revenue_m', '(?:(?:average|avg\\.?)\\s+)?monthly\\s+(?:gross\\s+)?(?:revenue|sales)|revenue\\s*\\((?:avg\\.?\\s*)?(?:monthly|per\\s*month)\\)'],
    ['multiple', '(?:profit|earnings|cash\\s*flow|sde)\\s*multiple|\\bmultiple\\b(?!\\s*(?:of|locations|units))'],
    ['revenue_multiple', 'revenue\\s*multiple'],
    ['ebitda', '\\bebitda\\b'],
    ['earnings', '(?:' + PERIOD + '\\s*)?(?:cash\\s*flow|owner(?:\'s|\u2019s)?\\s*benefit|seller(?:\'s|\u2019s)?\\s*discretionary\\s*(?:earnings|cash\\s*flow)|discretionary\\s*(?:earnings|cash\\s*flow)|adjusted\\s*earnings|annual\\s*(?:net\\s+)?profit|net\\s*profit|net\\s*income|\\bprofit\\b(?!\\s*(?:multiple|margin|and\\s+loss))|\\bsde\\b)'],
    ['revenue', '(?:' + PERIOD + '\\s*)?(?:annual\\s*(?:gross\\s*)?(?:revenues?|sales)|gross\\s*(?:revenues?|sales|income|receipts)|total\\s*(?:revenues?|sales)|yearly\\s*(?:revenues?|sales)|\\brevenues?\\b|\\bsales\\b)'],
    ['ffe', 'ff\\s*&\\s*e|\\bffe\\b|furniture,?\\s*fixtures\\s*(?:&|and)\\s*equipment'],
    ['inventory', '\\binventory\\b'],
    ['rent', '(?:(?:monthly|annual|yearly)\\s+)?(?:rent|lease)(?:\\s+(?:payment|amount|expense|cost))?(?!\\s*(?:term|expir\\w*|renewal|option|assignable))\\b'],
    ['established', '(?:year\\s*|date\\s*)?established|\\best\\.\\s*(?=\\d{4})|\\bfounded\\b|year\\s*started'],
    ['employees', '(?:number\\s+of\\s+)?employees|\\bstaff\\b(?=\\s*[:\\n])']
  ];
  var LABEL_RE = new RegExp(LABELS.map(function (l, i) { return '(?<L' + i + '>' + l[1] + ')'; }).join('|'), 'gi');
  // Values: money (with $ or USD, commas, k/M), multiples like 1.7x, plain numbers.
  var VALUE_RE = /(?:\b(?:USD|US)\s*\$?\s*|\$\s*)[0-9][0-9,]*(?:\.[0-9]+)?\s*(?:k\b|m\b|mm\b|thousand\b|million\b)?|\b[0-9][0-9,]*(?:\.[0-9]+)?\s*(?:k\b|m\b|mm\b|thousand\b|million\b)|\b[0-9]+(?:\.[0-9]+)?\s*x\b|\b[0-9][0-9,]*(?:\.[0-9]+)?\b/gi;

  function toNum(s) {
    var m = /([0-9][0-9,]*(?:\.[0-9]+)?)\s*(k\b|mm\b|m\b|thousand\b|million\b)?/i.exec(s);
    if (!m) return NaN;
    var n = Number(m[1].replace(/,/g, ''));
    if (m[2]) { var x = m[2].toLowerCase(); n *= (x.charAt(0) === 'k' || x === 'thousand') ? 1000 : 1000000; }
    return Math.round(n * 100) / 100;
  }
  function classify(text) {
    var t = String(text || '');
    var urls = t.match(URL_G) || [];
    var rest = t.replace(URL_G, ' ').replace(/\s+/g, ' ').trim();
    return { urls: urls, rest: rest, isUrlOnly: urls.length > 0 && rest.length < 3 };
  }
  function lineStart(t, i) { return t.lastIndexOf('\n', i - 1) + 1; }

  // Tidy text read from a screenshot (OCR) before extracting: common misreads of $ and digit separators.
  function normalizeOcr(text) {
    var t = String(text || '').replace(/\r/g, '').replace(/\u00a0/g, ' ');
    t = t.replace(/(?<![A-Za-z0-9])[S\u00a7](?=\s?\d{1,3}(?:,\d{3})+(?!\d))/g, '$');   // S85,000 -> $85,000
    t = t.replace(/(\d), (\d{3})(?!\d)/g, '$1,$2');                                      // 85, 000 -> 85,000
    t = t.replace(/\$\s?(\d{1,3})\.(\d{3})(?!\d|\.\d)/g, '$$$1,$2');                      // $85.000 -> $85,000
    t = t.replace(/(?<=[\d,$])[Oo](?=[\d,])/g, '0').replace(/(?<=\d)[Oo](?=\d)/g, '0');  // 8O,000 -> 80,000
    t = t.replace(/[ \t]{2,}/g, '   ');
    return t;
  }

  function tokens(t) {
    var out = [], m, i;
    LABEL_RE.lastIndex = 0;
    while ((m = LABEL_RE.exec(t)) !== null) {
      if (m[0].length === 0) { LABEL_RE.lastIndex++; continue; }
      var kind = null;
      for (i = 0; i < LABELS.length; i++) if (m.groups['L' + i] != null) { kind = LABELS[i][0]; break; }
      // A label counts when it starts a line / cell, or is a "Label: $x" style field. Prose like "the price includes" is ignored.
      var e = m.index + m[0].length;
      var before = t.slice(lineStart(t, m.index), m.index);
      var line0 = t.slice(e, e + 90).split('\n')[0].replace(new RegExp('^\\s*' + PAREN), '');
      var atStart = /^\s*(?:[-*\u2022\u25cf>]\s*)?$/.test(before) || /[|\t\u2022]\s*$/.test(before) || /\s{3,}$/.test(before);
      var fieldLike = new RegExp('^\\s*(?:' + SEPC + '+|' + WORDSEP + ')[\\s:=\\-\\u2013\\u2014*]*(?:' + WORDSEP + '[\\s:]*)*(?:(?:USD|US)\\s*)?\\$?\\s*[0-9]', 'i').test(line0);
      if (!fieldLike && /^\s*(?:(?:USD|US)\s*)?\$\s*[0-9]/i.test(line0)) fieldLike = true;   // "Gross sales $3.1 million": a dollar amount right after the label
      if (atStart || fieldLike) out.push({ t: 'L', kind: kind, s: m.index, e: e, text: m[0] });
    }
    VALUE_RE.lastIndex = 0;
    while ((m = VALUE_RE.exec(t)) !== null) {
      var raw = m[0], money = /\$|usd|^us\b|\bk$|\bm$|\bmm$|thousand|million/i.test(raw), mult = /x\s*$/i.test(raw);
      out.push({ t: 'V', s: m.index, e: m.index + raw.length, text: raw, money: money, mult: mult, n: toNum(raw) });
    }
    out.sort(function (a, b) { return a.s - b.s || (a.t === 'L' ? -1 : 1) || (b.e - b.s) - (a.e - a.s); });
    var res = [], end = -1;   // drop overlaps (a value inside a label, a shorter label inside a longer one)
    out.forEach(function (x) { if (x.s >= end) { res.push(x); end = x.e; } });
    return res;
  }

  var MONEY_KINDS = { price: 1, earnings: 1, revenue: 1, earnings_m: 1, revenue_m: 1, ebitda: 1, ffe: 1, inventory: 1, rent: 1 };
  function valueFits(label, v) {
    if (label === 'multiple' || label === 'revenue_multiple') return v.mult || (!v.money && v.n > 0 && v.n < 100);
    if (label === 'established') return !v.money && /^(?:1[6-9]|20)\d{2}$/.test(v.text.trim());
    if (label === 'employees') return !v.money && /^\d{1,5}$/.test(v.text.trim());
    if (MONEY_KINDS[label]) return !v.mult && isFinite(v.n) && v.n > 0 && (v.money || v.n >= 100);
    return false;
  }
  var SEPONLY = new RegExp('^[\\s:=\\-\\u2013\\u2014*|\\u2022,.]*(?:' + WORDSEP + '[\\s:=\\-\\u2013\\u2014*,]*)*$', 'i');
  function onlySeparators(s) { return SEPONLY.test(s.replace(new RegExp(PAREN), '')); }

  // Extract labeled figures. Returns calculator fields (price, revenue, earnings, multiple) plus extras
  // (ebitda, ffe, inventory, rent, established, employees) and notes (e.g. monthly figures converted to annual).
  function extractDetailed(text) {
    var t = String(text || '').replace(URL_G, ' ').replace(/\u00a0/g, ' ').replace(/\r/g, '');
    var tk = tokens(t), found = {}, rank = {}, notes = [], monthlySrc = {};
    function put(kind, v, L) {
      var key = kind, val = v.n, r = 2;
      if (kind === 'earnings_m') { key = 'earnings'; val = Math.round(v.n * 12 * 100) / 100; r = 1; }
      if (kind === 'revenue_m') { key = 'revenue'; val = Math.round(v.n * 12 * 100) / 100; r = 1; }
      if (kind === 'revenue_multiple') return;
      if (found[key] != null && rank[key] >= r) return;
      found[key] = val; rank[key] = r;
      monthlySrc[key] = (kind === 'earnings_m' || kind === 'revenue_m') ? v.n : null;
      if (kind === 'rent') {
        var tail = t.slice(v.e, v.e + 24);
        found.rentPeriod = /monthly/i.test(L.text) || /^\s*(?:\/\s*|per\s*|a\s*)(?:mo\b|month)|^\s*monthly/i.test(tail) ? 'monthly' : (/annual|yearly/i.test(L.text) || /^\s*(?:\/\s*|per\s*|a\s*)(?:yr\b|year)|^\s*(?:annual|yearly)/i.test(tail) ? 'annual' : '');
      }
    }
    var i = 0;
    while (i < tk.length) {
      if (tk[i].t !== 'L') { i++; continue; }
      var labels = [tk[i]], j = i + 1;   // a run of labels separated only by separators / line breaks
      while (j < tk.length && tk[j].t === 'L' && onlySeparators(t.slice(labels[labels.length - 1].e, tk[j].s))) { labels.push(tk[j]); j++; }
      var values = [], k = j, prevEnd = labels[labels.length - 1].e;   // then a run of values
      if (k < tk.length && tk[k].t === 'V' && onlySeparators(t.slice(prevEnd, tk[k].s))) {
        while (k < tk.length && tk[k].t === 'V' && (values.length === 0 || onlySeparators(t.slice(prevEnd, tk[k].s)))) { values.push(tk[k]); prevEnd = tk[k].e; k++; }
      }
      if (values.length) {
        if (labels.length === 1) {
          var L = labels[0], v = values.filter(function (x) { return valueFits(L.kind, x); })[0];
          if (v) put(L.kind, v, L);
        } else {   // grid layout: N labels followed by N values, pair in order
          var vi = 0;
          labels.forEach(function (L) {
            while (vi < values.length && !valueFits(L.kind, values[vi])) vi++;
            if (vi < values.length) { put(L.kind, values[vi], L); vi++; }
          });
        }
        i = k;
      } else i = j;
    }
    ['earnings', 'revenue'].forEach(function (k) {
      if (monthlySrc[k] != null) notes.push((k === 'earnings' ? 'Monthly profit' : 'Monthly revenue') + ' of $' + monthlySrc[k].toLocaleString('en-US') + ' was multiplied by 12 to get an annual figure.');
    });
    // Earnings: Cash Flow / SDE is used when the listing has it. EBITDA is used only when nothing else is given.
    if (found.earnings == null && found.ebitda != null) { found.earnings = found.ebitda; found.basis = 'EBITDA'; notes.push('The listing shows EBITDA but no cash flow / SDE, so EBITDA was used for earnings.'); }
    // Plain sentences: "founded in 2004", "since 1998", "has 14 employees", "12 full-time staff".
    var src = String(text || '');
    if (found.established == null) { var me = /\b(?:founded|established|started|opened|in business since|since)\s+(?:in\s+)?((?:19|20)\d\d)\b/i.exec(src); if (me && +me[1] <= new Date().getFullYear()) found.established = +me[1]; }
    if (found.employees == null) { var mp = /\b(\d{1,4})\s+(?:(?:full|part)[- ]time\s+)?(?:employees|staff members|staff|workers)\b/i.exec(src); if (mp) found.employees = +mp[1]; }
    found.notes = notes;
    return found;
  }
  var KEYS = ['price', 'revenue', 'earnings', 'multiple', 'ebitda', 'ffe', 'inventory', 'rent', 'established', 'employees'];
  function extract(text) {
    var d = extractDetailed(text), out = {};
    KEYS.forEach(function (k) { if (d[k] != null) out[k] = d[k]; });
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

  // ---- Location (generic: a "Location:" style label, else the first "City, ST" pair) ----
  var STATES = 'AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|AB|BC|MB|NB|NL|NS|ON|PE|QC|SK';
  var STATE_NAMES = 'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|Ontario|Quebec|British Columbia|Alberta';
  function cleanPlace(v) {
    v = String(v || '').replace(/\s+/g, ' ').replace(/^[\s:\-\u2013\u2014]+|[\s.;|]+$/g, '').trim();
    if (!v || v.length > 80 || /\$|\d{4,}|https?:/i.test(v)) return '';
    return v;
  }
  function extractLocation(text) {
    var t = String(text || '').replace(/\r/g, '');
    var lab = /^[ \t]*(?:business\s+)?(?:location|located\s+in|city|area|region|county)\b[ \t]*(?:[:\-\u2013\u2014][ \t]*)?(.*)$/gim, m;
    while ((m = lab.exec(t))) {
      var v = cleanPlace(m[1]);
      if (!v) { var nxt = t.slice(lab.lastIndex).split('\n').map(function (x) { return x.trim(); }).filter(Boolean)[0]; v = cleanPlace(nxt); }
      if (v && !/^(?:n\/?a|not\s+disclosed|undisclosed|confidential)$/i.test(v) && /[A-Za-z]{3}/.test(v)) return v;
    }
    var cs = new RegExp("\\b([A-Z][a-zA-Z.'\\-]+(?: [A-Z][a-zA-Z.'\\-]+){0,3}), ?(" + STATES + "|" + STATE_NAMES + ")\\b").exec(t);
    if (cs) return cs[1] + ', ' + cs[2];
    var cty = new RegExp("\\b([A-Z][a-zA-Z]+(?:\\s[A-Z][a-zA-Z]+)?\\s+County,\\s?(?:" + STATES + "|" + STATE_NAMES + "))\\b").exec(t);
    return cty ? cty[1] : '';
  }
  // ---- Structured hand-off from the browser extension: #deal=1&price=...&src=... (a URL fragment: never sent to our server) ----
  var DEAL_KEYS = ['price', 'revenue', 'earnings', 'ebitda', 'inventory', 'ffe', 'rent', 'established', 'employees', 'multiple'];
  function dealHash(v) {
    var p = ['deal=1'];
    DEAL_KEYS.forEach(function (k) { var n = Number(String(v[k] == null ? '' : v[k]).replace(/[$,\s]/g, '')); if (v[k] !== '' && v[k] != null && isFinite(n) && n > 0) p.push(k + '=' + n); });
    ['title', 'location', 'src'].forEach(function (k) { if (v[k]) p.push(k + '=' + encodeURIComponent(String(v[k]).slice(0, k === 'src' ? 500 : 120))); });
    return '#' + p.join('&');
  }
  function parseDealHash(hash) {
    var h = String(hash || '').replace(/^#/, '');
    if (!/(^|&)deal=1(&|$)/.test(h)) return null;
    var p; try { p = new URLSearchParams(h); } catch (e) { return null; }
    var out = {};
    DEAL_KEYS.forEach(function (k) {
      var raw = p.get(k); if (raw == null || raw === '') return;
      var n = Number(raw); if (!isFinite(n) || n <= 0 || n > 1e11) return;
      if (k === 'established' && (n < 1800 || n > 2100)) return;
      if (k === 'employees' && n > 100000) return;
      out[k] = n;
    });
    var txt = function (k, max) { var v = (p.get(k) || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim(); return v.slice(0, max); };
    out.title = txt('title', 100); out.location = txt('location', 80);
    var src = p.get('src') || ''; out.src = /^https?:\/\//i.test(src) ? src.slice(0, 500) : '';
    return out;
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
  var api = { bookmarkletSource: bookmarkletSource, IMPORT_MAX_CHARS: IMPORT_MAX_CHARS, classify: classify, extract: extract, extractDetailed: extractDetailed, normalizeOcr: normalizeOcr,
    looksLikeUrl: looksLikeUrl, isUrl: function (t) { return URL_RE.test(String(t || '')); }, parseImportHash: parseImportHash,
    extractLocation: extractLocation, dealHash: dealHash, parseDealHash: parseDealHash, DEAL_KEYS: DEAL_KEYS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DealImport = api;
})(typeof window !== 'undefined' ? window : globalThis);
