// Alerta de seguridad: la base (trigger en auth.users) avisa acá cuando alguien crea una cuenta
// o pide restablecer una contraseña. Para que nadie pueda inventar alertas, este endpoint no confía
// en lo que recibe: busca al usuario con la clave service_role y solo avisa si el evento es real y reciente.
// Usa las variables que ya existen en Vercel: SUPABASE_SERVICE_KEY, RESEND_API_KEY (y NOTIFY_TO opcional).
export const config = { runtime: 'edge' };

const SUPA_URL = 'https://qolpnuscpmzqeacshfvu.supabase.co';
const ADMINS = ['dario@dali-arquitectura.com.ar', 'celestiachefs@gmail.com'];
const esc = (v) => String(v ?? '').slice(0, 300).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fecha = (iso) => new Date(iso).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'medium' });
const ok = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });

export default async function handler(req) {
  if (req.method !== 'POST') return ok({ ok: false }, 405);
  let d; try { d = await req.json(); } catch { return ok({ ok: false }, 400); }
  const id = String(d?.user_id || '');
  const evento = d?.evento === 'recuperacion' ? 'recuperacion' : 'alta';
  if (!/^[0-9a-f-]{36}$/.test(id)) return ok({ ok: false }, 400);

  const sk = (process.env.SUPABASE_SERVICE_KEY || '').trim().replace(/^["']|["']$/g, '').replace(/^Bearer\s+/i, '');
  const r = await fetch(`${SUPA_URL}/auth/v1/admin/users/${id}`, { headers: { apikey: sk, Authorization: 'Bearer ' + sk } });
  if (!r.ok) return ok({ ok: false, error: 'usuario' }, 404);
  const u = await r.json();

  const cuando = evento === 'alta' ? u.created_at : u.recovery_sent_at;
  if (!cuando || Date.now() - new Date(cuando).getTime() > 10 * 60 * 1000) return ok({ ok: false, error: 'viejo' }, 409);

  const email = String(u.email || '');
  const proveedores = (u.identities || []).map(i => i.provider).join(', ') || (u.app_metadata?.provider ?? '—');
  const esAdmin = ADMINS.includes(email.toLowerCase());
  const raro = /example\.com$|probe|pentest|test/i.test(email);

  let titulo, detalle;
  if (evento === 'recuperacion') {
    titulo = esAdmin ? '⚠️ Pidieron restablecer la contraseña de una cuenta ADMIN' : 'Pidieron restablecer una contraseña';
    detalle = esAdmin
      ? 'Si no fuiste vos, no toques el link del mail de restablecer: sin acceso a tu casilla no pueden usarlo. Avisame si se repite.'
      : 'Es normal si un cliente o chef olvidó su contraseña.';
  } else {
    titulo = raro ? '⚠️ Cuenta nueva sospechosa' : 'Cuenta nueva en Celestia';
    detalle = proveedores.includes('google')
      ? 'Entró con Google (mail verificado por Google).'
      : 'Se registró con mail y contraseña: no puede entrar hasta confirmar el mail.';
  }

  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #eee;border-radius:12px">
    <h2 style="margin:0 0 12px;font-size:18px">${esc(titulo)}</h2>
    <table style="font-size:14px;line-height:1.7">
      <tr><td style="color:#888;padding-right:12px">Mail</td><td><b>${esc(email)}</b></td></tr>
      <tr><td style="color:#888;padding-right:12px">Cuándo</td><td>${esc(fecha(cuando))}</td></tr>
      <tr><td style="color:#888;padding-right:12px">Acceso</td><td>${esc(proveedores)}</td></tr>
      <tr><td style="color:#888;padding-right:12px">Cuenta creada</td><td>${esc(fecha(u.created_at))}</td></tr>
    </table>
    <p style="font-size:13px;color:#555;margin-top:16px">${esc(detalle)}</p>
    <p style="font-size:12px;color:#999">Para borrar una cuenta: Supabase → Authentication → Users.</p></div>`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'Celestia Seguridad <seguridad@chefprivado.ar>',
      to: [process.env.NOTIFY_TO || 'dario@dali-arquitectura.com.ar'],
      subject: `${titulo} · ${email}`,
      html,
    }),
  });
  return ok({ ok: res.ok }, res.ok ? 200 : 502);
}
