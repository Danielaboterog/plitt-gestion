// Producción: órdenes a Eco Granja y otros proveedores, sus etapas, pagos y recepción (que suma inventario).
(function () {
  const V = (window.Vistas = window.Vistas || {});
  const ETAPAS = ['borrador', 'enviada', 'aceptada', 'insumos_entregados', 'en_produccion', 'recibida'];
  const NOMBRE = { borrador: 'Borrador', enviada: 'Enviada', aceptada: 'Aceptada', insumos_entregados: 'Insumos entregados', en_produccion: 'En producción', recibida: 'Recibida', cancelada: 'Cancelada' };
  const st = { lista: null, error: null, abierta: null, nueva: false, recibir: null, entregar: null, lineas: 3 };

  async function cargar() {
    const S = window.Store;
    try { st.lista = await S.consulta('ops', (sb) => sb.from('ordenes_produccion').select('*, op_items(*)').order('creado_en', { ascending: false })); st.error = null; }
    catch (e) { st.error = window.App.U.errorMsg(e); }
    window.App.render();
  }

  function pasos(o) {
    const i = ETAPAS.indexOf(o.estado);
    return `<div class="pasos" aria-label="Etapa ${i + 1} de ${ETAPAS.length}: ${NOMBRE[o.estado]}">${ETAPAS.map((_, k) => `<div class="${k <= i ? 'hecho' : ''}"></div>`).join('')}</div>`;
  }

  function resumen(o) {
    const { U } = window.App;
    return `<div class="op-resumen">
      <div class="op-cab"><span class="op-cod">${U.esc(o.codigo)} · ${U.esc(o.proveedor.split(' ')[0])}</span><span class="estado e-pendiente">${NOMBRE[o.estado]}</span></div>
      <div class="sub">${o.valor_antes_iva ? `Valor ${U.pesos(o.valor_antes_iva)} + IVA` : ''}${o.anticipo ? ` · Anticipo ${U.pesos(o.anticipo)} ${o.anticipo_pagado ? '(pagado)' : '(pendiente)'}` : ''}</div>
      ${o.estado !== 'cancelada' ? pasos(o) : ''}
      ${o.entrega_estimada ? `<div class="sub">Entrega estimada: ${U.fecha(o.entrega_estimada + 'T12:00', false)}</div>` : ''}
    </div>`;
  }

  function lineaProducto(i, item) {
    const { U } = window.App; const S = window.Store;
    return `<div class="linea-op">
      <label class="campo"><span class="sr">Producto ${i + 1}</span><select name="prod_${i}"><option value="">— Producto —</option>${S.cache.productos.filter((p) => p.tipo !== 'insumo').map((p) => `<option value="${p.id}"${item?.producto_id === p.id ? ' selected' : ''}>${U.esc(p.nombre)} ${U.esc(p.presentacion)}</option>`).join('')}</select></label>
      <label class="campo"><span class="sr">Cantidad ${i + 1}</span><input type="text" name="cant_${i}" inputmode="numeric" autocomplete="off" placeholder="Cantidad" value="${item?.cantidad ?? ''}"></label>
    </div>`;
  }

  function formNueva() {
    const { U } = window.App;
    const n = (st.lista || []).length + 1;
    return `<form class="tarjeta-form" data-form="nueva">
      <h2>Nueva orden de producción</h2>
      <div class="dos">
        <label class="campo">Código<input type="text" name="codigo" value="OP-${String(n).padStart(3, '0')}" required></label>
        <label class="campo">Proveedor<input type="text" name="proveedor" value="Ecogranja Primavera S.A.S. BIC" required></label>
      </div>
      <div class="dos">
        <label class="campo">Valor antes de IVA<input type="text" inputmode="numeric" name="valor"></label>
        <label class="campo">Anticipo (vacío = 50%)<input type="text" inputmode="numeric" name="anticipo"></label>
      </div>
      <div class="dos">
        <label class="campo">Fecha de la orden<input type="date" name="fecha" value="${new Date().toLocaleDateString('en-CA')}"></label>
        <label class="campo">Entrega estimada<input type="date" name="entrega"></label>
      </div>
      <h2 class="h2-sep">Productos</h2>
      ${Array.from({ length: st.lineas }, (_, i) => lineaProducto(i)).join('')}
      <button type="button" class="btn-texto" data-accion="mas-lineas">+ Otra línea</button>
      <label class="campo">Nota<input type="text" name="nota" autocomplete="off"></label>
      <div class="acciones"><button type="button" class="btn btn-borde" data-accion="cerrar">Cancelar</button><button type="submit" class="btn btn-primario">Crear orden</button></div>
    </form>`;
  }

  function formRecibir(o) {
    const { U } = window.App; const S = window.Store;
    const items = o.op_items?.length ? o.op_items : [];
    const filas = items.length ? items : Array.from({ length: st.lineas }, () => null);
    return `<form class="tarjeta-form" data-form="recibir">
      <h2>Recibir ${U.esc(o.codigo)}</h2>
      <p class="ayuda">Escribe lo que llegó de verdad. Cada línea suma inventario en la bodega elegida.</p>
      <label class="campo">Bodega<select name="bodega">${S.cache.bodegas.map((b) => `<option value="${b.id}">${U.esc(b.nombre)}</option>`).join('')}</select></label>
      ${filas.map((it, i) => lineaProducto(i, it)).join('')}
      ${items.length ? '' : '<button type="button" class="btn-texto" data-accion="mas-lineas">+ Otra línea</button>'}
      <div class="dos"><label class="campo">Lote<input type="text" name="lote" autocomplete="off"></label><label class="campo">Vence<input type="date" name="vence"></label></div>
      <label class="check"><input type="checkbox" name="minimos"> Usar estas cantidades como mínimo de etiquetas y demás insumos, para que siempre alcance para otra orden igual</label>
      <div class="acciones"><button type="button" class="btn btn-borde" data-accion="cerrar">Cancelar</button><button type="submit" class="btn btn-primario">Recibir y sumar al inventario</button></div>
    </form>`;
  }

  // Insumos que PLITT debe entregar al proveedor según la receta de cada producto de la orden.
  function listaInsumos(o) {
    const { U } = window.App; const S = window.Store;
    const req = S.insumosPara(o.op_items || [], true);
    const ids = Object.keys(req);
    return ids.length ? `<ul>${ids.map((id) => `<li><span>${req[id]} × ${U.esc(U.nombreProd(id))}</span><span class="sub">hay ${S.stockTotal(id)}</span></li>`).join('')}</ul>` : '';
  }

  function formEntregar(o) {
    const { U } = window.App; const S = window.Store;
    const req = S.insumosPara(o.op_items || [], true);
    const ids = Object.keys(req);
    const principal = S.cache.bodegas[0]?.id;
    return `<form class="tarjeta-form" data-form="entregar">
      <h2>Insumos entregados · ${U.esc(o.codigo)}</h2>
      <p class="ayuda">La app calculó lo que se necesita según los insumos de cada producto. Corrige con lo que de verdad le entregaron a ${U.esc(o.proveedor.split(' ')[0])}: eso se descuenta del inventario.</p>
      <label class="campo">Salen de<select name="bodega">${S.cache.bodegas.map((b) => `<option value="${b.id}"${b.id === principal ? ' selected' : ''}>${U.esc(b.nombre)}</option>`).join('')}</select></label>
      ${ids.length ? `<div class="lista">${ids.map((id) => `<label class="fila">
        <span class="fila-txt"><span class="nombre">${U.esc(U.nombreProd(id))}</span><span class="sub">Se necesitan ${req[id]} · hay ${S.stockTotal(id)} en total</span></span>
        <input type="text" class="input-min" name="ins_${id}" inputmode="numeric" autocomplete="off" value="${req[id]}" aria-label="Entregadas de ${U.esc(U.nombreProd(id))}"></label>`).join('')}</div>`
      : '<p class="aviso-suave">Los productos de esta orden no tienen insumos definidos, o la orden no tiene productos. Puedes definirlos en «Productos e insumos» › Editar, o continuar sin descontar nada.</p>'}
      <div class="acciones"><button type="button" class="btn btn-borde" data-accion="cerrar">Cancelar</button><button type="submit" class="btn btn-primario">Guardar entrega</button></div>
    </form>`;
  }

  function lineas(f) {
    const out = [];
    for (let i = 0; i < 40; i++) {
      const p = f.get('prod_' + i); const c = p ? window.App.U.numero(f.get('cant_' + i), 'cantidad') : null;
      if (p && c > 0) out.push({ producto_id: p, cantidad: c });
    }
    return out;
  }

  V.produccion = {
    titulo: 'Producción',
    resumen,
    cargar,
    html() {
      const { U } = window.App; const S = window.Store;
      const gestiona = U.puede('admin', 'operaciones');
      if (st.error) return U.sinDatos('No se pudo cargar: ' + U.esc(st.error));
      if (!st.lista) return U.cargando;
      const ab = st.lista.find((o) => o.id === st.abierta);
      return `
        ${gestiona && !st.nueva && !st.recibir && !st.entregar ? '<div class="barra"><span></span><button type="button" class="btn btn-secundario" data-accion="nueva">+ Nueva orden</button></div>' : ''}
        ${st.nueva ? formNueva() : ''}
        ${st.recibir ? formRecibir(st.lista.find((o) => o.id === st.recibir)) : ''}
        ${st.entregar ? formEntregar(st.lista.find((o) => o.id === st.entregar)) : ''}
        <div class="lista">${st.lista.map((o) => `
          <div class="venta-fila${st.abierta === o.id ? ' abierta' : ''}">
            <button type="button" class="venta-cab bloque-cab" data-abrir="${o.id}" aria-expanded="${st.abierta === o.id}">${resumen(o)}</button>
            ${st.abierta === o.id ? `<div class="venta-detalle">
              ${o.op_items?.length ? `<ul>${o.op_items.map((i) => `<li><span>${i.cantidad} × ${U.esc(U.nombreProd(i.producto_id))}</span><span>${i.costo_unitario ? U.pesos(i.costo_unitario) + ' c/u' : ''}</span></li>`).join('')}</ul>` : '<p class="sub">Sin productos cargados en la orden.</p>'}
              ${o.op_items?.length && S.insumosPara(o.op_items, true) && Object.keys(S.insumosPara(o.op_items, true)).length ? `<p class="sub"><strong>Insumos PLITT para esta orden:</strong></p>${listaInsumos(o)}` : ''}
              ${o.nota ? `<p class="sub">${U.esc(o.nota)}</p>` : ''}
              ${o.fecha_orden ? `<p class="sub">Orden del ${U.fecha(o.fecha_orden + 'T12:00', false)}${o.recibida_en ? ' · recibida el ' + U.fecha(o.recibida_en + 'T12:00', false) : ''}</p>` : ''}
              ${gestiona && !['recibida', 'cancelada'].includes(o.estado) ? `<div class="acciones-izq">
                ${o.estado === 'en_produccion' ? `<button type="button" class="btn btn-primario" data-recibir="${o.id}">Recibir</button>` : `<button type="button" class="btn btn-primario" data-avanzar="${o.id}">Pasar a «${NOMBRE[ETAPAS[ETAPAS.indexOf(o.estado) + 1]]}»</button>`}
                <button type="button" class="btn btn-borde" data-pago="anticipo" data-op="${o.id}">${o.anticipo_pagado ? 'Anticipo pagado ✓' : 'Marcar anticipo pagado'}</button>
                <button type="button" class="btn-texto" data-cancelar="${o.id}">Cancelar orden</button>
              </div>` : ''}
              ${gestiona && o.estado === 'recibida' && !o.saldo_pagado ? `<div class="acciones-izq"><button type="button" class="btn btn-borde" data-pago="saldo" data-op="${o.id}">Marcar saldo pagado</button></div>` : ''}
            </div>` : ''}
          </div>`).join('') || U.sinDatos('No hay órdenes de producción.')}</div>`;
    },
    async click(d) {
      const S = window.Store; const { toast } = window.App;
      const upd = async (id, cambios, msg) => {
        await S.enLinea((sb) => sb.from('ordenes_produccion').update(cambios).eq('id', id));
        if (S.demo) Object.assign(st.lista.find((o) => o.id === id), cambios);
        toast(msg); if (!S.demo) await cargar();
      };
      if (d.abrir) st.abierta = st.abierta === d.abrir ? null : d.abrir;
      else if (d.accion === 'nueva') { st.nueva = true; st.lineas = 3; }
      else if (d.accion === 'cerrar') { st.nueva = false; st.recibir = null; st.entregar = null; }
      else if (d.accion === 'mas-lineas') {
        // Se agregan sin redibujar, para no borrar lo que ya se escribió.
        document.querySelector('[data-accion="mas-lineas"]').insertAdjacentHTML('beforebegin', lineaProducto(st.lineas) + lineaProducto(st.lineas + 1));
        st.lineas += 2; return false;
      }
      else if (d.recibir) { st.recibir = d.recibir; st.lineas = 3; window.scrollTo(0, 0); }
      else if (d.avanzar) { const o = st.lista.find((x) => x.id === d.avanzar); const sig = ETAPAS[ETAPAS.indexOf(o.estado) + 1]; if (sig === 'insumos_entregados') { st.entregar = o.id; window.scrollTo(0, 0); return; } await upd(o.id, { estado: sig }, `${o.codigo}: ${NOMBRE[sig]}`); }
      else if (d.pago) { const o = st.lista.find((x) => x.id === d.op); const campo = d.pago === 'anticipo' ? 'anticipo_pagado' : 'saldo_pagado'; await upd(o.id, { [campo]: !o[campo] }, 'Pago actualizado'); }
      else if (d.cancelar) { if (!confirm('¿Cancelar esta orden?')) return false; await upd(d.cancelar, { estado: 'cancelada' }, 'Orden cancelada'); }
      else return false;
    },
    async submit(nombre, f) {
      const S = window.Store; const { toast } = window.App;
      const num = (k, campo) => window.App.U.numero(f.get(k), campo);
      if (nombre === 'nueva') {
        const valor = num('valor', 'valor antes de IVA');
        const fila = { codigo: f.get('codigo').trim(), proveedor: f.get('proveedor').trim(), estado: 'borrador', valor_antes_iva: valor, anticipo: num('anticipo', 'anticipo') ?? (valor ? Math.round(valor / 2) : null), fecha_orden: f.get('fecha') || null, entrega_estimada: f.get('entrega') || null, nota: f.get('nota') || null };
        const items = lineas(f);
        if (!items.length) throw new Error('Agrega al menos un producto con su cantidad.');
        const pocos = window.Reposicion.bajoMinimo(items);
        if (pocos.length && !confirm(`Por debajo del pedido mínimo del proveedor:\n\n${pocos.map((x) => `• ${x.p.nombre} ${x.p.presentacion}: pides ${x.pide}, el mínimo es ${x.p.pedido_minimo}`).join('\n')}\n\n¿Crear la orden de todas formas?`)) return false;
        const faltan = window.Reposicion.faltantes(items);
        if (faltan.length && !confirm(`Antes de pedir esta producción faltan insumos:\n\n${faltan.map((x) => `• ${x.p.nombre} ${x.p.presentacion}: necesitas ${x.necesita}, hay ${x.hay}${x.p.dias_reposicion ? ` (tarda ${x.p.dias_reposicion} días)` : ''}`).join('\n')}\n\n¿Crear la orden de todas formas?`)) return false;
        if (S.demo) { st.lista.unshift({ id: 'op' + Date.now(), ...fila, op_items: items }); }
        else await S.enLinea(async (sb) => {
          const r = await sb.from('ordenes_produccion').insert(fila).select('id').single();
          if (r.error || !items.length) return r;
          return sb.from('op_items').insert(items.map((i) => ({ ...i, op_id: r.data.id })));
        });
        st.nueva = false; toast(`Orden ${fila.codigo} creada`); if (!S.demo) await cargar();
      } else if (nombre === 'entregar') {
        const o = st.lista.find((x) => x.id === st.entregar); const { U } = window.App;
        const bodega = f.get('bodega');
        const usos = [];
        for (const [k, v] of f.entries()) if (k.startsWith('ins_')) { const q = U.numero(v, U.nombreProd(k.slice(4))) || 0; if (q > 0) usos.push({ insumo_id: k.slice(4), q }); }
        const faltan = usos.filter((u) => u.q > S.stockDe(u.insumo_id, bodega)).map((u) => U.nombreProd(u.insumo_id));
        if (faltan.length && !confirm(`Según la app no alcanza en ${U.bodega(bodega)}: ${faltan.join(', ')}. ¿Guardar de todas formas?`)) return false;
        await S.enLinea((sb) => sb.from('ordenes_produccion').update({ estado: 'insumos_entregados' }).eq('id', o.id));
        usos.forEach((u) => S.guardarMovimiento({ producto_id: u.insumo_id, bodega_id: bodega, tipo: 'salida', cantidad: -u.q, op_id: o.id, nota: `Entregado a ${o.proveedor.split(' ')[0]} · ${o.codigo}` }));
        S.sync();
        if (S.demo) Object.assign(o, { estado: 'insumos_entregados' });
        st.entregar = null; toast(`${o.codigo}: insumos entregados${usos.length ? ` · ${usos.reduce((t, u) => t + u.q, 0)} unidades descontadas` : ''}`);
        if (!S.demo) await cargar();
      } else if (nombre === 'recibir') {
        const o = st.lista.find((x) => x.id === st.recibir);
        const items = lineas(f);
        if (!items.length) throw new Error('Escribe al menos un producto con su cantidad.');
        const hoy = new Date().toLocaleDateString('en-CA');
        if (f.get('minimos') === 'on') {
          const filas = Object.entries(S.insumosPara(items, true)).map(([producto_id, minimo]) => ({ producto_id, bodega_id: f.get('bodega'), minimo }));
          if (filas.length) await S.enLinea((sb) => sb.from('minimos_bodega').upsert(filas, { onConflict: 'producto_id,bodega_id' }));
          if (S.demo) { const cc = S.cache; cc.minimos = [...(cc.minimos || []).filter((m) => !filas.some((x) => x.producto_id === m.producto_id && x.bodega_id === m.bodega_id)), ...filas]; S.cache = cc; }
        }
        await S.enLinea((sb) => sb.from('ordenes_produccion').update({ estado: 'recibida', recibida_en: hoy }).eq('id', o.id));
        items.forEach((i) => S.guardarMovimiento({ ...i, bodega_id: f.get('bodega'), tipo: 'produccion', op_id: o.id, lote: f.get('lote'), vence: f.get('vence'), nota: `Recepción ${o.codigo}` }));
        S.sync();
        if (S.demo) Object.assign(o, { estado: 'recibida', recibida_en: hoy });
        st.recibir = null; toast(`${o.codigo} recibida; ${items.reduce((t, i) => t + i.cantidad, 0)} unidades sumadas al inventario`);
        if (!S.demo) await cargar();
      }
    }
  };
})();
