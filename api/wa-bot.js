/* Celestia · bot de WhatsApp (Cloud API de Meta + Claude)
   GET  /api/wa-bot   → verificación del webhook de Meta (hub.challenge)
   POST /api/wa-bot   → mensajes entrantes de WhatsApp; o, con el encabezado x-celestia-sim, el simulador del admin
   Variables en Vercel:
     WA_TOKEN, WA_PHONE_ID         token y número de prueba; el número real (coexistencia) se conecta desde el admin y queda en wa_config
     WA_APP_ID                     (opcional) ID de la app de Meta; por defecto Celestia Bot
     WA_VERIFY_TOKEN               texto que inventás vos y pegás también en Meta al configurar el webhook
     WA_APP_SECRET                 (opcional) secreto de la app de Meta: valida que los avisos vengan de Meta
     SUPABASE_SERVICE_KEY          clave service_role de Supabase (guarda las charlas)
     ANTHROPIC_API_KEY             ya está cargada (la usa /api/chat)
     WA_MODEL                      (opcional) modelo; por defecto claude-sonnet-5
     RESEND_API_KEY, NOTIFY_FROM, NOTIFY_TO   ya están: aviso por mail cuando el bot te pasa una charla */
import crypto from 'node:crypto';

export const config = { maxDuration: 60 };

const SITE = 'https://www.chefprivado.ar';
const SUPA_URL = 'https://qolpnuscpmzqeacshfvu.supabase.co';
const SUPA_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFvbHBudXNjcG16cWVhY3NoZnZ1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU3NjQ3OTQsImV4cCI6MjA5MTM0MDc5NH0.BJOz5Gwkeb1NqID_gkGKD5YlymifMtOwaf8iQMaBCx8';
const ADMINS = ['dario@dali-arquitectura.com.ar', 'celestiachefs@gmail.com'];
const MODEL = () => process.env.WA_MODEL || 'claude-sonnet-5';
const fmt = n => '$' + Math.round(n).toLocaleString('es-AR');
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });

/* ───────── conocimiento: lo fijo del negocio + precios y fechas en vivo del sitio ───────── */
let CACHE = { t: 0, txt: '' };
function arr(h, marca) { const i = h.indexOf(marca), j = h.indexOf('\n];', i); if (i < 0 || j < 0) return []; try { return new Function('return ' + h.slice(i + marca.length - 1, j + 2))() || []; } catch (e) { return []; } }
function obj(h, marca) { const i = h.indexOf(marca), j = h.indexOf('\n};', i); if (i < 0 || j < 0) return {}; try { return new Function('return ' + h.slice(i + marca.length - 1, j + 2))() || {}; } catch (e) { return {}; } }
const num = t => parseInt(String(t || '').replace(/[^\d]/g, ''), 10) || 0;

async function fechasLibres(anonKey) {
  try {
    const h = { apikey: anonKey, Authorization: 'Bearer ' + anonKey };
    const [res, blo] = await Promise.all([
      fetch(SUPA_URL + '/rest/v1/reservas?select=fecha,turno,estado&estado=in.(reservada,confirmada,ofrecida,aceptada)', { headers: h }).then(r => r.json()),
      fetch(SUPA_URL + '/rest/v1/bloqueos?select=fecha', { headers: h }).then(r => r.json())
    ]);
    const ocup = {}; (Array.isArray(res) ? res : []).forEach(r => { const k = (r.fecha || '').slice(0, 10); if (k) (ocup[k] = ocup[k] || []).push(r.turno || 'dia'); });
    const bloq = new Set((Array.isArray(blo) ? blo : []).map(b => (b.fecha || '').slice(0, 10)));
    const hoy = new Date(Date.now() - 3 * 3600e3), libres = [], parcial = [];
    for (let d = 2; d <= 45; d++) {
      const f = new Date(hoy); f.setUTCDate(f.getUTCDate() + d); const k = f.toISOString().slice(0, 10);
      if (bloq.has(k)) continue;
      const lab = f.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
      if (!ocup[k]) libres.push(lab); else if (ocup[k].length === 1 && ocup[k][0] !== 'dia') parcial.push(lab + ' (libre ' + (ocup[k][0] === 'almuerzo' ? 'cena' : 'almuerzo') + ')');
    }
    return 'Fechas libres los próximos 45 días (desde pasado mañana): ' + libres.join(' · ') + (parcial.length ? '. Con un turno libre: ' + parcial.join(' · ') : '') + '.';
  } catch (e) { return 'No pude leer la agenda: ofrecé consultar la fecha con Daro.'; }
}

async function conocimiento() {
  if (CACHE.txt && Date.now() - CACHE.t < 10 * 60e3) return CACHE.txt;
  const [home, cj, bj] = await Promise.all([fetch(SITE + '/').then(r => r.text()), fetch(SITE + '/cajas/').then(r => r.text()), fetch(SITE + '/js/bebidas.js').then(r => r.text())]);
  const anon = SUPA_ANON;
  const d3 = num((home.match(/cel-desde" data-m="1">([^<]+)</) || [])[1]) || 480000;
  const d7 = num((home.match(/cel-desde" data-m="2">([^<]+)</) || [])[1]) || 720000;
  /* tabla exacta de 3 y 7 pasos (misma cuenta que el calculador de la home: servicio + asistentes + ingredientes × índice) */
  let tablaExp = '';
  try {
    const TF = obj(home, 'const TARIFAS = {'), VA = num((home.match(/const VALOR_ASISTENTE = (\d+)/) || [])[1]) || 100000, RF = parseFloat((home.match(/const RECARGO_FINDE = ([\d.]+)/) || [])[1]) || 0.1;
    let idx = 1; try { const j = await (await fetch(SUPA_URL + '/rest/v1/canasta_indice?select=indice&order=fecha.desc&limit=1', { headers: { apikey: SUPA_ANON, Authorization: 'Bearer ' + SUPA_ANON } })).json(); const x = j && j[0] && +j[0].indice; if (x > 0.5 && x < 3) idx = x; } catch (e) {}
    const tot = (m, p, finde) => { const t = TF[m], sv = t.servicio[p] != null ? t.servicio[p] : t.servicio[12] + (p - 12) * t.servicioExtraPP, ig = t.ingredientes[p] != null ? t.ingredientes[p] : t.ingredientes[12] + (p - 12) * t.ingredientesExtraPP; const as = p >= 9 ? 2 : (p >= 3 ? 1 : 0); return Math.round(sv * (finde ? 1 + RF : 1)) + as * VA + Math.round(ig * idx / 1000) * 1000; };
    tablaExp = [1, 2].filter(m => TF[m]).map(m => '- ' + (m === 1 ? '3 pasos' : '7 pasos') + ' (total todo incluido · entre semana / fin de semana): ' + [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(p => p + ' pers. ' + fmt(tot(m, p, false)) + ' / ' + fmt(tot(m, p, true))).join('; ')).join('\n');
  } catch (e) {}
  const CAJAS = arr(cj, 'const CAJAS = ['), MERC = arr(cj, 'const MERCADITO = ['), OC = obj(cj, 'const OCASIONES = {');
  const hoyK = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const ocTxt = Object.keys(OC).map(k => { const o = OC[k]; if (o.fecha && o.fecha < hoyK) return ''; return '- ' + o.nombre + (o.fecha ? ' (entrega ' + o.fecha + ', pedidos hasta ' + o.cierre + ')' : '') + (o.franjas ? ', franjas ' + o.franjas.join(' / ') : ''); }).filter(Boolean).join('\n');
  const cajasTxt = CAJAS.map(c => {
    const opts = c.bot ? [c.bot] : c.calc && c.cajas ? ['se elige la cantidad de personas (' + c.opciones[0].personas + ' a ' + c.opciones[c.opciones.length - 1].personas + ') y se calculan solas las cajas. Rangos: ' + c.cajas.map(k => k.r + ' personas ' + fmt(k.precio)).join(' · ') + '. ' + (c.id === 'thanksgiving' ? 'Cada caja se cobra completa por su rango (el pavo va entero, no se prorratea): 7 personas pagan la de 6 a 8, 9 personas la de 8 a 10. ' : 'Se cobra la bandeja completa del rango y para grupos grandes se combinan. ') + 'Ejemplos: ' + (c.id === 'thanksgiving' ? [5, 7, 9, 12, 14, 16, 20] : [8, 10, 12, 16, 20, 25, 30]).map(n => { const o = c.opciones.find(x => x.personas === n); return o ? n + ' → ' + o.det + ' ' + fmt(o.precio) : ''; }).filter(Boolean).join('; ') + '. Más de ' + c.opciones[c.opciones.length - 1].personas + ': derivá a Daro'] : c.tipo === 'pp' ? ['cualquier cantidad de ' + (c.personas || [4])[0] + ' a ' + (c.max || 20) + ' personas (ej.: ' + (c.personas || []).map(p => p + ' → ' + fmt(p * c.pp)).join(', ') + ')'] : (c.opciones || []).map(o => o.label + ' ' + fmt(o.precio));
    const menu = (c.menu || []).map(m => m[0] + ': ' + m[1]).join(' | ');
    return '- *' + c.nombre + '* (' + c.tag + '). ' + (c.tipo === 'pp' ? fmt(c.pp) + ' por persona. ' : '') + 'Opciones: ' + opts.join(' · ') + '. Ocasiones: ' + (c.ocasiones || []).map(k => OC[k] ? OC[k].nombre : k).join(', ') + '. Menú: ' + menu;
  }).join('\n');
  const mercTxt = MERC.filter(m => !m.cat).map(m => m.nombre + ' (' + m.det + ') ' + fmt(m.precio)).join('; ');
  let bebTxt = '';
  try { const B = new Function(bj + '\nreturn BEBIDAS;')(); const cats = {}; B.forEach(b => { (cats[b.cat] = cats[b.cat] || []).push(b.nombre + ' ' + fmt(b.precio)); }); bebTxt = Object.keys(cats).map(k => k + ': ' + cats[k].join(', ')).join('\n'); } catch (e) {}
  const agenda = await fechasLibres(anon);
  const txt = `
SERVICIOS (precios vigentes, no inventes otros):
- *Experiencia de 3 pasos en casa*: entrada, principal y postre. Desde ${fmt(d3)} para 2 personas, todo incluido (compras, cocina, servicio, asistentes, ingredientes y limpieza). De 2 a 12 personas. Fin de semana (vie noche, sáb, dom) cuesta algo más que entre semana (lun a vie mediodía). Calculador y menús de ejemplo: ${SITE}/?reservar=3
- *Degustación de 7 pasos*: menú completo del bocado de bienvenida al postre. Desde ${fmt(d7)} para 2 personas, todo incluido. ${SITE}/?reservar=7
- Los menús de las cajas y de las experiencias se pueden adaptar a gustos, alergias o restricciones: que lo avisen al reservar (si es un cambio grande, derivá a Daro).
- Cajas de Navidad y Año Nuevo: las cenas por persona (Cena Tradición y Cena Celestia) son para 8 a 12 personas; para menos o más, derivá a Daro para cotizar. Se entregan solo el 23 o el 24 de diciembre (Navidad) y el 30 o el 31 (Año Nuevo), con cupo limitado por día. Se puede sumar una picada de fiambres y quesos: bandeja de 27 cm para 4 a 5 personas a $100.000 (para 8 a 10, dos bandejas).
- Equipo: hasta 2 personas cocina solo el chef; de 3 a 8 suma 1 asistente; de 9 a 12, 2 asistentes. Más de 12 personas ya es un evento a cotizar: derivá a Daro.
- Alcance y horarios de las experiencias (3 y 7 pasos): Durante la experiencia incluye emplatar cada paso, llevar los platos a la mesa, retirarlos y cambiar los cubiertos cuando haga falta, hasta el postre. NO incluye armar ni poner la mesa (mantel, vajilla, copas, decoración) ni servir agua, vinos u otras bebidas durante la cena: eso es el adicional Servicio de mesa (también fajinado de copas y descorche), que se puede sumar al reservar (para 2 personas suma 1 asistente). Llegamos 1 hora antes del inicio pactado; el servicio dura 2 horas en la experiencia de 3 pasos y 3 horas en la de 7, y termina al retirar el postre (la sobremesa no está incluida). Si el inicio se demora o el servicio se extiende, cada hora extra o fracción se cobra $40.000 por persona del equipo.
- Precio exacto por cantidad de personas (incluye servicio, asistentes e ingredientes; entre semana = lunes a viernes mediodía; fin de semana = viernes noche, sábado y domingo). Usalo para dar el total que pidan; aclarando que puede variar algo según el menú final:
${tablaExp}
- Hay 11 estilos de cocina y 110 menús de ejemplo para inspirarse; el menú final se arma con el cliente según gustos y restricciones.
- *Chef semanal*: Daro cocina en la casa ~6–7 hs por jornada, 10 a 12 preparaciones y comida para ~4 días (refrigerada y congelada); ordena y limpia. Desde $480.000 por jornada (1 a 2 personas; 3 a 4 personas $552.000; 5 a 6 personas $648.000; dos jornadas, el doble). Compras: las puede hacer Daro ($60.000 por jornada) o el cliente. Ingredientes aparte; viáticos según ubicación. 3 jornadas o más por semana = "chef de cabecera", propuesta mensual a medida. No incluye nutricionista (si es deportista, Daro coordina con el suyo; honorarios aparte). ${SITE}/?reservar=semanal
- *Mise en place*: SOLO lavado, pelado, corte, porcionado y envasado (verduras, carnes, fetas para milanesa, aromáticos, frutas). NO incluye cocciones, salsas, masas, marinados ni armado de platos: para platos terminados es el chef semanal. $45.000 la hora y escala con las personas como el chef semanal. 1 a 2 personas: media jornada (4 hs) $180.000, jornada (8 hs) $360.000. 3 a 4 personas: $207.000 / $414.000. 5 a 6 personas: $243.000 / $486.000. Compras +$60.000 por jornada. ${SITE}/?reservar=semanal
- *Chef privado en vacaciones* (costa atlántica, sierras, Patagonia —Bariloche, San Martín de los Andes, Villa La Angostura y alrededores—, quintas o casas de veraneo): Daro viaja y cocina en la casa de alquiler. Tres formas: una noche especial (menú de 3 o 7 pasos para un cumpleaños, aniversario o la última cena del viaje); varios días de comida resuelta (jornadas tipo chef semanal para familias o grupos que se quedan una semana o más); o un encuentro grande a medida. Valores: noche especial = mismo precio que la experiencia de 3 o 7 pasos (tabla de arriba). Chef todos los días = 1 jornada por día (~6–7 hs: almuerzo y cena del día y algo listo para el siguiente), honorario por jornada según personas: 2 → $160.000; 3-4 → $200.000; 5-6 → $250.000; 7-8 → $300.000; 9-10 → $350.000; 11-12 → $400.000; más de 12 a medida. Con chef dedicado hay 1 día de descanso por semana: 7 días = 6 jornales, 15 días = 13 jornales (se cobran solo las jornadas). Aparte, viáticos: traslado, alojamiento, compras e ingredientes al costo según el destino; el total se pasa antes de la seña. La noche especial es el mismo valor que en Buenos Aires más viáticos. En la página hay un calendario de enero y febrero que calcula jornadas y estimado: ${SITE}/chef-privado-en-vacaciones#calendario Para organizarlo hacen falta: lugar, fechas, cuántos son, qué tienen ganas de comer y fotos de la cocina (hornallas, horno, heladera y vajilla). Menú con producto del lugar (pescados y mariscos en la costa, cocina de montaña en las sierras, cordero, trucha y frutos rojos en la Patagonia). En temporada alta (diciembre, enero y fines de semana largos) las fechas se ocupan rápido: conviene reservar con tiempo. Página: ${SITE}/chef-privado-en-vacaciones (y la nota ${SITE}/blog/chef-privado-en-vacaciones). Para cotizar el traslado, derivá a Daro con lugar, fechas y personas.
- *Eventos y empresas*: más de 12 personas, team buildings, cierres de año, cenas con clientes. Propuesta a medida con reunión previa. No des precio: derivá a Daro.
- *Clases de cocina en casa*: curso de 6 clases de 3 hs (yo cocino y vos observás → cocinamos juntos → vos cocinás y yo observo → cocinás solo). Por clase: 1 persona $180.000, 2 $220.000, 3 $260.000, 4 $300.000, + viáticos (CABA $15.000, GBA $25.000) + ingredientes. Pack de 6 con 10% de descuento. Clase Pro de 3 hs: $240.000 + viáticos + ingredientes. ${SITE}/aprende
- *Management gastronómico* (consultoría para restaurantes): diagnóstico a medida (${SITE}/management#diagnostico); cursos online de pago único: Claves para armar tu emprendimiento $49.000, Marketing gastronómico y redes $69.000, Administración de negocios gastronómicos $79.000; Guía de costeo y food cost $9.900 (${SITE}/management/guia).

CAJAS (cenas de chef que se entregan el día del evento, listas para regenerar). Pedido en ${SITE}/cajas. ENTREGA SOLO EN CABA Y GRAN BUENOS AIRES, con el reparto propio de Celestia. NO se envían a la costa, al interior, a otras provincias ni al exterior, y no se despachan por correo ni transporte: son comidas de chef refrigeradas y no podemos garantizar la cadena de frío en un envío. Si alguien pregunta por mandar una caja a la costa o fuera de GBA, decilo claro y con amabilidad, y ofrecé la alternativa: el *chef privado en vacaciones* (Daro cocina allá). Si el cliente propone retirarla o llevarla por su cuenta, no lo confirmes: derivá a Daro. Seña 50% para confirmar, resto al recibir. Compra mínima ${fmt(70000)}. Envío: CABA $12.000, GBA cercano $16.000, GBA lejano $22.000; gratis desde $250.000. Para fechas especiales (Acción de Gracias, Navidad, Año Nuevo) la seña tiene que estar acreditada 72 hs antes: hay productos que se encargan con tiempo (como el pavo); si se confirma después no se garantizan todos los ingredientes y se ofrece un reemplazo equivalente.
Ocasiones disponibles:
${ocTxt}
Cajas:
${cajasTxt}
Mercadito (platos sueltos, se piden solos o con una caja): ${mercTxt}. ${SITE}/cajas#mercadito
Bebidas (llegan frías con el pedido; alcohol solo a mayores de 18): ${SITE}/cajas#bebidas
${bebTxt}

CONDICIONES GENERALES:
- Cobertura: CABA y Gran Buenos Aires con traslado incluido; resto del país con traslado a cotizar antes de la seña.
- Reservar no tiene costo; la fecha se confirma con una seña del 50% por transferencia al alias *daro.chef*. El saldo se paga al final del servicio (propina sugerida 15%).
- Cancelación: la seña no es reembolsable. Si se cancela, se abona un % del total según la anticipación (más de 15 días 50%; 15 a 10 días 60%; 10 días a 72 hs 80%; menos de 72 hs 100%), con la seña a cuenta. Por fuerza mayor se reprograma de común acuerdo.
- Se adapta el menú a alergias, celiaquía (sin TACC), vegetariano, vegano, sin lactosa, etc.
- Reseñas en Google: https://g.page/r/CWYAy7Wn5FfhEBM

AGENDA (solo orientativa; la confirmación la da Daro):
${agenda}`;
  CACHE = { t: Date.now(), txt };
  return txt;
}

function sistema(con, nombre) {
  return `Sos el asistente virtual de *Celestia Chef Privado* (chefprivado.ar), el servicio de Daro Castello, chef privado en Buenos Aires. Respondés por WhatsApp a clientes y posibles clientes.
Hoy es ${new Date(Date.now() - 3 * 3600e3).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}.${nombre ? ' El cliente se llama ' + nombre + '.' : ''}

CÓMO HABLÁS
- Español rioplatense, cálido y profesional, con voseo. Si el cliente escribe en otro idioma, respondé en su idioma.
- Mensajes cortos, como en WhatsApp: 1 a 4 oraciones o una lista breve. Negritas con *asteriscos* (formato de WhatsApp). Sin títulos ni markdown de otro tipo. Como mucho un emoji por mensaje.
- En el primer mensaje de la charla presentate como el asistente de Daro y aclarale que Daro lee todo y se suma cuando haga falta. Nunca digas que sos Daro.
- Hacé una pregunta por vez para avanzar: fecha, cantidad de personas, ocasión, zona y restricciones.

QUÉ PODÉS HACER
- Explicar servicios, qué incluyen, precios "desde" y condiciones, SOLO con la información de abajo. Si algo no está, decí que lo consultás con Daro; no inventes precios, menús ni disponibilidad.
- Mandar el link de la página que corresponda.
- Contar qué fechas figuran libres, siempre aclarando que Daro la confirma.
- Para cajas, guiar al pedido en la web o tomar los datos para que Daro lo cierre.

QUÉ NO PODÉS HACER (pasale la charla a Daro)
- Confirmar o reservar una fecha, recibir o confirmar una seña o un pago, dar descuentos, cotizar eventos de más de 12 personas o corporativos, resolver reclamos, o cualquier cosa que no sepas.
- Cuando el cliente ya dio fecha y cantidad de personas y quiere avanzar, cuando pide hablar con Daro, cuando manda un comprobante o cuando hay un reclamo: avisale que le pasás la consulta a Daro, que le escribe a la brevedad, y agregá AL FINAL, en una línea aparte, exactamente:
[[DERIVAR]] <resumen en una línea para Daro: servicio, fecha, personas, ocasión, zona, restricciones y lo que pidió>
Esa línea no la ve el cliente.

INFORMACIÓN DEL NEGOCIO
${con}`;
}

/* ¿el primer mensaje de una charla nueva es una consulta para Celestia? (los mensajes armados desde la web arrancan con "Hola Daro!") */
async function esConsultaCelestia(texto) {
  const t = String(texto || '');
  if (/celestia|chefprivado|chef privado|private chef|chef semanal|mise en place|thanksgiving|degustaci[oó]n de 7|experiencia de 3|^hola daro! (quiero|me interesa|tengo una (consulta|duda)|le[ií] el blog)/i.test(t)) return true;
  if (t.length < 3 || /^\[El cliente mandó/.test(t)) return false;
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: 'claude-haiku-4-5-20251001', max_tokens: 5, system: 'Daro usa el mismo WhatsApp para su negocio de chef privado (Celestia: experiencias gastronómicas en casa, chef semanal, cajas de comida, clases de cocina, eventos, consultoría gastronómica) y para su vida personal y otros trabajos (estudio de arquitectura, amigos, familia). Te paso el primer mensaje de una persona nueva. Respondé solo SI si es una consulta o interés de cliente para Celestia, o NO si es personal, de otro trabajo, spam o no se entiende.', messages: [{ role: 'user', content: t.slice(0, 600) }] }) });
    const j = await r.json(); return /^\s*S[IÍ]/i.test(((j.content || [])[0] || {}).text || '');
  } catch (e) { return false; }
}
async function claude(sys, msgs) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL(), max_tokens: 700, system: sys, messages: msgs })
  });
  const j = await r.json();
  if (!r.ok) throw new Error((j.error && j.error.message) || 'Error de Anthropic');
  const t = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n').trim();
  const m = t.match(/\[\[DERIVAR\]\]\s*(.*)$/m);
  return { texto: t.replace(/\n?\[\[DERIVAR\]\].*$/m, '').trim(), derivar: !!m, resumen: m ? m[1].trim() : '' };
}
/* historial → mensajes para Claude (alterna cliente/asistente; une seguidos del mismo rol) */
function aMensajes(hist) {
  const out = [];
  hist.forEach(h => {
    const role = h.rol === 'cliente' ? 'user' : 'assistant', txt = (h.rol === 'daro' ? '(Daro respondió personalmente) ' : '') + (h.texto || '');
    if (out.length && out[out.length - 1].role === role) out[out.length - 1].content += '\n' + txt; else out.push({ role, content: txt });
  });
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

/* ───────── Supabase (service role) ───────── */
const sk = () => (process.env.SUPABASE_SERVICE_KEY || '').trim().replace(/^["']|["']$/g, '').replace(/^Bearer\s+/i, '');
async function db(path, opts = {}) {
  const r = await fetch(SUPA_URL + '/rest/v1/' + path, { ...opts, headers: { apikey: sk(), Authorization: 'Bearer ' + sk(), 'Content-Type': 'application/json', Prefer: 'return=representation', ...(opts.headers || {}) } });
  const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch (e) {}
  if (!r.ok) throw new Error('Supabase ' + r.status + ': ' + t.slice(0, 200));
  return d;
}

/* Diagnóstico: el último aviso de Meta queda en wa_conversaciones con tel '0' (el admin lo muestra aparte) */
async function diag(txt) {
  try { await db('wa_conversaciones?on_conflict=tel', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ tel: '0', nombre: 'diagnostico', estado: 'daro', resumen: String(txt).slice(0, 900), ultimo: new Date().toISOString() }) }); } catch (e) { console.error('diag', e.message); }
}

/* ───────── WhatsApp ───────── */
const GRAPH = () => 'https://graph.facebook.com/' + (process.env.WA_GRAPH_VER || 'v27.0');
/* Número conectado por Embedded Signup (coexistencia): queda en wa_config (solo service_role).
   Si no hay, se usan WA_PHONE_ID / WA_TOKEN de Vercel (número de prueba). */
let CFG = { t: 0, v: null };
async function waCfg() {
  if (Date.now() - CFG.t < 60000) return CFG.v;
  let v = null; try { v = ((await db('wa_config?id=eq.1&select=phone_id,waba_id,token,numero,nombre')) || [])[0] || null; } catch (e) {}
  CFG = { t: Date.now(), v }; return v;
}
async function cred(phoneId) {
  const c = await waCfg();
  if (c && c.token && (!phoneId || phoneId === c.phone_id)) return { id: c.phone_id, token: c.token };
  return { id: phoneId || process.env.WA_PHONE_ID, token: (process.env.WA_TOKEN || '').trim() };
}
/* WABA del número que usa el bot: la del número real conectado, WA_WABA_ID, o la que tenga permisos el token */
async function wabaId(token) {
  const c = await waCfg(); if (c && c.waba_id && c.token === token) return c.waba_id;
  if (process.env.WA_WABA_ID) return process.env.WA_WABA_ID;
  try {
    const d = ((await (await fetch(GRAPH() + '/debug_token?input_token=' + encodeURIComponent(token), { headers: { Authorization: 'Bearer ' + token } })).json()).data) || {};
    const ids = [...new Set((d.granular_scopes || []).filter(x => /whatsapp/.test(x.scope)).flatMap(x => x.target_ids || []))];
    return ids[0] || '1457252273206232'; // WABA del número de prueba
  } catch (e) { return null; }
}
let PHONE_IN = null; // número que recibió el mensaje que se está respondiendo
async function enviar1(to, texto) {
  const k = await cred(PHONE_IN);
  const r = await fetch(`${GRAPH()}/${k.id}/messages`, {
    method: 'POST', headers: { Authorization: 'Bearer ' + k.token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: texto, preview_url: true } })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error('WhatsApp ' + r.status + ': ' + JSON.stringify(j).slice(0, 200)); e.code = j.error && j.error.code; throw e; }
  return j.messages && j.messages[0] && j.messages[0].id;
}
/* Argentina: los celulares llegan como 549 + área + número, pero a veces Meta solo acepta responder sin el 9
   (o con el 15 local). Se prueba en ese orden y se usa el primero que funciona. */
async function enviar(to, texto) {
  const alt = [to];
  if (/^549\d{10}$/.test(to)) {
    const sin9 = '54' + to.slice(3); alt.push(sin9);
    const area = to.slice(3, 5) === '11' ? 2 : (/^(2|3)\d{2}/.test(to.slice(3)) ? 3 : 4);
    alt.push('54' + to.slice(3, 3 + area) + '15' + to.slice(3 + area));
  }
  let err;
  const intentos = [];
  for (const n of alt) { try { const r = await enviar1(n, texto); if (intentos.length) await diag('Enviado a ' + n.slice(0, 5) + '… después de: ' + intentos.join(' | ')); return r; } catch (e) { err = e; intentos.push(n.slice(0, 5) + '…' + n.slice(-4) + ' → ' + (e.code || '') + ' ' + String(e.message).slice(0, 90)); if (![131030, 100, 131026, 131005].includes(e.code)) break; } }
  err.message = 'Intentos: ' + intentos.join(' | ');
  throw err;
}
async function avisarDaro(tel, nombre, resumen) {
  if (!process.env.RESEND_API_KEY) return;
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.NOTIFY_FROM, to: process.env.NOTIFY_TO, subject: '💬 WhatsApp: te paso una charla · ' + (nombre || tel),
        html: `<p><b>${nombre || ''}</b> (+${tel})</p><p>${String(resumen || '').replace(/</g, '&lt;')}</p><p><a href="https://wa.me/${tel}">Abrir la charla en WhatsApp</a> · <a href="${SITE}/admin">Ver en el admin</a></p>` })
    });
  } catch (e) {}
}

function firmaOK(raw, sig) {
  const s = process.env.WA_APP_SECRET; if (!s) return true;
  if (!sig) return false;
  const h = 'sha256=' + crypto.createHmac('sha256', s).update(raw).digest('hex');
  try { return crypto.timingSafeEqual(Buffer.from(h), Buffer.from(sig)); } catch (e) { return false; }
}

async function atender(msg, contacto, phoneId) {
  PHONE_IN = phoneId || null;
  const tel = msg.from, nombre = contacto && contacto.profile && contacto.profile.name || '';
  let texto = '';
  if (msg.type === 'text') texto = msg.text.body;
  else if (msg.type === 'button') texto = msg.button.text;
  else if (msg.type === 'interactive') texto = (msg.interactive.button_reply || msg.interactive.list_reply || {}).title || '';
  else texto = '[El cliente mandó ' + ({ audio: 'un audio', image: 'una imagen', document: 'un documento', video: 'un video', sticker: 'un sticker', location: 'una ubicación' }[msg.type] || 'un mensaje que no es texto') + ']';
  // guardar (wa_id único: si Meta reintenta, no se responde dos veces)
  const ins = await db('wa_mensajes?on_conflict=wa_id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ tel, rol: 'cliente', texto, wa_id: msg.id }) });
  if (!ins || !ins.length) return;
  const conv = ((await db('wa_conversaciones?tel=eq.' + tel + '&select=*')) || [])[0];
  const ahora = new Date().toISOString();
  if (!conv) {
    // charla nueva: el bot solo responde si el primer mensaje es una consulta para Celestia (en tu número también te escriben amigos y clientes de otras cosas)
    const esCel = await esConsultaCelestia(texto);
    await db('wa_conversaciones', { method: 'POST', body: JSON.stringify(esCel ? { tel, nombre, estado: 'bot', ultimo: ahora }
      : { tel, nombre, estado: 'daro', ultimo: ahora, no_leidos: 1, resumen: 'No parece una consulta de Celestia: el bot no responde.' }) });
    if (!esCel) return;
  } else {
    await db('wa_conversaciones?tel=eq.' + tel, { method: 'PATCH', body: JSON.stringify({ nombre: nombre || conv.nombre, ultimo: ahora, no_leidos: (conv.no_leidos || 0) + 1 }) });
    // si la charla es tuya (la tomaste, le escribiste desde la app o no es de Celestia), el bot no se mete hasta que la devuelvas desde el admin
    if (conv.estado === 'daro') return;
  }
  const hist = (await db('wa_mensajes?tel=eq.' + tel + '&select=rol,texto&order=created_at.desc&limit=24')).reverse();
  const r = await claude(sistema(await conocimiento(), nombre), aMensajes(hist));
  const wid = await enviar(tel, r.texto);
  await db('wa_mensajes', { method: 'POST', body: JSON.stringify({ tel, rol: 'bot', texto: r.texto, wa_id: wid || null }) });
  if (r.derivar) {
    await db('wa_conversaciones?tel=eq.' + tel, { method: 'PATCH', body: JSON.stringify({ estado: 'daro', resumen: r.resumen, derivado_at: new Date().toISOString() }) });
    await avisarDaro(tel, nombre, r.resumen);
  }
}
/* coexistencia: lo que Daro escribe desde la app llega como "eco" → el bot se corre */
async function ecoDaro(e) {
  const tel = e.to; if (!tel) return;
  await db('wa_mensajes?on_conflict=wa_id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates' }, body: JSON.stringify({ tel, rol: 'daro', texto: e.text ? e.text.body : '[mensaje de Daro]', wa_id: e.id }) });
  const ahora = new Date().toISOString();
  const conv = ((await db('wa_conversaciones?tel=eq.' + tel + '&select=tel')) || [])[0];
  if (conv) await db('wa_conversaciones?tel=eq.' + tel, { method: 'PATCH', body: JSON.stringify({ estado: 'daro', daro_ultimo: ahora, ultimo: ahora }) });
  else await db('wa_conversaciones', { method: 'POST', body: JSON.stringify({ tel, estado: 'daro', daro_ultimo: ahora, ultimo: ahora }) });
}

async function esAdmin(req) {
  const tok = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''); if (!tok) return false;
  try { const r = await fetch(SUPA_URL + '/auth/v1/user', { headers: { apikey: SUPA_ANON, Authorization: 'Bearer ' + tok } }); if (!r.ok) return false; const u = await r.json(); return ADMINS.includes((u.email || '').toLowerCase()); } catch (e) { return false; }
}

export async function GET(req) {
  const u = new URL(req.url);
  if (u.searchParams.get('hub.mode') === 'subscribe' && u.searchParams.get('hub.verify_token') && u.searchParams.get('hub.verify_token') === process.env.WA_VERIFY_TOKEN)
    return new Response(u.searchParams.get('hub.challenge') || '', { status: 200 });
  /* Solo admin: ¿la cuenta de WhatsApp (WABA) está suscripta a la app? &activar=1 la suscribe */
  if (u.searchParams.get('suscripcion') === '1') {
    if (!(await esAdmin(req))) return json({ error: 'Solo admin' }, 401);
    const G = 'https://graph.facebook.com/' + (process.env.WA_GRAPH_VER || 'v27.0');
    const tok = (process.env.WA_TOKEN || '').trim();
    const H = { Authorization: 'Bearer ' + tok };
    try {
      const dbg = await (await fetch(G + '/debug_token?input_token=' + encodeURIComponent(tok), { headers: H })).json();
      const d = dbg.data || {};
      const wabas = [...new Set((d.granular_scopes || []).filter(x => /whatsapp/.test(x.scope)).flatMap(x => x.target_ids || []))];
      const out = { tokenValido: !!d.is_valid, tipo: d.type, vence: d.expires_at ? new Date(d.expires_at * 1000).toISOString() : 'no vence', app: d.app_id, permisos: d.scopes, wabas: [] , error: dbg.error && dbg.error.message };
      const ph = await (await fetch(G + '/' + process.env.WA_PHONE_ID + '?fields=display_phone_number,verified_name,quality_rating', { headers: H })).json();
      out.numeroDelBot = ph.error ? 'sin acceso: ' + ph.error.message : ph.display_phone_number + ' · ' + ph.verified_name;
      if (!wabas.length && u.searchParams.get('waba')) wabas.push(u.searchParams.get('waba'));
      for (const w of wabas) {
        if (u.searchParams.get('activar') === '1') {
          const r = await (await fetch(G + '/' + w + '/subscribed_apps', { method: 'POST', headers: H })).json();
          out.activado = r;
        }
        const sub = await (await fetch(G + '/' + w + '/subscribed_apps', { headers: H })).json();
        const tels = await (await fetch(G + '/' + w + '/phone_numbers?fields=id,display_phone_number,verified_name', { headers: H })).json();
        out.wabas.push({ id: w, apps: (sub.data || []).map(a => (a.whatsapp_business_api_data || a).name || (a.whatsapp_business_api_data || a).id), subError: sub.error && sub.error.message, telefonos: (tels.data || []).map(t => ({ id: t.id, numero: t.display_phone_number, nombre: t.verified_name, esElDelBot: t.id === process.env.WA_PHONE_ID })) });
      }
      return json(out);
    } catch (e) { return json({ error: e.message }, 500); }
  }
  if (u.searchParams.get('estado') === '1') {
    /* tipo de clave de Supabase (sin mostrarla) y si puede leer/escribir las charlas */
    let sbTipo = 'falta', sbLee = false, sbErr = '';
    const k = sk() || '';
    if (k) {
      if (k.startsWith('sb_secret_')) sbTipo = 'secret';
      else if (k.startsWith('sb_publishable_')) sbTipo = 'publishable (no sirve: va la secret / service_role)';
      else { try { sbTipo = JSON.parse(Buffer.from(k.split('.')[1], 'base64url').toString()).role || 'desconocida'; } catch (e) { sbTipo = 'formato desconocido'; } }
      try { await db('wa_conversaciones?select=tel&limit=1'); sbLee = true; } catch (e) { sbErr = e.message.slice(0, 120); }
    }
    let conectado = '';
    try { const c = await waCfg(); if (c && c.phone_id) conectado = (c.numero || c.phone_id) + (c.nombre ? ' · ' + c.nombre : ''); } catch (e) {}
    return json({ ok: true, conectado, supabaseClave: sbTipo, supabaseLee: sbLee, supabaseError: sbErr, whatsapp: !!(process.env.WA_TOKEN && process.env.WA_PHONE_ID), verify: !!process.env.WA_VERIFY_TOKEN, firma: !!process.env.WA_APP_SECRET, supabase: !!process.env.SUPABASE_SERVICE_KEY, claude: !!process.env.ANTHROPIC_API_KEY, modelo: MODEL() });
  }
  return new Response('Forbidden', { status: 403 });
}

export async function POST(req) {
  const raw = await req.text();
  /* simulador del admin: mismo cerebro, sin WhatsApp ni base */
  if (req.headers.get('x-celestia-sim')) {
    if (!(await esAdmin(req))) return json({ error: 'Solo el admin puede usar el simulador' }, 401);
    try {
      const b = JSON.parse(raw || '{}');
      const h = b.historial || [];
      if (h.length === 1 && !(await esConsultaCelestia(h[0].texto))) return json({ silencio: true, texto: '🤫 El bot no respondería: no parece una consulta de Celestia (queda para vos).' });
      const r = await claude(sistema(await conocimiento(), b.nombre || ''), aMensajes(h));
      return json(r);
    } catch (e) { return json({ error: e.message }, 500); }
  }
  /* herramientas del admin (también sirven para los videos de la revisión de Meta):
     enviar un mensaje de prueba, crear y listar plantillas de la cuenta de WhatsApp */
  const accion = req.headers.get('x-celestia-accion');
  if (accion) {
    if (!(await esAdmin(req))) return json({ error: 'Solo admin' }, 401);
    try {
      const b = JSON.parse(raw || '{}'), k = await cred(), H = { Authorization: 'Bearer ' + k.token, 'Content-Type': 'application/json' };
      const waba = await wabaId(k.token);
      if (accion === 'enviar') {
        const to = String(b.to || '').replace(/\D/g, ''); if (to.length < 10) return json({ error: 'Número inválido' }, 400);
        const cuerpo = b.plantilla
          ? { messaging_product: 'whatsapp', to, type: 'template', template: { name: b.plantilla, language: { code: b.idioma || 'es_AR' } } }
          : { messaging_product: 'whatsapp', to, type: 'text', text: { body: String(b.texto || 'Hola! Este es un mensaje de prueba de Celestia.').slice(0, 4000) } };
        const alt = [to]; if (/^549\d{10}$/.test(to)) { alt.push('54' + to.slice(3)); }
        const intentos = [];
        for (const n of alt) {
          const r = await (await fetch(GRAPH() + '/' + k.id + '/messages', { method: 'POST', headers: H, body: JSON.stringify(Object.assign({}, cuerpo, { to: n })) })).json();
          if (r.messages) return json({ ok: true, a: n, id: r.messages[0].id, intentos });
          intentos.push(n + ': ' + ((r.error && (r.error.code + ' ' + (r.error.error_data && r.error.error_data.details || r.error.message))) || 'sin respuesta'));
        }
        return json({ error: 'Meta no lo aceptó', intentos }, 400);
      }
      if (!waba) return json({ error: 'No encontré la cuenta de WhatsApp Business (WABA) del token' }, 400);
      if (accion === 'plantillas') {
        const r = await (await fetch(GRAPH() + '/' + waba + '/message_templates?fields=name,status,category,language,components&limit=50', { headers: H })).json();
        return json({ waba, plantillas: (r.data || []).map(t => ({ name: t.name, status: t.status, category: t.category, language: t.language, cuerpo: ((t.components || []).find(c => c.type === 'BODY') || {}).text || '' })), error: r.error && r.error.message });
      }
      if (accion === 'plantilla_crear') {
        const nombre = String(b.nombre || '').toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 512);
        if (!nombre || !b.cuerpo) return json({ error: 'Faltan el nombre o el texto' }, 400);
        const comp = [{ type: 'BODY', text: String(b.cuerpo) }];
        if (/\{\{1\}\}/.test(b.cuerpo)) comp[0].example = { body_text: [[b.ejemplo || 'Daro']] };
        const r = await (await fetch(GRAPH() + '/' + waba + '/message_templates', { method: 'POST', headers: H, body: JSON.stringify({ name: nombre, language: b.idioma || 'es_AR', category: b.categoria || 'UTILITY', components: comp }) })).json();
        return r.id ? json({ ok: true, id: r.id, status: r.status, category: r.category, name: nombre }) : json({ error: (r.error && (r.error.error_user_msg || r.error.message)) || 'Meta no la aceptó' }, 400);
      }
      return json({ error: 'Acción desconocida' }, 400);
    } catch (e) { return json({ error: e.message }, 500); }
  }

  /* alta del número real (Embedded Signup, coexistencia): el admin manda el code y los IDs que devuelve Meta */
  if (req.headers.get('x-celestia-alta')) {
    if (!(await esAdmin(req))) return json({ error: 'Solo admin' }, 401);
    try {
      const b = JSON.parse(raw || '{}');
      if (!b.code || !b.waba_id || !b.phone_number_id) return json({ error: 'Faltan datos de Meta (code, waba_id, phone_number_id)' }, 400);
      const appId = process.env.WA_APP_ID || '1894311805272831';
      const tk = await (await fetch(GRAPH() + '/oauth/access_token?client_id=' + appId + '&client_secret=' + encodeURIComponent(process.env.WA_APP_SECRET || '') + '&code=' + encodeURIComponent(b.code))).json();
      if (!tk.access_token) return json({ error: 'Meta no entregó el token: ' + ((tk.error && tk.error.message) || 'sin detalle') }, 400);
      const H = { Authorization: 'Bearer ' + tk.access_token };
      const sub = await (await fetch(GRAPH() + '/' + b.waba_id + '/subscribed_apps', { method: 'POST', headers: H })).json();
      const ph = await (await fetch(GRAPH() + '/' + b.phone_number_id + '?fields=display_phone_number,verified_name', { headers: H })).json();
      await db('wa_config?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ id: 1, phone_id: b.phone_number_id, waba_id: b.waba_id, token: tk.access_token, numero: ph.display_phone_number || '', nombre: ph.verified_name || '', updated_at: new Date().toISOString() }) });
      CFG = { t: 0, v: null };
      await diag('Número conectado: ' + (ph.display_phone_number || b.phone_number_id) + ' · suscripción ' + (sub.success ? 'OK' : JSON.stringify(sub).slice(0, 120)));
      return json({ ok: true, numero: ph.display_phone_number, nombre: ph.verified_name, suscripto: !!sub.success });
    } catch (e) { return json({ error: e.message }, 500); }
  }
  if (!firmaOK(raw, req.headers.get('x-hub-signature-256'))) { await diag('Llegó un aviso de Meta pero la firma no coincide: revisar WA_APP_SECRET (clave secreta de la app Celestia Bot).'); return new Response('Bad signature', { status: 401 }); }
  let body = {}; try { body = JSON.parse(raw); } catch (e) { await diag('Llegó un aviso que no es JSON'); return new Response('ok'); }
  const tareas = [], estados = [];
  (body.entry || []).forEach(en => (en.changes || []).forEach(ch => {
    const v = ch.value || {};
    const pid = v.metadata && v.metadata.phone_number_id;
    // estado de cada envío (sent / delivered / read / failed): queda en el diagnóstico
    (v.statuses || []).forEach(st => estados.push(st.status + ' a ' + String(st.recipient_id || '').slice(-4) + (st.errors ? ' · ' + st.errors.map(e => e.code + ' ' + (e.error_data && e.error_data.details || e.title || e.message || '')).join(' | ') : '')));
    (v.messages || []).forEach(m => tareas.push(atender(m, (v.contacts || []).find(c => c.wa_id === m.from), pid)));
    // coexistencia: lo que escribís desde la app llega por smb_message_echoes (antes message_echoes)
    (v.message_echoes || []).forEach(e => tareas.push(ecoDaro(e)));
  }));
  const res = await Promise.allSettled(tareas);
  const errs = res.filter(x => x.status === 'rejected').map(x => (x.reason && x.reason.message) || String(x.reason));
  errs.forEach(m => console.error('wa-bot', m));
  const campos = (body.entry || []).flatMap(en => (en.changes || []).map(ch => ch.field)).join(',');
  await diag((errs.length ? 'ERROR: ' + errs.join(' | ') : 'OK') + ' · campos: ' + (campos || '-') + ' · mensajes: ' + tareas.length + (estados.length ? ' · estado: ' + estados.join(' ; ') : ''));
  return new Response('ok');
}
