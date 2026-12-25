// Núcleo de la app: sesión, navegación, marco y utilidades. Cada pantalla vive en vistas/*.js.
(function () {
  const S = window.Store;
  const $app = document.getElementById('app');

  const U = {
    esc: (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    pesos: (n) => '$' + Math.round(n || 0).toLocaleString('es-CO'),
    // Lee un número escrito a mano: la coma separa decimales y el punto separa miles (el punto se puede omitir).
    // Vacío = null. Si está mal escrito, avisa en vez de adivinar.
    numero(v, campo = 'valor', decimales = 0) {
      const t = String(v ?? '').replace(/[$\s]/g, '');
      if (!t) return null;
      const m = t.match(/^([1-9]\d{0,2}(?:\.\d{3})+|\d+)(?:,(\d+))?$/);
      if (!m) throw new Error(`No entiendo «${v}» en ${campo}. Usa la coma para decimales y el punto solo para miles: 25.300${decimales ? ' o 783,5' : ''}.`);
      const dec = (m[2] || '').replace(/0+$/, '');
      if (dec.length > decimales) throw new Error(`«${v}» en ${campo}: ${decimales ? `máximo ${decimales} decimales` : 'va sin decimales'}. La coma es para decimales; para miles usa el punto o nada.`);
      return Number(m[1].replace(/\./g, '') + (dec ? '.' + dec : ''));
    },
    // Número guardado → texto para un campo editable (coma decimal).
    paraCampo: (n) => String(n ?? '').replace('.', ','),
    millones: (n) => '$' + (Math.round((n || 0) / 100000) / 10).toLocaleString('es-CO') + ' M',
    fecha: (iso, conHora = true) => iso ? new Date(iso).toLocaleString('es-CO', conHora ? { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' }) : '—',
    producto: (id) => S.cache.productos.find((p) => p.id === id),
    nombreProd: (id) => { const p = U.producto(id); return p ? `${p.nombre} ${p.presentacion}` : 'Producto'; },
    bodega: (id) => [...S.cache.bodegas, ...(S.cache.consignas || [])].find((b) => b.id === id)?.nombre ?? '—',
    distribuidor: (id) => (S.cache.distribuidores || []).find((d) => d.id === id),
    // A quién se le vendió.
    comprador: (x) => (x.distribuidor_id ? U.distribuidor(x.distribuidor_id)?.nombre ?? 'Distribuidor' : x.cliente || ''),
    // En la tienda casi todo se paga en efectivo: el precio se cierra al siguiente mil (19.900 → 20.000) para no
    // devolver monedas, con cualquier forma de pago. Un precio ya cerrado no cambia. Los demás canales cobran el PVP.
    // Distribuidor: PVP menos su descuento (20 % normal), también cerrado al siguiente mil.
    precioCanal: (p, canal, descuento = 20) => {
      if (canal === 'restaurante') return Math.ceil(p.pvp / 1000) * 1000;
      if (canal === 'distribuidor') return Math.ceil(Math.round(p.pvp * (100 - descuento) / 100) / 1000) * 1000;
      return p.pvp;
    },
    // Los productos «solo Tienda» no se venden por los demás canales.
    seVendeEn: (p, canal) => p.tipo !== 'insumo' && (canal === 'restaurante' || !p.solo_tienda),
    CANAL: { restaurante: 'Tienda Restaurante', whatsapp: 'WhatsApp', shopify: 'Shopify', distribuidor: 'Distribuidor', directa: 'Venta directa' },
    PAGO: { efectivo: 'Efectivo', transferencia: 'Transferencia', pasarela: 'Pasarela web', abonos: 'Con abonos' },
    CUENTA: { plitt: 'cuenta PLITT', martin: 'cuenta Martín' },
    ROLES: { admin: 'Admin', operaciones: 'Operaciones', ventas: 'Ventas', lectura: 'Solo lectura' },
    // ---------- Abonos (ventas a distribuidores y directas) ----------
    estadoCuenta: (c) => { const [t, k] = c.saldo <= 0 ? ['Pagada', 'e-ok'] : c.vencida ? ['Vencida', 'e-bajo'] : c.abonado > 0 ? ['Con saldo', 'e-pendiente'] : ['Sin pagar', 'e-pendiente']; return `<span class="estado ${k}">${t}</span>`; },
    listaPagos: (c) => (c.pagos.length ? `<ul class="pagos">${c.pagos.map((p) => `<li><span>${U.fecha(p.hecho_en, false)} · ${U.PAGO[p.forma_pago]}${p.cuenta_destino ? ' a ' + U.CUENTA[p.cuenta_destino] : ''}${p.nota ? ' · ' + U.esc(p.nota) : ''}${p.local ? ' · sin subir' : p.estado === 'por_verificar' ? ' · <span class="marca">por verificar</span>' : p.estado === 'rechazado' ? ' · anulado' : ''}
      ${!p.local && U.puede('admin', 'operaciones') && p.estado !== 'rechazado' ? `<span class="pago-acc">${p.estado === 'por_verificar' ? `<button type="button" class="btn-texto" data-pagook="${p.id}">Pago recibido</button>` : ''}${p.estado === 'por_verificar' || U.puede('admin') ? `<button type="button" class="btn-texto" data-pagono="${p.id}">Anular abono</button>` : ''}</span>` : ''}</span><span class="${p.estado === 'rechazado' ? 'tachado' : ''}">${U.pesos(p.monto)}</span></li>`).join('')}</ul>` : '<p class="sub">Sin abonos todavía.</p>'),
    camposPago: (saldo) => `<div class="dos"><label class="campo">Valor<input type="text" name="monto" inputmode="numeric" autocomplete="off" required placeholder="Ej.: ${Math.round(saldo).toLocaleString('es-CO')}"></label>
      <label class="campo">¿Cómo pagó?<select name="forma" required><option value="">— Elige —</option><option value="efectivo">Efectivo</option><option value="plitt">Transferencia a cuenta PLITT</option><option value="martin">Transferencia a cuenta Martín</option></select></label></div>
      <label class="campo">Nota (opcional)<input type="text" name="nota" autocomplete="off" maxlength="200"></label>`,
    leerPago(f) {
      const monto = U.numero(f.get('monto'), 'valor del abono'); const forma = f.get('forma');
      if (!monto) throw new Error('Escribe el valor del abono.');
      if (!forma) throw new Error('Elige cómo pagó.');
      return { monto, forma_pago: forma === 'efectivo' ? 'efectivo' : 'transferencia', cuenta_destino: forma === 'efectivo' ? null : forma, nota: String(f.get('nota') || '').trim() };
    },
    puede: (...roles) => roles.includes(S.rol),
    opcion: (attr, val, actual, txt) => `<button type="button" class="opcion${actual === val ? ' activa' : ''}" aria-pressed="${actual === val}" data-${attr}="${U.esc(val)}">${txt}</button>`,
    pildora: (attr, val, actual, txt) => `<button type="button" class="pildora${actual === val ? ' activa' : ''}" aria-pressed="${actual === val}" data-${attr}="${U.esc(val)}">${txt}</button>`,
    cargando: '<p class="vacio">Cargando…</p>',
    sinDatos: (txt) => `<p class="vacio">${txt}</p>`,
    errorMsg: (e) => {
      const m = e?.message || String(e);
      if (/permission|policy|row-level/i.test(m)) return 'Tu perfil no tiene permiso para este cambio.';
      if (/fetch|network/i.test(m)) return 'Sin conexión con el servidor. Intenta de nuevo.';
      return m;
    }
  };

  const ui = { vista: null, bodega: null };

  const App = {
    ui, U, vistas: window.Vistas || {},
    menu() {
      return [
        ['tablero', 'Tablero'], ['venta', 'Registrar venta'], ['ventas', 'Ventas'], ['distribuidores', 'Distribuidores'], ['inventario', 'Inventario'],
        ['productos', 'Productos e insumos'], ['produccion', 'Producción'], ['usuarios', 'Usuarios']
      ].filter(([k]) => App.permitida(k));
    },
    permitida(k) { const v = App.vistas[k]; return v && (!v.roles || v.roles.includes(S.rol)); },

    toast(msg, error) {
      const t = document.getElementById('toast');
      t.textContent = msg; t.hidden = false; t.classList.toggle('toast-error', !!error);
      clearTimeout(App.toast.t); App.toast.t = setTimeout(() => (t.hidden = true), error ? 6000 : 3200);
    },

    selectorBodega() {
      const bs = S.cache.bodegas;
      if (!ui.bodega || !bs.find((b) => b.id === ui.bodega)) ui.bodega = bs[0]?.id;
      return `<div class="pildoras" role="group" aria-label="Bodega">${bs.map((b) => U.pildora('bodega', b.id, ui.bodega, U.esc(b.nombre.replace('Bodega ', '')))).join('')}</div>`;
    },

    estadoSync() {
      const n = S.outbox.length;
      if (S.demo) return `<span class="chip chip-borde">Modo demostración</span>`;
      if (!S.online) return `<span class="chip chip-borde">Sin conexión${n ? ` · ${n} por subir` : ''}</span>`;
      if (S.syncing) return `<span class="chip chip-sync"><span class="punto"></span>Sincronizando…</span>`;
      if (S.ultimoError) return `<button type="button" class="chip chip-error" data-app="ver-error">No se pudo subir${n ? ` · ${n} pendientes` : ''}</button>`;
      return `<span class="chip chip-sync"><span class="punto"></span>${n ? `${n} por subir` : 'Sincronizado'}</span>`;
    },

    marco(titulo, contenido) {
      const p = S.cache.perfil;
      const enlace = ([k, t]) => `<a href="#${k}" class="nav-item${ui.vista === k ? ' activo' : ''}"${ui.vista === k ? ' aria-current="page"' : ''}>${ui.vista === k ? '<span class="gota" aria-hidden="true"></span>' : ''}${t}</a>`;
      const menu = App.menu();
      const movil = menu.filter(([k]) => ['tablero', 'venta', 'inventario'].includes(k));
      return `
        <div class="marco">
          <nav class="lateral" aria-label="Menú principal">
            <img src="img/logo.svg" alt="PLITT" class="logo">
            <div class="nav-lista">${menu.map(enlace).join('')}</div>
            <div class="patron" aria-hidden="true"></div>
            <div class="usuario">
              <div class="avatar" aria-hidden="true">${U.esc((p?.nombre || '?')[0].toUpperCase())}</div>
              <div class="usuario-txt"><span>${U.esc(p?.nombre)}</span><small>${U.esc(U.ROLES[p?.rol] || '')}</small></div>
              <button type="button" class="btn-texto" data-app="salir">Salir</button>
            </div>
          </nav>
          <main class="contenido">
            <header class="cabecera">
              <img src="img/logo.svg" alt="PLITT" class="logo-movil">
              <h1>${titulo}</h1>
              <div class="sync">${App.estadoSync()}</div>
            </header>
            ${contenido}
          </main>
          <nav class="nav-movil" aria-label="Navegación" style="grid-template-columns: repeat(${movil.length + 1}, minmax(0, 1fr))">${movil.map(([k, t]) => enlace([k, t.replace('Registrar venta', 'Venta')])).join('')}${enlace(['mas', 'Más'])}</nav>
        </div>`;
    },

    render() {
      const v = App.vistas[ui.vista];
      if (!v) return;
      const activo = document.activeElement;
      const clave = activo?.dataset?.foco; const pos = activo?.selectionStart;
      const scroll = window.scrollY;
      $app.innerHTML = App.marco(v.titulo, v.html());
      if (clave) { const el = $app.querySelector(`[data-foco="${clave}"]`); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch { /* */ } } }
      window.scrollTo(0, scroll);
    },

    async route() {
      if (S.necesitaClave) return vistaClave();
      const ses = await S.session().catch(() => null);
      if (!ses) return vistaIngreso();
      if (!S.cache.perfil && S.online) { try { await S.refresh(); } catch (e) { return vistaIngreso('No se pudieron cargar tus datos: ' + U.errorMsg(e)); } }
      const p = S.cache.perfil;
      if (!p) return vistaIngreso(S.online ? 'No se encontró tu perfil.' : 'Sin conexión y sin datos guardados en este dispositivo.');
      if (!p.activo) return vistaPendiente();
      const pedida = location.hash.slice(1);
      const nueva = App.permitida(pedida) ? pedida : (S.rol === 'ventas' ? 'venta' : 'tablero');
      const cambio = nueva !== ui.vista;
      ui.vista = nueva;
      if (location.hash.slice(1) !== nueva) history.replaceState(null, '', '#' + nueva);
      if (cambio) window.scrollTo(0, 0);
      App.render();
      if (cambio) App.vistas[nueva].cargar?.();
    }
  };
  window.App = App;

  // ---------- Pantallas sin marco ----------
  function vistaIngreso(error, info) {
    ui.vista = null;
    $app.innerHTML = `
      <div class="ingreso">
        <div class="ingreso-caja">
          <img src="img/logo.svg" alt="PLITT" class="logo-grande">
          <h1>Gestión</h1>
          <form id="form-ingreso" class="form" novalidate>
            <label>Correo<input type="email" name="email" autocomplete="username" required></label>
            <label>Contraseña<input type="password" name="password" autocomplete="current-password"></label>
            ${error ? `<p class="error" role="alert">${U.esc(error)}</p>` : ''}
            ${info ? `<p class="info" role="status">${U.esc(info)}</p>` : ''}
            ${!S.online ? `<p class="aviso">Sin conexión. Para entrar la primera vez necesitas internet.</p>` : ''}
            <button type="submit" class="btn btn-primario">Entrar</button>
            <button type="button" class="btn-texto" data-ingreso="olvide">Olvidé mi contraseña</button>
          </form>
        </div>
        <div class="ingreso-patron" aria-hidden="true"></div>
      </div>`;
    const form = document.getElementById('form-ingreso');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      if (!f.get('email') || !f.get('password')) return vistaIngreso('Escribe tu correo y tu contraseña.');
      const btn = form.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Entrando…';
      try { await S.login(f.get('email').trim(), f.get('password')); App.route(); }
      catch (err) { vistaIngreso(/invalid/i.test(err.message) ? 'Correo o contraseña incorrectos.' : 'No se pudo entrar: ' + U.errorMsg(err)); }
    });
    form.querySelector('[data-ingreso=olvide]').addEventListener('click', async () => {
      const email = new FormData(form).get('email').trim();
      if (!email) return vistaIngreso('Escribe tu correo y vuelve a tocar «Olvidé mi contraseña».');
      try { await S.recordarClave(email); vistaIngreso(null, 'Te enviamos un correo con un enlace para crear una contraseña nueva.'); }
      catch (err) { vistaIngreso('No se pudo enviar el correo: ' + U.errorMsg(err)); }
    });
  }

  function vistaClave(error) {
    ui.vista = null;
    $app.innerHTML = `
      <div class="ingreso"><div class="ingreso-caja">
        <img src="img/logo.svg" alt="PLITT" class="logo-grande">
        <h1>Crea tu contraseña</h1>
        <p class="texto">Mínimo 10 caracteres. Guárdala en tu gestor de contraseñas.</p>
        <form id="form-clave" class="form" novalidate>
          <label>Contraseña nueva<input type="password" name="c1" autocomplete="new-password" minlength="10" required></label>
          <label>Repítela<input type="password" name="c2" autocomplete="new-password" required></label>
          ${error ? `<p class="error" role="alert">${U.esc(error)}</p>` : ''}
          <button type="submit" class="btn btn-primario">Guardar contraseña</button>
        </form>
      </div><div class="ingreso-patron" aria-hidden="true"></div></div>`;
    document.getElementById('form-clave').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      if ((f.get('c1') || '').length < 10) return vistaClave('La contraseña debe tener al menos 10 caracteres.');
      if (f.get('c1') !== f.get('c2')) return vistaClave('Las dos contraseñas no coinciden.');
      try { await S.ponerClave(f.get('c1')); await S.refresh(); App.toast('Contraseña guardada'); App.route(); }
      catch (err) { vistaClave('No se pudo guardar: ' + U.errorMsg(err)); }
    });
  }

  function vistaPendiente() {
    ui.vista = null;
    $app.innerHTML = `
      <div class="ingreso"><div class="ingreso-caja">
        <img src="img/logo.svg" alt="PLITT" class="logo-grande">
        <h1>Cuenta pendiente</h1>
        <p class="texto">Tu cuenta existe pero todavía no está activa. Pide a un administrador de PLITT que la active y te asigne un perfil.</p>
        <div class="acciones-izq"><button type="button" class="btn btn-secundario" data-app="reintentar">Ya me activaron</button><button type="button" class="btn btn-borde" data-app="salir">Salir</button></div>
      </div><div class="ingreso-patron" aria-hidden="true"></div></div>`;
  }

  // ---------- Eventos: los de la app y luego los de la pantalla actual ----------
  $app.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    const d = t.dataset;
    if (d.app === 'salir') { if (await S.logout()) { location.hash = ''; vistaIngreso(); } return; }
    if (d.app === 'reintentar') { try { await S.refresh(); } catch { /* */ } return App.route(); }
    if (d.app === 'ver-error') return App.toast('No se pudo subir: ' + U.errorMsg({ message: S.ultimoError }), true);
    if (d.bodega) { ui.bodega = d.bodega; return App.render(); }
    const v = App.vistas[ui.vista];
    if (d.pagook || d.pagono) {
      if (d.pagono && !confirm('¿Anular este abono? El saldo de la venta vuelve a subir y no se puede deshacer.')) return;
      const id = d.pagook || d.pagono; const estado = d.pagook ? 'verificado' : 'rechazado';
      try {
        await S.enLinea((sb) => sb.from('pagos').update({ estado }).eq('id', id));
        if (S.demo) window.PLITT_DEMO.pago(id, estado);
        App.toast(d.pagook ? 'Abono verificado' : 'Abono anulado'); await v.cargar();
      } catch (err) { App.toast(U.errorMsg(err), true); }
      return;
    }
    if (!v?.click) return;
    try { const r = await v.click(d, t); if (r !== false) App.render(); }
    catch (err) { App.toast(U.errorMsg(err), true); App.render(); }
  });
  $app.addEventListener('input', (e) => { const v = App.vistas[ui.vista]; if (v?.input && v.input(e.target) !== false) App.render(); });
  $app.addEventListener('change', (e) => { const v = App.vistas[ui.vista]; if (v?.change && v.change(e.target) !== false) App.render(); });
  $app.addEventListener('submit', async (e) => {
    const v = App.vistas[ui.vista]; if (!v?.submit || !e.target.dataset.form) return;
    e.preventDefault();
    const btn = e.target.querySelector('[type=submit]'); if (btn) btn.disabled = true;
    // false = la persona canceló: el formulario queda como estaba, con lo que escribió.
    try { if (await v.submit(e.target.dataset.form, new FormData(e.target), e.target) === false) { if (btn) btn.disabled = false; return; } App.render(); }
    catch (err) { App.toast(U.errorMsg(err), true); if (btn) btn.disabled = false; }
  });

  addEventListener('hashchange', () => App.route());
  S.on(() => { if (ui.vista && !App.vistas[ui.vista]?.ocupada?.() && !document.activeElement?.matches?.('input:not([data-foco]), select, textarea')) App.render(); });
  S.init();
  App.route();
  S.sync();

  // ---------- Versiones nuevas ----------
  // Una app abierta en segundo plano no se recarga sola: se busca versión nueva al volver a ella y cada 10 minutos.
  // Cuando llega, se avisa; no se recarga sin permiso para no borrar una venta o un formulario a medias.
  if ('serviceWorker' in navigator) {
    const aviso = document.getElementById('aviso-version');
    const leerVersion = () => fetch('sw.js', { cache: 'no-cache' }).then((r) => r.text()).then((t) => t.match(/VERSION = '([^']+)'/)?.[1]).catch(() => null);
    // Versión con la que se abrió esta pantalla: si al abrir ya se cargó la nueva, no hay nada que avisar.
    const abierta = leerVersion();
    navigator.serviceWorker.addEventListener('controllerchange', async () => { const [antes, ahora] = [await abierta, await leerVersion()]; if (ahora && antes !== ahora) aviso.hidden = false; });
    aviso.querySelector('button').addEventListener('click', () => location.reload());
    navigator.serviceWorker.register('sw.js').then((reg) => {
      let ultima = Date.now();
      const buscar = () => { if (document.visibilityState === 'hidden' || !navigator.onLine || Date.now() - ultima < 30000) return; ultima = Date.now(); reg.update().catch(() => {}); };
      document.addEventListener('visibilitychange', buscar);
      setInterval(buscar, 600000);
    }).catch(() => {});
  }
})();
