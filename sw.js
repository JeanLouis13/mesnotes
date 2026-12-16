// Service worker de MesNotes : permet l'ouverture hors ligne et les notifications.
const VERSION = 'mesnotes-v1.0.0';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/config.js',
  'js/db.js',
  'js/util.js',
  'js/google.js',
  'js/sync.js',
  'js/types.js',
  'js/draw.js',
  'js/keep-import.js',
  'js/help.js',
  'js/editor.js',
  'js/app.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-32.png',
  'icons/icon-64.png',
  'icons/icon-180.png',
  'icons/favicon.ico',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Google : toujours par le réseau
  if (req.mode === 'navigate') {
    // Toute ouverture de page (y compris partage depuis Android) => l'appli
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const hit = await cache.match('index.html');
      if (hit) return hit;
      return fetch(req);
    })());
    return;
  }
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      return await fetch(req);
    } catch (err) {
      return new Response('', { status: 504 });
    }
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const noteId = e.notification.data && e.notification.data.noteId;
  const target = new URL('./' + (noteId ? '#note=' + noteId : ''), self.registration.scope).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (c.url.startsWith(self.registration.scope)) {
        await c.focus();
        c.postMessage({ type: 'openNote', noteId });
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});
