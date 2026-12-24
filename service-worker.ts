/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<PrecacheEntry | string> };

// Cache used by the hand-written service worker this one replaces (same script URL).
const LEGACY_CACHE_PREFIX = 'knowlio-cache-';

async function legacyCacheNames(): Promise<string[]> {
  return (await caches.keys()).filter((name) => name.startsWith(LEGACY_CACHE_PREFIX));
}

async function deleteLegacyCaches(): Promise<void> {
  await Promise.all((await legacyCacheNames()).map((name) => caches.delete(name)));
}

// App shell: hashed assets, index.html, icons and the manifest, injected at build time.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// While the switch happens, requests still in flight in the old worker can re-create its cache;
// clean up again on later navigations.
self.addEventListener('fetch', (event) => {
  if (event.request.mode === 'navigate') event.waitUntil(deleteLegacyCaches());
});

registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    denylist: [/\/\.well-known\//, /\/content\//],
  }),
);

// Daily content changes every day: network first, saved copy only when offline.
registerRoute(
  ({ url, request }) =>
    request.method === 'GET' &&
    url.origin === self.location.origin &&
    /\/content\/[^/]+\.json$/.test(url.pathname),
  new NetworkFirst({
    cacheName: 'knowlio-content',
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 120, maxAgeSeconds: 120 * 24 * 60 * 60 }),
    ],
  }),
);

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('install', (event) => {
  // Installs that still run the old hand-written worker switch over without a prompt:
  // its pages already load the new app from the network.
  event.waitUntil(
    legacyCacheNames().then((names) => (names.length > 0 ? self.skipWaiting() : undefined)),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(deleteLegacyCaches().then(() => self.clients.claim()));
});
