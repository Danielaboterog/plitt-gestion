// Inventario por bodega: stock, entradas, ajustes por conteo, traslados e historial. Funciona sin conexión.
(function () {
  const V = (window.Vistas = window.Vistas || {});
  const st = { buscar: '', form: null, pestana: 'stock', movs: null, error: null, editarMin: false, clase: 'producto' };
  const deClase = (p) => (p.tipo || 'producto') === st.clase;
  const TIPO = { entrada: 'Entrada', venta: 'Venta', traslado_salida: 'Traslado (sale)', traslado_entrada: 'Traslado (entra)', ajuste: 'Ajuste', produccion: 'Producción recibida', devolucion: 'Devolución', salida: 'Salida' };

  function estado(n, min) {
    if (n <= 0) return ['Agotado', 'e-critico'];
    if (min && n < min / 2) return ['Crítico', 'e-critico'];
    if (min && n < min) return ['Bajo', 'e-bajo'];
    return ['OK', 'e-ok'];
  }

  async function cargarMovs() {
    const S = window.Store;
    try {
      st.movs = await S.consulta('movimientos', (sb) => sb.from('movimientos').select('id, producto_id, bodega_id, tipo, cantidad, lote, vence, nota, hecho_en').order('hecho_en', { ascending: false }).limit(150));
      if (S.demo) st.movs = [];
      st.error = null;
    } catch (e) { st.error = window.App.U.errorMsg(e); }
    window.App.render();
  }

  // Insumos que se descuentan al empacar N unidades de un producto (cantidades editables).
  function htmlEmpaque(productoId, n) {
    const { U, ui } = window.App; const S = window.Store;
    const receta = S.recetaDe(productoId);
    if (!receta.length) return '<p class="aviso-suave">Este producto no tiene insumos definidos, así que solo se suma el producto. Defínelos en «Productos e insumos» › Editar.</p>';
    const req = S.insumosPara([{ producto_id: productoId, cantidad: n }]);
    return `<h2 class="h2-sep">Insumos que se descuentan</h2>
      <div class="lista">${receta.map((r) => { const hay = S.stockDe(r.insumo_id, ui.bodega); const q = n ? req[r.insumo_id] : ''; return `<label class="fila">
        <span class="fila-txt"><span class="nombre">${U.esc(U.nombreProd(r.insumo_id))}</span><span class="sub">${r.cantidad.toLocaleString('es-CO')} por unidad · hay ${hay}${n && q > hay ? ' · <strong>no alcanza</strong>' : ''}</span></span>
        <input type="text" class="input-min" name="ins_${r.insumo_id}" inputmode="numeric" autocomplete="off" value="${q}" aria-label="Cantidad de ${U.esc(U.nombreProd(r.insumo_id))}"></label>`; }).join('')}</div>`;
  }
  function refrescarEmpaque() {
    const box = document.getElementById('insumos-empaque'); if (!box) return;
    let n = 0;
    try { n = window.App.U.numero(document.querySelector('form[data-form=mov] [name=cantidad]')?.value, 'cantidad') || 0; } catch { /* a medio escribir: se valida al guardar */ }
    box.innerHTML = htmlEmpaque(st.form.producto_id, n);
  }

  function form() {
    const { U, ui } = window.App; const S = window.Store; const f = st.form;
    const otras = S.cache.bodegas.filter((b) => b.id !== ui.bodega);
    return `<form class="tarjeta-form" data-form="mov">
      <h2>Registrar en ${U.esc(U.bodega(ui.bodega))}</h2>
      <div class="opciones">${U.opcion('tipo', 'entrada', f.tipo, 'Entrada')}${U.opcion('tipo', 'empaque', f.tipo, 'Empaque propio')}${U.opcion('tipo', 'salida', f.tipo, 'Salida')}${U.opcion('tipo', 'ajuste', f.tipo, 'Conteo')}${U.opcion('tipo', 'traslado', f.tipo, 'Traslado')}</div>
      <p class="ayuda">${{ empaque: 'Productos que empacamos nosotros: suma el producto y descuenta los insumos de su receta en este mismo lugar. Revisa las cantidades antes de guardar.', entrada: 'Lo que llega a este lugar (compra, proveedor, devolución de cliente). Lo que llega de Eco Granja se recibe desde Producción.', ajuste: 'Escribe cuántas unidades contaste. La app calcula la diferencia con lo que dice el sistema.', traslado: 'Mueve unidades de este lugar a otro.', salida: 'Unidades que se van y no vuelven: insumos usados o entregados a un proveedor (p. ej. Eco Granja), producto dañado, muestras.' }[f.tipo]}</p>
      <label class="campo">Producto o insumo<select name="producto_id" required>${[['producto', 'Productos'], ['insumo', 'Insumos']].filter(([t]) => f.tipo !== 'empaque' || t === 'producto').map(([t, et]) => { const ps = S.cache.productos.filter((p) => (p.tipo || 'producto') === t); return ps.length ? `<optgroup label="${et}">${ps.map((p) => `<option value="${p.id}"${p.id === f.producto_id ? ' selected' : ''}>${U.esc(p.nombre)} ${U.esc(p.presentacion)} · hay ${S.stockDe(p.id, ui.bodega)}</option>`).join('')}</optgroup>` : ''; }).join('')}</select></label>
      <div class="dos">
        <label class="campo">${f.tipo === 'ajuste' ? 'Unidades contadas' : 'Cantidad'}<input type="text" name="cantidad" inputmode="numeric" autocomplete="off" required></label>
        ${f.tipo === 'traslado' ? `<label class="campo">Hacia<select name="destino">${otras.map((b) => `<option value="${b.id}">${U.esc(b.nombre)}</option>`).join('')}</select></label>` : `<label class="campo">Lote<input type="text" name="lote" autocomplete="off"></label>`}
      </div>
      ${f.tipo === 'empaque' ? `<div id="insumos-empaque">${htmlEmpaque(f.producto_id, 0)}</div>` : ''}
      ${f.tipo === 'entrada' || f.tipo === 'empaque' ? `<div class="dos"><label class="campo">Vence<input type="date" name="vence"></label><label class="campo">Nota<input type="text" name="nota" autocomplete="off"></label></div>` : `<label class="campo">Nota<input type="text" name="nota" autocomplete="off"></label>`}
      <div class="acciones"><button type="button" class="btn btn-borde" data-accion="cancelar">Cancelar</button><button type="submit" class="btn btn-primario">Guardar</button></div>
    </form>`;
  }

  V.inventario = {
    titulo: 'Inventario',
    estado,
    cargar() { if (st.pestana === 'movs') cargarMovs(); },
    html() {
      const { U, ui, selectorBodega } = window.App; const S = window.Store;
      const q = st.buscar.trim().toLowerCase();
      const prods = S.cache.productos.filter((p) => deClase(p) && (!q || (p.nombre + ' ' + p.presentacion + ' ' + p.sku).toLowerCase().includes(q)));
      const pend = S.outbox.length;
      const guardado = S.cache.guardado ? U.fecha(S.cache.guardado) : null;
      const cabeza = `
        ${!S.online && pend ? `<div class="aviso-offline"><strong>${pend} ${pend === 1 ? 'registro guardado' : 'registros guardados'} en este dispositivo</strong><span>Se suben solos cuando vuelva la señal. Puedes seguir trabajando.</span></div>` : ''}
        <div class="barra">
          ${selectorBodega()}
          <div class="acciones-izq sin-margen">${U.puede('admin', 'operaciones') && !st.form ? '<button type="button" class="btn btn-secundario" data-accion="nuevo">+ Entrada, conteo o traslado</button>' : ''}
          ${U.puede('admin', 'operaciones') && !st.form && st.pestana === 'stock' && !st.editarMin ? '<button type="button" class="btn btn-borde" data-accion="minimos">Editar mínimos</button>' : ''}</div>
        </div>
        ${st.form ? form() : ''}
        <div class="pildoras pestanas">${U.pildora('pestana', 'stock', st.pestana, 'Stock')}${U.pildora('pestana', 'movs', st.pestana, 'Movimientos')}<span class="separador" aria-hidden="true"></span>${U.pildora('clase', 'producto', st.clase, 'Productos')}${U.pildora('clase', 'insumo', st.clase, 'Insumos')}</div>`;

      if (st.pestana === 'movs') {
        if (st.error) return cabeza + U.sinDatos('No se pudo cargar: ' + U.esc(st.error));
        if (!st.movs) return cabeza + U.cargando;
        const locales = S.outbox.filter((o) => o.tipo === 'movimiento').map((o) => ({ ...o.mov, local: true }));
        const movs = [...locales, ...st.movs].filter((m) => m.bodega_id === ui.bodega);
        return cabeza + `<div class="lista">${movs.map((m) => `<div class="fila">
          <div class="fila-txt"><span class="nombre">${U.esc(U.nombreProd(m.producto_id))}</span><span class="sub">${TIPO[m.tipo] || m.tipo} · ${U.fecha(m.hecho_en)}${m.lote ? ' · lote ' + U.esc(m.lote) : ''}${m.nota ? ' · ' + U.esc(m.nota) : ''}${m.local ? ' · sin subir' : ''}</span></div>
          <span class="numero ${m.cantidad < 0 ? 'neg' : ''}">${m.cantidad > 0 ? '+' : ''}${m.cantidad}</span></div>`).join('') || U.sinDatos('No hay movimientos en esta bodega.')}</div>`;
      }

      if (st.editarMin) {
        return cabeza + `<form data-form="minimos" class="tarjeta-form">
          <h2>Mínimos en ${U.esc(U.bodega(ui.bodega))}</h2>
          <p class="ayuda">Cuando el stock de este lugar baje del mínimo, aparece en «Stock bajo». Deja 0 si no quieres alerta.</p>
          <div class="lista">${S.cache.productos.filter(deClase).map((p) => `<label class="fila"><span class="fila-txt"><span class="nombre">${U.esc(p.nombre)} ${U.esc(p.presentacion)}</span><span class="sub">Hay ${S.stockDe(p.id, ui.bodega)}</span></span><input type="text" class="input-min" name="min_${p.id}" inputmode="numeric" autocomplete="off" value="${S.minimoDe(p.id, ui.bodega)}" aria-label="Mínimo de ${U.esc(p.nombre)} ${U.esc(p.presentacion)}"></label>`).join('')}</div>
          <div class="acciones"><button type="button" class="btn btn-borde" data-accion="cerrar-min">Cancelar</button><button type="submit" class="btn btn-primario">Guardar mínimos</button></div>
        </form>`;
      }

      return cabeza + `
        <label class="buscar"><span class="sr">Buscar producto</span><input type="search" placeholder="Buscar producto" value="${U.esc(st.buscar)}" data-foco="buscar-inv"></label>
        <div class="lista">${prods.map((p) => {
          const n = S.stockDe(p.id, ui.bodega); const pe = S.pendienteDe(p.id, ui.bodega); const min = S.minimoDe(p.id, ui.bodega); const [txt, cls] = estado(n, min);
          return `<div class="fila">
            <div class="fila-txt"><span class="nombre">${U.esc(p.nombre)} ${U.esc(p.presentacion)}</span><span class="sub">${pe ? `${pe > 0 ? '+' : ''}${pe} sin subir` : U.esc(p.sku)}${min ? ` · mínimo ${min}` : ''}</span></div>
            <span class="numero">${n}</span><span class="estado ${cls}">${txt}</span></div>`; }).join('') || U.sinDatos('No hay productos con ese nombre.')}</div>
        ${guardado ? `<p class="pie-nota">Datos de la nube al ${U.esc(guardado)}</p>` : ''}`;
    },
    input(el) {
      if (el.dataset.foco === 'buscar-inv') { st.buscar = el.value; return; }
      if (el.name === 'cantidad' && st.form?.tipo === 'empaque') refrescarEmpaque();
      return false;
    },
    change(el) { if (el.name === 'producto_id' && st.form) { st.form.producto_id = el.value; if (st.form.tipo === 'empaque') refrescarEmpaque(); } return false; },
    click(d) {
      if (d.clase) st.clase = d.clase;
      else if (d.pestana) { st.pestana = d.pestana; if (d.pestana === 'movs') cargarMovs(); }
      else if (d.accion === 'nuevo') st.form = { tipo: 'entrada', producto_id: window.Store.cache.productos.find(deClase)?.id };
      else if (d.accion === 'cancelar') st.form = null;
      else if (d.accion === 'minimos') { if (!window.Store.online && !window.Store.demo) throw new Error('Necesitas conexión para cambiar los mínimos.'); st.editarMin = true; }
      else if (d.accion === 'cerrar-min') st.editarMin = false;
      else if (d.tipo) {
        st.form.tipo = d.tipo;
        const ps = window.Store.cache.productos;
        if (d.tipo === 'empaque' && ps.find((p) => p.id === st.form.producto_id)?.tipo === 'insumo') st.form.producto_id = ps.find((p) => p.tipo !== 'insumo')?.id;
      }
      else return false;
    },
    async submit(nombre, f) {
      const S = window.Store; const { ui, toast, U } = window.App;
      if (nombre === 'minimos') {
        const filas = S.cache.productos.filter(deClase).map((p) => ({ producto_id: p.id, bodega_id: ui.bodega, minimo: U.numero(f.get('min_' + p.id), `mínimo de ${p.nombre}`) || 0 }));
        await S.enLinea((sb) => sb.from('minimos_bodega').upsert(filas, { onConflict: 'producto_id,bodega_id' }));
        if (S.demo) { const cc = S.cache; cc.minimos = [...(cc.minimos || []).filter((m) => m.bodega_id !== ui.bodega), ...filas]; S.cache = cc; }
        st.editarMin = false; toast('Mínimos guardados');
        return;
      }
      const producto_id = f.get('producto_id'); const n = U.numero(f.get('cantidad'), 'cantidad');
      if (n === null || (st.form.tipo !== 'ajuste' && n < 1)) throw new Error('Escribe una cantidad válida.');
      const base = { producto_id, lote: f.get('lote'), vence: f.get('vence'), nota: f.get('nota') };
      if (st.form.tipo === 'entrada') {
        S.guardarMovimiento({ ...base, bodega_id: ui.bodega, tipo: 'entrada', cantidad: n });
        toast(`Entrada de ${n} guardada`);
      } else if (st.form.tipo === 'empaque') {
        const usos = [];
        for (const [k, v] of f.entries()) if (k.startsWith('ins_')) { const q = U.numero(v, U.nombreProd(k.slice(4))) || 0; if (q > 0) usos.push({ insumo_id: k.slice(4), q }); }
        const faltan = usos.filter((u) => u.q > S.stockDe(u.insumo_id, ui.bodega)).map((u) => U.nombreProd(u.insumo_id));
        if (faltan.length && !confirm(`Según la app no alcanza: ${faltan.join(', ')}. ¿Guardar de todas formas? (Quizá falta registrar una entrada de insumos.)`)) return false;
        const nombre = U.nombreProd(producto_id);
        S.guardarMovimiento({ ...base, bodega_id: ui.bodega, tipo: 'entrada', cantidad: n, nota: base.nota || 'Empaque propio' });
        usos.forEach((u) => S.guardarMovimiento({ producto_id: u.insumo_id, bodega_id: ui.bodega, tipo: 'salida', cantidad: -u.q, nota: `Empaque de ${n} × ${nombre}` }));
        toast(`Empaque de ${n} guardado${usos.length ? ` · ${usos.length} insumos descontados` : ''}`);
      } else if (st.form.tipo === 'salida') {
        if (n > S.stockDe(producto_id, ui.bodega) && !confirm('Vas a sacar más de lo que hay en este lugar. ¿Continuar?')) return false;
        S.guardarMovimiento({ ...base, bodega_id: ui.bodega, tipo: 'salida', cantidad: -n });
        toast(`Salida de ${n} guardada`);
      } else if (st.form.tipo === 'ajuste') {
        const dif = n - S.stockDe(producto_id, ui.bodega);
        if (dif === 0) { toast('El conteo coincide con el sistema; no hay nada que ajustar.'); st.form = null; return; }
        S.guardarMovimiento({ ...base, bodega_id: ui.bodega, tipo: 'ajuste', cantidad: dif, nota: base.nota || `Conteo: ${n}` });
        toast(`Ajuste de ${dif > 0 ? '+' : ''}${dif} guardado`);
      } else {
        const destino = f.get('destino');
        if (!destino) throw new Error('No hay otra bodega a donde trasladar.');
        if (n > S.stockDe(producto_id, ui.bodega) && !confirm('Vas a trasladar más de lo que hay en esta bodega. ¿Continuar?')) return false;
        const nota = base.nota || `${U.bodega(ui.bodega)} → ${U.bodega(destino)}`;
        S.guardarMovimiento({ producto_id, bodega_id: ui.bodega, tipo: 'traslado_salida', cantidad: -n, nota });
        S.guardarMovimiento({ producto_id, bodega_id: destino, tipo: 'traslado_entrada', cantidad: n, nota });
        toast(`Traslado de ${n} guardado`);
      }
      st.form = null;
      S.sync();
    }
  };
})();
