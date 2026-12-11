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
  const bodegas = [{ id: 'b1', nombre: 'Bodega El Carmelo' }, { id: 'b2', nombre: 'Bodega 155A' }, { id: 'b3', nombre: 'Tienda Restaurante' }];
  const hace = (d) => new Date(Date.now() - d * 3600e3).toISOString();
  const p = (i) => productos[i].id;

  window.PLITT_DEMO = {
    cache() {
      const stock = [];
      productos.forEach((pr, i) => bodegas.forEach((b, j) => stock.push({ producto_id: pr.id, bodega_id: b.id, stock: j === 0 ? [2, 12, 9, 14, 6, 8, 3, 20, 11, 0, 150, 40, 60, 200, 200, 300][i] : j === 1 ? 10 : 4 })));
      const minimos = [];
      productos.forEach((pr) => bodegas.forEach((b, j) => minimos.push({ producto_id: pr.id, bodega_id: b.id, minimo: [10, 5, 3][j] })));
      const recetas = [['p0', 'p10', 1], ['p1', 'p10', 1], ['p2', 'p10', 1], ['p3', 'p10', 1], ['p4', 'p11', 1], ['p4', 'p10', 4], ['p7', 'p12', 1, false], ['p7', 'p13', 1], ['p7', 'p14', 1], ['p7', 'p15', 1]].map(([producto_id, insumo_id, cantidad, al]) => ({ producto_id, insumo_id, cantidad, al_proveedor: al !== false }));
      return { minimos, recetas, perfil: { nombre: 'Demostración', rol: 'admin', activo: true, email: 'demo' }, productos, bodegas, stock, guardado: new Date().toISOString() };
    },
    consulta(nombre) {
      const ventas = [
        { id: 'v1', canal: 'whatsapp', forma_pago: 'transferencia', cuenta_destino: 'martin', estado_pago: 'por_verificar', total: 59800, cliente: 'Cliente de ejemplo', hecha_en: hace(2), bodega_id: 'b1', venta_items: [{ producto_id: p(7), cantidad: 2, precio_unitario: 29900 }] },
        { id: 'v2', canal: 'restaurante', forma_pago: 'efectivo', estado_pago: 'verificado', total: 41800, cliente: null, hecha_en: hace(5), bodega_id: 'b1', venta_items: [{ producto_id: p(0), cantidad: 1, precio_unitario: 29900 }, { producto_id: p(6), cantidad: 1, precio_unitario: 11900 }] },
        { id: 'v3', canal: 'shopify', forma_pago: 'pasarela', estado_pago: 'verificado', total: 109900, cliente: 'Pedido web #1001', hecha_en: hace(26), bodega_id: 'b2', venta_items: [{ producto_id: p(4), cantidad: 1, precio_unitario: 109900 }] }
      ];
      const datos = {
        ventas,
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
