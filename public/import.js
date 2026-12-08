/* Listing import: paste-only. Detects pasted listing links (never fetched or scraped) and extracts labeled figures from pasted listing text. */
(function (root) {
  'use strict';
  var URL_RE = /(?:https?:\/\/|www\.)[^\s<>"']+/i;
  var URL_G = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;
  // fields: [id, label regex, require a currency sign or a colon/equals separator]
  var FIELDS = [
    ['price', 'asking\\s*price|purchase\\s*price|list(?:ing)?\\s*price|sale\\s*price|price', false],
    ['revenue', 'annual\\s*revenue|gross\\s*revenue|annual\\s*sales|gross\\s*sales|gross\\s*income|total\\s*revenue|revenue|sales', true],
    ['earnings', 'cash\\s*flow|owner\\s*benefit|seller(?:\'s|’s)?\\s*discretionary\\s*earnings|adjusted\\s*earnings|annual\\s*profit|net\\s*profit|net\\s*income|sde|ebitda', false]
  ];
  var NUM = '\\$?\\s*([0-9][0-9,]*(?:\\.[0-9]+)?)\\s*(k\\b|m\\b|thousand\\b|million\\b)?';
  function toNum(digits, suffix) {
    var n = Number(digits.replace(/,/g, ''));
    if (suffix) { var s = suffix.toLowerCase(); if (s.charAt(0) === 'k' || s === 'thousand') n *= 1000; else if (s.charAt(0) === 'm' || s === 'million') n *= 1000000; }
    return n;
  }
  function classify(text) {
    var t = String(text || '');
    var urls = t.match(URL_G) || [];
    var rest = t.replace(URL_G, ' ').replace(/\s+/g, ' ').trim();
    return { urls: urls, rest: rest, isUrlOnly: urls.length > 0 && rest.length < 3 };
  }
  function extract(text) {
    var t = String(text || '').replace(URL_G, ' '); // never read numbers out of a link
    var out = {};
    FIELDS.forEach(function (f) {
      var label = '(?:' + f[1] + ')';
      // "Label: $250,000" / "Label $250,000" (separator or $ required for ambiguous labels like "revenue"/"sales")
      var re = new RegExp('\\b' + label + '\\b[ \\t]*[:=\\-–]?[ \\t]*' + NUM, 'gi');
      var m, best = null;
      while ((m = re.exec(t)) !== null) {
        var between = m[0].slice(m[0].search(/\d/));
        var hasDollar = /\$/.test(m[0]), hasSep = /[:=]/.test(m[0].slice(0, m[0].search(/\$|\d/)));
        if (f[2] && !hasDollar && !hasSep && !m[2]) continue;
        var v = toNum(m[1], m[2]);
        if (isFinite(v) && v > 0) { best = v; break; }
      }
      if (best == null) { // label on one line, amount on the next
        var re2 = new RegExp('\\b' + label + '\\b[ \\t]*[:=\\-–]?[ \\t]*\\n[ \\t]*' + NUM, 'i');
        var m2 = re2.exec(t); if (m2) { var v2 = toNum(m2[1], m2[2]); if (isFinite(v2) && v2 > 0) best = v2; }
      }
      if (best != null) out[f[0]] = best;
    });
    return out;
  }
  // Text from a URL field that is really listing text (not a link) should be handled as listing text.
  function looksLikeUrl(text) { var c = classify(text); return c.isUrlOnly; }
  var api = { classify: classify, extract: extract, looksLikeUrl: looksLikeUrl, isUrl: function (t) { return URL_RE.test(String(t || '')); } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DealImport = api;
})(typeof window !== 'undefined' ? window : globalThis);
