/* Archivos privados de Celestia.
   En la base se guardan como "bucket:ruta" (avatares:… o docs-chefs:…), nunca como URL pública.
   Este script los convierte en links firmados que vencen solos:
   - <img src="avatares:…">  → la foto se ve (link de 1 h)
   - <a href="docs-chefs:…"> → al tocarlo abre el documento (link de 5 min) */
(function () {
  var BUCKETS = ['avatares', 'docs-chefs'];
  function cliente() { try { return typeof supa !== 'undefined' ? supa : window.supa; } catch (e) { return window.supa; } }
  function parse(v) {
    if (!v) return null;
    for (var i = 0; i < BUCKETS.length; i++) {
      var pre = BUCKETS[i] + ':';
      if (v.indexOf(pre) === 0) return { bucket: BUCKETS[i], path: v.slice(pre.length).split('?')[0] };
    }
    return null;
  }
  var cache = {};
  async function firmar(v, seg) {
    var x = parse(v), s = cliente(); if (!x || !s) return null;
    var k = v + '|' + seg;
    if (cache[k] && cache[k].hasta > Date.now()) return cache[k].url;
    var r = await s.storage.from(x.bucket).createSignedUrl(x.path, seg);
    if (!r.data || !r.data.signedUrl) return null;
    cache[k] = { url: r.data.signedUrl, hasta: Date.now() + (seg - 60) * 1000 };
    return r.data.signedUrl;
  }
  window.celestiaFirmar = firmar;

  function resolverImgs(root) {
    var imgs = (root.querySelectorAll ? root.querySelectorAll('img') : []);
    if (root.tagName === 'IMG') imgs = [root];
    Array.prototype.forEach.call(imgs, function (img) {
      var v = img.getAttribute('src');
      if (!parse(v)) return;
      img.setAttribute('data-priv', v);
      img.removeAttribute('src');
      firmar(v, 3600).then(function (u) { if (u && img.getAttribute('data-priv') === v) img.src = u; });
    });
  }
  new MutationObserver(function (muts) {
    muts.forEach(function (m) {
      if (m.type === 'attributes') resolverImgs(m.target);
      else m.addedNodes.forEach(function (n) { if (n.nodeType === 1) resolverImgs(n); });
    });
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  document.addEventListener('DOMContentLoaded', function () { resolverImgs(document); });

  document.addEventListener('click', async function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || !parse(a.getAttribute('href'))) return;
    e.preventDefault();
    var w = window.open('', '_blank');
    var u = await firmar(a.getAttribute('href'), 300);
    if (u) { if (w) w.location = u; else location.href = u; }
    else { if (w) w.close(); alert('No se pudo abrir el archivo. Volvé a iniciar sesión e intentá de nuevo.'); }
  }, true);
})();
