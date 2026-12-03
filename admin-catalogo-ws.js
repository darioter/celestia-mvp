/* Admin · Catálogo de WhatsApp Business
   Arma el catálogo con los precios ACTUALES del sitio (home, /cajas, bebidas), listo para cargar:
   · ítem por ítem en la app (copiar nombre, precio, descripción, link y bajar la foto 1080×1080), o
   · todo junto: CSV con el formato del Administrador de ventas (Commerce Manager) de Meta. */
(function () {
  var SITE = 'https://www.chefprivado.ar';
  var $f = function (n) { return '$' + Math.round(n).toLocaleString('es-AR'); };
  var U = function (img, w, h) { if (!img) return ''; if (img.charAt(0) === '/') return SITE + img; if (/^https?:/.test(img)) return img; return 'https://images.unsplash.com/' + img + '?w=' + w + '&h=' + h + '&fit=crop&q=80&auto=format'; };
  var esc = function (v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var ITEMS = [], COLS = [], filtro = 'todas', cargando = false;

  function txtDe(html, re) { var m = html.match(re); return m ? m[1] : ''; }
  function num(t) { return parseInt(String(t || '').replace(/[^\d]/g, ''), 10) || 0; }
  function arr(h, marca) { var i = h.indexOf(marca), j = h.indexOf('\n];', i); if (i < 0 || j < 0) return []; try { return new Function('return ' + h.slice(i + marca.length - 1, j + 2))() || []; } catch (e) { return []; } }
  function obj(h, marca) { var i = h.indexOf(marca), j = h.indexOf('\n};', i); if (i < 0 || j < 0) return {}; try { return new Function('return ' + h.slice(i + marca.length - 1, j + 2))() || {}; } catch (e) { return {}; } }

  async function armar() {
    var res = await Promise.all([fetch('/').then(function (r) { return r.text(); }), fetch('/cajas/').then(function (r) { return r.text(); }), fetch('/js/bebidas.js').then(function (r) { return r.text(); })]);
    var home = res[0], cj = res[1], bj = res[2];
    var d3 = num(txtDe(home, /cel-desde" data-m="1">([^<]+)</)) || 480000, d7 = num(txtDe(home, /cel-desde" data-m="2">([^<]+)</)) || 720000;
    var L = [];
    function add(col, id, nombre, precio, desde, desc, link, img, fondo) { L.push({ col: col, id: id, nombre: nombre, precio: precio, desde: !!desde, desc: desc, link: SITE + link, img: img, fondo: fondo || '', unidad: '', cond: [] }); return L[L.length - 1]; }
    // unidad = a qué corresponde el precio; cond = condiciones que van en la placa (mínimos, qué no incluye)
    function cnd(it, unidad, cond) { if (it) { it.unidad = unidad || ''; it.cond = cond || []; } }

    /* Experiencias en casa */
    cnd(add('Experiencias en casa', 'exp-3-pasos', 'Experiencia de 3 pasos en casa', d3, 1,
      'Desde ' + $f(d3) + ' para 2 personas, todo incluido.\nEntrada, principal y postre cocinados en tu casa con presentación de restaurante. Compras, cocina y emplatado incluidos: llevamos y retiramos los platos. Armar la mesa y servir bebidas es un adicional. De 2 a 12 personas, en CABA y GBA.\nEl menú lo armamos juntos según tus gustos, alergias o restricciones.\nReservar no tiene costo: la fecha se confirma con la seña.', '/?reservar=3', U('/img/svc-3pasos.webp')), 'para 2 personas', ['De 2 a 12 personas', 'Ingredientes incluidos', 'No incluye IVA']);
    cnd(add('Experiencias en casa', 'exp-7-pasos', 'Degustación de 7 pasos en casa', d7, 1,
      'Desde ' + $f(d7) + ' para 2 personas, todo incluido.\nUn menú degustación completo, del bocado de bienvenida al postre: técnica, producto y emoción. Ideal para aniversarios y fechas especiales. CABA y GBA.\nEl menú lo armamos juntos según tus gustos, alergias o restricciones.', '/?reservar=7', U('/img/svc-7pasos.webp')), 'para 2 personas', ['De 2 a 12 personas', 'Ingredientes incluidos', 'No incluye IVA']);
    /* Chef semanal */
    add('Chef semanal', 'chef-semanal', 'Chef semanal', 480000, 1,
      'Desde $480.000 por jornada.\nCocino en tu casa unas 6–7 hs: entre 10 y 12 preparaciones y comida para unos 4 días, refrigerada y congelada. Ordeno y limpio antes de irme. Ingredientes y viáticos aparte.', '/?reservar=semanal', U('/img/svc-viandas.webp'));
    add('Chef semanal', 'mise-en-place', 'Mise en place en tu casa', 180000, 1,
      'Desde $180.000 la media jornada (4 hs).\nLavo, corto, porciono y etiqueto todo lo que vas a cocinar en la semana. No incluye cocciones ni elaboraciones: vos cocinás con todo listo.', '/?reservar=semanal', U('/img/hx-semanal.webp'));

    /* Cajas */
    var CAJAS = arr(cj, 'const CAJAS = ['), MERC = arr(cj, 'const MERCADITO = ['), OC = obj(cj, 'const OCASIONES = {');
    // Mínimos y máximos por ocasión (Navidad y Año Nuevo: 8 a 12), leídos de /cajas
    var MINO = {}, MAXO = {};
    try { var mo = cj.match(/const MIN_OCASION = (\{[^}]*\}), MAX_OCASION = (\{[^}]*\})/); if (mo) { MINO = new Function('return ' + mo[1])(); MAXO = new Function('return ' + mo[2])(); } } catch (e) {}
    CAJAS.forEach(function (c) {
      var ocs = c.ocasiones || [], conMin = ocs.filter(function (k) { return MINO[k]; }), soloFiestas = ocs.length && conMin.length === ocs.length;
      var pmin = soloFiestas ? Math.max.apply(null, conMin.map(function (k) { return MINO[k]; })) : 0, pmax = soloFiestas ? Math.min.apply(null, conMin.map(function (k) { return MAXO[k] || 99; })) : 99;
      var pers = (c.personas || []).filter(function (p) { return p >= pmin && p <= pmax; });
      if (soloFiestas && pers.indexOf(pmin) < 0) pers.unshift(pmin);
      if (soloFiestas && pmax < 99 && pers.indexOf(pmax) < 0) pers.push(pmax);
      var opts = c.tipo === 'pp' ? pers.map(function (p) { return { label: p + ' personas', precio: p * c.pp }; }) : (c.opciones || []);
      var notaFiestas = (!soloFiestas && conMin.length && c.tipo === 'pp') ? '\nPara ' + conMin.map(function (k) { return OC[k] && OC[k].nombre; }).filter(Boolean).join(' y ') + ': de ' + MINO[conMin[0]] + ' a ' + (MAXO[conMin[0]] || '') + ' personas.' : (soloFiestas ? '\nDe ' + pmin + ' a ' + pmax + ' personas; para otra cantidad, consultanos.' : '');
      if (!opts.length) return;
      var min = Math.min.apply(null, opts.map(function (o) { return o.precio; }));
      var lead = String(c.lead || '').replace('{mesa}', (opts[0] && opts[0].mesa) || 'para compartir');
      var oc = (c.ocasiones || []).map(function (k) { return OC[k] && OC[k].nombre; }).filter(Boolean);
      var menu = (c.menu || []).filter(function (m) { return m[0] !== 'Incluye'; }).map(function (m) { return m[0] + ': ' + m[1]; }).join('\n');
      var desde = c.tipo === 'pp' ? 'Desde ' + $f(c.pp) + ' por persona.' : (opts.length > 1 ? 'Desde ' + $f(min) + '.' : $f(min) + '.');
      var itC = add('Cajas para ocasiones', 'caja-' + c.id, c.nombre, c.tipo === 'pp' ? c.pp : min, opts.length > 1 || c.tipo === 'pp',
        desde + ' ' + lead + '\n\n' + menu + '\n\nOpciones: ' + opts.map(function (o) { return o.label + ' ' + $f(o.precio); }).join(' · ') + (oc.length ? '\nPara: ' + oc.join(', ') + '.' : '') + notaFiestas + '\nEl menú se puede adaptar a tus gustos, alergias o restricciones.\nSe reserva con el 50%; el resto al recibir.',
        '/cajas' + (c.ocasiones && c.ocasiones.length === 1 ? '?ocasion=' + c.ocasiones[0] : ''), U(c.img, 1080, 1080));
      var ps = opts.map(function (o) { return o.personas || parseInt(o.label, 10) || 0; }).filter(Boolean), pMin = ps.length ? Math.min.apply(null, ps) : 0, pMax = ps.length ? Math.max.apply(null, ps) : 0;
      var cc = [];
      if (c.tipo === 'pp') cc.push('Mínimo ' + (pMin || '') + ' personas' + (soloFiestas ? ' (hasta ' + pmax + ')' : ''));
      else if (pMin && pMax && pMin !== pMax) cc.push('De ' + pMin + ' a ' + pMax + ' personas');
      else if (pMin) cc.push('Para ' + pMin + ' personas');
      if (!soloFiestas && conMin.length && c.tipo === 'pp') cc.push('Navidad y Año Nuevo: de ' + MINO[conMin[0]] + ' a ' + (MAXO[conMin[0]] || '') + ' personas');
      cc.push('No incluye IVA');
      cnd(itC, c.tipo === 'pp' ? 'por persona' : (opts.length > 1 && pMin ? 'para ' + pMin + ' personas' : ''), cc);
    });
    MERC.filter(function (m) { return !m.cat; }).forEach(function (m) {
      add('Mercadito', 'merc-' + m.id, m.nombre, m.precio, 0, $f(m.precio) + ' · ' + m.det + '.\nPlato del mercadito Celestia: llega listo para regenerar. Se pide solo o junto con una caja.', '/cajas#mercadito', U(m.img, 1080, 1080));
    });
    /* Bebidas */
    try {
      var B = new Function(bj + '\nreturn { BEBIDAS: BEBIDAS, BEB_CATS: BEB_CATS };')();
      B.BEBIDAS.forEach(function (b) {
        add('Bebidas', b.id, b.nombre + ' ' + b.det, b.precio, 0, $f(b.precio) + ' · ' + (B.BEB_CATS[b.cat] ? B.BEB_CATS[b.cat][1] : '') + '.\nLlega fría junto con tu pedido. Venta de alcohol solo a mayores de 18 años.', '/cajas#bebidas', b.img, 'contain');
      });
    } catch (e) { console.warn('bebidas', e); }

    /* Corporativos, Aprendé y Management */
    add('Corporativos', 'corporativos', 'Eventos y cenas corporativas', null, 0,
      'A consultar: propuesta a medida.\nTeam buildings, cierres de año, cenas con clientes y grupos de más de 12 personas. Nos juntamos, conocemos el espacio y armamos la propuesta con staff y tiempos.', '/?consulta=corporativo', U('/img/svc-corporativos.webp'));
    add('Aprendé', 'curso-6-clases', 'Curso de cocina: 6 clases en tu casa', 180000, 1,
      'Desde $180.000 por clase (3 hs) + viáticos e ingredientes. Pack de 6 clases con 10% de descuento.\nYo cocino y vos observás, cocinamos juntos, vos cocinás y yo observo. Después de la clase 6, cocinás vos.', '/aprende', U('/img/galeria/pasta-fresca-c01621dd.webp'));
    add('Aprendé', 'clase-pro', 'Clase Pro de 3 hs', 240000, 0,
      '$240.000 + viáticos e ingredientes según el plato.\nClases puntuales para seguir aprendiendo después del curso, coordinadas por WhatsApp.', '/aprende', U('/img/galeria/pasta-fresca-c01621dd.webp'));
    add('Management', 'mg-diagnostico', 'Diagnóstico para tu negocio gastronómico', null, 0,
      'A medida: armá tu presupuesto en la web.\nConsultoría para restaurantes, cafés y emprendimientos: concepto, carta, costos, espacio, equipo y lanzamiento. De la idea al crecimiento.', '/management#diagnostico', U('/img/management/daro-h-sm.webp'));
    add('Management', 'mg-curso-emprendimiento', 'Curso: Claves para armar tu emprendimiento', 49000, 0,
      '$49.000 · pago único, acceso permanente.\nTodo lo que necesitás saber antes de abrir: local, equipamiento, proveedores, equipo y un plan de negocio concreto.', '/management#cursos', U('/img/management/daro-h-sm.webp'));
    add('Management', 'mg-curso-marketing', 'Curso: Marketing gastronómico y redes', 69000, 0,
      '$69.000 · pago único, acceso permanente.\nPosicioná tu negocio, construí una marca con identidad y conseguí clientes reales con estrategias para el mercado argentino.', '/management#cursos', U('/img/management/daro-h-sm.webp'));
    add('Management', 'mg-curso-administracion', 'Curso: Administración de negocios gastronómicos', 79000, 0,
      '$79.000 · pago único, acceso permanente.\nCostos, food cost, prime cost, auditoría interna, sistemas de gestión y rentabilidad por plato.', '/management#cursos', U('/img/management/daro-h-sm.webp'));
    add('Management', 'mg-guia-costeo', 'Guía de costeo y food cost (PDF + Excel)', 9900, 0,
      '$9.900 · descarga inmediata.\nLa herramienta práctica para costear cada plato y fijar precios con criterio.', '/management/guia', U('/img/management/daro-h-sm.webp'));
    ITEMS = L;
    var pj = num(txtDe(home, /const MP_PJ = \{ basico: (\d+)/)) || 480000, mh = num(txtDe(home, /const MP_HORA = (\d+)/)) || 45000;
    var mm = home.match(/const MP_MULT = \{ '1-2': ([\d.]+), '3-4': ([\d.]+), '5-6': ([\d.]+) \}/), m34 = mm ? +mm[2] : 1.15, m56 = mm ? +mm[3] : 1.35;
    var r1k = function (n) { return Math.round(n / 1000) * 1000; };
    L.forEach(function (x) {
      if (x.id === 'chef-semanal') cnd(x, 'por jornada · 1 a 2 personas', ['3 a 4 personas ' + $f(r1k(pj * m34)) + ' · 5 a 6 personas ' + $f(r1k(pj * m56)), 'Ingredientes, compras y viáticos aparte', 'No incluye IVA']);
      else if (x.id === 'mise-en-place') cnd(x, 'media jornada (4 hs) · 1 a 2 personas', ['Jornada de 8 hs ' + $f(mh * 8) + ' · sube con más personas', 'Solo lavado, corte y porcionado', 'Ingredientes, compras y viáticos aparte · No incluye IVA']);
      else if (x.col === 'Mercadito') cnd(x, '', ['Se pide solo o junto con una caja', 'No incluye IVA']);
      else if (x.col === 'Bebidas') cnd(x, '', ['Llega fría con tu pedido', 'Alcohol solo para mayores de 18', 'No incluye IVA']);
      else if (x.id === 'corporativos') cnd(x, '', ['Grupos de más de 12 personas', 'Propuesta a medida']);
      else if (x.id === 'curso-6-clases') cnd(x, 'por clase · 1 persona', ['2 personas $220.000 · 3: $260.000 · 4: $300.000', 'Viáticos e ingredientes aparte · No incluye IVA']);
      else if (x.id === 'clase-pro') cnd(x, 'por clase', ['Viáticos e ingredientes aparte', 'No incluye IVA']);
      else if (x.col === 'Management' && !x.cond.length) cnd(x, '', x.precio == null ? ['Presupuesto a medida'] : ['No incluye IVA']);
    });
    COLS = []; L.forEach(function (x) { if (COLS.indexOf(x.col) < 0) COLS.push(x.col); });
  }

  function precioTxt(x) { return x.precio == null ? 'A consultar' : (x.desde ? 'Desde ' : '') + $f(x.precio); }
  function pintar() {
    var el = document.getElementById('cws-lista'); if (!el) return;
    var lista = ITEMS.filter(function (x) { return filtro === 'todas' || x.col === filtro; });
    document.getElementById('cws-chips').innerHTML = ['todas'].concat(COLS).map(function (c) {
      var n = c === 'todas' ? ITEMS.length : ITEMS.filter(function (x) { return x.col === c; }).length;
      return '<button type="button" class="cws-chip' + (c === filtro ? ' on' : '') + '" data-cws-col="' + esc(c) + '">' + (c === 'todas' ? 'Todas' : esc(c)) + ' <small>' + n + '</small></button>';
    }).join('');
    var g = {}; lista.forEach(function (x) { (g[x.col] = g[x.col] || []).push(x); });
    el.innerHTML = Object.keys(g).map(function (col) {
      return '<div class="cws-col"><h3>' + esc(col) + ' <small>colección · ' + g[col].length + ' artículos</small><button type="button" class="cws-mini" data-cws-copy="col" data-v="' + esc(col) + '">Copiar nombre</button></h3><div class="cws-g">' +
        g[col].map(function (x) {
          var i = ITEMS.indexOf(x);
          return '<div class="cws-it"><div class="cws-im' + (x.fondo ? ' ct' : '') + '" style="background-image:url(\'' + esc(x.img) + '\')"></div><div class="cws-b">' +
            '<b>' + esc(x.nombre) + '</b><span class="cws-p">' + precioTxt(x) + '</span><p>' + esc(x.desc).replace(/\n/g, '<br>') + '</p>' +
            '<div class="cws-acc"><button type="button" data-cws-copy="nombre" data-i="' + i + '">Nombre</button><button type="button" data-cws-copy="precio" data-i="' + i + '">Precio</button><button type="button" data-cws-copy="desc" data-i="' + i + '">Descripción</button><button type="button" data-cws-copy="link" data-i="' + i + '">Link</button><button type="button" class="cws-foto" data-cws-foto="' + i + '">⬇ Foto 1080</button><button type="button" class="cws-placa" data-cws-placa="' + i + '">📲 Placa para cliente</button></div></div></div>';
        }).join('') + '</div></div>';
    }).join('');
  }
  function toast(t) { var d = document.getElementById('cws-toast'); d.textContent = t; d.classList.add('on'); clearTimeout(d._t); d._t = setTimeout(function () { d.classList.remove('on'); }, 1600); }
  function copiar(t, msg) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast(msg || 'Copiado'); }, function () { window.prompt('Copiá el texto:', t); }); }
  function slug(t) { return String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function foto(x) {
    var img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = function () {
      try {
        var c = document.createElement('canvas'); c.width = c.height = 1080; var g = c.getContext('2d');
        if (x.fondo === 'contain') {
          var gr = g.createRadialGradient(540, 420, 60, 540, 540, 760); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#eadcbd'); g.fillStyle = gr; g.fillRect(0, 0, 1080, 1080);
          var s = Math.min(820 / img.width, 900 / img.height), w = img.width * s, h = img.height * s; g.globalCompositeOperation = 'multiply'; g.drawImage(img, (1080 - w) / 2, (1080 - h) / 2, w, h); g.globalCompositeOperation = 'source-over';
        } else {
          var s2 = Math.max(1080 / img.width, 1080 / img.height), w2 = img.width * s2, h2 = img.height * s2; g.drawImage(img, (1080 - w2) / 2, (1080 - h2) / 2, w2, h2);
        }
        c.toBlob(function (b) { var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'celestia-' + slug(x.nombre) + '.jpg'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800); toast('Foto descargada'); }, 'image/jpeg', 0.9);
      } catch (e) { window.open(x.img, '_blank'); toast('Abrí la foto en otra pestaña: guardala desde ahí'); }
    };
    img.onerror = function () { window.open(x.img, '_blank'); toast('Abrí la foto en otra pestaña: guardala desde ahí'); };
    img.src = x.img + (x.img.indexOf('?') > 0 ? '&' : '?') + 'cws=1';
  }
  /* Placa para mandarle al cliente: foto + nombre + precio + descripción + link en una imagen 1080×1350,
     y el texto del mensaje listo. En el celu abre "Compartir" (WhatsApp) con la placa y el texto; en la compu la descarga y copia el texto. */
  function lineas(g, txt, maxW) {
    var out = [];
    String(txt).split('\n').forEach(function (par) {
      var ws = par.split(/\s+/).filter(Boolean), l = '';
      ws.forEach(function (w) { var t = l ? l + ' ' + w : w; if (g.measureText(t).width > maxW && l) { out.push(l); l = w; } else l = t; });
      if (l) out.push(l); else out.push('');
    });
    return out;
  }
  function msgCliente(x) {
    return '*' + x.nombre + '*\n' + precioTxt(x) + (x.unidad ? ' ' + x.unidad : '') + '\n\n' + x.desc + (x.cond && x.cond.length ? '\n\n' + x.cond.map(function (c) { return '• ' + c; }).join('\n') : '') + '\n\n👉 ' + x.link + '\n\nCualquier duda, escribime. ¡Abrazo!\nDaro · Celestia Chef Privado';
  }
  async function placa(x) {
    toast('Armando la placa…');
    try { await document.fonts.load('400 60px "DM Serif Display"'); await document.fonts.load('500 30px "DM Sans"'); } catch (e) {}
    var img = new Image(); img.crossOrigin = 'anonymous';
    img.onerror = function () { toast('No pude cargar la foto de este artículo'); };
    img.onload = async function () {
      var W = 1080, H = 1350, FH = 700, c = document.createElement('canvas'); c.width = W; c.height = H; var g = c.getContext('2d');
      g.fillStyle = '#0D1B2A'; g.fillRect(0, 0, W, H);
      // foto
      g.save(); g.beginPath(); g.rect(0, 0, W, FH); g.clip();
      if (x.fondo === 'contain') {
        var gr = g.createRadialGradient(540, 330, 60, 540, 350, 640); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#eadcbd'); g.fillStyle = gr; g.fillRect(0, 0, W, FH);
        var s = Math.min(760 / img.width, 600 / img.height), w = img.width * s, h = img.height * s; g.globalCompositeOperation = 'multiply'; g.drawImage(img, (W - w) / 2, (FH - h) / 2, w, h); g.globalCompositeOperation = 'source-over';
      } else {
        var s2 = Math.max(W / img.width, FH / img.height), w2 = img.width * s2, h2 = img.height * s2; g.drawImage(img, (W - w2) / 2, (FH - h2) / 2, w2, h2);
      }
      var sh = g.createLinearGradient(0, FH - 220, 0, FH); sh.addColorStop(0, 'rgba(13,27,42,0)'); sh.addColorStop(1, 'rgba(13,27,42,1)'); g.fillStyle = sh; g.fillRect(0, FH - 220, W, 220);
      g.restore();
      // marca arriba
      g.fillStyle = 'rgba(13,27,42,.72)'; g.beginPath(); if (g.roundRect) g.roundRect(48, 44, 330, 64, 32); else g.rect(48, 44, 330, 64); g.fill();
      g.fillStyle = '#E8C96B'; g.font = '400 34px "DM Serif Display", Georgia, serif'; g.textBaseline = 'middle'; g.fillText('Celestia', 76, 77);
      g.fillStyle = 'rgba(250,246,239,.8)'; g.font = '500 17px "DM Sans", sans-serif'; g.fillText('CHEF PRIVADO', 218, 79);
      // textos: se miden primero para centrarlos entre la foto y el pie
      var adapta = /Experiencias|Cajas|Chef semanal/i.test(x.col), X = 72, MW = W - 144, top = FH + 20, bottom = H - 130 - (adapta ? 52 : 0);
      g.font = '400 60px "DM Serif Display", Georgia, serif'; var tl = lineas(g, x.nombre, MW).slice(0, 2);
      g.font = '400 27px "DM Sans", sans-serif';
      var desc = String(x.desc).replace(/^(Desde \$[\d.]+|\$[\d.]+ ·|A consultar)[^.\n]*\.?[ \t]*/, '').replace(/^\s+/, ''); if (adapta) desc = desc.split('\n').filter(function (l) { return !/^El menú (lo armamos|se puede adaptar)/.test(l); }).join('\n'); var ls = lineas(g, desc, MW);
      var conds = x.cond || [], fijo = 44 + tl.length * 66 + 64 + (conds.length ? 14 + conds.length * 34 : 0), maxL = Math.max(2, Math.floor((bottom - top - fijo) / 38));
      if (ls.length > maxL) { ls = ls.slice(0, maxL); ls[maxL - 1] = ls[maxL - 1].replace(/\s+\S*$/, '') + '…'; }
      var alto = fijo + ls.length * 38, y = top + Math.max(0, (bottom - top - alto) / 2) + 22; g.textBaseline = 'alphabetic';
      g.fillStyle = '#E8C96B'; g.font = '600 22px "DM Sans", sans-serif'; g.fillText(String(x.col).toUpperCase(), X, y); y += 72;
      g.fillStyle = '#FAF6EF'; g.font = '400 60px "DM Serif Display", Georgia, serif';
      tl.forEach(function (l) { g.fillText(l, X, y); y += 66; });
      y += 2; g.fillStyle = '#E8C96B'; g.font = '600 44px "DM Sans", sans-serif'; var pt = precioTxt(x); g.fillText(pt, X, y);
      if (x.unidad) { var pw = g.measureText(pt).width; g.fillStyle = 'rgba(250,246,239,.75)'; g.font = '500 26px "DM Sans", sans-serif'; g.fillText(x.unidad, X + pw + 14, y); }
      y += 56;
      g.fillStyle = 'rgba(250,246,239,.82)'; g.font = '400 27px "DM Sans", sans-serif';
      ls.forEach(function (l) { if (l) g.fillText(l, X, y); y += 38; });
      if (conds.length) { y += 10; g.font = '600 23px "DM Sans", sans-serif'; conds.forEach(function (cnd) { g.fillStyle = '#E8C96B'; g.fillText('•', X, y); g.fillStyle = 'rgba(250,246,239,.9)'; g.fillText(cnd, X + 22, y); y += 34; }); }
      if (adapta) { g.fillStyle = '#E8C96B'; g.font = 'italic 500 25px "DM Sans", sans-serif'; g.fillText('✎ El menú se adapta a tus gustos y preferencias', X, H - 128); }
      // pie
      g.fillStyle = 'rgba(232,201,107,.35)'; g.fillRect(X, H - 104, MW, 2);
      g.fillStyle = '#FAF6EF'; g.font = '600 28px "DM Sans", sans-serif'; g.fillText('chefprivado.ar', X, H - 54);
      g.fillStyle = 'rgba(250,246,239,.7)'; g.font = '400 24px "DM Sans", sans-serif'; g.textAlign = 'right'; g.fillText('Reservá sin costo · CABA y GBA', W - X, H - 54); g.textAlign = 'left';
      var texto = msgCliente(x), nombre = 'celestia-' + slug(x.nombre) + '.jpg';
      c.toBlob(async function (b) {
        try {
          var f = new File([b], nombre, { type: 'image/jpeg' });
          if (navigator.canShare && navigator.canShare({ files: [f] }) && /Mobi|Android/i.test(navigator.userAgent)) { await navigator.share({ files: [f], text: texto }); return; }
        } catch (e) { if (e && e.name === 'AbortError') return; }
        var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = nombre; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
        copiar(texto, 'Placa descargada y mensaje copiado: pegalo en WhatsApp');
      }, 'image/jpeg', 0.92);
    };
    img.src = x.img + (x.img.indexOf('?') > 0 ? '&' : '?') + 'cws=2';
  }
  function csv() {
    var q = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
    var rows = [['id', 'title', 'description', 'availability', 'condition', 'price', 'link', 'image_link', 'brand', 'custom_label_0']];
    ITEMS.forEach(function (x) { rows.push([x.id, x.nombre, x.desc.replace(/\n+/g, ' '), 'in stock', 'new', x.precio == null ? '1 ARS' : x.precio + ' ARS', x.link, x.img, 'Celestia Chef Privado', x.col]); });
    var b = new Blob(['﻿' + rows.map(function (r) { return r.map(q).join(','); }).join('\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'catalogo-whatsapp-celestia.csv'; document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 500);
    toast('CSV descargado: ' + ITEMS.length + ' artículos');
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-cws-col],[data-cws-copy],[data-cws-foto],[data-cws-placa],#cws-csv,#cws-recargar'); if (!t) return;
    if (t.hasAttribute('data-cws-placa')) { placa(ITEMS[+t.getAttribute('data-cws-placa')]); return; }
    if (t.id === 'cws-csv') { csv(); return; }
    if (t.id === 'cws-recargar') { window.cargarCatalogoWS(true); return; }
    if (t.hasAttribute('data-cws-col')) { filtro = t.getAttribute('data-cws-col'); pintar(); return; }
    if (t.hasAttribute('data-cws-foto')) { foto(ITEMS[+t.getAttribute('data-cws-foto')]); return; }
    var k = t.getAttribute('data-cws-copy');
    if (k === 'col') { copiar(t.getAttribute('data-v'), 'Nombre de la colección copiado'); return; }
    var x = ITEMS[+t.getAttribute('data-i')];
    if (k === 'nombre') copiar(x.nombre, 'Nombre copiado');
    else if (k === 'precio') copiar(x.precio == null ? '' : String(x.precio), x.precio == null ? 'Sin precio: dejalo vacío' : 'Precio copiado (solo el número)');
    else if (k === 'desc') copiar(x.desc, 'Descripción copiada');
    else if (k === 'link') copiar(x.link, 'Link copiado');
  });
  window.cargarCatalogoWS = async function (forzar) {
    var el = document.getElementById('cws-lista'); if (!el || cargando) return;
    if (ITEMS.length && !forzar) { pintar(); return; }
    cargando = true; el.innerHTML = '<div class="loading">Armando el catálogo con los precios de hoy…</div>';
    try { await armar(); pintar(); } catch (e) { el.innerHTML = '<div class="loading">No pude leer los precios del sitio: ' + esc(e.message) + '</div>'; }
    cargando = false;
  };
})();
