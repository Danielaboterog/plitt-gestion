// Registrar venta: tienda, WhatsApp, distribuidores (en firme o de su consignación) y venta directa. Funciona sin conexión.
(function () {
  const V = (window.Vistas = window.Vistas || {});
  const nueva = (canal = 'restaurante') => ({ canal, forma_pago: 'efectivo', cuenta: null, cliente: '', cant: {}, buscar: '',
    // Solo distribuidor y venta directa: precio editable y pago por abonos.
    distribuidor: '', trato: 'firme', precio: {}, pagoHoy: null, monto: '', pagarAntes: '' });
  let v = nueva();
  const CANALES = ['restaurante', 'whatsapp', 'distribuidor', 'directa'];
  // Desde dónde sale normalmente cada canal (se puede cambiar en la pantalla).
  const BODEGA_CANAL = { restaurante: 'Tienda Restaurante', whatsapp: '155A', distribuidor: '155A', directa: '155A' };
  const bodegaDe = (canal) => window.Store.cache.bodegas.find((b) => b.nombre.includes(BODEGA_CANAL[canal]))?.id;
  const conAbonos = () => v.canal === 'distribuidor' || v.canal === 'directa';
  const deConsigna = () => v.canal === 'distribuidor' && v.trato === 'consignacion';
  const lugar = () => (deConsigna() ? window.Store.consignaDe(v.distribuidor) : window.App.ui.bodega);
  const normal = (p) => window.App.U.precioCanal(p, v.canal, Number(window.App.U.distribuidor(v.distribuidor)?.descuento_pct ?? 20));
  const leer = (t, campo) => { try { return window.App.U.numero(t, campo); } catch { return NaN; } };
  // Precio de cada producto; NaN mientras lo escrito no se entienda.
  const precioDe = (p) => (conAbonos() && v.precio[p.id] !== undefined ? leer(v.precio[p.id], 'precio') ?? NaN : normal(p));
  const vendibles = () => {
    const S = window.Store; const { U } = window.App;
    if (v.canal === 'distribuidor' && !v.distribuidor) return [];
    return S.cache.productos.filter((p) => U.seVendeEn(p, v.canal) && (!deConsigna() || S.stockDe(p.id, lugar()) > 0 || v.cant[p.id] > 0));
  };

  function bloquePago(total) {
    const { U } = window.App;
    const forma = `<div class="opciones">${U.opcion('pago', 'efectivo', v.forma_pago, 'Efectivo')}${U.opcion('pago', 'transferencia', v.forma_pago, 'Transferencia')}</div>
      ${v.forma_pago === 'transferencia' ? `<h2 class="h2-sep">¿A qué cuenta?</h2><div class="opciones">${U.opcion('cuenta', 'plitt', v.cuenta, 'PLITT')}${U.opcion('cuenta', 'martin', v.cuenta, 'Martín')}</div><p class="nota-destacada">Queda en «Pagos por verificar» hasta revisar el comprobante.</p>` : ''}`;
    if (!conAbonos()) return `<h2>Forma de pago</h2>${forma}`;
    const abono = v.pagoHoy === 'parte' ? leer(v.monto, 'abono') : v.pagoHoy === 'todo' ? total : 0;
    return `<h2>¿Cuánto pagó hoy?</h2>
      <div class="opciones tres">${U.opcion('hoy', 'todo', v.pagoHoy, 'Todo')}${U.opcion('hoy', 'parte', v.pagoHoy, 'Una parte')}${U.opcion('hoy', 'nada', v.pagoHoy, 'Nada')}</div>
      ${v.pagoHoy === 'parte' ? `<label class="campo">Anticipo o abono<input type="text" inputmode="numeric" autocomplete="off" placeholder="Ej.: 100.000" value="${U.esc(v.monto)}" data-foco="monto"></label>` : ''}
      ${v.pagoHoy === 'todo' || v.pagoHoy === 'parte' ? `<h2 class="h2-sep">¿Cómo pagó?</h2>${forma}` : ''}
      ${v.pagoHoy === 'parte' || v.pagoHoy === 'nada' ? `<label class="campo">Fecha límite para pagar el saldo (opcional)<input type="date" value="${U.esc(v.pagarAntes)}" data-foco="limite"></label>
        <p class="nota-destacada">Saldo pendiente: <strong>${total - abono >= 0 ? U.pesos(total - abono) : '—'}</strong></p>` : ''}`;
  }

  // Qué falta para poder guardar (texto) o null si está completa.
  function falta(elegidos, total) {
    if (v.canal === 'distribuidor' && !v.distribuidor) return 'Elige el distribuidor';
    if (!elegidos.length) return 'Agrega productos';
    if (Number.isNaN(total)) return 'Revisa los precios';
    if (conAbonos()) {
      if (!v.pagoHoy) return 'Indica cuánto pagó';
      if (v.pagoHoy === 'parte') { const m = leer(v.monto, 'abono'); if (!(m > 0)) return 'Escribe el abono'; if (m >= total) return 'El abono debe ser menor que el total'; }
      if (v.canal === 'directa' && v.pagoHoy !== 'todo' && !v.cliente.trim()) return 'Escribe quién queda debiendo';
      if (v.pagoHoy === 'nada') return null;
    }
    return v.forma_pago === 'transferencia' && !v.cuenta ? 'Elige la cuenta' : null;
  }

  V.venta = {
    titulo: 'Registrar venta',
    roles: ['admin', 'ventas'],
    cargar() { const { ui } = window.App; ui.bodega = bodegaDe(v.canal) || ui.bodega; window.App.render(); },
    // Para abrir la venta de un distribuidor desde su ficha.
    preparar(distribuidor, trato) { v = { ...nueva('distribuidor'), distribuidor, trato }; },
    html() {
      const { U, selectorBodega } = window.App; const S = window.Store;
      const q = v.buscar.trim().toLowerCase();
      const todos = vendibles();
      const prods = todos.filter((p) => !q || (p.nombre + ' ' + p.presentacion + ' ' + p.sku).toLowerCase().includes(q));
      const elegidos = todos.filter((p) => v.cant[p.id] > 0);
      const total = elegidos.reduce((t, p) => t + precioDe(p) * v.cant[p.id], 0);
      const unidades = elegidos.reduce((t, p) => t + v.cant[p.id], 0);
      const pendiente = falta(elegidos, total);
      const activos = (S.cache.distribuidores || []).filter((d) => d.activo);
      const dist = U.distribuidor(v.distribuidor);
      const ayuda = v.canal === 'restaurante' ? 'Precios de tienda: el PVP redondeado al siguiente mil.'
        : v.canal === 'distribuidor' && dist ? `Precio de distribuidor: PVP menos ${U.paraCampo(Number(dist.descuento_pct))} %, redondeado al siguiente mil. Puedes cambiarlo en cada producto.`
          : v.canal === 'directa' ? 'Se propone el PVP. Puedes cambiar el precio de cada producto.' : '';
      return `
        <div class="venta">
          <section class="bloque"><h2>Canal</h2><div class="opciones">${CANALES.map((c) => U.opcion('canal', c, v.canal, U.CANAL[c])).join('')}</div></section>
          ${v.canal === 'distribuidor' ? `<section class="bloque"><h2>Distribuidor</h2>
            ${activos.length ? `<label class="campo sin-margen"><span class="sr">Distribuidor</span><select data-campo="distribuidor"><option value="">— Elige el distribuidor —</option>${activos.map((d) => `<option value="${d.id}"${d.id === v.distribuidor ? ' selected' : ''}>${U.esc(d.nombre)}</option>`).join('')}</select></label>` : ''}
            <a href="#distribuidores">${activos.length ? '+ Nuevo distribuidor' : 'Crea el primer distribuidor'}</a>
            ${dist ? `<h2 class="h2-sep">¿Qué le vendes?</h2><div class="opciones">${U.opcion('trato', 'firme', v.trato, 'Pedido en firme')}${U.opcion('trato', 'consignacion', v.trato, 'De su consignación')}</div>
              ${deConsigna() ? '<p class="ayuda">Registra lo que ya vendió de lo que le dejaron. Sale de su consignación, no de las bodegas.</p>' : ''}` : ''}
          </section>` : ''}
          ${deConsigna() ? '' : `<section class="bloque"><h2>¿De qué bodega sale?</h2>${selectorBodega()}</section>`}
          <section class="bloque">
            <h2>Productos</h2>
            ${ayuda ? `<p class="ayuda" style="margin:0 0 10px">${ayuda}</p>` : ''}
            <label class="buscar"><span class="sr">Buscar producto</span><input type="search" placeholder="Buscar producto" value="${U.esc(v.buscar)}" data-foco="buscar-venta"></label>
            <div class="lista">${prods.map((p) => {
              const n = v.cant[p.id] || 0; const stock = S.stockDe(p.id, lugar());
              return `<div class="fila fila-venta${n ? ' con-cant' : ''}">
                <div class="fila-txt"><span class="nombre">${U.esc(p.nombre)} ${U.esc(p.presentacion)}</span><span class="sub">${U.pesos(normal(p))} · ${stock} ${deConsigna() ? 'en consignación' : 'disponibles'}${n > stock ? ' · <strong>no alcanza</strong>' : ''}</span></div>
                ${n && conAbonos() ? `<label class="precio-linea"><span>Precio c/u</span><input type="text" inputmode="numeric" autocomplete="off" class="input-min" value="${U.esc(v.precio[p.id] ?? normal(p).toLocaleString('es-CO'))}" data-foco="precio-${p.id}" data-precio="${p.id}"></label>` : ''}
                <button type="button" class="redondo borde" data-menos="${p.id}" aria-label="Quitar uno de ${U.esc(p.nombre)}"${n ? '' : ' disabled'}>−</button>
                <span class="cant" aria-label="Cantidad">${n}</span>
                <button type="button" class="redondo lleno" data-mas="${p.id}" aria-label="Agregar uno de ${U.esc(p.nombre)}">+</button>
              </div>`; }).join('') || U.sinDatos(v.canal === 'distribuidor' && !v.distribuidor ? 'Elige primero el distribuidor.' : deConsigna() && !q ? 'Este distribuidor no tiene productos en consignación. Se entregan desde «Distribuidores».' : 'No hay productos con ese nombre.')}</div>
          </section>
          <section class="bloque">
            ${bloquePago(total)}
            ${v.canal === 'distribuidor' ? '' : `<label class="campo">Cliente${v.canal === 'directa' && v.pagoHoy && v.pagoHoy !== 'todo' ? '' : ' (opcional)'}<input type="text" value="${U.esc(v.cliente)}" data-foco="cliente" autocomplete="off"></label>`}
          </section>
          <div class="pie-venta">
            <div><small>${pendiente && unidades ? pendiente : `Total · ${unidades} unid.`}</small><strong>${Number.isNaN(total) ? '—' : U.pesos(total)}</strong></div>
            <button type="button" class="btn btn-primario" data-accion="guardar"${pendiente ? ' disabled' : ''}>Guardar venta</button>
          </div>
        </div>`;
    },
    input(el) {
      if (el.dataset.foco === 'buscar-venta') v.buscar = el.value;
      else if (el.dataset.foco === 'cliente') { const antes = !!v.cliente.trim(); v.cliente = el.value; if (!conAbonos() || antes === !!v.cliente.trim()) return false; }
      else if (el.dataset.precio) v.precio[el.dataset.precio] = el.value;
      else if (el.dataset.foco === 'monto') v.monto = el.value;
      else return false;
    },
    change(el) {
      if (el.dataset.campo === 'distribuidor') { v.distribuidor = el.value; v.precio = {}; v.cant = {}; return; }
      if (el.dataset.foco === 'limite') v.pagarAntes = el.value;
      return false;
    },
    click(d) {
      const S = window.Store; const { U, ui, toast } = window.App;
      if (d.canal) {
        const eran = conAbonos();
        v.canal = d.canal; v.precio = {}; v.trato = 'firme';
        ui.bodega = bodegaDe(d.canal) || ui.bodega;
        if (eran !== conAbonos()) { v.pagoHoy = null; v.monto = ''; v.pagarAntes = ''; }
        // WhatsApp normalmente cobra a la cuenta de Martín (se puede cambiar).
        if (d.canal === 'whatsapp' && v.forma_pago === 'transferencia' && !v.cuenta) v.cuenta = 'martin';
      }
      else if (d.trato) { v.trato = d.trato; v.cant = {}; v.precio = {}; }
      else if (d.hoy) v.pagoHoy = d.hoy;
      else if (d.pago) { v.forma_pago = d.pago; if (d.pago !== 'transferencia') v.cuenta = null; else if (v.canal === 'whatsapp' && !v.cuenta) v.cuenta = 'martin'; }
      else if (d.cuenta) v.cuenta = d.cuenta;
      else if (d.mas) v.cant[d.mas] = (v.cant[d.mas] || 0) + 1;
      else if (d.menos) v.cant[d.menos] = Math.max(0, (v.cant[d.menos] || 0) - 1);
      else if (d.accion === 'guardar') {
        const elegidos = vendibles().filter((p) => v.cant[p.id] > 0);
        const items = elegidos.map((p) => ({ producto_id: p.id, cantidad: v.cant[p.id], precio_unitario: precioDe(p) }));
        const total = items.reduce((s, i) => s + i.cantidad * i.precio_unitario, 0);
        const error = falta(elegidos, total);
        if (error) throw new Error(error + '.');
        const abonos = conAbonos();
        // En consignación no se puede vender más de lo que se le dejó: faltaría registrar una entrega.
        if (deConsigna()) { const x = elegidos.find((p) => v.cant[p.id] > S.stockDe(p.id, lugar())); if (x) throw new Error(`${U.nombreProd(x.id)}: solo tiene ${S.stockDe(x.id, lugar())} en consignación.`); }
        const monto = v.pagoHoy === 'todo' ? total : v.pagoHoy === 'parte' ? U.numero(v.monto, 'abono') : 0;
        S.guardarVenta({
          canal: v.canal, forma_pago: abonos ? 'abonos' : v.forma_pago, cuenta_destino: v.cuenta, bodega_id: lugar(), cliente: v.canal === 'distribuidor' ? null : v.cliente.trim(), items,
          distribuidor_id: v.canal === 'distribuidor' ? v.distribuidor : null, pagar_antes: abonos && v.pagoHoy !== 'todo' ? v.pagarAntes : null,
          pago: abonos && monto > 0 ? { monto, forma_pago: v.forma_pago, cuenta_destino: v.cuenta } : null
        });
        toast(`Venta de ${U.pesos(total)} guardada · sale de ${deConsigna() ? 'su consignación' : U.bodega(lugar())}${abonos && total > monto ? ` · saldo ${U.pesos(total - monto)}` : ''}${S.online && !S.demo ? '' : ' en el dispositivo'}`);
        v = nueva(v.canal);
      } else return false;
    }
  };
})();
