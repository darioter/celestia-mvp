/* Código de anfitrión (alquileres temporarios).
   - Si la URL trae ?anf=ANF-…, se guarda 60 días en este navegador.
   - Toda reserva o pedido de cajas que salga desde la web lleva ese código (campo anfitrion_codigo).
   - La base valida el código: si no es de un socio activo, lo descarta (trigger en Supabase). */
(function () {
  var K = 'celAnf', DIAS = 60;
  function leer() { try { var v = JSON.parse(localStorage.getItem(K) || 'null'); if (v && v.c && Date.now() - v.t < DIAS * 864e5) return v.c; } catch (e) {} return null; }
  try {
    var q = new URLSearchParams(location.search).get('anf');
    if (q && /^ANF-[A-Z0-9-]{2,30}$/i.test(q.trim())) {
      localStorage.setItem(K, JSON.stringify({ c: q.trim().toUpperCase(), t: Date.now() }));
      try { window.celTrack && celTrack('anfitrion_qr', { codigo: q.trim().toUpperCase() }); } catch (e) {}
    }
  } catch (e) {}
  window.celAnfitrion = leer;
  var f0 = window.fetch; if (!f0 || f0._anf) return;
  var envolver = function (input, init) {
    try {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var cod = leer();
      if (cod && init && /post/i.test(init.method || '') && typeof init.body === 'string' && /\/rest\/v1\/(reservas|pedidos_cajas)(\?|$)/.test(url)) {
        var b = JSON.parse(init.body), add = function (o) { if (o && typeof o === 'object' && !o.anfitrion_codigo) o.anfitrion_codigo = cod; };
        Array.isArray(b) ? b.forEach(add) : add(b);
        init = Object.assign({}, init, { body: JSON.stringify(b) });
      }
    } catch (e) {}
    return f0.call(this, input, init);
  };
  envolver._anf = true; window.fetch = envolver;
})();
