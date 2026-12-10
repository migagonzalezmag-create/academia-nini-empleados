// Service Worker de la Academia Nini: permite instalarla como app en el celular.
// Estrategia: red primero. Si no hay conexión, muestra la última versión guardada
// de las páginas. Nunca guarda datos del servidor (login, progreso, notas):
// los pedidos a script.google.com pasan directo, sin tocarlos.
const CACHE = 'academia-v2';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;   // solo páginas propias
  if (url.pathname.endsWith('.mp4')) return;   // los videos se piden por partes: no se guardan, van directo

  event.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) { const copia = res.clone(); caches.open(CACHE).then(c => c.put(req, copia)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || new Response(
        'Sin conexión. Intentá de nuevo cuando tengas internet.',
        { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
      )))
  );
});
