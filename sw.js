const INBOX = 'stapeliad-collector-inbox'; // a file shared to the app from WhatsApp waits here
const CACHE_NAME = 'stapeliad-collector-v1.7.6-r2';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './config.js',
  './i18n.js',
  './licence.js',
  './app.js',
  './enhance-engine.js',
  './enhance-worker.js',
  './qr.js',
  './checklist.js',
  './manifest.webmanifest',
  './research-cover.jpg',
  './cover-af.jpg',
  './favicon-64.png',
  './brand-icon.jpg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './sample-import.json',
  './example-plant.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== INBOX).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  // A backup file shared to the app (WhatsApp › Share › this app) arrives here.
  if (event.request.method === 'POST' && new URL(event.request.url).pathname.endsWith('/share-target')) {
    event.respondWith((async () => {
      let ok = false;
      try {
        const form = await event.request.formData();
        let file = form.get('backup');
        if (!(file instanceof File)) file = [...form.values()].find((v) => v instanceof File) || null;
        if (file) {
          const cache = await caches.open(INBOX);
          await cache.put(new URL('./shared-backup', self.registration.scope).href,
            new Response(file, { headers: { 'X-File-Name': encodeURIComponent(file.name || 'backup.txt') } }));
          ok = true;
        }
      } catch (_) { ok = false; }
      return Response.redirect(new URL(`./index.html?shared=${ok ? 1 : 0}`, self.registration.scope).href, 303);
    })());
    return;
  }
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((resp) => {
        if (!resp || resp.status !== 200 || resp.type !== 'basic') return resp;
        const copy = resp.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return resp;
      }).catch(() => caches.match('./index.html'));
    })
  );
});