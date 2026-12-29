/* Admin · Chef semanal: fichas de clientes y menús por jornada.
   Tablas: semanal_clientes, semanal_menus · Bucket privado: semanal-planes (ver supabase/semanal.sql) */
(function () {
  const BUCKET = 'semanal-planes';
  const GUARDA = ['Heladera', 'Freezer'];
  const ESTADOS = { propuesto: 'Propuesto', aprobado: 'Aprobado', cocinado: 'Cocinado' };
  let clientes = [], menus = [], clienteSel = null, menuSel = null, busqueda = '';

  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt$ = n => n ? '$' + Number(n).toLocaleString('es-AR') : '—';
  const fmtF = f => f ? new Date(f + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Sin fecha';
  const db = () => (typeof supa !== 'undefined' ? supa : window.supa);
  function aviso(msg, err) {
    const t = document.createElement('div');
    t.className = 'sc-toast' + (err ? ' err' : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
  }
  function errTabla(e) {
    if (e && /relation .* does not exist|schema cache/i.test(e.message || ''))
      return 'Faltan las tablas: corré supabase/semanal.sql en el SQL Editor de Supabase.';
    return 'Error: ' + (e && e.message || e);
  }

  /* ---------- pestañas ---------- */
  window.scTab = function (t, btn) {
    document.querySelectorAll('.sc-tabs button').forEach(b => b.classList.toggle('active', b === btn));
    $('sc-reservas').style.display = t === 'reservas' ? '' : 'none';
    $('sc-clientes').style.display = t === 'clientes' ? '' : 'none';
    if (t === 'clientes') scCargarClientes();
  };

  /* ---------- clientes ---------- */
  window.scCargarClientes = async function () {
    $('sc-lista').innerHTML = '<div class="loading">Cargando...</div>';
    const { data, error } = await db().from('semanal_clientes').select('*').order('activo', { ascending: false }).order('nombre');
    if (error) { $('sc-lista').innerHTML = '<div class="sc-vacio">' + esc(errTabla(error)) + '</div>'; return; }
    clientes = data || [];
    renderLista();
    if (clienteSel) { const c = clientes.find(x => x.id === clienteSel.id); if (c) scAbrirCliente(c.id); }
  };

  function renderLista() {
    const q = busqueda.toLowerCase();
    const l = clientes.filter(c => !q || [c.nombre, c.barrio, c.tel].join(' ').toLowerCase().includes(q));
    $('sc-lista').innerHTML = l.length ? l.map(c => `
      <button class="sc-cli${clienteSel && clienteSel.id === c.id ? ' sel' : ''}${c.activo ? '' : ' off'}" onclick="scAbrirCliente('${c.id}')">
        <b>${esc(c.nombre)}</b>
        <small>${esc([c.personas ? c.personas + ' pers.' : '', c.comidas === 'ambas' ? 'almuerzo y cena' : c.comidas, c.barrio].filter(Boolean).join(' · '))}</small>
      </button>`).join('') : '<div class="sc-vacio">Sin clientes todavía. Cargá el primero con “+ Nuevo cliente”.</div>';
  }
  window.scBuscar = v => { busqueda = v; renderLista(); };

  window.scNuevoCliente = function () {
    clienteSel = { id: null, personas: 2, comidas: 'cena', compras: 'cliente', activo: true };
    menus = []; menuSel = null; renderLista(); renderFicha();
  };

  window.scAbrirCliente = async function (id) {
    clienteSel = clientes.find(c => c.id === id); menuSel = null;
    renderLista(); renderFicha();
    $('sc-menus').innerHTML = '<div class="loading">Cargando menús...</div>';
    const { data, error } = await db().from('semanal_menus').select('*').eq('cliente_id', id).order('fecha', { ascending: false, nullsFirst: true });
    if (error) { $('sc-menus').innerHTML = '<div class="sc-vacio">' + esc(errTabla(error)) + '</div>'; return; }
    menus = data || []; renderMenus();
  };

  const campo = (id, label, val, tipo, extra) => `<label class="sc-f${extra && extra.full ? ' full' : ''}"><span>${label}</span>${
    tipo === 'area' ? `<textarea class="bloqueo-input" id="${id}" rows="${extra && extra.rows || 2}" placeholder="${esc(extra && extra.ph || '')}">${esc(val)}</textarea>`
    : tipo === 'sel' ? `<select class="bloqueo-input" id="${id}">${extra.opts.map(o => `<option value="${o[0]}"${o[0] === val ? ' selected' : ''}>${o[1]}</option>`).join('')}</select>`
    : `<input class="bloqueo-input" id="${id}" type="${tipo || 'text'}" value="${esc(val)}" placeholder="${esc(extra && extra.ph || '')}">`}</label>`;

  function renderFicha() {
    const c = clienteSel;
    if (!c) { $('sc-ficha').innerHTML = '<div class="sc-vacio">Elegí un cliente o cargá uno nuevo.</div>'; $('sc-menus').innerHTML = ''; return; }
    const tel = (c.tel || '').replace(/\D/g, ''); const wa = tel ? (tel.startsWith('54') ? tel : '54' + tel) : '';
    $('sc-ficha').innerHTML = `
      <div class="sc-hd"><h3>${c.id ? esc(c.nombre) : 'Nuevo cliente'}</h3>${wa ? `<a class="btn-whatsapp" href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div>
      <div class="sc-grid">
        ${campo('scc-nombre', 'Nombre', c.nombre, 'text', { ph: 'Nombre y apellido' })}
        ${campo('scc-tel', 'WhatsApp', c.tel, 'tel', { ph: '11 1234 5678' })}
        ${campo('scc-email', 'Email', c.email, 'email')}
        ${campo('scc-barrio', 'Barrio o localidad', c.barrio)}
        ${campo('scc-personas', 'Personas', c.personas, 'number')}
        ${campo('scc-comidas', 'Comidas', c.comidas, 'sel', { opts: [['cena', 'Solo cena'], ['almuerzo', 'Solo almuerzo'], ['ambas', 'Almuerzo y cena']] })}
        ${campo('scc-honorario', 'Honorario por jornada ($)', c.honorario, 'number', { ph: '540000' })}
        ${campo('scc-viaticos', 'Viáticos ($)', c.viaticos, 'number')}
        ${campo('scc-compras', 'Compras', c.compras, 'sel', { opts: [['cliente', 'Las hace el cliente'], ['chef', 'Las hago yo']] })}
        ${campo('scc-objetivo', 'Objetivo', c.objetivo, 'text', { ph: 'Masa muscular, comer sano...' })}
        ${campo('scc-restricciones', 'Restricciones y alergias', c.restricciones, 'area', { full: true, ph: 'Sin TACC, sin lactosa...' })}
        ${campo('scc-preferencias', 'Gustos y lo que no come', c.preferencias, 'area', { full: true })}
        ${campo('scc-notas', 'Notas', c.notas, 'area', { full: true, ph: 'Freezer, recipientes, horarios, acceso...' })}
      </div>
      <div class="sc-adj">
        <span>Plan nutricional:</span>
        ${c.plan_path ? `<button class="sc-link" onclick="scVerArchivo('${esc(c.plan_path)}')">${esc(c.plan_nombre || 'Ver archivo')}</button>` : '<em>sin archivo</em>'}
        ${c.id ? `<label class="sc-file">${c.plan_path ? 'Reemplazar' : 'Adjuntar'} <input type="file" accept=".pdf,image/*,.doc,.docx,.xls,.xlsx" onchange="scSubirPlan(this)"></label>` : '<em>(guardá la ficha para adjuntar)</em>'}
      </div>
      <div class="sc-acc">
        <button class="bloqueo-agregar" onclick="scGuardarCliente()">${c.id ? 'Guardar cambios' : '+ Dar de alta'}</button>
        ${c.id ? `<label class="sc-chk"><input type="checkbox" id="scc-activo" ${c.activo ? 'checked' : ''} onchange="scGuardarCliente()"> Cliente activo</label>` : ''}
      </div>`;
    if (!c.id) $('sc-menus').innerHTML = '';
  }

  const num = v => v === '' || v == null ? null : Number(v);
  window.scGuardarCliente = async function () {
    const v = id => ($(id) || {}).value;
    const row = {
      nombre: (v('scc-nombre') || '').trim(), tel: v('scc-tel'), email: v('scc-email'), barrio: v('scc-barrio'),
      personas: num(v('scc-personas')), comidas: v('scc-comidas'), honorario: num(v('scc-honorario')), viaticos: num(v('scc-viaticos')),
      compras: v('scc-compras'), objetivo: v('scc-objetivo'), restricciones: v('scc-restricciones'), preferencias: v('scc-preferencias'),
      notas: v('scc-notas'), activo: $('scc-activo') ? $('scc-activo').checked : true, updated_at: new Date().toISOString()
    };
    if (!row.nombre) { aviso('Falta el nombre', true); return; }
    const q = clienteSel.id
      ? db().from('semanal_clientes').update(row).eq('id', clienteSel.id).select().single()
      : db().from('semanal_clientes').insert(row).select().single();
    const { data, error } = await q;
    if (error) { aviso(errTabla(error), true); return; }
    aviso(clienteSel.id ? 'Ficha guardada' : 'Cliente dado de alta');
    clienteSel = data; await scCargarClientes(); scAbrirCliente(data.id);
  };

  /* ---------- archivos ---------- */
  async function subir(file, carpeta) {
    const limpio = file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.\-]+/g, '_');
    const path = carpeta + '/' + Date.now() + '-' + limpio;
    const { error } = await db().storage.from(BUCKET).upload(path, file);
    if (error) throw error;
    return { path, nombre: file.name };
  }
  window.scSubirPlan = async function (inp) {
    const f = inp.files[0]; if (!f || !clienteSel.id) return;
    try {
      const r = await subir(f, clienteSel.id);
      const { error } = await db().from('semanal_clientes').update({ plan_path: r.path, plan_nombre: r.nombre }).eq('id', clienteSel.id);
      if (error) throw error;
      aviso('Plan adjuntado'); scCargarClientes();
    } catch (e) { aviso(errTabla(e), true); }
  };
  window.scVerArchivo = async function (path) {
    const { data, error } = await db().storage.from(BUCKET).createSignedUrl(path, 600);
    if (error) { aviso(errTabla(error), true); return; }
    window.open(data.signedUrl, '_blank', 'noopener');
  };

  /* ---------- menús ---------- */
  function renderMenus() {
    const c = clienteSel; if (!c || !c.id) return;
    $('sc-menus').innerHTML = `
      <div class="sc-hd"><h3>Menús por jornada</h3><button class="bloqueo-agregar" onclick="scNuevoMenu()">+ Nuevo menú</button></div>
      <div class="sc-mlist">${menus.length ? menus.map(m => {
        const n = (m.platos || []).reduce((a, p) => a + (Number(p.porciones) || 0), 0);
        return `<button class="sc-m${menuSel && menuSel.id === m.id ? ' sel' : ''}" onclick="scAbrirMenu('${m.id}')">
          <b>${fmtF(m.fecha)}</b><span class="sc-est ${m.estado}">${ESTADOS[m.estado] || m.estado}</span>
          <small>${(m.platos || []).length} platos · ${n} porciones</small></button>`;
      }).join('') : '<div class="sc-vacio">Todavía no hay menús para este cliente.</div>'}</div>
      <div id="sc-editor"></div>`;
    if (menuSel) renderEditor();
  }

  window.scNuevoMenu = function (base) {
    menuSel = base ? { ...base, id: null, fecha: null, estado: 'propuesto', archivo_path: null, archivo_nombre: null }
      : { id: null, estado: 'propuesto', platos: [{ porciones: 4, guarda: 'Heladera' }], extras: '', compras: '', notas: '' };
    renderMenus();
    $('sc-editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  window.scAbrirMenu = id => { menuSel = JSON.parse(JSON.stringify(menus.find(m => m.id === id))); renderMenus(); };

  function filaPlato(p, i) {
    const inp = (k, ph, w) => `<input class="bloqueo-input" data-k="${k}" value="${esc(p[k])}" placeholder="${ph}"${w ? ` style="width:${w}"` : ''}>`;
    return `<tr data-i="${i}">
      <td>${inp('plato', 'Pollo al horno con hierbas')}</td><td>${inp('proteina', 'Pechuga')}</td><td>${inp('hidrato', 'Batata')}</td>
      <td>${inp('verduras', 'Zanahoria asada')}</td><td>${inp('grasa', 'Oliva')}</td>
      <td><input class="bloqueo-input" data-k="porciones" type="number" min="0" value="${esc(p.porciones)}" style="width:64px"></td>
      <td><select class="bloqueo-input" data-k="guarda">${GUARDA.map(g => `<option${g === p.guarda ? ' selected' : ''}>${g}</option>`).join('')}</select></td>
      <td><button class="sc-x" title="Quitar plato" onclick="scQuitarPlato(${i})">×</button></td></tr>`;
  }

  function renderEditor() {
    const m = menuSel;
    $('sc-editor').innerHTML = `<div class="sc-ed">
      <div class="sc-hd"><h3>${m.id ? 'Menú del ' + fmtF(m.fecha) : 'Nuevo menú'}</h3></div>
      <div class="sc-grid">
        ${campo('scm-fecha', 'Fecha de la jornada', m.fecha, 'date')}
        ${campo('scm-estado', 'Estado', m.estado, 'sel', { opts: Object.entries(ESTADOS) })}
      </div>
      <div class="sc-tw"><table class="sc-t"><thead><tr><th>Plato</th><th>Proteína</th><th>Hidrato</th><th>Verduras</th><th>Grasa</th><th>Porc.</th><th>Guarda</th><th></th></tr></thead>
        <tbody id="scm-platos">${(m.platos || []).map(filaPlato).join('')}</tbody></table></div>
      <button class="sc-link" onclick="scAgregarPlato()">+ Agregar plato</button> <span class="sc-tot" id="scm-tot"></span>
      <div class="sc-grid">
        ${campo('scm-extras', 'Extras y bases', m.extras, 'area', { full: true, ph: 'Hummus, vinagreta, mix de hojas...' })}
        ${campo('scm-compras', 'Lista de compras', m.compras, 'area', { full: true, rows: 6, ph: 'Pechuga de pollo: 1,5 kg\nSalmón: 750 g...' })}
        ${campo('scm-notas', 'Notas', m.notas, 'area', { full: true })}
      </div>
      <div class="sc-adj"><span>Archivo del menú:</span>
        ${m.archivo_path ? `<button class="sc-link" onclick="scVerArchivo('${esc(m.archivo_path)}')">${esc(m.archivo_nombre || 'Ver archivo')}</button>` : '<em>sin archivo</em>'}
        <label class="sc-file">${m.archivo_path ? 'Reemplazar' : 'Adjuntar'} <input type="file" id="scm-file" accept=".pdf,image/*,.doc,.docx,.xls,.xlsx,.csv"></label>
        <small id="scm-file-n"></small></div>
      <div class="sc-acc">
        <button class="bloqueo-agregar" onclick="scGuardarMenu()">Guardar menú</button>
        <button class="sc-sec" onclick="scCopiarMenu()">Copiar para WhatsApp</button>
        ${m.id ? `<button class="sc-sec" onclick="scDuplicarMenu()">Duplicar como nueva jornada</button>
        <button class="sc-sec danger" onclick="scBorrarMenu()">Eliminar</button>` : ''}
      </div></div>`;
    $('scm-file').onchange = e => { $('scm-file-n').textContent = e.target.files[0] ? 'Se sube al guardar: ' + e.target.files[0].name : ''; };
    $('scm-platos').oninput = totales; totales();
  }

  function leerPlatos() {
    return [...document.querySelectorAll('#scm-platos tr')].map(tr => {
      const o = {}; tr.querySelectorAll('[data-k]').forEach(el => { o[el.dataset.k] = el.dataset.k === 'porciones' ? num(el.value) : el.value.trim(); }); return o;
    }).filter(p => p.plato || p.proteina || p.hidrato);
  }
  function totales() {
    const p = leerPlatos(), n = p.reduce((a, x) => a + (Number(x.porciones) || 0), 0), pers = Number(clienteSel.personas) || 1;
    $('scm-tot').textContent = `${p.length} platos · ${n} porciones${pers ? ' · ' + Math.floor(n / pers) + ' comidas para ' + pers : ''}`;
  }
  function sincronizar() {
    menuSel.platos = [...document.querySelectorAll('#scm-platos tr')].map(tr => { const o = {}; tr.querySelectorAll('[data-k]').forEach(el => o[el.dataset.k] = el.value); return o; });
    ['fecha', 'estado', 'extras', 'compras', 'notas'].forEach(k => { const el = $('scm-' + k); if (el) menuSel[k] = el.value; });
  }
  window.scAgregarPlato = () => { sincronizar(); menuSel.platos.push({ porciones: 4, guarda: 'Freezer' }); renderEditor(); };
  window.scQuitarPlato = i => { sincronizar(); menuSel.platos.splice(i, 1); renderEditor(); };

  window.scGuardarMenu = async function () {
    const row = {
      cliente_id: clienteSel.id, fecha: $('scm-fecha').value || null, estado: $('scm-estado').value, platos: leerPlatos(),
      extras: $('scm-extras').value, compras: $('scm-compras').value, notas: $('scm-notas').value, updated_at: new Date().toISOString()
    };
    try {
      const f = $('scm-file').files[0];
      if (f) { const r = await subir(f, clienteSel.id + '/menus'); row.archivo_path = r.path; row.archivo_nombre = r.nombre; }
      const q = menuSel.id ? db().from('semanal_menus').update(row).eq('id', menuSel.id).select().single()
        : db().from('semanal_menus').insert(row).select().single();
      const { data, error } = await q; if (error) throw error;
      aviso('Menú guardado'); menuSel = data;
      const { data: l } = await db().from('semanal_menus').select('*').eq('cliente_id', clienteSel.id).order('fecha', { ascending: false, nullsFirst: true });
      menus = l || menus; renderMenus();
    } catch (e) { aviso(errTabla(e), true); }
  };
  window.scDuplicarMenu = () => { sincronizar(); scNuevoMenu(JSON.parse(JSON.stringify(menuSel))); };
  window.scBorrarMenu = async function () {
    if (!confirm('¿Eliminar este menú? No se puede deshacer.')) return;
    const { error } = await db().from('semanal_menus').delete().eq('id', menuSel.id);
    if (error) { aviso(errTabla(error), true); return; }
    menus = menus.filter(m => m.id !== menuSel.id); menuSel = null; renderMenus(); aviso('Menú eliminado');
  };
  window.scCopiarMenu = function () {
    const p = leerPlatos(), nombre = (clienteSel.nombre || '').split(' ')[0], fecha = $('scm-fecha').value;
    let t = `Hola ${nombre}! Te paso el menú${fecha ? ' de la jornada del ' + fmtF(fecha) : ''}:\n\n`;
    p.forEach(x => { t += `• *${x.plato}*${x.hidrato || x.verduras ? ' con ' + [x.hidrato, x.verduras].filter(Boolean).join(' y ').toLowerCase() : ''} (${x.porciones || 0} porciones, ${String(x.guarda || '').toLowerCase()})\n`; });
    const ex = $('scm-extras').value.trim(); if (ex) t += `\nExtras: ${ex}\n`;
    const co = $('scm-compras').value.trim(); if (co) t += `\n*Lista de compras*\n${co}\n`;
    t += '\n¿Te parece bien o cambiamos algo?';
    navigator.clipboard.writeText(t).then(() => aviso('Copiado: pegalo en WhatsApp'), () => aviso('No se pudo copiar', true));
  };
})();
