/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { DEFAULT_LANGUAGE, type LanguageCode, getLocale, isLanguageCode, translate } from './i18n/translate';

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
// ?lang= and ?date= only matter to the app, so e.g. /about/?lang=he is served the precached
// about/index.html (with its static <base>) instead of the generic shell.
precacheAndRoute(self.__WB_MANIFEST, {
  ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^lang$/, /^date$/],
});
cleanupOutdatedCaches();

// While the switch happens, requests still in flight in the old worker can re-create its cache;
// clean up again on later navigations.
self.addEventListener('fetch', (event) => {
  if (event.request.mode === 'navigate') event.waitUntil(deleteLegacyCaches());
});

registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    // Day pages (/en/day/2026-12-25/) are static documents, not routes of the app; nor are the share images.
    denylist: [/\/\.well-known\//, /\/content\//, /\/share\//, /\/day\/\d{4}-\d{2}-\d{2}(\/|$)/],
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

// Daily push notification (Firebase Cloud Messaging, sent by scripts/sendDailyPush.mjs).
// The payload is an FCM data message: { data: { type, lang, date, topic } }. The text is
// built here from the app's dictionaries, in the subscriber's language.
interface DailyPushData {
  type?: string;
  lang?: string;
  date?: string;
  topic?: string;
  title?: string;
  body?: string;
}

function readPushData(event: PushEvent): DailyPushData {
  try {
    const payload = event.data?.json() as { data?: DailyPushData; notification?: DailyPushData } | undefined;
    return { ...payload?.notification, ...payload?.data };
  } catch {
    return {};
  }
}

self.addEventListener('push', (event) => {
  const data = readPushData(event);
  const language: LanguageCode = isLanguageCode(data.lang) ? data.lang : DEFAULT_LANGUAGE;
  const topic = data.topic?.trim();
  const title = data.title || translate(language, 'app.name');
  const body =
    data.body ||
    (topic ? translate(language, 'notifications.readyWithTopic', { topic }) : translate(language, 'notifications.ready'));
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      lang: language,
      dir: getLocale(language).dir,
      icon: new URL('icons/icon-192.png', self.registration.scope).href,
      badge: new URL('icons/icon-192.png', self.registration.scope).href,
      // A newer daily notification replaces an older one that was not opened.
      tag: 'knowlio-daily',
      data: { url: self.registration.scope },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url: string = event.notification.data?.url || self.registration.scope;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const existing = windows.find((client) => client.url.startsWith(self.registration.scope));
      if (existing) {
        await existing.focus();
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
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
