// public/sw.js — Kore OS Control Center service worker
// App shell precache + runtime caching + offline queue for ALL same-origin writes
// (mission start, pause/resume/cancel/interrupt, budget refill, schedule CRUD…),
// each replayed with an idempotency key so a reconnect never duplicates a mutation.
// Push handlers are kept (Web Push/VAPID deferred) but not required for the CAPTCHA flow.

const VERSION = 'kore-v1';
const SHELL_CACHE = `${VERSION}-shell`;
const RUNTIME_CACHE = `${VERSION}-runtime`;
const QUEUE_NAME = 'kore-mission-queue';
const QUEUE_DB = 'kore-sw';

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

  if (url.origin !== self.location.origin) return; // let cross-origin pass straight through

  if (req.method !== 'GET') {
    e.respondWith(handleNonGet(req, url));
    return;
  }

  if (req.mode === 'navigate') {
    // Network-first for navigations, fall back to cached shell when offline.
    e.respondWith(networkFirst(SHELL_CACHE, req, '/index.html'));
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    // Stale-while-revalidate: Vite hashes assets, so cache-first then background update.
    e.respondWith(staleWhileRevalidate(RUNTIME_CACHE, req));
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    // Network-first for REST; cache is best-effort read fallback only.
    e.respondWith(networkFirst(RUNTIME_CACHE, req, null));
    return;
  }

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

// ── Offline mutation queue (idempotency-safe, ALL same-origin writes) ──────────
async function handleNonGet(req, url) {
  if (url.origin !== self.location.origin) return fetch(req); // cross-origin: pass through

  // Attach an idempotency key (generated client-side) so a Background Sync
  // replay never creates a duplicate mission / double-cancels a task.
  const idemKey = req.headers.get('X-Idempotency-Key') || (crypto.randomUUID && crypto.randomUUID()) || `m-${Date.now()}-${Math.random()}`;
  const headers = {};
  for (const [k, v] of req.headers.entries()) headers[k] = v;
  headers['X-Idempotency-Key'] = idemKey;
  const body = await req.clone().text();

  try {
    return await fetch(new Request(req.url, { method: req.method, headers, body, mode: req.mode, credentials: req.credentials }));
  } catch {
    // Offline — queue every write and register a Background Sync replay.
    await enqueueRequest({ idemKey, url: req.url, method: req.method, headers, body });
    await notifyPending();
    if (self.registration && self.registration.sync) {
      try { await self.registration.sync.register(QUEUE_NAME); } catch { /* sync unsupported */ }
    }
    return new Response(
      JSON.stringify({ status: 'queued_offline', idempotency_key: idemKey }),
      { status: 202, headers: { 'Content-Type': 'application/json' } },
    );
  }
}

self.addEventListener('sync', (e) => {
  if (e.tag === QUEUE_NAME) e.waitUntil(drainQueue());
});

async function drainQueue() {
  const items = await getAllQueued();
  let allOk = true;
  for (const item of items) {
    try {
      const headers = new Headers(item.headers);
      headers.set('X-Idempotency-Key', item.idemKey);
      const res = await fetch(new Request(item.url, { method: item.method, headers, body: item.body }));
      if (res.ok) {
        await removeQueued(item.idemKey);
      } else {
        allOk = false; // non-2xx — keep for next attempt
      }
    } catch {
      allOk = false; // still offline — keep for next sync
    }
  }
  await notifyPending();
  if (!allOk) throw new Error('queue not fully drained');
}

function notifyClients(msg) {
  self.clients.matchAll({ type: 'window' }).then((cs) => cs.forEach((c) => c.postMessage(msg)));
}

async function notifyPending() {
  const n = (await getAllQueued()).length;
  notifyClients({ type: 'sync_status', pending: n });
}

// ── IndexedDB queue store ───────────────────────────────────────────────────────
function openDb() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(QUEUE_DB, 1);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains('requests')) db.createObjectStore('requests', { keyPath: 'idemKey' });
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

async function enqueueRequest(item) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('requests', 'readwrite');
    tx.objectStore('requests').put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getAllQueued() {
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction('requests', 'readonly');
    const req = tx.objectStore('requests').getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => resolve([]);
  });
}

async function removeQueued(idemKey) {
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction('requests', 'readwrite');
    tx.objectStore('requests').delete(idemKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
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
