// Alta de anfitriones (Airbnb, Booking, alquiler temporario, inmobiliarias) desde /anfitriones.
// Valida, guarda en la tabla `anfitriones` con la service key y avisa a Daro por mail
// (Gmail de Celestia vía metodofermento; respaldo Resend).
export const config = { runtime: 'edge' };

import { origenValido, motivoRechazo, limpiar, verificarCaptcha } from '../js/antispam.js';

const SUPA_URL = 'https://qolpnuscpmzqeacshfvu.supabase.co';
const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const PERFILES = { dueno: 'Dueño/a de la propiedad', coanfitrion: 'Co-anfitrión / administrador', inmobiliaria: 'Inmobiliaria de alquiler temporario', hotel: 'Hotel / casa de huéspedes' };
const PLATAFORMAS = { airbnb: 'Airbnb', booking: 'Booking', propia: 'Web o contacto directo', otra: 'Otra' };

export default async function handler(req) {
  if (req.method !== 'POST') return json({ ok: false }, 405);
  if (!origenValido(req)) return json({ ok: false, error: 'Origen no permitido' }, 403);

  let d;
  try { d = await req.json(); } catch { return json({ ok: false, error: 'JSON inválido' }, 400); }
  if (d.web) return json({ ok: true }); // trampa para bots: campo oculto completado
  if ((await verificarCaptcha(req, d.captcha)) === false) return json({ ok: false, error: 'captcha' }, 403);

  const motivo = motivoRechazo(d);
  if (motivo) return json({ ok: false, error: motivo }, 400);

  const fila = {
    nombre: limpiar(d.nombre, 80),
    email: String(d.email).trim().toLowerCase(),
    tel: limpiar(d.tel, 30) || null,
    perfil: PERFILES[d.perfil] ? d.perfil : null,
    plataformas: (Array.isArray(d.plataformas) ? d.plataformas : []).filter((p) => PLATAFORMAS[p]).slice(0, 4),
    zona: limpiar(d.zona, 120) || null,
    propiedades: Math.min(Math.max(parseInt(d.propiedades, 10) || 1, 1), 500),
    link: /^https?:\/\/\S+$/i.test(String(d.link || '').trim()) ? String(d.link).trim().slice(0, 300) : null,
    mensaje: limpiar(d.mensaje, 800) || null,
  };
  if (!fila.zona) return json({ ok: false, error: 'zona' }, 400);

  const sk = (process.env.SUPABASE_SERVICE_KEY || '').trim().replace(/^["']|["']$/g, '').replace(/^Bearer\s+/i, '');
  if (!sk) return json({ ok: false, error: 'Falta configuración' }, 500);
  const H = { apikey: sk, Authorization: 'Bearer ' + sk, 'Content-Type': 'application/json' };

  // Freno de abuso: mismo email en 24 h → ok sin repetir; más de 10 por hora → cortar
  const hace = (ms) => encodeURIComponent(new Date(Date.now() - ms).toISOString());
  const contar = async (filtro) => {
    const r = await fetch(`${SUPA_URL}/rest/v1/anfitriones?select=id&${filtro}`, { headers: { ...H, Prefer: 'count=exact', Range: '0-0' } });
    return Number((r.headers.get('content-range') || '').split('/')[1] || 0);
  };
  const [mismo, hora] = await Promise.all([
    contar(`email=eq.${encodeURIComponent(fila.email)}&created_at=gte.${hace(864e5)}`),
    contar(`created_at=gte.${hace(36e5)}`),
  ]);
  if (hora >= 5) return json({ ok: false, error: 'Demasiadas solicitudes' }, 429);
  if (mismo >= 1) return json({ ok: true, duplicado: true });

  const ins = await fetch(`${SUPA_URL}/rest/v1/anfitriones`, { method: 'POST', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(fila) });
  if (!ins.ok) return json({ ok: false, error: 'No se pudo guardar' }, 500);
  const [guardado] = await ins.json();

  const telDig = (fila.tel || '').replace(/\D/g, '');
  const filas = [
    ['Perfil', PERFILES[fila.perfil] || '—'],
    ['Publica en', fila.plataformas.map((p) => PLATAFORMAS[p]).join(', ') || '—'],
    ['Zona', fila.zona],
    ['Propiedades', fila.propiedades],
    ['Anuncio', fila.link ? `<a href="${esc(fila.link)}">${esc(fila.link)}</a>` : '—'],
    ['Mensaje', fila.mensaje || '—'],
  ];
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #E7DFCF;border-radius:14px;overflow:hidden">
    <div style="background:#0D1B2A;color:#FAF6EF;padding:18px 22px"><div style="font-size:11px;letter-spacing:.18em;color:#E8C96B">NUEVO ANFITRIÓN · #${guardado?.id || ''}</div>
    <div style="font-size:20px;margin-top:4px">${esc(fila.nombre)}</div><div style="opacity:.75;font-size:14px">${esc(fila.email)}${fila.tel ? ' · ' + esc(fila.tel) : ''}</div></div>
    <table style="width:100%;border-collapse:collapse;font-size:14px">${filas.map(([k, v]) => `<tr><td style="padding:10px 22px;color:#8a7a62;width:120px;border-top:1px solid #F0E8D6">${k}</td><td style="padding:10px 22px;border-top:1px solid #F0E8D6;color:#0D1B2A">${k === 'Anuncio' ? v : esc(v)}</td></tr>`).join('')}</table>
    ${telDig.length >= 8 ? `<div style="padding:16px 22px"><a href="https://wa.me/${telDig}" style="background:#25D366;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-weight:bold">Escribirle por WhatsApp</a></div>` : ''}</div>`;
  const asunto = `🏡 Nuevo anfitrión — ${fila.nombre} · ${fila.zona}`;

  try {
    const g = await fetch('https://metodofermento.vercel.app/api/notificar', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-celestia': process.env.AVISO_SECRET || 'aviso' },
      body: JSON.stringify({ asunto, html, replyTo: fila.email }),
    });
    if (g.ok) return json({ ok: true, id: guardado?.id });
  } catch (e) {}
  const key = process.env.RESEND_API_KEY;
  if (key) {
    await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.NOTIFY_FROM || 'Celestia <no-reply@chefprivado.ar>', to: [process.env.NOTIFY_TO || 'dario@dali-arquitectura.com.ar'], reply_to: fila.email, subject: asunto, html }),
    }).catch(() => {});
  }
  return json({ ok: true, id: guardado?.id });
}
