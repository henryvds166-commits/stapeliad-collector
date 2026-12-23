const INBOX = 'stapeliad-collector-inbox'; // a file shared to the app from WhatsApp waits here
const CACHE_NAME = 'stapeliad-collector-v2.2-r6';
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

// The first v2.0 upload could save a mix of old and new files, which froze every button.
// A phone that still has those files takes this version at once (it cannot show "Reload to update").
const BROKEN_CACHES = ['stapeliad-collector-v2.0', 'stapeliad-collector-v2.0-test'];
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    // cache: 'reload' skips the browser's own short-term copy, so an update never saves a mix of old and new files
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL.map((u) => new Request(u, { cache: 'reload' })));
    const keys = await caches.keys();
    if (keys.some((k) => BROKEN_CACHES.includes(k))) self.skipWaiting();
  })());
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
            new Response(file, { headers: { 'X-File-Name': encodeURIComponent(file.name || 'backup.txt'), 'X-File-Type': file.type || '' } }));
          ok = true;
        }
      } catch (_) { ok = false; }
      return Response.redirect(new URL(`./index.html?shared=${ok ? 1 : 0}`, self.registration.scope).href, 303);
    })());
    return;
  }
  if (event.request.method !== 'GET') return;
  if (event.request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 4000);
        const resp = await fetch(event.request, { cache: 'no-cache', signal: ctl.signal });
        clearTimeout(t);
        if (resp && resp.ok && resp.type === 'basic') {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          return resp;
        }
        throw new Error('bad response');
      } catch (_) {
        return (await caches.match(event.request, { ignoreSearch: true })) || (await caches.match('./index.html')) || Response.error();
      }
    })());
    return;
  }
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