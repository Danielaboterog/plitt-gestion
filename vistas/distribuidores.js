// Distribuidores: datos, saldo, abonos, y lo que tienen en consignación.
(function () {
  const V = (window.Vistas = window.Vistas || {});
  const st = { ventas: null, movs: [], error: null, abierto: null, form: null, buscar: '' };
  const CAMPOS = 'id, canal, forma_pago, cuenta_destino, estado_pago, total, cliente, hecha_en, bodega_id, distribuidor_id, pagar_antes, venta_items(producto_id, cantidad, precio_unitario), pagos(id, venta_id, monto, forma_pago, cuenta_destino, estado, nota, hecho_en)';

  async function cargar() {
    const S = window.Store;
    try { st.ventas = await S.consulta('ventasDist', (sb) => sb.from('ventas').select(CAMPOS).eq('canal', 'distribuidor').order('hecha_en', { ascending: false }).limit(1000)) || [];
      const lugares = (S.cache.consignas || []).map((b) => b.id);
      st.movs = await S.consulta('consignaMovs', (sb) => sb.from('movimientos').select('id, producto_id, bodega_id, tipo, cantidad, nota, hecho_en').in('bodega_id', lugares).in('tipo', ['traslado_entrada', 'traslado_salida']).order('hecho_en', { ascending: false }).limit(1000)) || []; st.error = null; }
    catch (e) { st.error = window.App.U.errorMsg(e); }
    window.App.render();
  }
  const ventasDe = (id) => { const S = window.Store; return [...S.ventasLocales(st.ventas), ...(st.ventas || [])].filter((x) => x.distribuidor_id === id && x.estado_pago !== 'rechazado'); };
  // Lo que tiene en consignación: [{ p, n }]
  const consignado = (id) => { const S = window.Store; const b = S.consignaDe(id); return b ? S.cache.productos.map((p) => ({ p, n: S.stockDe(p.id, b) })).filter((x) => x.n !== 0) : []; };
  // Entregas y devoluciones, incluidas las que no han subido. La nota dice de qué bodega salió o a cuál volvió.
  function entregas(id) {
    const S = window.Store; const b = S.consignaDe(id); if (!b) return [];
    const locales = S.outbox.filter((o) => o.tipo === 'movimiento' && !st.movs.some((m) => m.id === o.mov.id)).map((o) => ({ ...o.mov, local: true }));
    const grupos = {};
    [...locales, ...st.movs].filter((m) => m.bodega_id === b && m.tipo.startsWith('traslado')).forEach((m) => {
      const g = (grupos[m.hecho_en.slice(0, 16) + m.tipo + m.nota] ??= { ...m, items: [] }); g.items.push(m);
    });
    return Object.values(grupos).sort((x, y) => (x.hecho_en < y.hecho_en ? 1 : -1));
  }
  function resumen(id) {
    const S = window.Store; const vs = ventasDe(id); const cuentas = vs.map((x) => S.cuentaDe(x));
    return { vendido: vs.reduce((t, x) => t + x.total, 0), ventas: vs.length, saldo: cuentas.reduce((t, c) => t + c.saldo, 0), vencido: cuentas.filter((c) => c.vencida).reduce((t, c) => t + c.saldo, 0),
      porVerificar: cuentas.reduce((t, c) => t + c.porVerificar, 0), consignadas: consignado(id).reduce((t, x) => t + x.n, 0) };
  }

  function formDatos(d) {
    const { U } = window.App; const x = d || {};
    const campo = (et, n, extra = '') => `<label class="campo">${et}<input type="text" name="${n}" value="${U.esc(x[n] ?? '')}" autocomplete="off" ${extra}></label>`;
    return `<form class="tarjeta-form" data-form="datos">
      <h2>${d ? 'Editar distribuidor' : 'Nuevo distribuidor'}</h2>
      <div class="dos">${campo('Nombre o negocio', 'nombre', 'required maxlength="80"')}${campo('Persona de contacto', 'contacto', 'maxlength="80"')}</div>
      <div class="dos">${campo('Teléfono o WhatsApp', 'telefono', 'inputmode="tel" maxlength="30"')}${campo('Ciudad', 'ciudad', 'maxlength="60"')}</div>
      <div class="dos">${campo('NIT o cédula', 'documento', 'maxlength="30"')}${campo('Correo', 'correo', 'inputmode="email" maxlength="120"')}</div>
      <label class="campo">Descuento sobre el PVP (%)<input type="text" inputmode="decimal" name="descuento_pct" value="${U.paraCampo(Number(x.descuento_pct ?? 20))}" required></label>
      <p class="ayuda">El precio resultante se redondea al siguiente mil. Cambiarlo no afecta las ventas ya registradas.</p>
      ${campo('Nota', 'nota', 'maxlength="300"')}
      ${d ? `<label class="check"><input type="checkbox" name="activo"${d.activo ? ' checked' : ''}> Activo (aparece al registrar ventas)</label>` : ''}
      <div class="acciones"><button type="button" class="btn btn-borde" data-accion="cerrar">Cancelar</button><button type="submit" class="btn btn-primario">Guardar</button></div>
    </form>`;
  }

  function formAbono(d, r) {
    const { U } = window.App;
    return `<form class="tarjeta-form" data-form="abono">
      <h2>Registrar abono · ${U.esc(d.nombre)}</h2>
      <p class="ayuda">Debe ${U.pesos(r.saldo)}. El abono se aplica primero a la venta más antigua. Para abonar a una venta específica, hazlo desde «Ventas».</p>
      ${U.camposPago(r.saldo)}
      <div class="acciones"><button type="button" class="btn btn-borde" data-accion="cerrar">Cancelar</button><button type="submit" class="btn btn-primario">Guardar abono</button></div>
    </form>`;
  }

  function formConsigna(d, entrega) {
    const { U } = window.App; const S = window.Store;
    const filas = entrega ? S.cache.productos.filter((p) => U.seVendeEn(p, 'distribuidor')).map((p) => ({ p, sub: S.cache.bodegas.map((b) => `${b.nombre.replace('Bodega ', '')}: ${S.stockDe(p.id, b.id)}`).join(' · ') }))
      : consignado(d.id).filter((x) => x.n > 0).map(({ p, n }) => ({ p, sub: `Tiene ${n}` }));
    const normal = S.cache.bodegas.find((b) => b.nombre.includes('155A'))?.id;
    return `<form class="tarjeta-form" data-form="${entrega ? 'entregar' : 'devolver'}">
      <h2>${entrega ? 'Entregar en consignación' : 'Devolución de consignación'} · ${U.esc(d.nombre)}</h2>
      <p class="ayuda">${entrega ? 'No es una venta: los productos siguen siendo de PLITT hasta que el distribuidor los venda.' : 'Lo que devuelve sin vender vuelve al inventario del lugar que elijas.'}</p>
      <label class="campo">${entrega ? '¿De qué bodega sale?' : '¿A qué bodega vuelve?'}<select name="bodega">${S.cache.bodegas.map((b) => `<option value="${b.id}"${b.id === normal ? ' selected' : ''}>${U.esc(b.nombre)}</option>`).join('')}</select></label>
      <div class="lista" style="margin-top:14px">${filas.map(({ p, sub }) => `<label class="fila"><span class="fila-txt"><span class="nombre">${U.esc(p.nombre)} ${U.esc(p.presentacion)}</span><span class="sub">${sub}</span></span><input type="text" class="input-min" name="c_${p.id}" inputmode="numeric" autocomplete="off" placeholder="0" aria-label="Cantidad de ${U.esc(p.nombre)} ${U.esc(p.presentacion)}"></label>`).join('')}</div>
      <label class="campo">Nota<input type="text" name="nota" autocomplete="off"></label>
      <div class="acciones"><button type="button" class="btn btn-borde" data-accion="cerrar">Cancelar</button><button type="submit" class="btn btn-primario">Guardar</button></div>
    </form>`;
  }

  function ficha(d) {
    const { U } = window.App; const S = window.Store; const r = resumen(d.id); const cons = consignado(d.id); const vs = ventasDe(d.id);
    const vende = U.puede('admin', 'ventas'); const mueve = U.puede('admin', 'operaciones');
    const valor = cons.reduce((t, { p, n }) => t + (p.pvp ? n * U.precioCanal(p, 'distribuidor', Number(d.descuento_pct)) : 0), 0);
    const datos = [d.contacto, d.telefono, d.ciudad, d.documento, d.correo].filter(Boolean).map(U.esc).join(' · ');
    return `
      <button type="button" class="btn-texto" data-accion="volver">← Todos los distribuidores</button>
      ${st.form === 'editar' ? formDatos(d) : st.form === 'abono' ? formAbono(d, r) : st.form === 'entregar' ? formConsigna(d, true) : st.form === 'devolver' ? formConsigna(d, false) : `
      <section class="tarjeta" style="margin-bottom:16px">
        <div class="tarjeta-cab"><span class="nombre" style="font-size:20px">${U.esc(d.nombre)}</span>${vende ? '<button type="button" class="btn-texto" data-accion="editar">Editar</button>' : ''}</div>
        <p class="sub" style="margin:4px 0">${datos || 'Sin datos de contacto'}</p>
        <p class="sub" style="margin:4px 0">Descuento ${U.paraCampo(Number(d.descuento_pct))} %${d.activo ? '' : ' · <strong>inactivo</strong>'}${d.nota ? ' · ' + U.esc(d.nota) : ''}</p>
        <div class="acciones-izq">
          ${vende && d.activo ? '<button type="button" class="btn btn-primario" data-accion="vender">Vender</button>' : ''}
          ${vende && r.saldo > 0 ? '<button type="button" class="btn btn-secundario" data-accion="abono">Registrar abono</button>' : ''}
          ${mueve && d.activo ? '<button type="button" class="btn btn-borde" data-accion="entregar">Entregar en consignación</button>' : ''}
        </div>
      </section>`}
      <section class="kpis">
        <div class="kpi${r.saldo > 0 ? ' kpi-oscuro' : ''}"><span class="kpi-et">Saldo pendiente</span><span class="kpi-num">${U.pesos(r.saldo)}</span><span class="kpi-pie">${r.vencido ? `${U.pesos(r.vencido)} vencido` : r.saldo > 0 ? 'Nada vencido' : 'Al día'}${r.porVerificar ? ` · ${U.pesos(r.porVerificar)} abonado por verificar` : ''}</span></div>
        <div class="kpi"><span class="kpi-et">Comprado</span><span class="kpi-num">${U.pesos(r.vendido)}</span><span class="kpi-pie">${r.ventas} ${r.ventas === 1 ? 'venta' : 'ventas'} en total</span></div>
        <div class="kpi"><span class="kpi-et">En consignación</span><span class="kpi-num">${r.consignadas} <small>unid.</small></span><span class="kpi-pie">${valor ? U.pesos(valor) + ' a su precio' : 'Nada entregado'}</span></div>
      </section>
      <section style="margin-bottom:24px"><h2>En consignación</h2>
        ${cons.length ? `<div class="lista">${cons.map(({ p, n }) => `<div class="fila"><div class="fila-txt"><span class="nombre">${U.esc(p.nombre)} ${U.esc(p.presentacion)}</span></div><span class="numero${n < 0 ? ' neg' : ''}">${n}</span></div>`).join('')}</div>
        ${st.form ? '' : `<div class="acciones-izq">${vende && d.activo ? '<button type="button" class="btn btn-secundario" data-accion="vendio">Registrar lo que vendió</button>' : ''}${mueve ? '<button type="button" class="btn btn-borde" data-accion="devolver">Devolución</button>' : ''}</div>`}` : U.sinDatos('No tiene productos en consignación.')}
      </section>
      ${entregas(d.id).length ? `<section style="margin-bottom:24px"><h2>Entregas y devoluciones</h2>
        <div class="lista">${entregas(d.id).slice(0, 30).map((g) => `<div class="fila"><div class="fila-txt"><span class="nombre">${U.fecha(g.hecho_en, false)} · ${U.esc(g.nota || (g.tipo === 'traslado_entrada' ? 'Entrega' : 'Devolución'))}</span><span class="sub">${g.items.map((i) => `${Math.abs(i.cantidad)} × ${U.esc(U.nombreProd(i.producto_id))}`).join(', ')}${g.local ? ' · sin subir' : ''}</span></div></div>`).join('')}</div></section>` : ''}
      <section><h2>Ventas y pagos</h2>
        <div class="lista">${vs.map((x) => { const c = S.cuentaDe(x); return `<div class="venta-fila"><div class="venta-detalle" style="border:none;background:#fff;padding-top:12px">
          <div class="op-cab"><span class="nombre">${U.fecha(x.hecha_en, false)} · ${U.pesos(x.total)}</span>${U.estadoCuenta(c)}</div>
          <p class="sub">${x.venta_items.map((i) => `${i.cantidad} × ${U.esc(U.nombreProd(i.producto_id))}`).join(', ')}${x.bodega_id === S.consignaDe(d.id) ? ' · salió de su consignación' : ` · salió de ${U.esc(U.bodega(x.bodega_id))}`}${x.local ? ' · sin subir' : ''}</p>
          ${U.listaPagos(c)}
          ${c.saldo > 0 ? `<p class="sub"><strong>Saldo ${U.pesos(c.saldo)}</strong>${x.pagar_antes ? ` · pagar antes del ${U.fecha(x.pagar_antes + 'T12:00', false)}` : ''}</p>` : ''}
        </div></div>`; }).join('') || U.sinDatos('Todavía no tiene ventas.')}</div>
      </section>`;
  }

  V.distribuidores = {
    titulo: 'Distribuidores',
    cargar,
    // Con un formulario abierto, la sincronización de fondo no redibuja: se perdería lo escrito.
    ocupada: () => !!st.form,
    html() {
      const { U } = window.App; const S = window.Store;
      if (st.error) return U.sinDatos('No se pudo cargar: ' + U.esc(st.error));
      if (!st.ventas) return U.cargando;
      const d = st.abierto && U.distribuidor(st.abierto);
      if (d) return ficha(d);
      const q = st.buscar.trim().toLowerCase();
      const lista = (S.cache.distribuidores || []).filter((x) => !q || [x.nombre, x.contacto, x.ciudad].join(' ').toLowerCase().includes(q)).map((x) => ({ x, r: resumen(x.id) }))
        .sort((a, b) => Number(b.x.activo) - Number(a.x.activo) || b.r.saldo - a.r.saldo || a.x.nombre.localeCompare(b.x.nombre));
      const deben = lista.reduce((t, { r }) => t + r.saldo, 0);
      return `
        <div class="barra"><span class="sub">${lista.length ? `Te deben ${U.pesos(deben)}` : ''}</span>${U.puede('admin', 'ventas') && !st.form ? '<button type="button" class="btn btn-secundario" data-accion="nuevo">+ Nuevo distribuidor</button>' : ''}</div>
        ${st.form === 'nuevo' ? formDatos(null) : `<label class="buscar"><span class="sr">Buscar</span><input type="search" placeholder="Buscar distribuidor" value="${U.esc(st.buscar)}" data-foco="buscar-dist"></label>`}
        <div class="lista">${lista.map(({ x, r }) => `<div class="venta-fila"><button type="button" class="venta-cab" data-abrir="${x.id}">
          <span class="fila-txt"><span class="nombre">${U.esc(x.nombre)}${x.activo ? '' : ' (inactivo)'}</span><span class="sub">${[x.ciudad && U.esc(x.ciudad), `${r.ventas} ${r.ventas === 1 ? 'venta' : 'ventas'}`, r.consignadas ? `${r.consignadas} en consignación` : ''].filter(Boolean).join(' · ')}</span></span>
          <strong class="monto">${U.pesos(r.saldo)}</strong><span class="estado ${r.vencido ? 'e-bajo' : r.saldo > 0 ? 'e-pendiente' : 'e-ok'}">${r.vencido ? 'Vencido' : r.saldo > 0 ? 'Debe' : 'Al día'}</span>
        </button></div>`).join('') || U.sinDatos(q ? 'No hay distribuidores con ese nombre.' : 'Todavía no hay distribuidores. Crea el primero con «+ Nuevo distribuidor».')}</div>`;
    },
    input(el) { if (el.dataset.foco === 'buscar-dist') st.buscar = el.value; else return false; },
    click(d) {
      const arriba = () => window.scrollTo(0, 0);
      if (d.abrir) { st.abierto = d.abrir; st.form = null; arriba(); }
      else if (d.accion === 'volver') { st.abierto = null; st.form = null; arriba(); }
      else if (d.accion === 'cerrar') st.form = null;
      else if (d.accion === 'vender' || d.accion === 'vendio') { window.Vistas.venta.preparar(st.abierto, d.accion === 'vender' ? 'firme' : 'consignacion'); location.hash = '#venta'; return false; }
      else if (['nuevo', 'editar', 'abono', 'entregar', 'devolver'].includes(d.accion)) { st.form = d.accion; arriba(); }
      else return false;
    },
    async submit(nombre, f) {
      const S = window.Store; const { U, toast } = window.App;
      const limpio = (k) => String(f.get(k) || '').trim().replace(/\s+/g, ' ') || null;
      const d = U.distribuidor(st.abierto);
      if (nombre === 'datos') {
        const nuevo = st.form === 'nuevo';
        const fila = { nombre: limpio('nombre'), contacto: limpio('contacto'), telefono: limpio('telefono'), ciudad: limpio('ciudad'), documento: limpio('documento'), correo: limpio('correo'), nota: limpio('nota'), descuento_pct: U.numero(f.get('descuento_pct'), 'descuento', 2) };
        if (!fila.nombre || fila.nombre.length < 2) throw new Error('Escribe el nombre del distribuidor.');
        if (fila.descuento_pct === null || fila.descuento_pct >= 100) throw new Error('El descuento va de 0 a 99 %.');
        const clave = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        if ((S.cache.distribuidores || []).some((x) => x.id !== d?.id && clave(x.nombre) === clave(fila.nombre))) throw new Error('Ya existe un distribuidor con ese nombre.');
        if (nuevo) fila.id = S.uuid(); else fila.activo = f.get('activo') === 'on';
        if (!nuevo && !fila.activo && d.activo) { const r = resumen(d.id); if ((r.saldo > 0 || r.consignadas) && !confirm(`${d.nombre} todavía ${[r.saldo > 0 && `debe ${U.pesos(r.saldo)}`, r.consignadas && `tiene ${r.consignadas} unidades en consignación`].filter(Boolean).join(' y ')}. ¿Desactivarlo de todas formas?`)) throw new Error('No se guardó el cambio.'); }
        await S.enLinea((sb) => (nuevo ? sb.from('distribuidores').insert(fila) : sb.from('distribuidores').update(fila).eq('id', d.id)));
        if (S.demo) { const cc = S.cache; if (nuevo) { cc.distribuidores.push({ activo: true, ...fila }); cc.consignas.push({ id: 'c' + fila.id, nombre: 'Consignación · ' + fila.nombre, distribuidor_id: fila.id }); } else Object.assign(cc.distribuidores.find((x) => x.id === d.id), fila); S.cache = cc; }
        if (nuevo) st.abierto = fila.id;
        st.form = null; toast(nuevo ? `Distribuidor «${fila.nombre}» creado` : 'Distribuidor actualizado');
        return;
      }
      if (nombre === 'abono') {
        const pago = U.leerPago(f); const pendientes = ventasDe(d.id).map((x) => ({ x, saldo: S.cuentaDe(x).saldo })).filter((p) => p.saldo > 0).sort((a, b) => (a.x.hecha_en < b.x.hecha_en ? -1 : 1));
        const deuda = pendientes.reduce((t, p) => t + p.saldo, 0);
        if (pago.monto > deuda) throw new Error(`Solo debe ${U.pesos(deuda)}. El abono no puede ser mayor.`);
        let queda = pago.monto; let n = 0;
        for (const p of pendientes) { if (!queda) break; const monto = Math.min(queda, p.saldo); S.guardarPago({ ...pago, monto, venta_id: p.x.id }); queda -= monto; n += 1; }
        toast(`Abono de ${U.pesos(pago.monto)} guardado${n > 1 ? `, repartido en ${n} ventas` : ''}`);
      } else {
        const entrega = nombre === 'entregar'; const casa = f.get('bodega'); const consigna = S.consignaDe(d.id);
        if (!consigna) throw new Error('Falta sincronizar este distribuidor. Abre la app con internet e intenta de nuevo.');
        const filas = [];
        for (const [k, t] of f.entries()) if (k.startsWith('c_')) { const q = U.numero(t, U.nombreProd(k.slice(2))) || 0; if (q) filas.push({ id: k.slice(2), q }); }
        if (!filas.length) throw new Error('Escribe al menos una cantidad.');
        const [de, a] = entrega ? [casa, consigna] : [consigna, casa];
        const faltan = filas.filter((x) => x.q > S.stockDe(x.id, de)).map((x) => U.nombreProd(x.id));
        if (faltan.length && !entrega) throw new Error(`No puede devolver más de lo que tiene: ${faltan.join(', ')}.`);
        if (faltan.length && !confirm(`Según la app no alcanza en ${U.bodega(de)}: ${faltan.join(', ')}. ¿Guardar de todas formas?`)) return false;
        const extra = String(f.get('nota') || '').trim();
        const nota = `${entrega ? `Entrega a ${d.nombre} · salió de` : `Devolución de ${d.nombre} · volvió a`} ${U.bodega(casa)}${extra ? ' · ' + extra : ''}`;
        filas.forEach((x) => { S.guardarMovimiento({ producto_id: x.id, bodega_id: de, tipo: 'traslado_salida', cantidad: -x.q, nota }); S.guardarMovimiento({ producto_id: x.id, bodega_id: a, tipo: 'traslado_entrada', cantidad: x.q, nota }); });
        toast(`${filas.reduce((t, x) => t + x.q, 0)} unidades ${entrega ? 'entregadas · salieron de' : 'devueltas · vuelven a'} ${U.bodega(casa)}`);
      }
      st.form = null;
      await S.sync();
      if (!S.demo) await cargar();
    }
  };
})();
