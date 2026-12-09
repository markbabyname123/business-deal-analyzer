/* Decodes an iPhone HEIC photo off the main page. libheif needs eval, so this worker runs under its own, narrower CSP (see /ocr/heic/* in _headers):
   it can load nothing from the network and the page itself keeps its strict policy. */
importScripts('libheif-bundle.js');   // relative: same versioned folder as this worker
self.onmessage = function (e) {
  Promise.resolve(self.libheif()).then(function (lib) {
    var imgs = new lib.HeifDecoder().decode(new Uint8Array(e.data));
    if (!imgs || !imgs.length) throw new Error('empty heic');
    var im = imgs[0], w = im.get_width(), h = im.get_height(), px = { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
    return new Promise(function (res, rej) { im.display(px, function (d) { d ? res(d) : rej(new Error('heic')); }); }).then(function (d) {
      self.postMessage({ w: w, h: h, buf: d.data.buffer }, [d.data.buffer]);
    });
  }).catch(function (err) { self.postMessage({ error: String(err && err.message || err) }); });
};
