// Ventas: historial, verificar transferencias y anular.
(function () {
  const V = (window.Vistas = window.Vistas || {});
  const st = { lista: null, error: null, filtro: 'por_verificar', canal: 'todos', abierta: null, abono: null };
  const CAMPOS = 'id, canal, forma_pago, cuenta_destino, estado_pago, total, cliente, hecha_en, bodega_id, distribuidor_id, pagar_antes, venta_items(producto_id, cantidad, precio_unitario), pagos(id, venta_id, monto, forma_pago, cuenta_destino, estado, nota, hecho_en)';
  const porVerificar = (x) => x.estado_pago === 'por_verificar' || (x.estado_pago !== 'rechazado' && x.forma_pago === 'abonos' && window.Store.cuentaDe(x).porVerificar > 0);
  const conSaldo = (x) => x.estado_pago !== 'rechazado' && x.forma_pago === 'abonos' && window.Store.cuentaDe(x).saldo > 0;
  const ESTADO = { por_verificar: ['Por verificar', 'e-pendiente'], verificado: ['Verificada', 'e-ok'], rechazado: ['Anulada', 'e-anulada'] };

  async function cargar() {
    const S = window.Store;
    try {
      st.lista = await S.consulta('ventas', async (sb) => {
        const r = await sb.from('ventas').select(CAMPOS).order('hecha_en', { ascending: false }).limit(200);
        if (r.error) return r;
        // Además de las últimas 200, las más viejas que todavía deben o tienen abonos por verificar.
        const c = await sb.from('cartera').select('id').or('saldo.gt.0,por_verificar.gt.0');
        if (c.error) return c;
        const faltan = c.data.map((x) => x.id).filter((id) => !r.data.some((x) => x.id === id));
        if (!faltan.length) return r;
        const m = await sb.from('ventas').select(CAMPOS).in('id', faltan.slice(0, 200)).order('hecha_en', { ascending: false });
        return m.error ? m : { data: [...r.data, ...m.data] };
      });
      st.error = null;
      if (st.filtro === 'por_verificar' && !(st.lista || []).some(porVerificar)) st.filtro = 'todas';
    } catch (e) { st.error = window.App.U.errorMsg(e); }
    window.App.render();
  }

  V.ventas = {
    titulo: 'Ventas',
    cargar,
    ocupada: () => !!st.abono,
    html() {
      const { U } = window.App; const S = window.Store;
      // Las que siguen en este dispositivo sin subir.
      const locales = S.ventasLocales(st.lista || []);
      if (st.error) return U.sinDatos('No se pudieron cargar las ventas: ' + U.esc(st.error));
      if (!st.lista) return U.cargando;
      const todas = [...locales, ...st.lista];
      const nPend = todas.filter(porVerificar).length; const nSaldo = todas.filter(conSaldo).length;
      const lista = todas.filter((x) => (st.filtro === 'todas' || (st.filtro === 'por_verificar' ? porVerificar(x) : st.filtro === 'saldo' ? conSaldo(x) : x.estado_pago === st.filtro)) && (st.canal === 'todos' || x.canal === st.canal));
      const verifica = U.puede('admin', 'operaciones'); const anula = U.puede('admin');
      return `
        <div class="barra">
          <div class="pildoras">${U.pildora('filtro', 'por_verificar', st.filtro, `Por verificar · ${nPend}`)}${U.pildora('filtro', 'saldo', st.filtro, `Con saldo · ${nSaldo}`)}${U.pildora('filtro', 'todas', st.filtro, 'Todas')}${U.pildora('filtro', 'rechazado', st.filtro, 'Anuladas')}</div>
          <div class="pildoras">${['todos', ...Object.keys(U.CANAL)].map((c) => U.pildora('canalf', c, st.canal, c === 'todos' ? 'Todos los canales' : U.CANAL[c])).join('')}</div>
        </div>
        <div class="lista">${lista.map((x) => {
          const [et, cls] = ESTADO[x.estado_pago]; const abierta = st.abierta === x.id; const c = x.forma_pago === 'abonos' && x.estado_pago !== 'rechazado' ? S.cuentaDe(x) : null;
          return `<div class="venta-fila${abierta ? ' abierta' : ''}">
            <button type="button" class="venta-cab" data-abrir="${x.id}" aria-expanded="${abierta}">
              <span class="fila-txt"><span class="nombre">${U.CANAL[x.canal]} · ${x.forma_pago === 'abonos' ? U.esc(U.comprador(x) || 'Sin nombre') : U.PAGO[x.forma_pago]}${x.cuenta_destino ? " a " + U.CUENTA[x.cuenta_destino] : ""}</span><span class="sub">${U.fecha(x.hecha_en)}${x.forma_pago === 'abonos' ? (c && c.saldo > 0 ? ` · saldo ${U.pesos(c.saldo)}` : '') + (c && c.porVerificar ? ' · abono por verificar' : '') : x.cliente ? ' · ' + U.esc(x.cliente) : ''}${x.local ? ' · sin subir' : ''}</span></span>
              <strong class="monto">${U.pesos(x.total)}</strong>
              ${c ? U.estadoCuenta(c) : `<span class="estado ${cls}">${et}</span>`}
            </button>
            ${abierta ? `<div class="venta-detalle">
              <ul>${(x.venta_items || []).map((i) => `<li><span>${i.cantidad} × ${U.esc(U.nombreProd(i.producto_id))}</span><span>${U.pesos(i.cantidad * i.precio_unitario)}</span></li>`).join('')}</ul>
              <p class="sub">Salió de ${U.esc(U.bodega(x.bodega_id))}</p>
              ${c ? `<h2 class="h2-sep">Pagos</h2>${U.listaPagos(c)}<p class="sub">Abonado ${U.pesos(c.abonado)} · <strong>saldo ${U.pesos(c.saldo)}</strong>${c.saldo > 0 && x.pagar_antes ? ` · pagar antes del ${U.fecha(x.pagar_antes + 'T12:00', false)}` : ''}</p>
              ${st.abono === x.id ? `<form data-form="abono">${U.camposPago(c.saldo)}<div class="acciones"><button type="button" class="btn btn-borde" data-accion="cerrar">Cancelar</button><button type="submit" class="btn btn-primario">Guardar abono</button></div></form>` : ''}` : ''}
              ${!x.local || c ? `<div class="acciones-izq">
                ${c && c.saldo > 0 && st.abono !== x.id && U.puede('admin', 'ventas') ? `<button type="button" class="btn btn-secundario" data-abonar="${x.id}">Registrar abono</button>` : ''}
                ${verifica && x.estado_pago === 'por_verificar' ? `<button type="button" class="btn btn-primario" data-verificar="${x.id}">Pago recibido</button><button type="button" class="btn btn-borde" data-anular="${x.id}">Pago no llegó · anular</button>` : ''}
                ${anula && !x.local && x.estado_pago === 'verificado' ? `<button type="button" class="btn btn-borde" data-anular="${x.id}">Anular venta</button>` : ''}
              </div>` : ''}
            </div>` : ''}
          </div>`; }).join('') || U.sinDatos(st.filtro === 'por_verificar' ? 'No hay pagos por verificar.' : 'No hay ventas para mostrar.')}</div>
        ${st.lista.length >= 200 ? '<p class="pie-nota">Se muestran las últimas 200 ventas.</p>' : ''}`;
    },
    async click(d) {
      const S = window.Store; const { toast } = window.App;
      if (d.filtro || d.canalf || d.abrir) st.abono = null;
      if (d.filtro) st.filtro = d.filtro;
      else if (d.abonar) st.abono = d.abonar;
      else if (d.accion === 'cerrar') st.abono = null;
      else if (d.canalf) st.canal = d.canalf;
      else if (d.abrir) st.abierta = st.abierta === d.abrir ? null : d.abrir;
      else if (d.verificar || d.anular) {
        const id = d.verificar || d.anular;
        const abonado = S.cuentaDe(st.lista.find((y) => y.id === id) || { total: 0 }).abonado;
        if (d.anular && !confirm(`¿Anular esta venta? Los productos vuelven al inventario y no se puede deshacer.${abonado ? ` Ya tiene ${window.App.U.pesos(abonado)} en abonos: tendrás que devolver esa plata.` : ''}`)) return false;
        await S.enLinea((sb) => sb.from('ventas').update({ estado_pago: d.verificar ? 'verificado' : 'rechazado' }).eq('id', id));
        if (S.demo) { const x = st.lista.find((y) => y.id === id); if (x) x.estado_pago = d.verificar ? 'verificado' : 'rechazado'; }
        toast(d.verificar ? 'Pago verificado' : 'Venta anulada; el inventario se devolvió');
        if (!S.demo) await cargar();
      } else return false;
    },
    async submit(nombre, f) {
      const S = window.Store; const { U, toast } = window.App;
      const x = [...S.ventasLocales(st.lista), ...st.lista].find((y) => y.id === st.abono);
      const pago = U.leerPago(f); const { saldo } = S.cuentaDe(x);
      if (pago.monto > saldo) throw new Error(`El saldo de esta venta es ${U.pesos(saldo)}. El abono no puede ser mayor.`);
      S.guardarPago({ ...pago, venta_id: x.id });
      st.abono = null; toast(`Abono de ${U.pesos(pago.monto)} guardado · saldo ${U.pesos(saldo - pago.monto)}`);
      await S.sync();
      if (!S.demo) await cargar();
    }
  };
})();
