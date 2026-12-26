// public/sw.js — Kore OS Control Center service worker
// Caches the application shell only (same-origin static files). It deliberately
// does not touch API traffic: the gateway usually lives on another origin, and
// responses that carry operator data must not sit in a cache.
//
// Offline commands are parked by the application itself (src/api.ts), which keeps
// the token in memory and replays each write with its idempotency key. This worker
// therefore never sees nor stores a credential.
//
// Push handlers are kept (Web Push/VAPID deferred) but not required for the CAPTCHA flow.

const VERSION = 'kore-v2';
const SHELL_CACHE = `${VERSION}-shell`;
const RUNTIME_CACHE = `${VERSION}-runtime`;

const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
];

// ── Lifecycle ─────────────────────────────────────────────────────────────────
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL_ASSETS)).catch(() => undefined),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// ── Fetch routing ──────────────────────────────────────────────────────────────
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);

  // API calls and cross-origin requests go straight to the network.
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (req.method !== 'GET') return;

  if (req.mode === 'navigate') {
    // Network-first for navigations, fall back to cached shell when offline.
    e.respondWith(networkFirst(SHELL_CACHE, req, '/index.html'));
    return;
  }

  // Hashed bundles and icons: cache-first, refreshed in the background.
  e.respondWith(staleWhileRevalidate(RUNTIME_CACHE, req));
});

// ── Strategy helpers ────────────────────────────────────────────────────────────
async function networkFirst(cacheName, req, fallbackUrl) {
  try {
    const res = await fetch(req);
    if (res.ok) cachePut(cacheName, req, res.clone());
    return res;
  } catch {
    if (fallbackUrl) {
      const cached = await caches.match(fallbackUrl);
      if (cached) return cached;
    }
    const cached = await caches.match(req);
    if (cached) return cached;
    return new Response('Offline', { status: 503, statusText: 'offline' });
  }
}

async function staleWhileRevalidate(cacheName, req) {
  const cached = await caches.match(req);
  const network = fetch(req)
    .then((res) => {
      if (res.ok) cachePut(cacheName, req, res.clone());
      return res;
    })
    .catch(() => cached);
  return cached || network;
}

async function cachePut(cacheName, req, res) {
  try {
    const c = await caches.open(cacheName);
    await c.put(req, res);
  } catch { /* quota / opaque — ignore */ }
}

// ── Push (Web Push/VAPID deferred, handlers retained) ───────────────────────────
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : { title: 'Kore OS Alert', body: 'Human intervention required.' };

  const options = {
    body: data.body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: data.tag || 'captcha-block',
    vibrate: [200, 100, 200],
    data: { url: data.url || '/' },
    actions: [
      { action: 'open', title: 'Open Control Center' }
    ]
  };

  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window' }).then((clientList) => {
      for (const client of clientList) {
        if (client.url === event.notification.data.url && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(event.notification.data.url);
      }
    })
  );
});
