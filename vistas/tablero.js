// Tablero: ventas del mes por canal y forma de pago, tope de IVA, pagos por verificar, stock bajo, producción.
(function () {
  const V = (window.Vistas = window.Vistas || {});
  const st = { datos: null, error: null };

  V.tablero = {
    titulo: 'Tablero',
    roles: ['admin', 'operaciones', 'lectura'],
    async cargar() {
      const S = window.Store;
      try {
        const mes = new Date();
        const mesIso = `${mes.getFullYear()}-${String(mes.getMonth() + 1).padStart(2, '0')}-01`;
        const [ventasMes, tope, meta, pendientes, ops] = await Promise.all([
          S.consulta('ventasMes', (sb) => sb.from('ventas_por_mes').select('canal, forma_pago, cuenta_destino, total, num_ventas').eq('mes', mesIso)),
          S.consulta('tope', (sb) => sb.from('tope_iva').select('*').eq('anio', mes.getFullYear())),
          S.consulta('meta', (sb) => sb.from('parametros').select('clave, valor').eq('clave', 'meta_ventas_mes')),
          S.consulta('ventas', (sb) => sb.from('ventas').select('id, canal, forma_pago, cuenta_destino, estado_pago, total, cliente, hecha_en, bodega_id, venta_items(producto_id, cantidad, precio_unitario)').order('hecha_en', { ascending: false }).limit(200)),
          S.consulta('ops', (sb) => sb.from('ordenes_produccion').select('*, op_items(*)').order('creado_en', { ascending: false }))
        ]);
        st.datos = { ventasMes: ventasMes || [], tope: tope?.[0], meta: meta?.[0]?.valor, pendientes: (pendientes || []).filter((v) => v.estado_pago === 'por_verificar'), ops: (ops || []).filter((o) => !['recibida', 'cancelada'].includes(o.estado)) };
        st.error = null;
      } catch (e) { st.error = window.App.U.errorMsg(e); }
      window.App.render();
    },
    html() {
      const { U } = window.App; const S = window.Store;
      if (st.error) return U.sinDatos('No se pudo cargar el tablero: ' + U.esc(st.error));
      if (!st.datos) return U.cargando;
      const d = st.datos;
      const total = d.ventasMes.reduce((t, r) => t + Number(r.total), 0);
      const porCanal = { shopify: 0, restaurante: 0, whatsapp: 0 }; const porPago = { efectivo: 0, transferencia: 0, pasarela: 0 }; const porCuenta = { plitt: 0, martin: 0 };
      d.ventasMes.forEach((r) => { porCanal[r.canal] += Number(r.total); porPago[r.forma_pago] += Number(r.total); if (r.cuenta_destino) porCuenta[r.cuenta_destino] += Number(r.total); });
      const maxCanal = Math.max(1, ...Object.values(porCanal));
      const meta = Number(d.meta) || 0;
      const tope = d.tope ? Number(d.tope.tope) : null; const acum = d.tope ? Number(d.tope.acumulado) : 0;
      const pct = tope ? Math.min(100, acum / tope * 100) : 0;
      const bajos = [];
      S.cache.productos.forEach((p) => S.cache.bodegas.forEach((b) => { const n = S.stockDe(p.id, b.id); const min = S.minimoDe(p.id, b.id); if (min && n < min) bajos.push({ p, b, n, min }); }));
      bajos.sort((a, b) => a.n / a.min - b.n / b.min);
      const COLOR = { shopify: '#04261F', restaurante: '#A45618', whatsapp: '#AAB474' };
      const mesTxt = new Date().toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });

      return `
        <p class="sub-titulo">${U.esc(mesTxt)}</p>
        <section class="kpis">
          <div class="kpi kpi-oscuro">
            <span class="kpi-et">Tope 3.500 UVT · ${d.tope?.anio ?? new Date().getFullYear()}</span>
            <span class="kpi-num">${U.millones(acum)} <small>de ${tope ? U.millones(tope) : '—'}</small></span>
            <div class="barra-prog"><div style="width:${pct}%"></div></div>
            <span class="kpi-pie">Suma todos los canales y cuentas${tope ? ` · ${pct.toLocaleString('es-CO', { maximumFractionDigits: 1 })}% usado` : ''}</span>
          </div>
          <div class="kpi"><span class="kpi-et">Ventas del mes</span><span class="kpi-num">${U.pesos(total)}</span><span class="kpi-pie">${meta ? `Meta ${U.pesos(meta)} · ${Math.round(total / meta * 100)}%` : ''}</span></div>
          <a class="kpi kpi-link" href="#ventas"><span class="kpi-et">Pagos por verificar</span><span class="kpi-num">${d.pendientes.length}</span><span class="kpi-pie">${d.pendientes.length ? U.pesos(d.pendientes.reduce((t, v) => t + v.total, 0)) + ' en transferencias' : 'Todo al día'}</span></a>
          <a class="kpi kpi-link" href="#inventario"><span class="kpi-et">Stock bajo</span><span class="kpi-num">${bajos.length}</span><span class="kpi-pie">${bajos.length ? 'productos o insumos bajo el mínimo' : 'Sin alertas'}</span></a>
        </section>

        <div class="dos-col">
          <section class="tarjeta">
            <h2>Ventas por canal</h2>
            ${Object.entries(porCanal).map(([c, v]) => `
              <div class="barra-canal"><div class="barra-canal-txt"><span>${U.CANAL[c]}</span><strong>${U.pesos(v)}</strong></div>
              <div class="barra-fondo"><div style="width:${v / maxCanal * 100}%; background:${COLOR[c]}"></div></div></div>`).join('')}
            <div class="por-pago">${Object.entries(porPago).map(([k, v]) => `<span>${U.PAGO[k]} <strong>${U.pesos(v)}</strong></span>`).join('')}</div>
            <div class="por-pago">Transferencias: <span>Cuenta PLITT <strong>${U.pesos(porCuenta.plitt)}</strong></span><span>Cuenta Martín <strong>${U.pesos(porCuenta.martin)}</strong></span></div>
          </section>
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
    }
  };
})();
