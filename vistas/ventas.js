// Ventas: historial, verificar transferencias y anular.
(function () {
  const V = (window.Vistas = window.Vistas || {});
  const st = { lista: null, error: null, filtro: 'por_verificar', canal: 'todos', abierta: null };
  const ESTADO = { por_verificar: ['Por verificar', 'e-pendiente'], verificado: ['Verificada', 'e-ok'], rechazado: ['Anulada', 'e-anulada'] };

  async function cargar() {
    const S = window.Store;
    try {
      st.lista = await S.consulta('ventas', (sb) => sb.from('ventas').select('id, canal, forma_pago, cuenta_destino, estado_pago, total, cliente, hecha_en, bodega_id, venta_items(producto_id, cantidad, precio_unitario)').order('hecha_en', { ascending: false }).limit(200));
      st.error = null;
      if (st.filtro === 'por_verificar' && !(st.lista || []).some((x) => x.estado_pago === 'por_verificar')) st.filtro = 'todas';
    } catch (e) { st.error = window.App.U.errorMsg(e); }
    window.App.render();
  }

  V.ventas = {
    titulo: 'Ventas',
    cargar,
    html() {
      const { U } = window.App; const S = window.Store;
      // Las que siguen en este dispositivo sin subir.
      const locales = S.outbox.filter((o) => o.tipo === 'venta').map((o) => ({ ...o.venta, total: o.total, estado_pago: o.venta.forma_pago === 'efectivo' ? 'verificado' : 'por_verificar', venta_items: o.items, local: true }));
      if (st.error) return U.sinDatos('No se pudieron cargar las ventas: ' + U.esc(st.error));
      if (!st.lista) return U.cargando;
      const todas = [...locales, ...st.lista];
      const nPend = todas.filter((x) => x.estado_pago === 'por_verificar').length;
      const lista = todas.filter((x) => (st.filtro === 'todas' || x.estado_pago === st.filtro) && (st.canal === 'todos' || x.canal === st.canal));
      const verifica = U.puede('admin', 'operaciones'); const anula = U.puede('admin');
      return `
        <div class="barra">
          <div class="pildoras">${U.pildora('filtro', 'por_verificar', st.filtro, `Por verificar · ${nPend}`)}${U.pildora('filtro', 'todas', st.filtro, 'Todas')}${U.pildora('filtro', 'rechazado', st.filtro, 'Anuladas')}</div>
          <div class="pildoras">${['todos', 'shopify', 'restaurante', 'whatsapp'].map((c) => U.pildora('canalf', c, st.canal, c === 'todos' ? 'Todos los canales' : U.CANAL[c])).join('')}</div>
        </div>
        <div class="lista">${lista.map((x) => {
          const [et, cls] = ESTADO[x.estado_pago]; const abierta = st.abierta === x.id;
          return `<div class="venta-fila${abierta ? ' abierta' : ''}">
            <button type="button" class="venta-cab" data-abrir="${x.id}" aria-expanded="${abierta}">
              <span class="fila-txt"><span class="nombre">${U.CANAL[x.canal]} · ${U.PAGO[x.forma_pago]}${x.cuenta_destino ? " a " + U.CUENTA[x.cuenta_destino] : ""}</span><span class="sub">${U.fecha(x.hecha_en)}${x.cliente ? ' · ' + U.esc(x.cliente) : ''}${x.local ? ' · sin subir' : ''}</span></span>
              <strong class="monto">${U.pesos(x.total)}</strong>
              <span class="estado ${cls}">${et}</span>
            </button>
            ${abierta ? `<div class="venta-detalle">
              <ul>${(x.venta_items || []).map((i) => `<li><span>${i.cantidad} × ${U.esc(U.nombreProd(i.producto_id))}</span><span>${U.pesos(i.cantidad * i.precio_unitario)}</span></li>`).join('')}</ul>
              <p class="sub">Salió de ${U.esc(U.bodega(x.bodega_id))}</p>
              ${!x.local ? `<div class="acciones-izq">
                ${verifica && x.estado_pago === 'por_verificar' ? `<button type="button" class="btn btn-primario" data-verificar="${x.id}">Pago recibido</button><button type="button" class="btn btn-borde" data-anular="${x.id}">Pago no llegó · anular</button>` : ''}
                ${anula && x.estado_pago === 'verificado' ? `<button type="button" class="btn btn-borde" data-anular="${x.id}">Anular venta</button>` : ''}
              </div>` : ''}
            </div>` : ''}
          </div>`; }).join('') || U.sinDatos(st.filtro === 'por_verificar' ? 'No hay pagos por verificar.' : 'No hay ventas para mostrar.')}</div>
        ${st.lista.length >= 200 ? '<p class="pie-nota">Se muestran las últimas 200 ventas.</p>' : ''}`;
    },
    async click(d) {
      const S = window.Store; const { toast } = window.App;
      if (d.filtro) st.filtro = d.filtro;
      else if (d.canalf) st.canal = d.canalf;
      else if (d.abrir) st.abierta = st.abierta === d.abrir ? null : d.abrir;
      else if (d.verificar || d.anular) {
        const id = d.verificar || d.anular;
        if (d.anular && !confirm('¿Anular esta venta? Los productos vuelven al inventario y no se puede deshacer.')) return false;
        await S.enLinea((sb) => sb.from('ventas').update({ estado_pago: d.verificar ? 'verificado' : 'rechazado' }).eq('id', id));
        if (S.demo) { const x = st.lista.find((y) => y.id === id); if (x) x.estado_pago = d.verificar ? 'verificado' : 'rechazado'; }
        toast(d.verificar ? 'Pago verificado' : 'Venta anulada; el inventario se devolvió');
        if (!S.demo) await cargar();
      } else return false;
    }
  };
})();
