/**
 * Supplier Saarthi - Service Worker (Task 2B-4)
 * Caches core static assets for fast loading and offline safety.
 * Dynamic pages depend on user auth and are never pre-cached into the global shell.
 */

const CACHE_NAME = 'supplier-saarthi-cache-v18';
const CORE_ASSETS = [
  '/static/css/style.css',
  '/static/app.js',
  '/static/auth.js',
  '/static/i18n.js',
  '/static/history.js',
  '/static/manifest.json',
  '/static/img/logo.png',
  '/static/img/favicon-32.png',
  '/static/img/icon-192.png',
  '/static/img/icon-512.png',
];

// Install: Pre-cache static assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[SW] Pre-caching static assets');
      return cache.addAll(CORE_ASSETS).catch((err) => {
        console.warn('[SW] Some static assets failed to pre-cache:', err);
      });
    })
  );
  self.skipWaiting();
});

// Activate: Purge older caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            console.log('[SW] Deleting old cache:', key);
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Fetch: Network-first for dynamic navigation, Cache-first for static assets
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Skip non-GET requests (e.g. POST /api/records handled by app.js offline drafts)
  if (request.method !== 'GET') {
    return;
  }

  // API calls: Network only (client app.js handles offline fallback)
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  // HTML page navigations: Network-first, only cache successful non-redirected responses
  if (request.mode === 'navigate' || request.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && !networkResponse.redirected) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return networkResponse;
        })
        .catch(() => {
          console.log('[SW] Offline - serving cached navigation:', url.pathname);
          return caches.match(request).then((cached) => {
            if (cached) return cached;
            return caches.match('/login');
          });
        })
    );
    return;
  }

  // Static Assets (CSS, JS, Images, Fonts): Cache-first with background network update
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) {
        // Fetch in background to update cache (stale-while-revalidate)
        fetch(request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              caches.open(CACHE_NAME).then((cache) => cache.put(request, networkResponse));
            }
          })
          .catch(() => {});
        return cachedResponse;
      }

      return fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return networkResponse;
        })
        .catch(() => {
          return caches.match('/static/css/style.css');
        });
    })
  );
});
