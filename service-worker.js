// ======================================================================
// SERVICE WORKER · Pizarrón JoB (versión un solo pizarrón)
// Objetivos:
//   1) Que la pizarra abra al instante desde la segunda visita (aunque NO se instale).
//   2) Que funcione sin conexión una vez cargada.
//   3) Poder instalarla como aplicación (PWA).
// Estrategia: "caché primero + actualización en segundo plano".
//   Se muestra de inmediato lo guardado y, a la vez, se descarga la versión
//   nueva para la próxima apertura. Para forzar que todos reciban una versión
//   nueva, cambia el número de VERSION.
// ======================================================================
const VERSION = 'v1';
const CACHE = 'pizarron-jobug-' + VERSION;

const ARCHIVOS_LOCALES = [
  './',
  './JoB-UG.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon.ico'
];

// Recursos externos que la interfaz necesita para dibujarse (íconos y tipografía).
// pdf.js NO se guarda de entrada: es pesado y solo se usa si alguien importa un PDF
// (se guarda automáticamente la primera vez que se usa).
const FA = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0-beta3/';
const ARCHIVOS_EXTERNOS = [
  FA + 'css/all.min.css',
  FA + 'webfonts/fa-solid-900.woff2',
  FA + 'webfonts/fa-regular-400.woff2',
  'https://fonts.googleapis.com/css2?family=Inter:opsz@14..32&display=swap'
];

// Solo se intercepta el propio sitio y estos CDN. Todo lo demás (Apps Script,
// proxys, etc.) va directo a la red, sin pasar por la caché.
const HOSTS_PERMITIDOS = new Set([
  self.location.hostname,
  'cdnjs.cloudflare.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
]);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Uno a uno y tolerante: si un archivo falta, la instalación no se cae.
    await Promise.allSettled([
      ...ARCHIVOS_LOCALES.map((u) => cache.add(u)),
      ...ARCHIVOS_EXTERNOS.map((u) => cache.add(new Request(u, { mode: 'cors' })))
    ]);
  })());
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const claves = await caches.keys();
    await Promise.all(
      claves
        .filter((c) => c.startsWith('pizarron-jobug-') && c !== CACHE)
        .map((c) => caches.delete(c))
    );
    await self.clients.claim();
  })());
});

function claveDe(peticion) {
  const u = new URL(peticion.url);
  if (peticion.mode === 'navigate') { u.search = ''; u.hash = ''; }
  return u.toString();
}

self.addEventListener('fetch', (event) => {
  const peticion = event.request;
  if (peticion.method !== 'GET') return;
  const url = new URL(peticion.url);
  if (!/^https?:$/.test(url.protocol) || !HOSTS_PERMITIDOS.has(url.hostname)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const clave = claveDe(peticion);
    const guardado = await cache.match(clave);

    const red = fetch(peticion)
      .then((resp) => {
        // No se guardan redirecciones ni respuestas con error.
        if (resp && resp.ok && !resp.redirected && (resp.type === 'basic' || resp.type === 'cors')) {
          cache.put(clave, resp.clone());
        }
        return resp;
      })
      .catch(() => null);

    if (guardado) {
      event.waitUntil(red); // actualiza en segundo plano
      return guardado;
    }
    const resp = await red;
    if (resp) return resp;

    // Sin conexión y sin copia: para páginas, se muestra la pizarra guardada.
    if (peticion.mode === 'navigate') {
      const inicio = await cache.match(new URL('./JoB-UG.html', self.registration.scope).href);
      if (inicio) return inicio;
    }
    return new Response('Sin conexión', { status: 503, statusText: 'Sin conexión' });
  })());
});
