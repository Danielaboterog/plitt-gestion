// Productos e insumos. Todos ven el catálogo y el stock; solo Admin crea, edita y ve costos y márgenes.
// Cada cambio de costo o PVP queda como una fila nueva (historial).
(function () {
  const V = (window.Vistas = window.Vistas || {});
  const st = { costos: null, error: null, editar: null, nuevo: false, buscar: '', historial: null, pestana: 'producto', canal: 'todos' };
  const IVA_LINEA = { bienestar: 19, alimentos: 0 };
  const NUEVA = '__nueva__';
  const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const sinTildes = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // Líneas disponibles: las dos de base más las que ya usan los productos.
  const lineas = () => [...new Set(['bienestar', 'alimentos', ...window.Store.cache.productos.filter((p) => p.tipo !== 'insumo' && p.linea).map((p) => p.linea)])];
  // Línea elegida o nueva. Si la nueva ya existe (aunque cambien tildes o mayúsculas), usa la existente.
  function leerLinea(f) {
    if (f.get('linea') !== NUEVA) return f.get('linea');
    const t = (f.get('linea_nueva') || '').trim().replace(/\s+/g, ' ').toLowerCase();
    if (t.length < 2) throw new Error('Escribe el nombre de la línea nueva.');
    if (sinTildes(t) === 'insumo' || sinTildes(t) === 'insumos') throw new Error('«Insumos» no es una línea de producto: créalo en la pestaña «Insumos».');
    return lineas().find((l) => sinTildes(l) === sinTildes(t)) || t;
  }

  async function cargar() {
    const S = window.Store;
    if (S.rol !== 'admin') { window.App.render(); return; }
    try {
      st.costos = await S.consulta('costos', (sb) => sb.from('costo_vigente').select('producto_id, costo_unitario, pvp, margen_pct, verificado, nota, vigente_desde'));
      st.error = null;
    } catch (e) { st.error = window.App.U.errorMsg(e); }
    window.App.render();
  }

  const leerCosto = (v) => window.App.U.numero(v, 'costo', 2);
  const precio = (v) => window.App.U.numero(v, 'PVP');
  const pesosCosto = (n) => '$' + Number(n || 0).toLocaleString('es-CO', { maximumFractionDigits: 2 });
  const filaCosto = (producto_id, costo_unitario, pvp) => ({ producto_id, costo_unitario, pvp, verificado: false, nota: 'Creado en la app', fuente: 'App PLITT' });
  // Código automático si no se escribe uno: letras del nombre + número corto.
  const skuAuto = (tipo, nombre) => (tipo === 'insumo' ? 'INS-' : '') + nombre.normalize('NFD').replace(/[^A-Za-z ]/g, '').trim().split(/\s+/).map((w) => w.slice(0, 3)).join('-').toUpperCase().slice(0, 12) + '-' + Date.now().toString(36).slice(-3).toUpperCase();

  V.productos = {
    titulo: 'Productos e insumos',
    roles: ['admin', 'operaciones', 'lectura'],
    cargar,
    // Con un formulario abierto, la sincronización de fondo no redibuja: se perdería lo escrito.
    ocupada: () => st.nuevo || !!st.editar,
    html() {
      const { U } = window.App; const S = window.Store; const admin = S.rol === 'admin';
      if (admin && st.error) return U.sinDatos('No se pudieron cargar los costos: ' + U.esc(st.error));
      if (admin && !st.costos) return U.cargando;
      const insumos = st.pestana === 'insumo';
      const costo = (id) => (st.costos || []).find((c) => c.producto_id === id);
      const q = st.buscar.trim().toLowerCase();
      const lista = S.cache.productos.filter((p) => (p.tipo || 'producto') === st.pestana && (insumos || st.canal === 'todos' || U.seVendeEn(p, st.canal)) && (!q || (p.nombre + ' ' + p.presentacion + ' ' + p.sku).toLowerCase().includes(q)));
      const especial = insumos ? null : { restaurante: ['Precio tienda', 'Precio tienda = PVP redondeado al siguiente mil.'], distribuidor: ['Precio distrib.', 'Precio distribuidor = PVP menos 20 %, redondeado al siguiente mil (cambia si el distribuidor tiene otro descuento).'] }[st.canal];
      const abierto = st.nuevo || st.editar;
      const sinVerificar = admin && !insumos ? (st.costos || []).filter((c) => !c.verificado && U.producto(c.producto_id)?.tipo !== 'insumo').length : 0;
      const nInsumos = S.cache.productos.filter((p) => p.tipo === 'insumo').length;
      return `
        <div class="barra">
          <div class="pildoras">${U.pildora('pestana', 'producto', st.pestana, 'Productos')}${U.pildora('pestana', 'insumo', st.pestana, `Insumos · ${nInsumos}`)}</div>
          ${admin && !st.nuevo && !st.editar ? `<button type="button" class="btn btn-secundario" data-accion="nuevo">+ Nuevo ${insumos ? 'insumo' : 'producto'}</button>` : ''}
        </div>
        ${admin && sinVerificar ? `<div class="aviso-suave">${sinVerificar} costos marcados «por verificar». Al confirmarlos, edítalos y marca «Costo verificado».</div>` : ''}
        ${st.nuevo ? formNuevo() : ''}
        ${st.editar ? formEditar(st.editar, costo(st.editar)) : ''}
        ${abierto ? '' : `${insumos ? '' : `<div class="pildoras" role="group" aria-label="Canal" style="margin-bottom:12px">${['todos', ...Object.keys(U.CANAL)].map((c) => U.pildora('canalp', c, st.canal, c === 'todos' ? 'Todos los canales' : U.CANAL[c])).join('')}</div>`}
        <label class="buscar"><span class="sr">Buscar</span><input type="search" placeholder="Buscar ${insumos ? 'insumo' : 'producto'}" value="${U.esc(st.buscar)}" data-foco="buscar-prod"></label>`}
        ${lista.length ? `<div class="tabla-caja"><table class="t">
          <thead><tr>
            <th scope="col" style="width:${insumos ? (admin ? 52 : 70) : (admin ? 30 : 46)}%">${insumos ? 'Insumo' : 'Producto'}</th>
            ${insumos ? '' : '<th scope="col" class="num" style="width:12%">' + (especial ? especial[0] : 'PVP') + '</th>'}
            ${admin ? `<th scope="col" class="num" style="width:${insumos ? 18 : 12}%">Costo</th>` : ''}
            ${admin && !insumos ? '<th scope="col" class="num" style="width:11%">Margen</th>' : ''}
            ${insumos ? '' : '<th scope="col" class="num" style="width:9%">IVA</th>'}
            <th scope="col" class="num" style="width:${admin ? (insumos ? 18 : 12) : (insumos ? 30 : 18)}%">Stock total</th>
            ${admin ? `<th scope="col" style="width:${insumos ? 12 : 8}%"><span class="sr">Editar</span></th>` : ''}
          </tr></thead>
          <tbody>${lista.map((p) => { const c = costo(p.id); const pr = insumos ? null : U.precioCanal(p, st.canal); const m = !c || c.margen_pct === null ? null : especial ? Math.round((pr - c.costo_unitario) / pr * 1000) / 10 : Number(c.margen_pct); return `<tr>
            <th scope="row"><span class="nombre">${U.esc(p.nombre)} ${U.esc(p.presentacion)}</span><span class="sub bloque-sub">${U.esc(p.sku)}${p.solo_tienda ? ' · <span class="marca-tienda">solo Tienda</span>' : ''}${!insumos && S.recetaDe(p.id).length ? ` · ${S.recetaDe(p.id).length} insumos` : ''}${admin && c && !c.verificado ? ' · <span class="marca">por verificar</span>' : ''}</span></th>
            ${insumos ? '' : `<td class="num">${U.pesos(pr)}</td>`}
            ${admin ? `<td class="num">${c ? pesosCosto(c.costo_unitario) : '—'}</td>` : ''}
            ${admin && !insumos ? `<td class="num"><span class="${m !== null && m < 30 ? 'margen-bajo' : ''}">${m !== null ? m.toLocaleString('es-CO') + '%' : '—'}</span></td>` : ''}
            ${insumos ? '' : `<td class="num">${Number(p.tasa_iva)}%</td>`}
            <td class="num">${S.stockTotal(p.id)}</td>
            ${admin ? `<td><button type="button" class="btn-texto" data-editar="${p.id}" aria-label="Editar ${U.esc(p.nombre)} ${U.esc(p.presentacion)}">Editar</button></td>` : ''}
          </tr>`; }).join('')}</tbody>
        </table></div>` : U.sinDatos(insumos ? 'Todavía no hay insumos. Crea el primero con «+ Nuevo insumo» (empaques, etiquetas, envases…).' : 'No hay productos con ese nombre.')}
        <p class="pie-nota">${insumos ? 'Los insumos tienen inventario y mínimos como los productos, pero no se venden. Cuando se usan o se entregan a un proveedor, regístralo en Inventario › Salida.' : (especial ? especial[1] + ' Margen = (ese precio − costo) / ese precio.' : 'Margen = (PVP − costo) / PVP.') + ' No descuenta comisión de pasarela ni la reserva de IVA.'} Stock total = suma de El Carmelo, 155A y la tienda; no incluye lo entregado en consignación.</p>`;
    },
    input(el) { if (el.dataset.foco === 'buscar-prod') st.buscar = el.value; else return false; },
    change(el) {
      if (el.name?.startsWith('rins_')) {
        const nuevo = el.value === NUEVA; const caja = el.closest('.linea-op').querySelector('.caja-insumo-nuevo'); const campos = caja.querySelectorAll('input');
        caja.style.display = nuevo ? '' : 'none'; campos[0].required = nuevo;
        if (nuevo) campos[0].focus(); else campos.forEach((c) => { c.value = ''; });
        return false;
      }
      // Al elegir la línea se propone el IVA (se puede cambiar).
      if (el.name === 'linea') {
        const nueva = el.value === NUEVA;
        const caja = el.form.querySelector('#caja-linea-nueva'); const campo = caja.querySelector('input');
        caja.style.display = nueva ? '' : 'none'; campo.required = nueva;
        if (nueva) campo.focus(); else campo.value = '';
        // En una línea sin IVA conocido no se propone ninguno: hay que elegirlo.
        el.form.querySelector('[name=tasa_iva]').value = IVA_LINEA[el.value] ?? '';
      }
      return false;
    },
    async click(d) {
      if (d.canalp) st.canal = d.canalp;
      else if (d.pestana) { st.pestana = d.pestana; st.nuevo = false; st.editar = null; }
      else if (d.accion === 'nuevo') { st.nuevo = true; st.editar = null; window.scrollTo(0, 0); }
      else if (d.editar) { st.editar = d.editar; st.nuevo = false; st.historial = null; cargarHistorial(d.editar); window.scrollTo(0, 0); }
      else if (d.accion === 'mas-receta') {
        document.querySelector('[data-accion="mas-receta"]').insertAdjacentHTML('beforebegin', lineaReceta(st.lineasReceta));
        st.lineasReceta += 1; return false;
      }
      else if (d.accion === 'cerrar') { st.editar = null; st.nuevo = false; }
      else return false;
    },
    async submit(nombre, f) {
      const S = window.Store; const { toast, U } = window.App;
      if (nombre === 'nuevo') return crear(f);
      const p = U.producto(st.editar); const c = (st.costos || []).find((x) => x.producto_id === st.editar);
      const insumo = p.tipo === 'insumo';
      const pvp = insumo ? null : precio(f.get('pvp'));
      const costo = leerCosto(f.get('costo'));
      const verificado = f.get('verificado') === 'on';
      const nota = f.get('nota') || null;
      const cambios = { nombre: f.get('nombre').trim() || p.nombre, presentacion: f.get('presentacion').trim(), ...leerTiempos(f) };
      if (!insumo) { cambios.pvp = pvp; cambios.solo_tienda = f.get('solo_tienda') === 'on'; }
      if (!insumo && !pvp) throw new Error('Revisa el PVP.');
      if (costo === null && c) throw new Error('Revisa el costo.');
      if (!insumo && pvp % 1000 !== 900 && !confirm('La regla de PLITT es que los precios terminen en 900. ¿Guardar de todas formas?')) return false;
      const cambioCosto = costo !== null && (!c || c.costo_unitario !== costo || c.pvp !== pvp || c.verificado !== verificado || (c.nota || null) !== nota);
      const { receta, nuevos, costos, yaExistian } = insumo ? { receta: null, nuevos: [], costos: [], yaExistian: [] } : leerReceta(f, p.id);
      const falta = [];
      const recetaAntes = JSON.stringify(S.recetaDe(p.id).map((r) => [r.insumo_id, r.cantidad, r.al_proveedor]).sort());
      const cambioReceta = receta && JSON.stringify(receta.map((r) => [r.insumo_id, r.cantidad, r.al_proveedor]).sort()) !== recetaAntes;
      if (cambioReceta) await S.enLinea(async (sb) => {
        if (nuevos.length) { const n = await sb.from('productos').insert(nuevos); if (n.error) return n; }
        if (costos.length && (await sb.from('costos_producto').insert(costos)).error) falta.push('guardar el costo de los insumos nuevos (pestaña «Insumos»)');
        const r = await sb.from('recetas').delete().eq('producto_id', p.id);
        if (r.error || !receta.length) return r;
        return sb.from('recetas').insert(receta);
      });
      await S.enLinea((sb) => Promise.all([
        sb.from('productos').update(cambios).eq('id', p.id),
        cambioCosto ? sb.from('costos_producto').insert({ producto_id: p.id, costo_unitario: costo, pvp, verificado, nota, fuente: 'App PLITT' }) : null
      ]));
      if (S.demo) {
        const cc = S.cache; cc.productos.push(...nuevos); Object.assign(cc.productos.find((x) => x.id === p.id), cambios); if (cambioReceta) cc.recetas = [...(cc.recetas || []).filter((r) => r.producto_id !== p.id), ...receta]; S.cache = cc;
        const fc = { producto_id: p.id, costo_unitario: costo, pvp, verificado, nota, margen_pct: pvp ? Math.round((pvp - costo) / pvp * 1000) / 10 : null };
        if (costo !== null) { if (c) Object.assign(c, fc); else st.costos.push(fc); }
        st.costos.push(...costos);
      }
      st.editar = null;
      avisar(insumo ? 'Insumo actualizado.' : 'Producto actualizado' + (nuevos.length ? ` · ${nuevos.length === 1 ? `insumo «${nuevos[0].nombre}» creado` : `${nuevos.length} insumos creados`}` : '') + '.', p.nombre, falta, yaExistian);
      if (!S.demo) await cargar();
    }
  };

  // Aviso final: cuenta también lo que no se pudo guardar o no se cambió.
  function avisar(texto, nombre, falta, yaExistian) {
    const { toast } = window.App;
    if (falta.length) toast(`«${nombre}» se guardó, pero faltó ${falta.join(' y ')}. Ábrelo con «Editar» y complétalo; no lo crees otra vez.`, true);
    else if (yaExistian.length) toast(`${texto} «${yaExistian.join('», «')}» ya existía y su costo no cambió: edítalo en «Insumos».`, true);
    else toast(texto);
  }

  async function crear(f) {
    const S = window.Store; const { toast, U } = window.App;
    const insumo = st.pestana === 'insumo';
    const nombre = f.get('nombre').trim(); const presentacion = f.get('presentacion').trim();
    if (!nombre) throw new Error('Escribe el nombre.');
    const pvp = insumo ? null : precio(f.get('pvp'));
    if (!insumo && !pvp) throw new Error('Escribe el precio de venta (PVP).');
    if (!insumo && pvp % 1000 !== 900 && !confirm('La regla de PLITT es que los precios terminen en 900. ¿Crear de todas formas?')) return false;
    if (!insumo && !f.get('tasa_iva')) throw new Error('Elige el IVA del producto.');
    const costo = leerCosto(f.get('costo'));
    const sku = (f.get('sku') || '').trim().toUpperCase() || skuAuto(insumo ? 'insumo' : 'producto', nombre);
    const fila = {
      id: S.uuid(), sku, nombre, presentacion, tipo: insumo ? 'insumo' : 'producto',
      linea: insumo ? 'insumo' : leerLinea(f), tasa_iva: insumo ? 19 : Number(f.get('tasa_iva')), pvp,
      solo_tienda: !insumo && f.get('solo_tienda') === 'on', ...leerTiempos(f)
    };
    if (S.cache.productos.some((p) => p.sku === sku)) throw new Error(`Ya existe un artículo con el código ${sku}.`);
    const { receta, nuevos, costos, yaExistian } = insumo ? { receta: [], nuevos: [], costos: [], yaExistian: [] } : leerReceta(f, fila.id);
    const filasCosto = [...(costo === null ? [] : [filaCosto(fila.id, costo, pvp)]), ...costos];
    const falta = [];
    await S.enLinea(async (sb) => {
      // El producto y sus insumos nuevos entran juntos: o se crean todos o ninguno.
      const r = await sb.from('productos').insert([...nuevos, fila]);
      if (r.error) return r;
      // Si algo de esto falla, el producto ya existe: se avisa en vez de invitar a crearlo otra vez.
      const [c, i] = await Promise.all([
        filasCosto.length ? sb.from('costos_producto').insert(filasCosto) : null,
        receta.length ? sb.from('recetas').insert(receta) : null
      ]);
      if (c?.error) falta.push('guardar los costos');
      if (i?.error) falta.push('guardar los insumos por unidad');
      return r;
    });
    if (S.demo) {
      const cc = S.cache; cc.productos.push(...nuevos, fila); cc.recetas = [...(cc.recetas || []), ...receta]; cc.productos.sort((a, b) => a.nombre.localeCompare(b.nombre)); S.cache = cc;
      st.costos.push(...filasCosto.map((x) => ({ ...x, margen_pct: x.pvp ? Math.round((x.pvp - x.costo_unitario) / x.pvp * 1000) / 10 : null })));
    }
    st.nuevo = false;
    avisar(`${insumo ? 'Insumo' : 'Producto'} «${nombre}» creado${nuevos.length ? `, con ${nuevos.length === 1 ? '1 insumo nuevo' : nuevos.length + ' insumos nuevos'}` : ''}. Su stock empieza en 0: regístralo en Inventario.`, nombre, falta, yaExistian);
    if (!S.demo) await cargar();
  }

  async function cargarHistorial(id) {
    const S = window.Store;
    if (S.demo || !S.online) { st.historial = []; window.App.render(); return; }
    const { data } = await S.sb.from('costos_producto').select('costo_unitario, pvp, verificado, nota, creado_en').eq('producto_id', id).order('creado_en', { ascending: false }).limit(10);
    st.historial = data || []; window.App.render();
  }

  function formNuevo() {
    const { U } = window.App;
    const insumo = st.pestana === 'insumo';
    return `<form class="tarjeta-form" data-form="nuevo">
      <h2>Nuevo ${insumo ? 'insumo' : 'producto'}</h2>
      <div class="dos">
        <label class="campo">Nombre<input type="text" name="nombre" required autocomplete="off" placeholder="${insumo ? 'Ej.: Etiqueta roll-on' : 'Ej.: Galletas de avena'}"></label>
        <label class="campo">${insumo ? 'Descripción o medida' : 'Presentación'}<input type="text" name="presentacion" autocomplete="off" placeholder="${insumo ? 'Ej.: 5 ml, caja x 100' : 'Ej.: 250 g'}"></label>
      </div>
      ${insumo ? '' : `<div class="dos">
        <label class="campo">Línea<select name="linea">${lineas().map((l) => `<option value="${U.esc(l)}">${U.esc(mayus(l))}</option>`).join('')}<option value="${NUEVA}">+ Nueva línea…</option></select></label>
        <label class="campo">IVA<select name="tasa_iva" required><option value="" disabled>Elige el IVA</option><option value="19" selected>19%</option><option value="5">5%</option><option value="0">0% / exento</option></select></label>
      </div>
      <div id="caja-linea-nueva" style="display:none"><label class="campo">Nombre de la línea nueva<input type="text" name="linea_nueva" maxlength="40" autocomplete="off" placeholder="Ej.: Accesorios"></label></div>
      <p class="ayuda">Confirma el IVA con el contador si no estás seguro: afecta la reserva de IVA.</p>`}
      <div class="dos">
        ${insumo ? '' : '<label class="campo">PVP<input type="text" inputmode="numeric" name="pvp" required placeholder="Ej.: 19900"></label>'}
        <label class="campo">Costo unitario (opcional)<input type="text" inputmode="decimal" name="costo" placeholder="Si no lo sabes, déjalo vacío"></label>
        ${insumo ? '<label class="campo">Código (opcional)<input type="text" name="sku" autocomplete="off" placeholder="Se crea solo"></label>' : ''}
      </div>
      ${bloqueTiempos(null, insumo)}
      ${insumo ? '' : `<label class="campo">Código (opcional)<input type="text" name="sku" autocomplete="off" placeholder="Se crea solo si lo dejas vacío"></label>
      <label class="check"><input type="checkbox" name="solo_tienda"> Solo se vende en la Tienda Restaurante</label>
      ${bloqueReceta({ id: null })}`}
      <div class="acciones"><button type="button" class="btn btn-borde" data-accion="cerrar">Cancelar</button><button type="submit" class="btn btn-primario">Crear</button></div>
    </form>`;
  }

  // Receta: insumos que pone PLITT por cada unidad. Lo que pone el proveedor (p. ej. envases de Eco Granja) no va aquí.
  function lineaReceta(i, r) {
    const { U } = window.App; const S = window.Store;
    const opc = (x) => `<option value="${x.id}"${r?.insumo_id === x.id ? ' selected' : ''}>${U.esc(x.nombre)} ${U.esc(x.presentacion)}</option>`;
    const insumos = S.cache.productos.filter((x) => x.tipo === 'insumo');
    const productos = S.cache.productos.filter((x) => x.tipo !== 'insumo' && x.id !== st.editar);
    return `<div class="linea-op">
      <label class="campo"><span class="sr">Insumo ${i + 1}</span><select name="rins_${i}"><option value="">— Insumo —</option><option value="${NUEVA}">+ Nuevo insumo…</option><optgroup label="Insumos">${insumos.map(opc).join('')}</optgroup><optgroup label="Productos terminados (p. ej. para kits)">${productos.map(opc).join('')}</optgroup></select></label>
      <label class="campo"><span class="sr">Cantidad por unidad ${i + 1}</span><input type="text" name="rcant_${i}" inputmode="decimal" autocomplete="off" placeholder="Por unidad" value="${U.paraCampo(r?.cantidad)}"></label>
      <label class="campo linea-ancha"><span class="sr">Quién lo pone ${i + 1}</span><select name="rprov_${i}"><option value="1"${r?.al_proveedor === false ? '' : ' selected'}>Se le entrega al proveedor (y se usa al empacar)</option><option value="0"${r?.al_proveedor === false ? ' selected' : ''}>Solo cuando empacamos nosotros (el proveedor pone el suyo)</option></select></label>
      <div class="linea-ancha caja-insumo-nuevo" style="display:none"><div class="dos">
        <label class="campo">Nombre del insumo nuevo<input type="text" name="rnom_${i}" maxlength="80" autocomplete="off" placeholder="Ej.: Tapa dorada"></label>
        <label class="campo">Descripción o medida<input type="text" name="rdes_${i}" maxlength="40" autocomplete="off" placeholder="Ej.: 120 ml"></label>
      </div><label class="campo">Costo por unidad (opcional)<input type="text" inputmode="decimal" name="rcos_${i}" autocomplete="off" placeholder="Ej.: 350 o 783,5"></label>
      <p class="ayuda">El insumo se crea al guardar el producto, con stock 0 y el costo «por verificar».</p></div>
    </div>`;
  }
  function bloqueReceta(p) {
    const S = window.Store;
    const receta = S.recetaDe(p.id);
    st.lineasReceta = receta.length + 2;
    return `<h2 class="h2-sep">Insumos por unidad${p.id ? '' : ' (opcional)'}</h2>
      <p class="ayuda">Lo que pone PLITT por cada unidad (etiquetas, cajas, termoencogible; envases si empacamos nosotros). En cada insumo indica si se le entrega al proveedor (etiquetas, cajas) o si solo se usa cuando empacamos nosotros (p. ej. envases, porque Eco Granja pone los suyos). Ej.: 2 etiquetas = cantidad 2. Una caja para 6 unidades = 0,167.</p>
      ${[...receta, null, null].map((r, i) => lineaReceta(i, r)).join('')}<button type="button" class="btn-texto" data-accion="mas-receta">+ Otra línea</button>`;
  }
  // Devuelve la receta y los insumos que hay que crear antes de guardarla.
  function leerReceta(f, productoId) {
    const S = window.Store; const out = {}; const nuevos = []; const costos = []; const yaExistian = [];
    const limpio = (v) => String(v || '').trim().replace(/\s+/g, ' ');
    const clave = (x) => sinTildes(limpio(x.nombre) + '|' + limpio(x.presentacion));
    for (let i = 0; i < 60; i++) {
      let id = f.get('rins_' + i); const c = id ? window.App.U.numero(f.get('rcant_' + i), 'cantidad por unidad', 3) : null;
      if (id === NUEVA) {
        const nombre = limpio(f.get('rnom_' + i)); const presentacion = limpio(f.get('rdes_' + i));
        if (!nombre) throw new Error('Escribe el nombre del insumo nuevo.');
        if (!(c > 0)) throw new Error(`Escribe cuánto «${nombre}» lleva cada unidad.`);
        const costo = leerCosto(f.get('rcos_' + i));
        // Si ya existe uno con el mismo nombre y medida, se usa ese en vez de duplicarlo.
        let x = [...S.cache.productos.filter((p) => p.tipo === 'insumo'), ...nuevos].find((p) => clave(p) === clave({ nombre, presentacion }));
        if (!x) {
          x = { id: S.uuid(), sku: skuAuto('insumo', nombre) + (nuevos.length || ''), nombre, presentacion, tipo: 'insumo', linea: 'insumo', tasa_iva: 19, pvp: null, solo_tienda: false, dias_reposicion: null, colchon_dias: 10, pedido_minimo: null };
          nuevos.push(x);
          if (costo !== null) costos.push(filaCosto(x.id, costo, null));
        } else if (costo !== null) yaExistian.push(x.nombre);
        id = x.id;
      } else if (id && !(c > 0)) {
        const x = S.cache.productos.find((p) => p.id === id);
        throw new Error(`Escribe cuánto «${x?.nombre}» lleva cada unidad, o déjalo en «— Insumo —» para quitarlo.`);
      }
      if (id && c > 0) out[id] = { cantidad: (out[id]?.cantidad || 0) + c, al_proveedor: f.get('rprov_' + i) !== '0' };
    }
    return { receta: Object.entries(out).map(([insumo_id, v]) => ({ producto_id: productoId, insumo_id, ...v })), nuevos, costos, yaExistian };
  }

  // Tiempos para el aviso «Qué pedir» del tablero.
  function bloqueTiempos(p, insumo) {
    return `<h2 class="h2-sep">Para avisarte cuándo pedir</h2>
      <div class="dos"><label class="campo">Días que tarda en llegar<input type="text" inputmode="numeric" name="dias_reposicion" autocomplete="off" placeholder="Si no lo sabes, déjalo vacío" value="${p?.dias_reposicion ?? ''}"></label>
      <label class="campo">Días de colchón<input type="text" inputmode="numeric" name="colchon_dias" autocomplete="off" value="${p?.colchon_dias ?? 10}"></label></div>
      ${insumo ? '' : p?.mezcla ? `<p class="ayuda"><strong>Pedido mínimo: ${(p.mezcla_minimo_g / 1000).toLocaleString('es-CO')} kg de la mezcla</strong>, sumando todos los tamaños de ${window.App.U.esc(p.mezcla)}. Cada unidad cuenta ${p.contenido_g} g.</p>` : `<label class="campo">Pedido mínimo al proveedor, en unidades<input type="text" inputmode="numeric" name="pedido_minimo" autocomplete="off" placeholder="Si no lo sabes, déjalo vacío" value="${p?.pedido_minimo ?? ''}"></label>`}
      <p class="ayuda">${insumo ? 'Desde que lo mandas a hacer o lo compras hasta que lo tienes.' : 'Desde que pides la producción hasta que la recibes.'} El colchón es la reserva por si hay demoras o se vende más.</p>`;
  }
  function leerTiempos(f) {
    const { U } = window.App;
    const dias_reposicion = U.numero(f.get('dias_reposicion'), 'días que tarda'); const colchon_dias = U.numero(f.get('colchon_dias'), 'días de colchón') ?? 0;
    if (dias_reposicion > 365 || colchon_dias > 180) throw new Error('Revisa los días: máximo 365 de espera y 180 de colchón.');
    return { dias_reposicion, colchon_dias, pedido_minimo: U.numero(f.get('pedido_minimo'), 'pedido mínimo') || null };
  }

  function formEditar(id, c) {
    const { U } = window.App; const p = U.producto(id); const insumo = p.tipo === 'insumo';
    return `<form class="tarjeta-form" data-form="editar">
      <h2>Editar ${U.esc(p.sku)}</h2>
      <div class="dos">
        <label class="campo">Nombre<input type="text" name="nombre" value="${U.esc(p.nombre)}" required autocomplete="off"></label>
        <label class="campo">${insumo ? 'Descripción o medida' : 'Presentación'}<input type="text" name="presentacion" value="${U.esc(p.presentacion)}" autocomplete="off"></label>
      </div>
      <div class="dos">
        ${insumo ? '' : `<label class="campo">PVP<input type="text" inputmode="numeric" name="pvp" value="${p.pvp}" required></label>`}
        <label class="campo">Costo unitario<input type="text" inputmode="decimal" name="costo" value="${U.paraCampo(c?.costo_unitario)}"${c ? ' required' : ''}></label>
      </div>
      <label class="campo">Nota del costo<input type="text" name="nota" value="${U.esc(c?.nota || '')}" autocomplete="off"></label>
      <label class="check"><input type="checkbox" name="verificado"${c?.verificado ? ' checked' : ''}> Costo verificado</label>
      ${insumo ? '' : `<label class="check"><input type="checkbox" name="solo_tienda"${p.solo_tienda ? ' checked' : ''}> Solo se vende en la Tienda Restaurante</label>`}
      ${bloqueTiempos(p, insumo)}
      ${insumo ? '' : bloqueReceta(p)}
      ${st.historial?.length ? `<details class="historial"><summary>Historial de costos (${st.historial.length})</summary><ul>${st.historial.map((h) => `<li>${U.fecha(h.creado_en, false)} · costo ${pesosCosto(h.costo_unitario)}${h.pvp ? ' · PVP ' + U.pesos(h.pvp) : ''}${h.verificado ? ' · verificado' : ''}${h.nota ? ' · ' + U.esc(h.nota) : ''}</li>`).join('')}</ul></details>` : ''}
      <div class="acciones"><button type="button" class="btn btn-borde" data-accion="cerrar">Cancelar</button><button type="submit" class="btn btn-primario">Guardar</button></div>
    </form>`;
  }
})();
