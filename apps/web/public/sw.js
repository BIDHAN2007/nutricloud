/**
 * NutriCloud service worker (V2.4 — PWA offline shell).
 *
 * SECURITY-FIRST CACHING POLICY:
 *   - App shell (static assets: /_next/static, icons, manifest) — cache-first
 *     with revalidation; these are public, non-sensitive build artifacts.
 *   - The offline fallback page — precached at install.
 *   - API calls (/api/*) and ALL authenticated traffic — NEVER cached, never
 *     persisted to the Cache Storage. Clinical data (patients, diet plans,
 *     orders) must not live in a shared/persistent cache. Offline API calls
 *     fail fast and surface the offline page state.
 *   - Navigation requests when OFFLINE only: serve the offline shell; when
 *     online always pass through (no stale page serving).
 *   - POST/PATCH/PUT/DELETE: never cached, always network.
 */
const VERSION = 'v2.4.0';
const SHELL_CACHE = `nc-shell-${VERSION}`;
const OFFLINE_URL = '/offline.html';
const SHELL_ASSETS = [
  OFFLINE_URL,
  '/icon.svg',
  '/icon-192.png',
  '/manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      // Best-effort precache; failure of a single asset must not block install.
      await Promise.allSettled(SHELL_ASSETS.map((a) => cache.add(a)));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Purge old shell versions.
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('nc-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // 1) Never touch non-GET (mutations) and never touch API/auth traffic.
  if (req.method !== 'GET' || url.pathname.startsWith('/api/') || url.pathname.includes('/auth/') || url.pathname.startsWith('/socket.io')) {
    return; // network only
  }

  // 2) Same-origin only.
  if (url.origin !== self.location.origin) return;

  // 3) Navigations: network-first; offline => offline shell (NOT a stale page).
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          return await fetch(req);
        } catch {
          const cache = await caches.open(SHELL_CACHE);
          const offline = await cache.match(OFFLINE_URL);
          return offline ?? new Response('Offline', { status: 503, headers: { 'content-type': 'text/plain' } });
        }
      })()
    );
    return;
  }

  // 4) Static build assets (/_next/static, images, icons): cache-first.
  const isStatic =
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icon') ||
    url.pathname === '/manifest.webmanifest' ||
    /\.(png|jpg|jpeg|svg|webp|ico|woff2?)$/.test(url.pathname);
  if (isStatic) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        const hit = await cache.match(req);
        if (hit) return hit;
        try {
          const res = await fetch(req);
          if (res.ok) cache.put(req, res.clone());
          return res;
        } catch {
          return new Response('', { status: 504 });
        }
      })()
    );
  }
  // Everything else: default network behavior (no respondWith).
});
