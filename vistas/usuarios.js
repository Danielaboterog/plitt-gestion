// Usuarios (solo Admin): activar cuentas y asignar perfil. Las invitaciones se envían desde Supabase.
(function () {
  const V = (window.Vistas = window.Vistas || {});
  const st = { lista: null, error: null };
  const DESC = {
    admin: 'Todo, incluidos costos, márgenes y usuarios.',
    operaciones: 'Inventario, producción y verificar pagos. No ve costos.',
    ventas: 'Registrar ventas y ver inventario. No ve costos.',
    lectura: 'Ve tablero, ventas e inventario. No cambia nada.'
  };

  async function cargar() {
    const S = window.Store;
    try { st.lista = await S.consulta('usuarios', (sb) => sb.from('perfiles').select('id, nombre, email, rol, activo').order('creado_en')); st.error = null; }
    catch (e) { st.error = window.App.U.errorMsg(e); }
    window.App.render();
  }

  V.usuarios = {
    titulo: 'Usuarios',
    roles: ['admin'],
    cargar,
    html() {
      const { U } = window.App; const S = window.Store;
      if (st.error) return U.sinDatos('No se pudo cargar: ' + U.esc(st.error));
      if (!st.lista) return U.cargando;
      const yo = S.cache.perfil?.email;
      return `
        <div class="aviso-suave">Para agregar a alguien: en Supabase › Authentication › Users › «Invite user» con su correo. Le llega un enlace para crear su contraseña. Aparece aquí como «inactiva» hasta que le asignes un perfil y la actives.</div>
        <div class="lista">${st.lista.map((u) => `
          <form class="tarjeta-form usuario-fila" data-form="usuario" data-id="${u.id}">
            <div class="fila-txt"><label class="sr" for="n-${u.id}">Nombre</label><input id="n-${u.id}" name="nombre" value="${U.esc(u.nombre)}" class="input-nombre"><span class="sub">${U.esc(u.email || '')}${u.email === yo ? ' · tú' : ''}</span></div>
            <label class="campo">Perfil<select name="rol"${u.email === yo ? ' disabled' : ''}>${Object.keys(U.ROLES).map((r) => `<option value="${r}"${u.rol === r ? ' selected' : ''}>${U.ROLES[r]}</option>`).join('')}</select></label>
            <label class="check"><input type="checkbox" name="activo"${u.activo ? ' checked' : ''}${u.email === yo ? ' disabled' : ''}> Activa</label>
            <button type="submit" class="btn btn-primario">Guardar</button>
          </form>`).join('')}</div>
        <dl class="roles">${Object.entries(DESC).map(([r, t]) => `<div><dt>${U.ROLES[r]}</dt><dd>${t}</dd></div>`).join('')}</dl>`;
    },
    async submit(nombre, f, form) {
      const S = window.Store; const { toast } = window.App;
      const id = form.dataset.id; const u = st.lista.find((x) => x.id === id);
      const cambios = { nombre: f.get('nombre').trim() || u.nombre };
      if (form.rol && !form.rol.disabled) { cambios.rol = f.get('rol'); cambios.activo = f.get('activo') === 'on'; }
      await S.enLinea((sb) => sb.from('perfiles').update(cambios).eq('id', id));
      Object.assign(u, cambios);
      toast('Usuario actualizado');
      if (!S.demo) await cargar();
    }
  };

  // «Más» en el celular: el resto del menú.
  V.mas = {
    titulo: 'Más',
    html() {
      const { U, menu } = window.App; const p = window.Store.cache.perfil;
      return `<div class="lista">${menu().map(([k, t]) => `<a class="fila fila-link" href="#${k}"><span class="nombre">${t}</span><span aria-hidden="true">›</span></a>`).join('')}</div>
        <div class="usuario usuario-mas"><div class="avatar" aria-hidden="true">${U.esc((p?.nombre || '?')[0].toUpperCase())}</div><div class="usuario-txt"><span>${U.esc(p?.nombre)}</span><small>${U.esc(U.ROLES[p?.rol] || '')} · ${U.esc(p?.email || '')}</small></div><button type="button" class="btn btn-borde" data-app="salir">Salir</button></div>`;
    }
  };
})();
