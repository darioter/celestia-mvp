/* "No soy un robot" (Cloudflare Turnstile) para registro, login y recuperar contraseña.
   La clave de sitio es pública. La secreta va solo en Supabase → Authentication → Attack Protection.
   Mientras SITEKEY esté vacía, celestiaCaptcha() devuelve undefined y todo funciona como antes. */
(function () {
  var SITEKEY = '0x4AAAAAAGekbPatFByBh5T5';
  var cargando = null;
  function cargar() {
    if (window.turnstile) return Promise.resolve();
    if (cargando) return cargando;
    cargando = new Promise(function (ok, ko) {
      var s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true; s.onload = ok; s.onerror = function () { cargando = null; ko(new Error('No se pudo cargar la verificación')); };
      document.head.appendChild(s);
    });
    return cargando;
  }
  window.celestiaCaptcha = async function () {
    if (!SITEKEY) return undefined;
    await cargar();
    var box = document.getElementById('cel-captcha');
    if (!box) {
      box = document.createElement('div');
      box.id = 'cel-captcha';
      box.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483000';
      document.body.appendChild(box);
    }
    box.innerHTML = '';
    return new Promise(function (ok, ko) {
      var id = window.turnstile.render(box, {
        sitekey: SITEKEY,
        appearance: 'interaction-only',
        language: (document.documentElement.lang || 'es').slice(0, 2),
        callback: function (t) { ok(t); setTimeout(function () { try { window.turnstile.remove(id); } catch (e) {} }, 300); },
        'error-callback': function () { ko(new Error('No pudimos verificar que no sos un robot. Recargá la página e intentá de nuevo.')); },
        'timeout-callback': function () { ko(new Error('La verificación tardó demasiado. Intentá de nuevo.')); }
      });
    });
  };
  if (SITEKEY) document.addEventListener('DOMContentLoaded', function () { cargar().catch(function () {}); });
})();
