// Builds the GitHub Pages artifact in pages-dist/.
//   PAGES_MODE=redirect  a tiny site that forwards every URL to SITE_URL (same path and query)
//                        and retires the service worker that old Pages installs still run.
//   anything else        a copy of dist/ (the full app, until the Firebase cutover).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveSiteUrl } from './site.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const outDir = path.join(root, 'pages-dist');

const mode = (process.env.PAGES_MODE || 'app').trim().toLowerCase();
const siteUrl = resolveSiteUrl();
// Project sites live under /<repo>/; user sites (<owner>.github.io) live at /.
const repoName = (process.env.GITHUB_REPOSITORY || 'itaital/knowlio').split('/')[1];
const basePath = process.env.PAGES_BASE_PATH || (repoName.endsWith('.github.io') ? '/' : `/${repoName}/`);

function redirectHtml(target, base) {
  const json = (value) => JSON.stringify(value).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex" />
    <title>Knowlio has moved</title>
    <link rel="canonical" href="${target}/" />
    <script>
      (function () {
        var site = ${json(target)};
        var base = ${json(base)};
        var path = location.pathname;
        if (path.indexOf(base) === 0) path = '/' + path.slice(base.length);
        else if (path + '/' === base) path = '/';
        var done = false;
        function go() {
          if (done) return;
          done = true;
          location.replace(site + path + location.search + location.hash);
        }
        // Retire the old app's offline copy for this path first, so it stops serving the old app.
        var cleanup = [];
        if (navigator.serviceWorker) {
          cleanup.push(navigator.serviceWorker.getRegistrations().then(function (regs) {
            return Promise.all(regs.filter(function (reg) {
              return new URL(reg.scope).pathname.indexOf(base) === 0;
            }).map(function (reg) { return reg.unregister(); }));
          }));
        }
        if (window.caches) {
          cleanup.push(caches.keys().then(function (names) {
            return Promise.all(names.filter(function (name) {
              return name.indexOf('knowlio-') === 0 || name.indexOf(base) !== -1;
            }).map(function (name) { return caches.delete(name); }));
          }));
        }
        Promise.all(cleanup).then(go, go);
        setTimeout(go, 1500);
      })();
    </script>
    <noscript><meta http-equiv="refresh" content="0; url=${target}/" /></noscript>
  </head>
  <body>
    <p>Knowlio has moved to <a href="${target}/">${target.replace(/^https?:\/\//, '')}</a>.</p>
    <p dir="rtl" lang="he">Knowlio עבר לכתובת חדשה: <a href="${target}/">${target.replace(/^https?:\/\//, '')}</a></p>
  </body>
</html>
`;
}

// Replaces the old app's worker at the same URL: drops this app's caches and unregisters,
// so installed copies stop serving the old app from cache and follow the redirect.
function retiringServiceWorker(base) {
  return `self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (event) {
  var base = ${JSON.stringify(base)};
  event.waitUntil(
    caches.keys()
      .then(function (names) {
        return Promise.all(names.filter(function (name) {
          return name.indexOf('knowlio-') === 0 || name.indexOf(base) !== -1;
        }).map(function (name) { return caches.delete(name); }));
      })
      .then(function () { return self.registration.unregister(); })
      .then(function () { return self.clients.matchAll({ type: 'window' }); })
      .then(function (clients) { clients.forEach(function (client) { client.navigate(client.url); }); })
  );
});
`;
}

await fs.rm(outDir, { recursive: true, force: true });

if (mode === 'redirect') {
  await fs.mkdir(outDir, { recursive: true });
  const html = redirectHtml(siteUrl, basePath);
  await fs.writeFile(path.join(outDir, 'index.html'), html);
  await fs.writeFile(path.join(outDir, '404.html'), html);
  await fs.writeFile(path.join(outDir, 'service-worker.js'), retiringServiceWorker(basePath));
  console.log(`GitHub Pages: redirect ${basePath} -> ${siteUrl}`);
} else {
  await fs.cp(distDir, outDir, { recursive: true });
  console.log('GitHub Pages: full app (set PAGES_MODE=redirect after the Firebase cutover)');
}
