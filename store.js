// Datos locales y sincronización.
// Todo lo que se registra en ventas e inventario va primero a una «bandeja de salida» en el
// dispositivo y se sube a Supabase cuando hay conexión. Los ids se generan aquí, así que
// reintentar es seguro: la base ignora un registro que ya recibió.
// Lo demás (verificar pagos, costos, producción, usuarios) necesita conexión.
(function () {
  // La demostración usa sus propias claves: nunca lee, mezcla ni borra los datos reales.
  const REAL = { cache: 'plitt_cache_v1', outbox: 'plitt_outbox_v1', consultas: 'plitt_consultas_v1' };
  const DEMO = { cache: 'plitt_demo_cache', outbox: 'plitt_demo_outbox', consultas: 'plitt_demo_consultas' };
  const EN_DEMO = 'plitt_en_demo'; // en sessionStorage: solo vale para esta pestaña
  const MARCA_VIEJA = 'plitt_demo'; // versiones anteriores: demostración en las claves reales
  let K = REAL;
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

  const borrar = (claves) => Object.values(claves).forEach((k) => localStorage.removeItem(k));

  // Un navegador que quedó en demostración con una versión anterior: se quitan solo los datos de ejemplo.
  // Los registros reales sin subir se reconocen porque su bodega tiene un id de la base (uuid).
  function limpiarDemoVieja() {
    if (localStorage.getItem(MARCA_VIEJA) === null) return;
    const esReal = (o) => /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test((o.venta || o.mov)?.bodega_id || '');
    write(REAL.outbox, read(REAL.outbox, []).filter(esReal));
    if (read(REAL.cache, null)?.perfil?.email === 'demo') { localStorage.removeItem(REAL.cache); localStorage.removeItem(REAL.consultas); }
    localStorage.removeItem(MARCA_VIEJA);
  }

  const Store = {
    sb: null, demo: false, online: navigator.onLine, syncing: false, ultimoError: null,
    necesitaClave: false, listeners: new Set(),

    init() {
      const url = new URL(location.href);
      limpiarDemoVieja();
      if (url.searchParams.has('demo')) sessionStorage.setItem(EN_DEMO, '1');
      if (url.searchParams.has('salir-demo')) { sessionStorage.removeItem(EN_DEMO); borrar(DEMO); }
      if (/type=(invite|recovery)/.test(location.hash)) this.necesitaClave = true;
      this.demo = sessionStorage.getItem(EN_DEMO) === '1';
      K = this.demo ? DEMO : REAL;
      if (this.demo) {
        if (!read(K.cache, null)) write(K.cache, window.PLITT_DEMO.cache());
      } else {
        const c = window.PLITT_CONFIG;
        this.sb = window.supabase.createClient(c.supabaseUrl, c.supabaseKey, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'plitt_auth' }
        });
        this.sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') { this.necesitaClave = true; this.emit(); } });
      }
      addEventListener('online', () => { this.online = true; this.emit(); this.sync(); });
      addEventListener('offline', () => { this.online = false; this.emit(); });
      setInterval(() => this.sync(), 60000);
    },

    on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
    emit() { this.listeners.forEach((fn) => fn()); },

    get cache() { return read(K.cache, { productos: [], bodegas: [], stock: [], perfil: null }); },
    set cache(v) { write(K.cache, v); },
    get outbox() { return read(K.outbox, []); },
    set outbox(v) { write(K.outbox, v); this.emit(); },
    get rol() { return this.cache.perfil?.rol; },

    uuid() { return crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); },

    // ---------- Sesión ----------
    async session() {
      if (this.demo) return { user: { id: 'demo', email: 'demo' } };
      const { data } = await this.sb.auth.getSession();
      return data.session;
    },
    async login(email, password) {
      const { error } = await this.sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await this.refresh();
    },
    async recordarClave(email) {
      const { error } = await this.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
      if (error) throw error;
    },
    async ponerClave(password) {
      const { error } = await this.sb.auth.updateUser({ password });
      if (error) throw error;
      this.necesitaClave = false;
      history.replaceState(null, '', location.pathname);
    },
    async logout() {
      if (this.outbox.length && !confirm('Hay registros sin subir. Si cierras sesión se pierden. ¿Cerrar de todas formas?')) return false;
      if (!this.demo) await this.sb.auth.signOut({ scope: 'local' }); // solo este dispositivo; los demás siguen con su sesión
      borrar(K);
      if (this.demo) { sessionStorage.removeItem(EN_DEMO); location.replace(location.pathname); return false; }
      return true;
    },

    // ---------- Datos base (se guardan para usar sin conexión) ----------
    async refresh() {
      if (this.demo || !this.online) return;
      const s = await this.session();
      if (!s) return;
      const [perfil, productos, bodegas, stock, minimos, recetas, distribuidores] = await Promise.all([
        this.sb.from('perfiles').select('nombre, rol, activo, email').eq('id', s.user.id).maybeSingle(),
        this.sb.from('productos').select('id, sku, nombre, presentacion, tipo, solo_tienda, linea, tasa_iva, pvp, shopify_variant_id, dias_reposicion, colchon_dias, pedido_minimo, mezcla, contenido_g, mezcla_minimo_g').eq('activo', true).order('nombre').order('presentacion'),
        this.sb.from('bodegas').select('id, nombre, orden, distribuidor_id').eq('activa', true).order('orden').order('nombre'),
        this.sb.from('stock_actual').select('producto_id, bodega_id, stock').neq('stock', 0), // lo que no llega es 0 (la API entrega máximo 1.000 filas)
        this.sb.from('minimos_bodega').select('producto_id, bodega_id, minimo'),
        this.sb.from('recetas').select('producto_id, insumo_id, cantidad, al_proveedor'),
        this.sb.from('distribuidores').select('id, nombre, contacto, telefono, correo, ciudad, documento, descuento_pct, nota, activo').order('nombre')
      ]);
      const err = perfil.error || productos.error || bodegas.error || stock.error || minimos.error || recetas.error || distribuidores.error;
      if (err) throw err;
      this.cache = { perfil: perfil.data, productos: productos.data, bodegas: bodegas.data.filter((b) => !b.distribuidor_id), consignas: bodegas.data.filter((b) => b.distribuidor_id), distribuidores: distribuidores.data, stock: stock.data, minimos: minimos.data, recetas: recetas.data, guardado: new Date().toISOString() };
      this.emit();
    },

    // Consultas de cada pantalla: si hay red, se piden y se guardan; si no, se usa la última copia.
    async consulta(nombre, fn) {
      const todas = read(K.consultas, {});
      if (this.demo) return window.PLITT_DEMO.consulta(nombre);
      if (!this.online) return todas[nombre]?.datos ?? null;
      const { data, error } = await fn(this.sb);
      if (error) throw error;
      todas[nombre] = { datos: data, en: new Date().toISOString() };
      try { write(K.consultas, todas); } catch { /* sin espacio: se sigue sin copia */ }
      return data;
    },

    // Cambios que necesitan conexión (verificar pagos, costos, producción, usuarios).
    async enLinea(fn) {
      if (this.demo) return; // en demostración cada pantalla aplica el cambio solo en memoria
      if (!this.online) throw new Error('Necesitas conexión para este cambio.');
      const r = await fn(this.sb);
      const err = Array.isArray(r) ? r.find((x) => x?.error)?.error : r?.error;
      if (err) throw err;
      await this.refresh();
    },

    // Stock = lo último que dijo la nube + lo que está pendiente de subir.
    stockDe(productoId, bodegaId) {
      const base = this.cache.stock.find((s) => s.producto_id === productoId && s.bodega_id === bodegaId)?.stock ?? 0;
      return base + this.pendienteDe(productoId, bodegaId);
    },
    // Mínimo de un producto en un lugar (0 = sin mínimo).
    minimoDe(productoId, bodegaId) { return (this.cache.minimos || []).find((m) => m.producto_id === productoId && m.bodega_id === bodegaId)?.minimo ?? 0; },
    // Receta: insumos que pone PLITT por unidad de un producto.
    recetaDe(productoId) { return (this.cache.recetas || []).filter((r) => r.producto_id === productoId).map((r) => ({ insumo_id: r.insumo_id, cantidad: Number(r.cantidad), al_proveedor: r.al_proveedor !== false })); },
    // Insumos para N unidades de varios productos: { insumo_id: cantidad } (redondeado hacia arriba). soloProveedor: solo lo que se entrega al proveedor.
    insumosPara(items, soloProveedor) {
      const t = {};
      items.forEach((i) => this.recetaDe(i.producto_id).filter((r) => !soloProveedor || r.al_proveedor).forEach((r) => { t[r.insumo_id] = (t[r.insumo_id] || 0) + r.cantidad * i.cantidad; }));
      Object.keys(t).forEach((k) => (t[k] = Math.ceil(t[k] - 1e-9)));
      return t;
    },
    stockTotal(productoId) { return this.cache.bodegas.reduce((t, b) => t + this.stockDe(productoId, b.id), 0); },
    pendienteDe(productoId, bodegaId) {
      let d = 0;
      for (const o of this.outbox) {
        if (o.tipo === 'venta' && o.venta.bodega_id === bodegaId) o.items.forEach((i) => { if (i.producto_id === productoId) d -= i.cantidad; });
        if (o.tipo === 'movimiento' && o.mov.bodega_id === bodegaId && o.mov.producto_id === productoId) d += o.mov.cantidad;
      }
      return d;
    },

    // Lugar donde está lo que un distribuidor tiene en consignación.
    consignaDe(distribuidorId) { return (this.cache.consignas || []).find((b) => b.distribuidor_id === distribuidorId)?.id; },
    // Lo que se registró aquí y todavía no ha subido (o no ha vuelto en la lista de la nube).
    ventasLocales(lista = []) {
      return this.outbox.filter((o) => o.tipo === 'venta' && !lista.some((x) => x.id === o.venta.id))
        .map((o) => ({ ...o.venta, total: o.total, estado_pago: o.venta.forma_pago === 'transferencia' ? 'por_verificar' : 'verificado', venta_items: o.items, pagos: [], local: true }));
    },
    // Cuenta de una venta con abonos: pagos de la nube + los que siguen en este dispositivo.
    cuentaDe(x) {
      const nube = x.pagos || [];
      const locales = this.outbox.filter((o) => o.tipo === 'pago' && o.pago.venta_id === x.id && !nube.some((p) => p.id === o.pago.id))
        .map((o) => ({ ...o.pago, estado: o.pago.forma_pago === 'efectivo' ? 'verificado' : 'por_verificar', local: true }));
      const pagos = [...nube, ...locales].sort((a, b) => (a.hecho_en < b.hecho_en ? -1 : 1));
      const suma = (f) => pagos.filter(f).reduce((t, p) => t + p.monto, 0);
      const abonado = suma((p) => p.estado !== 'rechazado');
      const saldo = x.total - abonado;
      return { pagos, abonado, porVerificar: suma((p) => p.estado === 'por_verificar'), saldo, vencida: saldo > 0 && !!x.pagar_antes && x.pagar_antes < new Date().toLocaleDateString('en-CA') };
    },

    // ---------- Registro local ----------
    guardarPago({ venta_id, monto, forma_pago, cuenta_destino, nota }) {
      const pago = { id: this.uuid(), venta_id, monto, forma_pago, cuenta_destino: forma_pago === 'transferencia' ? cuenta_destino : null, nota: nota || null, hecho_en: new Date().toISOString() };
      this.outbox = [...this.outbox, { tipo: 'pago', pago }];
      return pago;
    },
    // Distribuidor y directa: pago = { monto, forma_pago, cuenta_destino } o null si no pagó nada todavía.
    guardarVenta({ canal, forma_pago, cuenta_destino, bodega_id, cliente, items, distribuidor_id, pagar_antes, pago }) {
      const venta = { id: this.uuid(), canal, forma_pago, cuenta_destino: forma_pago === 'transferencia' ? cuenta_destino : null, bodega_id, cliente: cliente || null, hecha_en: new Date().toISOString() };
      const filas = items.map((i) => ({ id: this.uuid(), venta_id: venta.id, producto_id: i.producto_id, cantidad: i.cantidad, precio_unitario: i.precio_unitario }));
      if (forma_pago === 'abonos') Object.assign(venta, { distribuidor_id: distribuidor_id || null, pagar_antes: pagar_antes || null });
      this.outbox = [...this.outbox, { tipo: 'venta', venta, items: filas, total: filas.reduce((t, i) => t + i.cantidad * i.precio_unitario, 0) }];
      if (pago) this.guardarPago({ ...pago, venta_id: venta.id });
      this.sync();
      return venta;
    },
    guardarMovimiento(m) {
      const mov = { id: this.uuid(), producto_id: m.producto_id, bodega_id: m.bodega_id, tipo: m.tipo, cantidad: m.cantidad,
        lote: m.lote || null, vence: m.vence || null, nota: m.nota || null, op_id: m.op_id || null, hecho_en: new Date().toISOString() };
      this.outbox = [...this.outbox, { tipo: 'movimiento', mov }];
      return mov;
    },

    // ---------- Subida ----------
    async sync() {
      if (this.demo || this.syncing || !this.online) return;
      if (!(await this.session())) return;
      this.syncing = true; this.emit();
      try {
        while (this.outbox.length) {
          const o = this.outbox[0];
          if (o.tipo === 'venta') {
            let r = await this.sb.from('ventas').upsert(o.venta, { onConflict: 'id', ignoreDuplicates: true });
            if (r.error) throw r.error;
            r = await this.sb.from('venta_items').upsert(o.items, { onConflict: 'id', ignoreDuplicates: true });
            if (r.error) throw r.error;
          } else if (o.tipo === 'pago') {
            const r = await this.sb.from('pagos').upsert(o.pago, { onConflict: 'id', ignoreDuplicates: true });
            if (r.error) throw r.error;
          } else {
            const r = await this.sb.from('movimientos').upsert(o.mov, { onConflict: 'id', ignoreDuplicates: true });
            if (r.error) throw r.error;
          }
          this.outbox = this.outbox.slice(1);
        }
        await this.refresh();
        this.ultimoError = null;
      } catch (e) {
        this.ultimoError = navigator.onLine ? (e.message || String(e)) : null;
      } finally {
        this.syncing = false; this.emit();
      }
    }
  };

  window.Store = Store;
})();
