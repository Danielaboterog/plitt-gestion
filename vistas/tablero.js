// Tablero: ventas del mes por canal y forma de pago, tope de IVA, pagos por verificar, stock bajo, producción.
(function () {
  const V = (window.Vistas = window.Vistas || {});
  const st = { datos: null, error: null, periodo: 'mes' };
  const COLOR = { shopify: '#04261F', restaurante: '#A45618', whatsapp: '#AAB474', distribuidor: '#6C1955', directa: '#3E8E90' };
  const iso = (d) => d.toLocaleDateString('en-CA');
  // Período elegido y con qué se compara. Un período en curso se compara con los mismos días del anterior.
  function rango(periodo) {
    const h = new Date(); const a = h.getFullYear(); const m = h.getMonth(); const d = h.getDate();
    const tope = (anio, mes) => new Date(anio, mes, Math.min(d, new Date(anio, mes + 1, 0).getDate()));
    if (periodo === 'anterior') return { desde: new Date(a, m - 1, 1), hasta: new Date(a, m, 0), antesDesde: new Date(a, m - 2, 1), antesHasta: new Date(a, m - 1, 0), comp: 'el mes previo' };
    if (periodo === 'anio') return { desde: new Date(a, 0, 1), hasta: h, antesDesde: new Date(a - 1, 0, 1), antesHasta: tope(a - 1, m), comp: 'las mismas fechas del año pasado' };
    return { desde: new Date(a, m, 1), hasta: h, antesDesde: new Date(a, m - 1, 1), antesHasta: tope(a, m - 1), comp: 'los mismos días del mes pasado' };
  }

  V.tablero = {
    titulo: 'Tablero',
    roles: ['admin', 'operaciones', 'lectura'],
    async cargar() {
      const S = window.Store;
      try {
        const hoy = new Date(); const r = rango(st.periodo); const pedido = st.periodo;
        const resumen = (clave, desde, hasta) => S.consulta(`resumen:${pedido}${clave}`, (sb) => sb.rpc('resumen_ventas', { desde: iso(desde), hasta: iso(hasta) }));
        const [actual, antes, tope, meta, pendientes, cartera, costos, ops, ritmo] = await Promise.all([
          resumen('', r.desde, r.hasta), resumen(':antes', r.antesDesde, r.antesHasta),
          S.consulta('tope', (sb) => sb.from('tope_iva').select('*').eq('anio', hoy.getFullYear())),
          S.consulta('meta', (sb) => sb.from('parametros').select('clave, valor').eq('clave', 'meta_ventas_mes')),
          S.consulta('porVerificar', (sb) => sb.from('ventas').select('id, total, estado_pago').eq('estado_pago', 'por_verificar')),
          S.consulta('cartera', (sb) => sb.from('cartera').select('*').or('saldo.gt.0,por_verificar.gt.0')),
          S.rol === 'admin' ? S.consulta('costos', (sb) => sb.from('costo_vigente').select('producto_id, costo_unitario, pvp, margen_pct, verificado, nota, vigente_desde')) : null,
          S.consulta('ops', (sb) => sb.from('ordenes_produccion').select('*, op_items(*)').order('creado_en', { ascending: false })),
          S.consulta('ritmo', (sb) => sb.rpc('ritmo_ventas', { dias: 28 }))
        ]);
        if (pedido !== st.periodo) return; // se cambió de período mientras cargaba
        const vacio = { canales: [], productos: [], distribuidores: [], cobros: [] };
        st.datos = { r, actual: actual || vacio, antes: antes || vacio, tope: tope?.[0], meta: meta?.[0]?.valor, pendientes: pendientes || [], cartera: cartera || [], costos, ritmo, ops: (ops || []).filter((o) => !['recibida', 'cancelada'].includes(o.estado)) };
        st.error = null;
      } catch (e) { st.error = window.App.U.errorMsg(e); }
      window.App.render();
    },
    html() {
      const { U } = window.App; const S = window.Store;
      if (st.error) return U.sinDatos('No se pudo cargar el tablero: ' + U.esc(st.error));
      if (!st.datos) return U.cargando;
      const d = st.datos;
      const suma = (l, k = 'total') => l.reduce((t, x) => t + Number(x[k]), 0);
      const total = suma(d.actual.canales);
      const costo = Object.fromEntries((d.costos || []).map((c) => [c.producto_id, Number(c.costo_unitario)]));
      // Margen con los costos de hoy; se calcula solo sobre los productos que tienen costo.
      const margen = (l) => { const con = l.filter((x) => costo[x.producto_id] !== undefined); const v = suma(con); return v ? (v - con.reduce((t, x) => t + x.unidades * costo[x.producto_id], 0)) / v * 100 : null; };
      const pctTxt = (n) => (n === null ? '—' : n.toLocaleString('es-CO', { maximumFractionDigits: 1 }) + '%');
      const cambio = (ahora, antes) => { if (!antes) return '—'; const x = Math.round((ahora - antes) / antes * 100); return `<span class="${x < 0 ? 'baja' : x > 0 ? 'sube' : ''}">${x > 0 ? '▲ ' : x < 0 ? '▼ ' : ''}${Math.abs(x)}%</span>`; };
      const canales = Object.keys(U.CANAL).map((c) => {
        const fila = d.actual.canales.find((x) => x.canal === c); const prods = d.actual.productos.filter((x) => x.canal === c); const n = fila?.ventas || 0; const t = Number(fila?.total || 0);
        return { c, t, n, unidades: suma(prods, 'unidades'), ticket: n ? t / n : null, antes: Number(d.antes.canales.find((x) => x.canal === c)?.total || 0), margen: margen(prods) };
      }).sort((a, b) => b.t - a.t);
      const unidades = suma(canales, 'unidades'); const nVentas = suma(canales, 'n'); const totalAntes = suma(d.antes.canales);
      const porProd = {}; d.actual.productos.forEach((x) => { const p = (porProd[x.producto_id] ??= { producto_id: x.producto_id, unidades: 0, total: 0 }); p.unidades += x.unidades; p.total += Number(x.total); });
      const top = Object.values(porProd).sort((a, b) => b.unidades - a.unidades).slice(0, 8);
      const cobro = (f, c) => suma(d.actual.cobros.filter((x) => x.forma_pago === f && (!c || x.cuenta_destino === c)));
      const deben = d.cartera.filter((x) => x.saldo > 0); const vencidas = deben.filter((x) => x.pagar_antes && x.pagar_antes < iso(new Date()));
      const abonosPv = d.cartera.filter((x) => x.por_verificar > 0); const nPv = d.pendientes.length + abonosPv.length;
      const maxCanal = Math.max(1, ...canales.map((x) => x.t));
      const periodoTxt = { mes: 'este mes', anterior: 'el mes pasado', anio: 'este año' }[st.periodo];
      const meta = Number(d.meta) || 0;
      const tope = d.tope ? Number(d.tope.tope) : null; const acum = d.tope ? Number(d.tope.acumulado) : 0;
      const pct = tope ? Math.min(100, acum / tope * 100) : 0;
      const bajos = [];
      S.cache.productos.forEach((p) => S.cache.bodegas.forEach((b) => { const n = S.stockDe(p.id, b.id); const min = S.minimoDe(p.id, b.id); if (min && n < min) bajos.push({ p, b, n, min }); }));
      bajos.sort((a, b) => a.n / a.min - b.n / b.min);

      return `
        <div class="barra"><div class="pildoras" role="group" aria-label="Período">${U.pildora('periodo', 'mes', st.periodo, 'Este mes')}${U.pildora('periodo', 'anterior', st.periodo, 'Mes pasado')}${U.pildora('periodo', 'anio', st.periodo, 'Este año')}</div><span class="sub">${U.fecha(iso(d.r.desde) + 'T12:00', false)} – ${U.fecha(iso(d.r.hasta) + 'T12:00', false)}</span></div>
        <section class="kpis cinco">
          <div class="kpi kpi-oscuro">
            <span class="kpi-et">Tope 3.500 UVT · ${d.tope?.anio ?? new Date().getFullYear()}</span>
            <span class="kpi-num">${U.millones(acum)} <small>de ${tope ? U.millones(tope) : '—'}</small></span>
            <div class="barra-prog"><div style="width:${pct}%"></div></div>
            <span class="kpi-pie">Suma todos los canales y cuentas${tope ? ` · ${pct.toLocaleString('es-CO', { maximumFractionDigits: 1 })}% usado` : ''}</span>
          </div>
          <div class="kpi"><span class="kpi-et">Vendido ${periodoTxt}</span><span class="kpi-num">${U.pesos(total)}</span><span class="kpi-pie">${totalAntes ? `${cambio(total, totalAntes)} frente a ${d.r.comp}` : `${nVentas} ventas · ${unidades} unidades`}${st.periodo === 'mes' && meta ? `<br>Meta ${U.pesos(meta)} · ${Math.round(total / meta * 100)}%` : ''}</span></div>
          <a class="kpi kpi-link" href="#ventas"><span class="kpi-et">Por cobrar</span><span class="kpi-num">${U.pesos(suma(deben, 'saldo'))}</span><span class="kpi-pie">${deben.length ? `${deben.length} ${deben.length === 1 ? 'venta' : 'ventas'} con saldo${vencidas.length ? ` · <strong class="baja">${U.pesos(suma(vencidas, 'saldo'))} vencido</strong>` : ''}` : 'Nadie debe'}</span></a>
          <a class="kpi kpi-link" href="#ventas"><span class="kpi-et">Pagos por verificar</span><span class="kpi-num">${nPv}</span><span class="kpi-pie">${nPv ? U.pesos(suma(d.pendientes) + suma(abonosPv, 'por_verificar')) + ' en transferencias' : 'Todo al día'}</span></a>
          <a class="kpi kpi-link" href="#inventario"><span class="kpi-et">Stock bajo</span><span class="kpi-num">${bajos.length}</span><span class="kpi-pie">${bajos.length ? 'productos o insumos bajo el mínimo' : 'Sin alertas'}</span></a>
        </section>

        ${window.Reposicion.html(d.ritmo, d.ops)}

        <section style="margin-bottom:24px">
          <h2>Desempeño por canal</h2>
          <div class="tabla-caja"><table class="t compacta" style="min-width:${d.costos ? 680 : 600}px">
            <thead><tr><th scope="col" style="width:24%">Canal</th><th scope="col" class="num">Vendido</th><th scope="col" class="num" style="width:9%">Parte</th><th scope="col" class="num" style="width:9%">Ventas</th><th scope="col" class="num" style="width:11%">Unidades</th><th scope="col" class="num">Por venta</th><th scope="col" class="num" style="width:10%">Cambio</th>${d.costos ? '<th scope="col" class="num" style="width:10%">Margen</th>' : ''}</tr></thead>
            <tbody>${canales.map((x) => `<tr><th scope="row">${U.CANAL[x.c]}<div class="barra-fondo" style="height:6px;margin-top:6px"><div style="width:${x.t / maxCanal * 100}%; background:${COLOR[x.c]}"></div></div></th><td class="num"><strong>${U.pesos(x.t)}</strong></td><td class="num">${total ? Math.round(x.t / total * 100) : 0}%</td><td class="num">${x.n}</td><td class="num">${x.unidades}</td><td class="num">${x.ticket === null ? '—' : U.pesos(x.ticket)}</td><td class="num">${cambio(x.t, x.antes)}</td>${d.costos ? `<td class="num">${pctTxt(x.margen)}</td>` : ''}</tr>`).join('')}
            <tr><th scope="row"><strong>Total</strong></th><td class="num"><strong>${U.pesos(total)}</strong></td><td class="num">${total ? '100%' : '—'}</td><td class="num">${nVentas}</td><td class="num">${unidades}</td><td class="num">${nVentas ? U.pesos(total / nVentas) : '—'}</td><td class="num">${cambio(total, totalAntes)}</td>${d.costos ? `<td class="num">${pctTxt(margen(d.actual.productos))}</td>` : ''}</tr></tbody>
          </table></div>
          <p class="pie-nota">Por venta = promedio de cada venta. Cambio = frente a ${d.r.comp}. Lo entregado en consignación no cuenta hasta que se vende.${d.costos ? ' Margen = (vendido − costo de hoy) / vendido; no descuenta IVA ni comisiones.' : ''}</p>
        </section>

        <div class="dos-col">
          <section class="tarjeta">
            <h2>Más vendidos ${periodoTxt}</h2>
            ${top.length ? top.map((x) => `<div class="barra-canal"><div class="barra-canal-txt"><span>${U.esc(U.nombreProd(x.producto_id))}</span><strong>${x.unidades} unid. · ${U.pesos(x.total)}</strong></div><div class="barra-fondo" style="height:6px"><div style="width:${x.unidades / top[0].unidades * 100}%; background:var(--turquesa)"></div></div></div>`).join('') : U.sinDatos('Sin ventas en este período.')}
          </section>
          <section class="tarjeta">
            <h2>Plata recibida ${periodoTxt}</h2>
            <p class="kpi-num" style="margin:0 0 10px">${U.pesos(suma(d.actual.cobros))}</p>
            <div class="por-pago"><span>Efectivo <strong>${U.pesos(cobro('efectivo'))}</strong></span><span>Pasarela web <strong>${U.pesos(cobro('pasarela'))}</strong></span><span>Cuenta PLITT <strong>${U.pesos(cobro('transferencia', 'plitt'))}</strong></span><span>Cuenta Martín <strong>${U.pesos(cobro('transferencia', 'martin'))}</strong></span></div>
            <p class="ayuda">Incluye abonos de ventas anteriores y transferencias por verificar.</p>
            <div class="tarjeta-cab h2-sep"><h2>Distribuidores</h2><a href="#distribuidores">Ver todos</a></div>
            ${d.actual.distribuidores.length ? [...d.actual.distribuidores].sort((a, b) => b.total - a.total).slice(0, 5).map((x) => { const debe = suma(deben.filter((y) => y.distribuidor_id === x.distribuidor_id), 'saldo'); return `<div class="barra-canal-txt"><span>${U.esc(U.distribuidor(x.distribuidor_id)?.nombre ?? 'Distribuidor')}${debe ? ` <span class="sub">debe ${U.pesos(debe)}</span>` : ''}</span><strong>${U.pesos(x.total)}</strong></div>`; }).join('') : U.sinDatos('Sin ventas a distribuidores en este período.')}
          </section>
        </div>

        <div style="margin-bottom:24px">
          <section class="tarjeta">
            <div class="tarjeta-cab"><h2>Producción en curso</h2><a href="#produccion">Ver todas</a></div>
            ${d.ops.length ? d.ops.map((o) => window.Vistas.produccion.resumen(o)).join('') : U.sinDatos('No hay órdenes en curso.')}
          </section>
        </div>

        <section>
          <div class="tarjeta-cab"><h2>Stock bajo</h2><a href="#inventario">Ir a inventario</a></div>
          ${bajos.length ? `<div class="tabla-caja"><table class="t">
            <thead><tr><th scope="col" style="width:40%">Producto</th><th scope="col" style="width:24%">Bodega</th><th scope="col" class="num" style="width:12%">Stock</th><th scope="col" class="num" style="width:12%">Mínimo</th><th scope="col" style="width:12%">Estado</th></tr></thead>
            <tbody>${bajos.slice(0, 12).map(({ p, b, n, min }) => { const [txt, cls] = window.Vistas.inventario.estado(n, min); return `<tr><th scope="row">${U.esc(p.nombre)} ${U.esc(p.presentacion)}</th><td>${U.esc(b.nombre.replace('Bodega ', ''))}</td><td class="num">${n}</td><td class="num">${min}</td><td><span class="estado ${cls}">${txt}</span></td></tr>`; }).join('')}</tbody>
          </table></div>` : U.sinDatos('Ningún producto está por debajo de su mínimo. Define los mínimos de cada lugar en «Inventario» › «Editar mínimos».')}
        </section>`;
    },
    click(d) {
      if (!d.periodo) return false;
      st.periodo = d.periodo; st.datos = null; this.cargar();
    }
  };
})();
