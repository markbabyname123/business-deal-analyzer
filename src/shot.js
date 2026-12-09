/* Screenshot reader: runs OCR (Tesseract.js, self-hosted under /ocr, free and open source) entirely in the visitor's browser.
   The image is never uploaded. Nothing is requested from any third party. */
(function (root) {
  'use strict';
  var loading = null;
  function loadLib() {
    if (root.Tesseract) return Promise.resolve();
    if (loading) return loading;
    loading = new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = '/ocr/tesseract.min.js';
      s.onload = function () { root.Tesseract ? res() : rej(new Error('reader missing')); };
      s.onerror = function () { loading = null; rej(new Error('Could not load the screenshot reader. Check your connection, or use Paste text or Type numbers.')); };
      document.head.appendChild(s);
    });
    return loading;
  }
  function withTimeout(p, ms) {
    return new Promise(function (res, rej) {
      var t = setTimeout(function () { rej(new Error('The screenshot reader took too long to start. Check your connection, or use Paste text or Type numbers.')); }, ms);
      p.then(function (v) { clearTimeout(t); res(v); }, function (e) { clearTimeout(t); rej(e); });
    });
  }
  function isHeic(f) { return /image\/hei[cf]/i.test(f.type || '') || /\.hei[cf]$/i.test(f.name || ''); }
  function loadScript(src, test) {
    if (test()) return Promise.resolve();
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = src;
      s.onload = function () { test() ? res() : rej(new Error('missing')); }; s.onerror = function () { rej(new Error('load')); };
      document.head.appendChild(s);
    });
  }
  // iPhone HEIC photos: Safari opens them itself; other browsers get the free self-hosted libheif decoder (loaded only when needed).
  function decodeHeic(file) {
    return file.arrayBuffer().then(function (buf) {
      return new Promise(function (res, rej) {
        var w = new Worker('/ocr/heic/heic-worker.js'), t = setTimeout(function () { w.terminate(); rej(new Error('heic timeout')); }, 60000);
        w.onmessage = function (m) {
          clearTimeout(t); w.terminate(); var d = m.data;
          if (d.error) return rej(new Error(d.error));
          var c = document.createElement('canvas'); c.width = d.w; c.height = d.h;
          c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(d.buf), d.w, d.h), 0, 0); res(c);
        };
        w.onerror = function () { clearTimeout(t); w.terminate(); rej(new Error('heic worker')); };
        w.postMessage(buf, [buf]);
      });
    });
  }
  function viaImg(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () { URL.revokeObjectURL(url); (im.decode ? im.decode().catch(function () { }) : Promise.resolve()).then(function () { res(im); }); };
      im.onerror = function () { URL.revokeObjectURL(url); rej(new Error('bad image')); };
      im.src = url;
    });
  }
  // <img> first: every current browser applies the photo's EXIF rotation to it, so phone photos come out upright.
  function decode(file) {
    var chain = viaImg(file).catch(function () {
      return root.createImageBitmap ? root.createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return root.createImageBitmap(file); }) : Promise.reject(new Error('bad image'));
    });
    if (isHeic(file)) chain = chain.catch(function () { return decodeHeic(file); });
    return chain.catch(function () { throw new Error(isHeic(file) ? 'That HEIC photo could not be opened. Take a screenshot instead, or choose a JPG.' : 'That file could not be opened as an image. Try a PNG or JPG screenshot.'); });
  }
  // Scale small screenshots up (OCR is more accurate on larger text), shrink huge ones, make it gray, and flip dark mode to dark-on-light.
  function prepare(file) {
    return decode(file).then(function (img) {
      var w = img.width, h = img.height, scale = 1;
      if (w < 1400) scale = Math.min(3, 1800 / w); else if (w > 2600) scale = 2600 / w;
      if (h * scale > 9000) scale = 9000 / h;
      var maxPx = 9000000; if (w * h * scale * scale > maxPx) scale = Math.sqrt(maxPx / (w * h));
      var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
      var c = document.createElement('canvas'); c.width = cw; c.height = ch;
      var x = c.getContext('2d', { willReadFrequently: true });
      x.fillStyle = '#fff'; x.fillRect(0, 0, cw, ch); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, cw, ch);
      if (img.close) img.close();
      var d = x.getImageData(0, 0, cw, ch), p = d.data, sum = 0, n = 0, i;
      for (i = 0; i < p.length; i += 4) { var g = (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000; p[i] = p[i + 1] = p[i + 2] = g; if ((i / 4) % 7 === 0) { sum += g; n++; } }
      var invert = n && sum / n < 110;
      if (invert) for (i = 0; i < p.length; i += 4) { p[i] = p[i + 1] = p[i + 2] = 255 - p[i]; }
      x.putImageData(d, 0, 0);
      return c;
    });
  }
  // read(file, onProgress(stage, fraction), onText(text, pass) -> true to stop) -> Promise
  function read(file, onProgress, onText) {
    var slow = null, worker = null, stage = 'Getting the reader ready', cur = 0, passes = [3, 6, 11], passNo = 0;
    var say = function (s, f) { if (onProgress) onProgress(s, f); };
    say('Opening your image', 0.02);
    return prepare(file).then(function (canvas) {
      say('Getting the reader ready (first time only, about 6 MB)', 0.05);
      slow = setTimeout(function () { say('Still downloading the reader. Slow connection? You can use Paste text or Type numbers instead', 0.1); }, 25000);
      return withTimeout(loadLib().then(function () {
        return root.Tesseract.createWorker('eng', 1, {
          workerPath: location.origin + '/ocr/worker.min.js',
          corePath: location.origin + '/ocr/core',
          langPath: location.origin + '/ocr/lang',
          workerBlobURL: false,
          logger: function (m) {
            if (!m) return;
            if (m.status === 'recognizing text') { say('Reading your screenshot', 0.3 + 0.65 * ((passNo + (m.progress || 0)) / passes.length)); }
            else if (/loading tesseract core/.test(m.status)) say('Getting the reader ready (first time only, about 6 MB)', 0.1);
            else if (/loading language/.test(m.status)) say('Getting the reader ready (first time only, about 6 MB)', 0.2);
            else if (/initializ/.test(m.status)) say('Getting the reader ready', 0.25);
          }
        });
      }), 90000).then(function (w) {
        clearTimeout(slow); worker = w;
        var stopped = false;
        function next() {
          if (stopped || passNo >= passes.length) return Promise.resolve();
          var psm = String(passes[passNo]);
          return worker.setParameters({ tessedit_pageseg_mode: psm, preserve_interword_spaces: '1', user_defined_dpi: '300' })
            .then(function () { return worker.recognize(canvas); })
            .then(function (r) {
              var stop = onText ? onText((r && r.data && r.data.text) || '', passNo) : true;
              passNo++; if (stop) stopped = true;
              return next();
            });
        }
        return next();
      });
    }).then(function () { return worker && worker.terminate(); }, function (e) { clearTimeout(slow); if (worker) { try { worker.terminate(); } catch (x) { } } throw e; });
  }
  root.DealShot = { read: read, isImage: function (f) { return !!f && /^image\//.test(f.type || '') || /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test((f && f.name) || ''); } };
})(window);
