const CACHE_NAME = 'knowlio-cache-v3';
const appScope = self.registration.scope;
const indexUrl = new URL('index.html', appScope).toString();
const urlsToCache = [
  new URL('./', appScope).toString(),
  indexUrl,
  new URL('manifest.json', appScope).toString(),
  new URL('icon.svg', appScope).toString()
];

function isContentRequest(url) {
  return url.origin === self.location.origin && /\/content\/[^/]+\.json$/.test(url.pathname);
}

function cacheResponse(request, response) {
  if (response.ok || response.type === 'opaque') {
    const copy = response.clone();
    caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
  }
  return response;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('Opened cache');
        return cache.addAll(urlsToCache);
      })
  );
  self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return;
  }

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(indexUrl, copy));
          return response;
        })
        .catch(() => caches.match(indexUrl))
    );
    return;
  }

  // Daily content changes every day: network first, saved copy only when offline.
  if (isContentRequest(new URL(event.request.url))) {
    event.respondWith(
      fetch(event.request)
        .then((response) => cacheResponse(event.request, response))
        .catch(() =>
          caches.match(event.request, { ignoreVary: true }).then((cached) => cached || Response.error())
        )
    );
    return;
  }

  event.respondWith(
    caches.match(event.request)
      .then((response) => {
        if (response) {
          return response;
        }
        return fetch(event.request).then((networkResponse) => cacheResponse(event.request, networkResponse));
      }
    )
  );
});

self.addEventListener('activate', (event) => {
  const cacheWhitelist = [CACHE_NAME];
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheWhitelist.indexOf(cacheName) === -1) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  self.clients.claim();
});
