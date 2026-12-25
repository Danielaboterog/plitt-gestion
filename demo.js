// Datos de ejemplo para el modo demostración (?demo=1). No tocan la base real.
(function () {
  const productos = [
    ['RO-EQU-5', 'Roll-on Equilibrio', '5 ml', 29900, 10431], ['RO-VIB-5', 'Roll-on Vibra', '5 ml', 29900, 23441],
    ['RO-REL-5', 'Roll-on Relax', '5 ml', 29900, 23441], ['RO-RES-5', 'Roll-on Restaura', '5 ml', 29900, 23441],
    ['KIT-BAL', 'Kit Balance', '4 × 5 ml', 109900, 81379], ['BR-NOC-120', 'Bruma Noche Serena', '120 ml', 54900, 35840],
    ['CAL-1', 'Calma (inhalador)', '1 ml', 11900, 4757], ['MIE-500', 'Miel de abejas', '500 g', 29900, 15807],
    ['CAF-G-400', 'Café en grano', '400 g', 34900, 19768], ['GAL-AVE', 'Galletas de avena', '250 g', 12900, 6000, true],
    ['INS-ETQ-RO', 'Etiqueta roll-on', '5 ml', null, 350], ['INS-CAJ-KIT', 'Caja Kit Balance', 'unidad', null, 2800],
    ['INS-ENV-MIE', 'Envase miel', '500 g', null, 1800], ['INS-ETQ-MIE-F', 'Etiqueta miel frontal', '500 g', null, 300],
    ['INS-ETQ-MIE-P', 'Etiqueta miel posterior', '500 g', null, 250], ['INS-TERMO', 'Termoencogible de seguridad', 'unidad', null, 80]
  ].map(([sku, nombre, presentacion, pvp, costo, soloTienda], i) => ({ id: 'p' + i, sku, nombre, presentacion, pvp, costo, tipo: pvp ? 'producto' : 'insumo', solo_tienda: !!soloTienda, linea: sku.startsWith('MIE') || sku.startsWith('CAF') ? 'alimentos' : 'bienestar', tasa_iva: sku.startsWith('MIE') ? 0 : sku.startsWith('CAF') ? 5 : 19 }));
  productos.forEach((x) => { x.colchon_dias = 10; x.dias_reposicion = x.sku.startsWith('INS-ETQ') ? 14 : /^(RO|BR)-/.test(x.sku) ? 15 : null; });
  const bodegas = [{ id: 'b1', nombre: 'Bodega El Carmelo' }, { id: 'b2', nombre: 'Bodega 155A' }, { id: 'b3', nombre: 'Tienda Restaurante' }];
  const hace = (d) => new Date(Date.now() - d * 3600e3).toISOString();
  const p = (i) => productos[i].id;

  const distribuidores = [
    { id: 'd1', nombre: 'Tienda Natural de ejemplo', contacto: 'Persona de ejemplo', telefono: '300 000 0000', ciudad: 'Pereira', documento: null, correo: null, descuento_pct: 20, nota: null, activo: true },
    { id: 'd2', nombre: 'Spa de ejemplo', contacto: null, telefono: null, ciudad: 'Armenia', documento: null, correo: null, descuento_pct: 25, nota: null, activo: true }
  ];
  const consignas = distribuidores.map((d) => ({ id: 'c' + d.id, nombre: 'Consignación · ' + d.nombre, distribuidor_id: d.id }));
  const dia = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA');
  const ventas = [
    { id: 'v1', canal: 'whatsapp', forma_pago: 'transferencia', cuenta_destino: 'martin', estado_pago: 'por_verificar', total: 59800, cliente: 'Cliente de ejemplo', hecha_en: hace(2), bodega_id: 'b1', venta_items: [{ producto_id: p(7), cantidad: 2, precio_unitario: 29900 }] },
    { id: 'v2', canal: 'restaurante', forma_pago: 'efectivo', estado_pago: 'verificado', total: 41800, cliente: null, hecha_en: hace(5), bodega_id: 'b1', venta_items: [{ producto_id: p(0), cantidad: 1, precio_unitario: 29900 }, { producto_id: p(6), cantidad: 1, precio_unitario: 11900 }] },
    { id: 'v3', canal: 'shopify', forma_pago: 'pasarela', estado_pago: 'verificado', total: 109900, cliente: 'Pedido web #1001', hecha_en: hace(26), bodega_id: 'b2', venta_items: [{ producto_id: p(4), cantidad: 1, precio_unitario: 109900 }] },
    { id: 'v4', canal: 'distribuidor', distribuidor_id: 'd1', forma_pago: 'abonos', estado_pago: 'verificado', total: 240000, cliente: null, pagar_antes: dia(-3), hecha_en: hace(24 * 20), bodega_id: 'b2', venta_items: [{ producto_id: p(7), cantidad: 10, precio_unitario: 24000 }], pagos: [{ id: 'g1', venta_id: 'v4', monto: 100000, forma_pago: 'transferencia', cuenta_destino: 'plitt', estado: 'verificado', nota: 'Anticipo', hecho_en: hace(24 * 20) }] },
    { id: 'v5', canal: 'distribuidor', distribuidor_id: 'd1', forma_pago: 'abonos', estado_pago: 'verificado', total: 88000, cliente: null, pagar_antes: dia(15), hecha_en: hace(24 * 4), bodega_id: 'b2', venta_items: [{ producto_id: p(5), cantidad: 2, precio_unitario: 44000 }], pagos: [] },
    { id: 'v6', canal: 'directa', forma_pago: 'abonos', estado_pago: 'verificado', total: 59800, cliente: 'Familiar de ejemplo', pagar_antes: null, hecha_en: hace(30), bodega_id: 'b2', venta_items: [{ producto_id: p(0), cantidad: 2, precio_unitario: 29900 }], pagos: [{ id: 'g2', venta_id: 'v6', monto: 30000, forma_pago: 'transferencia', cuenta_destino: 'martin', estado: 'por_verificar', nota: null, hecho_en: hace(30) }] }
  ];

  window.PLITT_DEMO = {
    pago(id, estado) { ventas.forEach((v) => (v.pagos || []).forEach((x) => { if (x.id === id) x.estado = estado; })); },
    cache() {
      const stock = [];
      productos.forEach((pr, i) => bodegas.forEach((b, j) => stock.push({ producto_id: pr.id, bodega_id: b.id, stock: j === 0 ? [2, 12, 9, 14, 6, 8, 3, 20, 11, 0, 150, 40, 60, 200, 200, 300][i] : j === 1 ? 10 : 4 })));
      productos.forEach((pr, i) => stock.push({ producto_id: pr.id, bodega_id: 'cd1', stock: [6, 0, 0, 0, 0, 0, 4, 5][i] || 0 }));
      const minimos = [];
      productos.forEach((pr) => bodegas.forEach((b, j) => minimos.push({ producto_id: pr.id, bodega_id: b.id, minimo: [10, 5, 3][j] })));
      const recetas = [['p0', 'p10', 1], ['p1', 'p10', 1], ['p2', 'p10', 1], ['p3', 'p10', 1], ['p4', 'p11', 1], ['p4', 'p10', 4], ['p7', 'p12', 1, false], ['p7', 'p13', 1], ['p7', 'p14', 1], ['p7', 'p15', 1]].map(([producto_id, insumo_id, cantidad, al]) => ({ producto_id, insumo_id, cantidad, al_proveedor: al !== false }));
      return { minimos, recetas, perfil: { nombre: 'Demostración', rol: 'admin', activo: true, email: 'demo' }, productos, bodegas, consignas, distribuidores, stock, guardado: new Date().toISOString() };
    },
    consulta(nombre) {
      if (nombre.startsWith('resumen:')) {
        const k = nombre.endsWith(':antes') ? 0.8 : 1; const n = (x) => Math.round(x * k);
        const productosR = [['shopify', 4, n(30)], ['shopify', 0, n(60)], ['restaurante', 7, n(70)], ['restaurante', 6, n(90)], ['whatsapp', 5, n(25)], ['whatsapp', 8, n(20)], ['distribuidor', 7, n(10)], ['distribuidor', 5, n(2)], ['directa', 0, n(2)]]
          .map(([canal, i, unidades]) => ({ canal, producto_id: p(i), unidades, total: unidades * window.App.U.precioCanal(productos[i], canal) }));
        const canales = ['shopify', 'restaurante', 'whatsapp', 'distribuidor', 'directa'].map((canal) => ({ canal, ventas: n({ shopify: 61, restaurante: 78, whatsapp: 27, distribuidor: 2, directa: 1 }[canal]), total: productosR.filter((x) => x.canal === canal).reduce((t, x) => t + x.total, 0) }));
        return { canales, productos: productosR, distribuidores: [{ distribuidor_id: 'd1', ventas: 2, total: 328000 }], cobros: [{ forma_pago: 'pasarela', cuenta_destino: null, total: n(5100000) }, { forma_pago: 'efectivo', cuenta_destino: null, total: n(2800000) }, { forma_pago: 'transferencia', cuenta_destino: 'plitt', total: n(900000) }, { forma_pago: 'transferencia', cuenta_destino: 'martin', total: n(1800000) }] };
      }
      const datos = {
        ritmo: { dias: 28, productos: [[0, 28], [4, 14], [5, 28], [7, 56]].map(([i, unidades]) => ({ producto_id: p(i), unidades })) },
        ventas, ventasDist: ventas.filter((v) => v.canal === 'distribuidor'),
        cartera: ventas.filter((v) => v.forma_pago === 'abonos' && v.estado_pago !== 'rechazado').map((v) => { const ps = v.pagos.filter((x) => x.estado !== 'rechazado'); const abonado = ps.reduce((t, x) => t + x.monto, 0); return { ...v, abonado, por_verificar: ps.filter((x) => x.estado === 'por_verificar').reduce((t, x) => t + x.monto, 0), saldo: v.total - abonado }; }),
        ventasMes: [
          { canal: 'shopify', forma_pago: 'pasarela', total: 6230000, num_ventas: 61 },
          { canal: 'restaurante', forma_pago: 'efectivo', total: 2150000, num_ventas: 48 },
          { canal: 'restaurante', forma_pago: 'transferencia', cuenta_destino: 'plitt', total: 1760000, num_ventas: 30 },
          { canal: 'whatsapp', forma_pago: 'transferencia', cuenta_destino: 'martin', total: 2340000, num_ventas: 27 }
        ],
        tope: [{ anio: new Date().getFullYear(), acumulado: 12480000, tope: 183309000, pct_usado: 6.8 }],
        meta: [{ clave: 'meta_ventas_mes', valor: 20000000 }],
        costos: productos.map((pr) => ({ producto_id: pr.id, costo_unitario: pr.costo, pvp: pr.pvp, margen_pct: pr.pvp ? Math.round((pr.pvp - pr.costo) / pr.pvp * 1000) / 10 : null, verificado: false, nota: 'Costo por verificar', vigente_desde: '2026-12-10' })),
        ops: [{ id: 'op1', codigo: 'OP-001', proveedor: 'Ecogranja Primavera S.A.S. BIC', estado: 'borrador', valor_antes_iva: 14301000, anticipo: 7150500, anticipo_pagado: false, saldo_pagado: false, fecha_orden: '2026-11-19', entrega_estimada: null, nota: 'Sin enviar. Entrega estimada hacia el 2-ene-2027 (sin verificar).', op_items: [{ producto_id: 'p0', cantidad: 100 }, { producto_id: 'p4', cantidad: 20 }, { producto_id: 'p7', cantidad: 50 }] }],
        usuarios: [
          { id: 'u1', nombre: 'Demostración', email: 'demo', rol: 'admin', activo: true },
          { id: 'u2', nombre: 'Persona nueva', email: 'nueva@ejemplo.com', rol: 'lectura', activo: false }
        ]
      };
      return datos[nombre] ?? [];
    }
  };
})();
