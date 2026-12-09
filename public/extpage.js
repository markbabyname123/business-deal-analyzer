/* Extension page: sets up the "Import to Deal Analyzer" bookmark button (same import path as the calculator's #import=). */
(function () {
  'use strict';
  var I = window.DealImport, bm = document.getElementById('bm2'); if (!I || !bm) return;
  var code = I.bookmarkletSource(location.origin + '/');
  bm.setAttribute('href', code);
  var msg = document.getElementById('bm2-msg');
  bm.addEventListener('click', function (e) { e.preventDefault(); msg.textContent = 'Drag this button to your bookmarks bar, or tap "Copy bookmark code" and follow the steps for your device below.'; });
  var cp = document.getElementById('bm2-copy');
  function fallback() {
    var t = document.createElement('textarea'); t.value = code; t.setAttribute('readonly', ''); t.className = 'vh';
    document.body.appendChild(t); t.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) { } t.remove();
    msg.textContent = ok ? 'Bookmark code copied. Now follow the steps for your device below.' : 'Copy did not work in this browser. Press and hold the button, or drag it to your bookmarks bar.';
  }
  if (cp) cp.addEventListener('click', function () {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(function () { msg.textContent = 'Bookmark code copied. Now follow the steps for your device below.'; }, fallback); else fallback();
  });
})();
