/* Admin · Anfitriones (Airbnb, Booking, temporarios): alta → documentación → visita → socio con código */
(function () {
  var esc = function (v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var ESTADOS = [['nuevo', 'Nuevo'], ['contactado', 'Contactado'], ['documentacion', 'Documentación'], ['visita', 'Visita'], ['socio', 'Socio activo'], ['descartado', 'Descartado']];
  var PERFIL = { dueno: 'Dueño/a', coanfitrion: 'Co-anfitrión / administrador', inmobiliaria: 'Inmobiliaria', hotel: 'Hotel / casa de huéspedes' };
  var PLAT = { airbnb: 'Airbnb', booking: 'Booking', propia: 'Web propia', otra: 'Otra' };
  var DOCS = [['dni', 'DNI del titular o responsable'], ['titularidad', 'Acredita la propiedad o su gestión (escritura, contrato de alquiler o autorización del dueño)'], ['anuncio', 'Anuncio verificado (link activo y coincide con la propiedad)'], ['facturacion', 'Datos para pagar la comisión (CBU/alias y CUIT o DNI)']];
  var INST = [['hornallas', 'Hornallas en buen estado'], ['horno', 'Horno que funciona y llega a temperatura'], ['heladera', 'Heladera con espacio libre'], ['mesada', 'Mesada de trabajo suficiente'], ['bacha', 'Bacha y agua caliente'], ['vajilla', 'Vajilla para los huéspedes (o alquilar aparte)'], ['acceso', 'Acceso y horario de ingreso claros'], ['mesa', 'Mesa / comedor para servir']];
  var lista = [], filtro = 'abiertos', abierto = null;

  function fecha(v) { if (!v) return ''; var d = new Date(v); return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }); }
  function localInput(v) { if (!v) return ''; var d = new Date(v); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }
  function progreso(a) {
    var d = DOCS.filter(function (x) { return a.docs && a.docs[x[0]]; }).length, i = INST.filter(function (x) { return a.visita && a.visita[x[0]]; }).length;
    return { docs: d, docsOk: d === DOCS.length, inst: i, listo: d === DOCS.length && a.visita_hecha };
  }

  async function cargar() {
    var el = document.getElementById('an-lista'); if (!el) return;
    el.innerHTML = '<div class="an-vacio">Cargando…</div>';
    var r = await supa.from('anfitriones').select('*').order('created_at', { ascending: false }).limit(200);
    if (r.error) { el.innerHTML = '<div class="an-vacio">No se pudo leer: ' + esc(r.error.message) + '</div>'; return; }
    lista = r.data || []; pintar(); punto();
  }
  function punto() { var d = document.getElementById('dot-anfitriones'); if (d) d.style.display = lista.some(function (a) { return a.estado === 'nuevo'; }) ? 'inline-block' : 'none'; }

  function pintar() {
    var el = document.getElementById('an-lista'); if (!el) return;
    var cont = {}; lista.forEach(function (a) { cont[a.estado] = (cont[a.estado] || 0) + 1; });
    document.querySelectorAll('[data-anf]').forEach(function (b) { var k = b.getAttribute('data-anf'), n = k === 'abiertos' ? lista.filter(function (a) { return a.estado !== 'socio' && a.estado !== 'descartado'; }).length : k === 'todos' ? lista.length : (cont[k] || 0); b.querySelector('i').textContent = n; b.classList.toggle('active', k === filtro); });
    var ver = lista.filter(function (a) { return filtro === 'todos' ? true : filtro === 'abiertos' ? (a.estado !== 'socio' && a.estado !== 'descartado') : a.estado === filtro; });
    if (!ver.length) { el.innerHTML = '<div class="an-vacio">No hay anfitriones en esta vista. Los nuevos llegan desde chefprivado.ar/anfitriones.</div>'; return; }
    el.innerHTML = ver.map(tarjeta).join('');
  }

  function tarjeta(a) {
    var p = progreso(a), tel = String(a.tel || '').replace(/\D/g, ''), est = ESTADOS.find(function (e) { return e[0] === a.estado; }) || ESTADOS[0];
    var cab = '<div class="an-c-h" data-abrir="' + a.id + '"><div><b>' + esc(a.nombre) + '</b><span>' + esc(a.zona || '') + ' · ' + (a.propiedades || 1) + ' prop. · ' + esc((a.plataformas || []).map(function (x) { return PLAT[x] || x; }).join(', ') || 's/d') + '</span></div>'
      + '<div class="an-c-tags"><span class="an-e an-e-' + a.estado + '">' + est[1] + '</span><span class="an-p ' + (p.docsOk ? 'ok' : '') + '">📄 ' + p.docs + '/' + DOCS.length + '</span><span class="an-p ' + (a.visita_hecha ? 'ok' : '') + '">🏠 ' + (a.visita_hecha ? 'Visitada' : a.visita_fecha ? fecha(a.visita_fecha) : 'Sin visita') + '</span>' + (a.codigo ? '<span class="an-p ok">' + esc(a.codigo) + '</span>' : '') + '<small>' + fecha(a.created_at) + '</small></div></div>';
    if (abierto !== a.id) return '<div class="an-c">' + cab + '</div>';
    var docs = DOCS.map(function (d) { return '<label class="an-chk"><input type="checkbox" data-doc="' + d[0] + '"' + (a.docs && a.docs[d[0]] ? ' checked' : '') + '> ' + d[1] + '</label>'; }).join('');
    var arch = (a.archivos || []).map(function (f, i) { var n = f.split('/').pop().replace(/^\d+-/, ''); return '<span class="an-file"><a href="' + esc(f) + '" target="_blank" rel="noopener">📎 ' + esc(n) + '</a><button data-quitar="' + i + '" title="Quitar">✕</button></span>'; }).join('') || '<span class="an-mut">Todavía no hay archivos.</span>';
    var inst = INST.map(function (d) { return '<label class="an-chk"><input type="checkbox" data-inst="' + d[0] + '"' + (a.visita && a.visita[d[0]] ? ' checked' : '') + '> ' + d[1] + '</label>'; }).join('');
    var cuerpo = '<div class="an-c-b">'
      + '<div class="an-row"><div class="an-datos"><div><small>Perfil</small>' + esc(PERFIL[a.perfil] || 's/d') + '</div><div><small>Email</small><a href="mailto:' + esc(a.email) + '">' + esc(a.email) + '</a></div><div><small>WhatsApp</small>' + (tel ? '<a href="https://wa.me/' + tel + '" target="_blank" rel="noopener">' + esc(a.tel) + '</a>' : 's/d') + '</div><div><small>Anuncio</small>' + (a.link ? '<a href="' + esc(a.link) + '" target="_blank" rel="noopener">Abrir ↗</a>' : 's/d') + '</div></div>'
      + (a.mensaje ? '<div class="an-msg">“' + esc(a.mensaje) + '”</div>' : '')
      + '<div class="an-acc"><label>Estado <select data-estado>' + ESTADOS.map(function (e) { return '<option value="' + e[0] + '"' + (e[0] === a.estado ? ' selected' : '') + '>' + e[1] + '</option>'; }).join('') + '</select></label>'
      + (tel ? '<a class="an-btn wa" target="_blank" rel="noopener" href="https://wa.me/' + tel + '?text=' + encodeURIComponent('Hola ' + (a.nombre || '').split(' ')[0] + ', soy Daro de Celestia. Recibí tu consulta por tu propiedad en ' + (a.zona || '') + '. Para sumarla te voy a pedir algo de documentación y coordinar una visita para conocer la cocina. ¿Te viene bien que lo charlemos?') + '">WhatsApp con mensaje</a>' : '') + '</div></div>'
      + '<div class="an-grid"><section><h4>1 · Documentación <em>' + p.docs + '/' + DOCS.length + '</em></h4>' + docs + '<div class="an-files">' + arch + '</div><label class="an-btn sub">Subir archivo (PDF o foto)<input type="file" data-subir accept=".pdf,image/*" hidden></label></section>'
      + '<section><h4>2 · Visita a la propiedad ' + (a.visita_hecha ? '<em class="ok">hecha</em>' : '') + '</h4><label class="an-lbl">Fecha y hora<input type="datetime-local" data-visita-fecha value="' + localInput(a.visita_fecha) + '"></label>' + inst
      + '<label class="an-lbl">Notas de la visita<textarea data-visita-notas rows="3" placeholder="Estado de la cocina, accesos, qué hay que llevar…">' + esc((a.visita && a.visita.notas) || '') + '</textarea></label>'
      + '<label class="an-chk fuerte"><input type="checkbox" data-visita-hecha' + (a.visita_hecha ? ' checked' : '') + '> Visita hecha y la instalación está apta</label></section>'
      + '<section><h4>3 · Activar como socio</h4>' + (a.codigo ? '<div class="an-cod">' + esc(a.codigo) + '</div><p class="an-mut">Link para su tarjeta QR:<br><a href="https://www.chefprivado.ar/?anf=' + esc(a.codigo) + '" target="_blank" rel="noopener">chefprivado.ar/?anf=' + esc(a.codigo) + '</a></p>'
        : '<p class="an-mut">' + (p.listo ? 'Documentación y visita completas: ya podés activarlo.' : 'Se habilita cuando la documentación está completa y la visita está hecha.') + '</p><button class="an-btn oro" data-activar' + (p.listo ? '' : ' disabled') + '>Activar y generar código</button>')
      + '<label class="an-lbl">Notas internas<textarea data-notas rows="3">' + esc(a.notas || '') + '</textarea></label><label class="an-lbl">Comisión %<input type="number" min="0" max="30" step="1" data-comision value="' + esc(a.comision == null ? 10 : a.comision) + '"></label></section></div></div>';
    return '<div class="an-c abierta" data-id="' + a.id + '">' + cab + cuerpo + '</div>';
  }

  async function guardar(id, cambios) {
    var a = lista.find(function (x) { return x.id === id; }); if (!a) return;
    Object.assign(a, cambios);
    var r = await supa.from('anfitriones').update(cambios).eq('id', id);
    if (r.error) { alerta('No se guardó: ' + r.error.message); cargar(); return; }
    pintar(); punto();
  }
  function alerta(t) { var el = document.getElementById('an-aviso'); if (!el) return; el.textContent = t; el.style.display = 'block'; clearTimeout(el._t); el._t = setTimeout(function () { el.style.display = 'none'; }, 3500); }

  function codigoNuevo(a) {
    var base = String(a.zona || 'ANF').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 6) || 'ANF';
    var n = 1, c; do { c = 'ANF-' + base + '-' + String(n).padStart(2, '0'); n++; } while (lista.some(function (x) { return x.codigo === c; }));
    return c;
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    var f = t.closest('[data-anf]'); if (f) { filtro = f.getAttribute('data-anf'); pintar(); return; }
    var h = t.closest('[data-abrir]'); if (h) { var id = +h.getAttribute('data-abrir'); abierto = abierto === id ? null : id; pintar(); return; }
    var c = t.closest('.an-c[data-id]'); if (!c) return; var id2 = +c.getAttribute('data-id'), a = lista.find(function (x) { return x.id === id2; });
    if (t.matches('[data-quitar]')) { var arr = (a.archivos || []).slice(); arr.splice(+t.getAttribute('data-quitar'), 1); guardar(id2, { archivos: arr }); }
    if (t.matches('[data-activar]') && !t.disabled) { if (!confirm('¿Activar a ' + a.nombre + ' como socio y generar su código?')) return; guardar(id2, { estado: 'socio', codigo: codigoNuevo(a) }); }
  });
  document.addEventListener('change', async function (e) {
    var t = e.target, c = t.closest && t.closest('.an-c[data-id]'); if (!c) return;
    var id = +c.getAttribute('data-id'), a = lista.find(function (x) { return x.id === id; });
    if (t.matches('[data-estado]')) return guardar(id, { estado: t.value });
    if (t.matches('[data-doc]')) { var d = Object.assign({}, a.docs); d[t.getAttribute('data-doc')] = t.checked; var ch = { docs: d }; if (a.estado === 'nuevo' || a.estado === 'contactado') ch.estado = 'documentacion'; return guardar(id, ch); }
    if (t.matches('[data-inst]')) { var v = Object.assign({}, a.visita); v[t.getAttribute('data-inst')] = t.checked; return guardar(id, { visita: v }); }
    if (t.matches('[data-visita-fecha]')) { var ch2 = { visita_fecha: t.value ? new Date(t.value).toISOString() : null }; if (t.value && ['nuevo', 'contactado', 'documentacion'].indexOf(a.estado) > -1) ch2.estado = 'visita'; return guardar(id, ch2); }
    if (t.matches('[data-visita-notas]')) { var v2 = Object.assign({}, a.visita, { notas: t.value }); return guardar(id, { visita: v2 }); }
    if (t.matches('[data-visita-hecha]')) return guardar(id, { visita_hecha: t.checked });
    if (t.matches('[data-notas]')) return guardar(id, { notas: t.value });
    if (t.matches('[data-comision]')) return guardar(id, { comision: Math.max(0, Math.min(30, +t.value || 0)) });
    if (t.matches('[data-subir]') && t.files && t.files[0]) {
      var file = t.files[0]; if (file.size > 10 * 1024 * 1024) return alerta('El archivo supera 10 MB.');
      var nombre = Date.now() + '-' + file.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.\-]+/g, '_').slice(-80);
      var path = 'anfitriones/' + id + '/' + nombre;
      alerta('Subiendo…');
      var up = await supa.storage.from('docs-chefs').upload(path, file, { upsert: false, contentType: file.type || undefined });
      if (up.error) return alerta('No se pudo subir: ' + up.error.message);
      guardar(id, { archivos: (a.archivos || []).concat('docs-chefs:' + path) }); alerta('Archivo subido.');
    }
  });


  /* ───── Comisiones por mes ───── */
  var vista = 'lista', mesSel = new Date().toISOString().slice(0, 7);
  var $ = function (n) { return '$' + Math.round(n || 0).toLocaleString('es-AR'); };
  var RES_OK = function (r) { return r.estado !== 'cancelada' && (r.senia_cobrada || r.estado === 'confirmada' || r.estado === 'completada' || r.estado === 'realizada'); };
  var CAJA_OK = function (c) { return ['pendiente', 'cancelado'].indexOf(c.estado) === -1; };
  function rango(mes) { var a = mes.split('-'), d = new Date(+a[0], +a[1], 0).getDate(); return [mes + '-01', mes + '-' + String(d).padStart(2, '0')]; }

  async function cargarComisiones() {
    var el = document.getElementById('an-com'); if (!el) return;
    el.innerHTML = '<div class="an-vacio">Calculando…</div>';
    var r = rango(mesSel);
    var res = await Promise.all([
      supa.from('anfitriones').select('id,nombre,tel,email,codigo,comision,estado').not('codigo', 'is', null),
      supa.from('reservas').select('ref,fecha,menu,personas,nombre,estado,honorario,honorario_final,total,senia_cobrada,anfitrion_codigo').not('anfitrion_codigo', 'is', null).gte('fecha', r[0]).lte('fecha', r[1]),
      supa.from('pedidos_cajas').select('ref,entrega_fecha,nombre,estado,subtotal,descuento,total,anfitrion_codigo').not('anfitrion_codigo', 'is', null).gte('entrega_fecha', r[0]).lte('entrega_fecha', r[1]),
      supa.from('anfitrion_pagos').select('*').eq('mes', mesSel)
    ]);
    var err = res.find(function (x) { return x.error; }); if (err) { el.innerHTML = '<div class="an-vacio">No se pudo leer: ' + esc(err.error.message) + '</div>'; return; }
    var socios = res[0].data || [], pagos = res[3].data || [];
    var filas = {};
    (res[1].data || []).forEach(function (x) { (filas[x.anfitrion_codigo] = filas[x.anfitrion_codigo] || []).push({ tipo: 'Experiencia', ref: x.ref, fecha: x.fecha, cliente: x.nombre, det: (x.menu || '') + (x.personas ? ' · ' + x.personas + ' pers.' : ''), base: x.honorario_final || x.honorario || 0, cuenta: RES_OK(x), estado: x.estado }); });
    (res[2].data || []).forEach(function (x) { (filas[x.anfitrion_codigo] = filas[x.anfitrion_codigo] || []).push({ tipo: 'Cajas', ref: x.ref, fecha: x.entrega_fecha, cliente: x.nombre, det: 'Pedido de cajas', base: Math.max(0, (x.subtotal || 0) - (x.descuento || 0)), cuenta: CAJA_OK(x), estado: x.estado }); });
    var codigos = Object.keys(filas).concat(socios.map(function (s) { return s.codigo; })).filter(function (c, i, a) { return a.indexOf(c) === i; });
    var totalMes = 0;
    var bloques = codigos.map(function (cod) {
      var s = socios.find(function (x) { return x.codigo === cod; }) || { nombre: cod, comision: 10 };
      var fs = (filas[cod] || []).sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; }), pct = s.comision == null ? 10 : +s.comision;
      fs.forEach(function (f) { f.com = f.cuenta ? Math.round(f.base * pct / 100) : 0; });
      var tot = fs.reduce(function (t, f) { return t + f.com; }, 0); totalMes += tot;
      var pago = pagos.find(function (p) { return p.codigo === cod; });
      var tel = String(s.tel || '').replace(/\D/g, '');
      var resumen = 'Hola ' + String(s.nombre || '').split(' ')[0] + '! Te paso el resumen de comisiones de Celestia de ' + mesTxt(mesSel) + ' (código ' + cod + '):\n\n' + (fs.filter(function (f) { return f.cuenta; }).map(function (f) { return '• ' + f.fecha.split('-').reverse().slice(0, 2).join('/') + ' · ' + f.tipo + ' · ' + f.cliente + ': ' + $(f.com); }).join('\n') || 'Este mes no hubo reservas con tu código.') + '\n\nTotal: ' + $(tot) + (pago ? '\nYa te lo transferí ✅' : '\nTe lo transfiero en estos días.') + '\n\nGracias por recomendarnos!\nDaro';
      return '<div class="an-c abierta"><div class="an-c-h" style="cursor:default"><div><b>' + esc(s.nombre) + '</b><span>' + esc(cod) + ' · ' + pct + '% · ' + fs.length + ' reserva' + (fs.length === 1 ? '' : 's') + '</span></div><div class="an-c-tags"><span class="an-p ' + (pago ? 'ok' : '') + '">' + (pago ? 'Pagado ' + $(pago.monto) : 'A pagar') + '</span><b style="font-size:18px">' + $(tot) + '</b></div></div>'
        + (fs.length ? '<div class="an-c-b"><table class="an-tab"><thead><tr><th>Fecha</th><th>Tipo</th><th>Cliente</th><th>Detalle</th><th>Base</th><th>Comisión</th></tr></thead><tbody>' + fs.map(function (f) { return '<tr' + (f.cuenta ? '' : ' class="no"') + '><td>' + f.fecha.split('-').reverse().join('/') + '</td><td>' + f.tipo + '</td><td>' + esc(f.cliente) + '<small>' + esc(f.ref) + '</small></td><td>' + esc(f.det) + (f.cuenta ? '' : '<small>No cuenta todavía (' + esc(f.estado) + ')</small>') + '</td><td>' + $(f.base) + '</td><td><b>' + $(f.com) + '</b></td></tr>'; }).join('') + '</tbody></table>' : '<div class="an-c-b an-mut">Sin reservas con este código en el mes.</div>')
        + '<div class="an-c-b an-acc" style="border-top:0">' + (tel ? '<a class="an-btn wa" target="_blank" rel="noopener" href="https://wa.me/' + tel + '?text=' + encodeURIComponent(resumen) + '">Mandar resumen por WhatsApp</a>' : '')
        + (pago ? '<button class="an-btn" data-despagar="' + esc(cod) + '" style="background:#eee">Desmarcar pago</button>' : (tot > 0 ? '<button class="an-btn oro" style="width:auto" data-pagar="' + esc(cod) + '" data-monto="' + tot + '">Marcar ' + $(tot) + ' como pagado</button>' : '')) + '</div></div>';
    });
    el.innerHTML = '<div class="an-com-top"><label>Mes <input type="month" id="an-mes" value="' + mesSel + '"></label><div>Total del mes: <b>' + $(totalMes) + '</b></div></div>'
      + '<p class="an-mut" style="margin:0 0 10px">Cuenta el ' + 'servicio (honorario, sin ingredientes) de las experiencias con seña cobrada, y el subtotal sin envío de las cajas con seña. Las canceladas no cuentan.</p>'
      + (bloques.join('') || '<div class="an-vacio">Todavía no hay socios activos con código.</div>');
  }
  function mesTxt(m) { var a = m.split('-'); return ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][+a[1] - 1] + ' ' + a[0]; }
  function verVista(v) {
    vista = v; document.querySelectorAll('[data-anvista]').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-anvista') === v); });
    var l = document.getElementById('an-vista-lista'), c = document.getElementById('an-com'); if (l) l.style.display = v === 'lista' ? '' : 'none'; if (c) c.style.display = v === 'com' ? '' : 'none';
    if (v === 'com') cargarComisiones();
  }
  document.addEventListener('click', async function (e) {
    var t = e.target;
    var v = t.closest('[data-anvista]'); if (v) return verVista(v.getAttribute('data-anvista'));
    if (t.matches('[data-pagar]')) { var cod = t.getAttribute('data-pagar'); if (!confirm('¿Marcar como pagada la comisión de ' + cod + ' de ' + mesTxt(mesSel) + '?')) return; var r = await supa.from('anfitrion_pagos').upsert({ codigo: cod, mes: mesSel, monto: +t.getAttribute('data-monto') }, { onConflict: 'codigo,mes' }); if (r.error) return alerta('No se guardó: ' + r.error.message); cargarComisiones(); }
    if (t.matches('[data-despagar]')) { var r2 = await supa.from('anfitrion_pagos').delete().eq('codigo', t.getAttribute('data-despagar')).eq('mes', mesSel); if (r2.error) return alerta('No se pudo: ' + r2.error.message); cargarComisiones(); }
  });
  document.addEventListener('change', function (e) { if (e.target && e.target.id === 'an-mes' && e.target.value) { mesSel = e.target.value; cargarComisiones(); } });

  window.cargarAnfitriones = function () { return vista === 'com' ? cargarComisiones() : cargar(); };
  window.cargarComisionesAnf = cargarComisiones;
  // punto de "nuevos" en el menú al abrir el admin
  setTimeout(function () { if (window.supa) supa.from('anfitriones').select('id', { count: 'exact', head: true }).eq('estado', 'nuevo').then(function (r) { var d = document.getElementById('dot-anfitriones'); if (d) d.style.display = r.count ? 'inline-block' : 'none'; }); }, 2500);
})();
