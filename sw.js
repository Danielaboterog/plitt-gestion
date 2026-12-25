// Guarda la app en el dispositivo para que abra sin internet.
// Los datos (Supabase) no pasan por aquí: los maneja store.js.
const VERSION = 'plitt-v22';
const ARCHIVOS = [
  './', 'index.html', 'styles.css', 'config.js', 'demo.js', 'store.js', 'app.js', 'vistas/tablero.js', 'vistas/venta.js', 'vistas/ventas.js', 'reposicion.js', 'vistas/distribuidores.js', 'vistas/inventario.js', 'vistas/productos.js', 'vistas/produccion.js', 'vistas/usuarios.js', 'manifest.webmanifest',
  'vendor/supabase.js', 'fonts/Figtree-Regular.ttf', 'fonts/Figtree-Medium.ttf', 'fonts/Figtree-SemiBold.ttf',
  'img/logo.svg', 'img/patron-beige.svg', 'img/icono-192.png', 'img/icono-512.png', 'img/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Red primero (para recibir actualizaciones); si no hay red, lo guardado.
  e.respondWith(
    // no-cache: pregunta siempre al servidor si hay versión nueva (si no la hay, responde rápido).
    (e.request.mode === 'navigate' ? fetch(e.request) : fetch(e.request.url, { cache: 'no-cache' }))
      .then((r) => { const copia = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copia)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});
