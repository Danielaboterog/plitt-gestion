// Qué pedir y cuándo: producción que hay que pedir y etiquetas que hay que mandar a hacer antes.
(function () {
  const DIAS_MINIMOS = 14; // con menos días de ventas registradas, el ritmo no es confiable y solo cuentan los mínimos

  // Productos que salen de una misma mezcla y comparten el pedido mínimo: { nombre: [productos] }
  const mezclas = () => window.Store.cache.productos.filter((p) => p.mezcla).reduce((t, p) => { (t[p.mezcla] ??= []).push(p); return t; }, {});
  const kilos = (g) => (g / 1000).toLocaleString('es-CO', { maximumFractionDigits: 2 }) + ' kg';
  const tamanos = (ps) => ps.map((p) => p.presentacion).join(' y ');

  // ritmo: { dias, productos: [{ producto_id, unidades }] } · ops: órdenes de producción
  window.Reposicion = {
    DIAS_MINIMOS,
    avisos(ritmo, ops) {
      const S = window.Store; const productos = S.cache.productos; const porId = Object.fromEntries(productos.map((p) => [p.id, p]));
      const dias = Number(ritmo?.dias) || 0; const hayRitmo = dias >= DIAS_MINIMOS;
      const vende = {};
      if (hayRitmo) (ritmo.productos || []).forEach((x) => {
        const diario = Number(x.unidades) / dias; vende[x.producto_id] = (vende[x.producto_id] || 0) + diario;
        // Un kit también gasta los productos que lleva adentro.
        S.recetaDe(x.producto_id).forEach((r) => { if (porId[r.insumo_id] && porId[r.insumo_id].tipo !== 'insumo') vende[r.insumo_id] = (vende[r.insumo_id] || 0) + diario * r.cantidad; });
      });
      // En camino = pedido a un proveedor y sin recibir. Reservado = insumos de esas órdenes que todavía no se le entregan.
      const camino = {}; let reservado = {};
      const abiertas = (ops || []).filter((o) => ['enviada', 'aceptada', 'insumos_entregados', 'en_produccion'].includes(o.estado));
      abiertas.forEach((o) => (o.op_items || []).forEach((i) => { camino[i.producto_id] = (camino[i.producto_id] || 0) + i.cantidad; }));
      reservado = S.insumosPara(abiertas.filter((o) => ['enviada', 'aceptada'].includes(o.estado)).flatMap((o) => o.op_items || []), true);
      const minimo = (id) => S.cache.bodegas.reduce((t, b) => t + S.minimoDe(id, b.id), 0);
      const sabe = (p) => p.dias_reposicion !== null && p.dias_reposicion !== undefined;
      const out = [];
      productos.forEach((p) => {
        const hay = S.stockTotal(p.id); let min = minimo(p.id);
        if (p.tipo !== 'insumo') {
          const v = vende[p.id] || 0; const viene = camino[p.id] || 0; const receta = S.recetaDe(p.id).filter((r) => r.al_proveedor);
          const base = { p, clase: 'producto', hay, viene, min, produce: receta.length > 0, insumos: receta.map((r) => ({ id: r.insumo_id, hay: S.stockTotal(r.insumo_id) - (reservado[r.insumo_id] || 0) })) };
          if (v > 0 && sabe(p)) {
            const punto = Math.ceil(v * (p.dias_reposicion + p.colchon_dias));
            if (hay + viene <= punto) out.push({ ...base, por: 'ritmo', v, punto, alcanza: Math.max(0, Math.floor(hay / v)), urgente: hay + viene <= v * p.dias_reposicion });
          } else if (min > 0 && hay + viene < min) out.push({ ...base, por: 'minimo', urgente: hay <= 0 });
          return;
        }
        const usan = productos.flatMap((x) => (x.tipo === 'insumo' ? [] : S.recetaDe(x.id).filter((r) => r.insumo_id === p.id).map((r) => ({ x, c: r.cantidad }))));
        // El mínimo del proveedor es por producto: debe haber insumos para pedir al menos ese producto.
        const pedido = Math.max(0, ...productos.filter((x) => x.pedido_minimo).flatMap((x) => S.recetaDe(x.id).filter((r) => r.insumo_id === p.id && r.al_proveedor).map((r) => Math.ceil(x.pedido_minimo * r.cantidad - 1e-9))));
        const porPedido = pedido > min; min = Math.max(min, pedido);
        const libre = hay - (reservado[p.id] || 0); const base = { p, clase: 'insumo', hay, libre, min, porPedido };
        if (min > 0 && libre < min) { out.push({ ...base, por: 'minimo', urgente: libre <= 0 }); return; }
        const gasta = usan.reduce((t, u) => t + (vende[u.x.id] || 0) * u.c, 0);
        if (!(gasta > 0) || !sabe(p)) return;
        // Cuenta lo que ya está convertido en producto: la etiqueta hace falta cuando toque pedir la próxima producción.
        const activos = usan.filter((u) => vende[u.x.id] > 0);
        const cadena = libre + activos.reduce((t, u) => t + (Math.max(0, S.stockTotal(u.x.id)) + (camino[u.x.id] || 0)) * u.c, 0);
        const espera = p.dias_reposicion + Math.max(...activos.map((u) => Number(u.x.dias_reposicion) || 0)) + p.colchon_dias;
        if (cadena <= gasta * espera) out.push({ ...base, por: 'ritmo', cadena, espera, alcanza: Math.max(0, Math.floor(cadena / gasta)), urgente: cadena <= gasta * (espera - p.colchon_dias) });
      });
      // Mínimo por mezcla: las etiquetas de todos los tamaños, juntas, deben alcanzar para los kilos del pedido.
      Object.entries(mezclas()).forEach(([nombre, ps]) => {
        const insumos = ps.map((x) => S.recetaDe(x.id).filter((r) => r.al_proveedor)); if (!insumos.some((l) => l.length)) return;
        const g = ps.reduce((t, x, i) => t + (insumos[i].length ? Math.max(0, Math.min(...insumos[i].map((r) => Math.floor((S.stockTotal(r.insumo_id) - (reservado[r.insumo_id] || 0)) / r.cantidad)))) * x.contenido_g : 0), 0);
        const min = ps[0].mezcla_minimo_g; if (g >= min) return;
        out.push({ p: { nombre: `Etiquetas de ${nombre}`, presentacion: `(${tamanos(ps)})`, dias_reposicion: Math.max(...insumos.flat().map((r) => Number(porId[r.insumo_id]?.dias_reposicion) || 0)) }, clase: 'insumo', por: 'mezcla', g, min, urgente: g <= 0 });
      });
      out.sort((a, b) => Number(b.urgente) - Number(a.urgente) || (a.clase === b.clase ? 0 : a.clase === 'insumo' ? -1 : 1) || a.p.nombre.localeCompare(b.p.nombre));
      return { dias, hayRitmo, lista: out };
    },
    // Insumos que no alcanzan para unos productos: [{ p, necesita, hay }]
    faltantes(items) {
      const S = window.Store; const req = S.insumosPara(items, true);
      return Object.keys(req).map((id) => ({ p: S.cache.productos.find((x) => x.id === id), necesita: req[id], hay: S.stockTotal(id) })).filter((x) => x.p && x.hay < x.necesita);
    },
    // Productos pedidos por debajo del mínimo del proveedor (de cada producto o de cada mezcla, no de la orden). Devuelve los textos del aviso.
    bajoMinimo(items) {
      const suma = {}; items.forEach((i) => { suma[i.producto_id] = (suma[i.producto_id] || 0) + i.cantidad; });
      const uno = window.Store.cache.productos.filter((p) => suma[p.id] && p.pedido_minimo && suma[p.id] < p.pedido_minimo).map((p) => `${p.nombre} ${p.presentacion}: pides ${suma[p.id]}, el mínimo es ${p.pedido_minimo}`);
      const juntos = Object.entries(mezclas()).map(([nombre, ps]) => ({ nombre, ps, g: ps.reduce((t, p) => t + (suma[p.id] || 0) * p.contenido_g, 0) })).filter((m) => m.g > 0 && m.g < m.ps[0].mezcla_minimo_g)
        .map((m) => `${m.nombre} (${tamanos(m.ps)}): pides ${kilos(m.g)}, el mínimo es ${kilos(m.ps[0].mezcla_minimo_g)} entre todos los tamaños`);
      return [...uno, ...juntos];
    },
    html(ritmo, ops) {
      const { U } = window.App; const r = this.avisos(ritmo, ops); const n = (x) => Number(x).toLocaleString('es-CO');
      const nombre = (p) => `${U.esc(p.nombre)} ${U.esc(p.presentacion)}`;
      const texto = (a) => {
        if (a.por === 'mezcla') return `Las que hay alcanzan para ${kilos(a.g)} y el pedido mínimo es de ${kilos(a.min)}, repartidos como quieras entre los tamaños.${a.p.dias_reposicion ? ` Tardan ${a.p.dias_reposicion} días en llegar.` : ''}`;
        if (a.clase === 'insumo') return a.por === 'minimo'
          ? `Quedan ${n(a.libre)} libres y ${a.porPedido ? `un pedido mínimo al proveedor necesita ${n(a.min)}` : `el mínimo es ${n(a.min)}`}.${a.p.dias_reposicion ? ` Tardan ${a.p.dias_reposicion} días en llegar.` : ''}`
          : `Con lo que ya está hecho alcanza para unos ${a.alcanza} días de venta. Entre que llegan y se fabrica pasan ${a.espera - a.p.colchon_dias}.`;
        const viene = a.viene ? ` y ${n(a.viene)} en camino` : '';
        return (a.por === 'minimo' ? `Hay ${n(a.hay)}${viene}; el mínimo es ${n(a.min)}.` : `Hay ${n(a.hay)}${viene}. Se venden ${a.v.toLocaleString('es-CO', { maximumFractionDigits: 1 })} al día: lo que hay alcanza para ${a.alcanza} días y reponer toma ${a.p.dias_reposicion}.`)
          + (a.p.pedido_minimo ? ` Pedido mínimo: ${n(a.p.pedido_minimo)}.` : a.p.mezcla ? ` Pedido mínimo: ${kilos(a.p.mezcla_minimo_g)} entre todos los tamaños.` : '')
          + (a.insumos.length ? ` Para pedirlo: ${a.insumos.map((i) => `${U.esc(U.nombreProd(i.id))}, hay ${n(i.hay)}`).join(' · ')}.` : '');
      };
      return `<section style="margin-bottom:24px"><h2>Qué pedir</h2>
        ${r.lista.length ? `<div class="lista">${r.lista.map((a) => `<div class="fila"><div class="fila-txt"><span class="nombre">${a.clase === 'insumo' ? (/^etiqueta/i.test(a.p.nombre) ? 'Manda a hacer' : 'Compra') : a.produce ? 'Pide producción' : 'Repón'}: ${nombre(a.p)}</span><span class="sub">${texto(a)}</span></div><span class="estado ${a.urgente ? 'e-bajo' : 'e-pendiente'}">${a.urgente ? 'Urgente' : 'Pronto'}</span></div>`).join('')}</div>` : U.sinDatos('Nada por pedir según los datos de hoy.')}
        <p class="pie-nota">${r.hayRitmo ? `Calculado con las ventas de los últimos ${r.dias} días. Donde falta el tiempo de reposición, avisa por el mínimo.` : `Hay ${r.dias} días de ventas registradas y se necesitan ${DIAS_MINIMOS}. Mientras tanto solo avisa por los mínimos que fijes en Inventario.`}</p></section>`;
    }
  };
})();
