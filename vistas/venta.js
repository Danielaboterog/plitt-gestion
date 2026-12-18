// Registrar venta (Tienda Restaurante o WhatsApp). Funciona sin conexión.
(function () {
  const V = (window.Vistas = window.Vistas || {});
  const nueva = (canal = 'restaurante') => ({ canal, forma_pago: 'efectivo', cuenta: null, cliente: '', cant: {}, buscar: '' });
  let v = nueva();
  // Desde dónde sale normalmente cada canal (se puede cambiar en la pantalla).
  const BODEGA_CANAL = { restaurante: 'Tienda Restaurante', whatsapp: '155A' };
  const bodegaDe = (canal) => window.Store.cache.bodegas.find((b) => b.nombre.includes(BODEGA_CANAL[canal]))?.id;
  // En la tienda casi todo se paga en efectivo: el precio se cierra al siguiente mil (19.900 → 20.000) para no
  // devolver monedas, con cualquier forma de pago. Un precio ya cerrado no cambia. Los demás canales cobran el PVP.
  const precioDe = (p) => (v.canal === 'restaurante' ? Math.ceil(p.pvp / 1000) * 1000 : p.pvp);

  V.venta = {
    titulo: 'Registrar venta',
    roles: ['admin', 'ventas'],
    cargar() { const { ui } = window.App; ui.bodega = bodegaDe(v.canal) || ui.bodega; window.App.render(); },
    html() {
      const { U, selectorBodega, ui } = window.App; const S = window.Store;
      const q = v.buscar.trim().toLowerCase();
      const vendibles = S.cache.productos.filter((p) => p.tipo !== 'insumo' && (v.canal === 'restaurante' || !p.solo_tienda));
      const prods = vendibles.filter((p) => !q || (p.nombre + ' ' + p.presentacion + ' ' + p.sku).toLowerCase().includes(q));
      const elegidos = vendibles.filter((p) => v.cant[p.id] > 0);
      const total = elegidos.reduce((t, p) => t + precioDe(p) * v.cant[p.id], 0);
      const unidades = elegidos.reduce((t, p) => t + v.cant[p.id], 0);
      return `
        <div class="venta">
          <section class="bloque"><h2>Canal</h2><div class="opciones">${U.opcion('canal', 'restaurante', v.canal, 'Tienda Restaurante')}${U.opcion('canal', 'whatsapp', v.canal, 'WhatsApp')}</div></section>
          <section class="bloque"><h2>Sale de</h2>${selectorBodega()}</section>
          <section class="bloque">
            <h2>Productos</h2>
            ${v.canal === 'restaurante' ? '<p class="ayuda">Precios de tienda: el PVP redondeado al siguiente mil.</p>' : ''}
            <label class="buscar"><span class="sr">Buscar producto</span><input type="search" placeholder="Buscar producto" value="${U.esc(v.buscar)}" data-foco="buscar-venta"></label>
            <div class="lista">${prods.map((p) => {
              const n = v.cant[p.id] || 0; const stock = S.stockDe(p.id, ui.bodega);
              return `<div class="fila${n ? ' con-cant' : ''}">
                <div class="fila-txt"><span class="nombre">${U.esc(p.nombre)} ${U.esc(p.presentacion)}</span><span class="sub">${U.pesos(precioDe(p))} · ${stock} disponibles${n > stock ? ' · <strong>no alcanza</strong>' : ''}</span></div>
                <button type="button" class="redondo borde" data-menos="${p.id}" aria-label="Quitar uno de ${U.esc(p.nombre)}"${n ? '' : ' disabled'}>−</button>
                <span class="cant" aria-label="Cantidad">${n}</span>
                <button type="button" class="redondo lleno" data-mas="${p.id}" aria-label="Agregar uno de ${U.esc(p.nombre)}">+</button>
              </div>`; }).join('') || U.sinDatos('No hay productos con ese nombre.')}</div>
          </section>
          <section class="bloque">
            <h2>Forma de pago</h2>
            <div class="opciones">${U.opcion('pago', 'efectivo', v.forma_pago, 'Efectivo')}${U.opcion('pago', 'transferencia', v.forma_pago, 'Transferencia')}</div>
            ${v.forma_pago === 'transferencia' ? `<h2 class="h2-sep">¿A qué cuenta?</h2><div class="opciones">${U.opcion('cuenta', 'plitt', v.cuenta, 'PLITT')}${U.opcion('cuenta', 'martin', v.cuenta, 'Martín')}</div><p class="nota-destacada">Queda en «Pagos por verificar» hasta revisar el comprobante.</p>` : ''}
            <label class="campo">Cliente (opcional)<input type="text" value="${U.esc(v.cliente)}" data-foco="cliente" autocomplete="off"></label>
          </section>
          <div class="pie-venta">
            <div><small>Total · ${unidades} unid.</small><strong>${U.pesos(total)}</strong></div>
            <button type="button" class="btn btn-primario" data-accion="guardar"${elegidos.length && (v.forma_pago !== 'transferencia' || v.cuenta) ? '' : ' disabled'}>Guardar venta</button>
          </div>
        </div>`;
    },
    input(el) {
      if (el.dataset.foco === 'buscar-venta') v.buscar = el.value;
      else if (el.dataset.foco === 'cliente') { v.cliente = el.value; return false; }
    },
    click(d) {
      const S = window.Store; const { U, ui, toast } = window.App;
      // WhatsApp normalmente cobra a la cuenta de Martín (se puede cambiar).
      if (d.canal) {
        v.canal = d.canal;
        ui.bodega = bodegaDe(d.canal) || ui.bodega;
        if (d.canal === 'whatsapp' && v.forma_pago === 'transferencia' && !v.cuenta) v.cuenta = 'martin';
      }
      else if (d.pago) { v.forma_pago = d.pago; if (d.pago !== 'transferencia') v.cuenta = null; else if (v.canal === 'whatsapp' && !v.cuenta) v.cuenta = 'martin'; }
      else if (d.cuenta) v.cuenta = d.cuenta;
      else if (d.mas) v.cant[d.mas] = (v.cant[d.mas] || 0) + 1;
      else if (d.menos) v.cant[d.menos] = Math.max(0, (v.cant[d.menos] || 0) - 1);
      else if (d.accion === 'guardar') {
        const items = S.cache.productos.filter((p) => p.tipo !== 'insumo' && (v.canal === 'restaurante' || !p.solo_tienda) && v.cant[p.id] > 0).map((p) => ({ producto_id: p.id, cantidad: v.cant[p.id], precio_unitario: precioDe(p) }));
        const total = items.reduce((s, i) => s + i.cantidad * i.precio_unitario, 0);
        S.guardarVenta({ canal: v.canal, forma_pago: v.forma_pago, cuenta_destino: v.cuenta, bodega_id: ui.bodega, cliente: v.cliente.trim(), items });
        toast(`Venta de ${U.pesos(total)} guardada${S.online && !S.demo ? '' : ' en el dispositivo'}`);
        v = nueva(v.canal);
      } else return false;
    }
  };
})();
