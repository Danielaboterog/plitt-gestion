// Productos y costos. Todos ven PVP y stock; solo Admin ve y cambia costos y márgenes.
// Cada cambio de costo o PVP queda como una fila nueva (historial).
(function () {
  const V = (window.Vistas = window.Vistas || {});
  const st = { costos: null, error: null, editar: null, buscar: '', historial: null };

  async function cargar() {
    const S = window.Store;
    if (S.rol !== 'admin') { window.App.render(); return; }
    try {
      st.costos = await S.consulta('costos', (sb) => sb.from('costo_vigente').select('producto_id, costo_unitario, pvp, margen_pct, verificado, nota, vigente_desde'));
      st.error = null;
    } catch (e) { st.error = window.App.U.errorMsg(e); }
    window.App.render();
  }

  V.productos = {
    titulo: 'Productos y costos',
    roles: ['admin', 'operaciones', 'lectura'],
    cargar,
    html() {
      const { U } = window.App; const S = window.Store; const admin = S.rol === 'admin';
      if (admin && st.error) return U.sinDatos('No se pudieron cargar los costos: ' + U.esc(st.error));
      if (admin && !st.costos) return U.cargando;
      const costo = (id) => (st.costos || []).find((c) => c.producto_id === id);
      const q = st.buscar.trim().toLowerCase();
      const prods = S.cache.productos.filter((p) => !q || (p.nombre + ' ' + p.presentacion + ' ' + p.sku).toLowerCase().includes(q));
      const sinVerificar = admin ? (st.costos || []).filter((c) => !c.verificado).length : 0;
      return `
        ${admin && sinVerificar ? `<div class="aviso-suave">${sinVerificar} costos marcados «por verificar». Al confirmarlos, edítalos y marca «Costo verificado».</div>` : ''}
        ${st.editar ? formEditar(st.editar, costo(st.editar)) : ''}
        <label class="buscar"><span class="sr">Buscar producto</span><input type="search" placeholder="Buscar producto" value="${U.esc(st.buscar)}" data-foco="buscar-prod"></label>
        <div class="tabla-caja"><table class="t">
          <thead><tr>
            <th scope="col" style="width:${admin ? 30 : 46}%">Producto</th>
            <th scope="col" class="num" style="width:12%">PVP</th>
            ${admin ? '<th scope="col" class="num" style="width:12%">Costo</th><th scope="col" class="num" style="width:11%">Margen</th>' : ''}
            <th scope="col" class="num" style="width:9%">IVA</th>
            <th scope="col" class="num" style="width:${admin ? 9 : 12}%">Stock</th>
            <th scope="col" class="num" style="width:${admin ? 9 : 12}%">Mínimo</th>
            ${admin ? '<th scope="col" style="width:8%"><span class="sr">Editar</span></th>' : ''}
          </tr></thead>
          <tbody>${prods.map((p) => { const c = costo(p.id); const m = c ? Number(c.margen_pct) : null; return `<tr>
            <th scope="row"><span class="nombre">${U.esc(p.nombre)} ${U.esc(p.presentacion)}</span><span class="sub bloque-sub">${U.esc(p.sku)}${admin && c && !c.verificado ? ' · <span class="marca">por verificar</span>' : ''}</span></th>
            <td class="num">${U.pesos(p.pvp)}</td>
            ${admin ? `<td class="num">${c ? U.pesos(c.costo_unitario) : '—'}</td><td class="num"><span class="${m !== null && m < 30 ? 'margen-bajo' : ''}">${m !== null ? m.toLocaleString('es-CO') + '%' : '—'}</span></td>` : ''}
            <td class="num">${Number(p.tasa_iva)}%</td>
            <td class="num">${S.stockTotal(p.id)}</td>
            <td class="num">${p.stock_minimo || '—'}</td>
            ${admin ? `<td><button type="button" class="btn-texto" data-editar="${p.id}" aria-label="Editar ${U.esc(p.nombre)} ${U.esc(p.presentacion)}">Editar</button></td>` : ''}
          </tr>`; }).join('')}</tbody>
        </table></div>
        <p class="pie-nota">Margen = (PVP − costo) / PVP. No descuenta comisión de pasarela ni la reserva de IVA. Stock = suma de todas las bodegas.</p>`;
    },
    input(el) { if (el.dataset.foco === 'buscar-prod') st.buscar = el.value; else return false; },
    async click(d) {
      if (d.editar) { st.editar = d.editar; st.historial = null; cargarHistorial(d.editar); window.scrollTo(0, 0); }
      else if (d.accion === 'cerrar') st.editar = null;
      else return false;
    },
    async submit(nombre, f) {
      const S = window.Store; const { toast, U } = window.App;
      const p = U.producto(st.editar); const c = (st.costos || []).find((x) => x.producto_id === st.editar);
      const pvp = parseInt(String(f.get('pvp')).replace(/\D/g, ''), 10);
      const costo = parseInt(String(f.get('costo')).replace(/\D/g, ''), 10);
      const minimo = parseInt(f.get('minimo'), 10) || 0;
      const verificado = f.get('verificado') === 'on';
      const nota = f.get('nota') || null;
      if (!pvp || Number.isNaN(costo)) throw new Error('Revisa el PVP y el costo.');
      if (pvp % 1000 !== 900 && !confirm('La regla de PLITT es que los precios terminen en 900. ¿Guardar de todas formas?')) return;
      const cambioPrecio = !c || c.costo_unitario !== costo || c.pvp !== pvp || c.verificado !== verificado || (c.nota || null) !== nota;
      await S.enLinea((sb) => Promise.all([
        sb.from('productos').update({ pvp, stock_minimo: minimo }).eq('id', p.id),
        cambioPrecio ? sb.from('costos_producto').insert({ producto_id: p.id, costo_unitario: costo, pvp, verificado, nota, fuente: 'App PLITT' }) : null
      ]));
      if (S.demo) { const cc = S.cache; Object.assign(cc.productos.find((x) => x.id === p.id), { pvp, stock_minimo: minimo }); S.cache = cc; if (c) Object.assign(c, { costo_unitario: costo, pvp, verificado, nota, margen_pct: Math.round((pvp - costo) / pvp * 1000) / 10 }); }
      st.editar = null;
      toast('Producto actualizado');
      if (!S.demo) await cargar();
    }
  };

  async function cargarHistorial(id) {
    const S = window.Store;
    if (S.demo || !S.online) { st.historial = []; window.App.render(); return; }
    const { data } = await S.sb.from('costos_producto').select('costo_unitario, pvp, verificado, nota, creado_en').eq('producto_id', id).order('creado_en', { ascending: false }).limit(10);
    st.historial = data || []; window.App.render();
  }

  function formEditar(id, c) {
    const { U } = window.App; const p = U.producto(id);
    return `<form class="tarjeta-form" data-form="producto">
      <h2>${U.esc(p.nombre)} ${U.esc(p.presentacion)}</h2>
      <div class="dos">
        <label class="campo">PVP<input type="text" inputmode="numeric" name="pvp" value="${p.pvp}" required></label>
        <label class="campo">Costo unitario<input type="text" inputmode="numeric" name="costo" value="${c?.costo_unitario ?? ''}" required></label>
      </div>
      <div class="dos">
        <label class="campo">Stock mínimo<input type="number" name="minimo" min="0" step="1" value="${p.stock_minimo || 0}"></label>
        <label class="campo">Nota<input type="text" name="nota" value="${U.esc(c?.nota || '')}" autocomplete="off"></label>
      </div>
      <label class="check"><input type="checkbox" name="verificado"${c?.verificado ? ' checked' : ''}> Costo verificado</label>
      ${st.historial?.length ? `<details class="historial"><summary>Historial de precios (${st.historial.length})</summary><ul>${st.historial.map((h) => `<li>${U.fecha(h.creado_en, false)} · costo ${U.pesos(h.costo_unitario)} · PVP ${U.pesos(h.pvp)}${h.verificado ? ' · verificado' : ''}${h.nota ? ' · ' + U.esc(h.nota) : ''}</li>`).join('')}</ul></details>` : ''}
      <div class="acciones"><button type="button" class="btn btn-borde" data-accion="cerrar">Cancelar</button><button type="submit" class="btn btn-primario">Guardar</button></div>
    </form>`;
  }
})();
