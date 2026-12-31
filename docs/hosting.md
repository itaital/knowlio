# Hosting, deploys and the PWA

Knowlio is one static build (`dist/`). The same build is published to two places:

| Host | URL | Role |
| --- | --- | --- |
| Firebase Hosting | `https://knowlio-app-97a42.web.app` (later your custom domain) | Production |
| GitHub Pages | `https://itaital.github.io/knowlio/` | Full app until the cutover, then a redirect to Firebase |

Daily content stays in GitHub: the JSON files in `public/content/` are part of the build, so there is no database.

## How a deploy happens

```text
push to master ───────────────> deploy.yml ────────┐
nightly, 22:20 UTC ───────────> deploy.yml ────────┤
daily-content.yml (new content) ───────────────────┤
                                                   v
           publish-site.yml: npm test (content, tests, typecheck, lint, unit, build, e2e)
                                   │                                  │
                     Firestore rules + indexes (only once        GitHub Pages (app or redirect)
                     push notifications are set up)                    │
                                   │                             live check (app mode)
                     Firebase Hosting (live channel)
                                   │
                     live check of https://knowlio-app-97a42.web.app
                     (skipped while FIREBASE_SERVICE_ACCOUNT is not set)
```

The Firebase job deploys with the Firebase CLI locked in [`tools/firebase/package-lock.json`](../tools/firebase/package-lock.json) (`npm ci --ignore-scripts`), installed before the service-account key is written, so no package is resolved from the registry while the key is loaded. To update the CLI, change the version in `tools/firebase/package.json` and run `npm install --package-lock-only --ignore-scripts` in that folder.

The build uses a relative base (`./`), so it works at `/` (Firebase) and at `/knowlio/` (Pages) without rebuilding.

The Validate workflow exercises the production build in a secure loopback context at both paths, including a mobile-width Hebrew view, service-worker updates, and offline navigation. It also checks optional settings both unset and with synthetic configuration, without contacting analytics or Firebase.

### Live check

After each deploy, `scripts/smokeCheck.mjs` fetches the live site and fails the run unless it serves the app shell, the privacy policy (with the Wikiquote CC BY-SA credit), `robots.txt`, `sitemap.xml`, `content/index.json`, today's day (UTC date), the newest day, and the static English and Hebrew pages of the newest day. The sitemap must list About, Privacy and those pages, name a single host, and name no day later than tomorrow (the day pages follow the date in Israel, which can be a day ahead of UTC). On Firebase it also checks that the live index already lists the newest day of the build that was just deployed and that the newest day page of that build is served, so a stale copy is noticed. It retries for about 90 seconds. Run it by hand with `npm run smoke -- --url=https://knowlio-app-97a42.web.app`.

## Monitoring

[`monitor.yml`](../.github/workflows/monitor.yml) runs [`scripts/monitor.mjs`](../scripts/monitor.mjs) every four hours (at minute 40, UTC) and on demand (**Actions > Monitor > Run workflow**). Between deploys it checks both hosts:

- **Firebase Hosting** (`SITE_URL`, default `https://knowlio-app-97a42.web.app`) and **GitHub Pages** (`https://itaital.github.io/knowlio/`): the same checks as the live check above (app shell, privacy policy, `content/index.json`, today and the newest day), plus the **content buffer**: the 3 days after today (UTC) must all be published. The daily content run keeps about 7, so a shorter buffer means generation has been failing for several days, while there is still time to fix it.
- After the cutover (`PAGES_MODE=redirect`), GitHub Pages only has to forward to `SITE_URL`.

A host with a problem is checked again twice, a minute apart, so a short outage or a deploy in progress is not reported.

**The issue.** When problems remain, the monitor opens one issue labeled `monitor`, titled "Site monitor: the live site has a problem". The issue @mentions the owner, so GitHub emails them. While the problems last it does not open another issue. When the list of problems changes, it updates the issue and adds a comment; when nothing changed it stays quiet. Once every check passes, it comments "All checks pass again" and closes the issue. The workflow run itself stays green when the report worked: the problems are in the issue and in the run summary. It fails only if the monitor cannot reach the GitHub API, and then GitHub emails the failed run instead. Only issues the monitor opened (a hidden marker in the body) are touched; a person can use the `monitor` label for other issues.

Each line in the issue is `<host>: <check>: <details>`:

| Check | Meaning | What to do |
| --- | --- | --- |
| `app shell`, `privacy policy` | The host does not serve the app (HTTP error, timeout, DNS or TLS error, or a page that is not Knowlio) | Check the [Firebase status](https://status.firebase.google.com/) or [GitHub status](https://www.githubstatus.com/) page, then the last **Deploy Site** / **Daily content** run. Re-run **Deploy Site** if a deploy failed |
| `content index`, `today (<date>)`, `latest day (<date>)` | The live site lacks today's content or a listed day's file | If `public/content/` on `master` has the day, re-run **Deploy Site**; otherwise see the next row |
| `content buffer: N days after <date> are published (<date> is missing)` | Daily content has not filled the coming days | Open the latest **Daily content** runs ([daily-content.md](daily-content.md): Gemini key, quota, overloaded model) and run it by hand |
| `redirect` | GitHub Pages does not forward to `SITE_URL` after the cutover | Re-run **Deploy Site**; check `PAGES_MODE` and `SITE_URL` |

Run the checks locally (prints only, no issue): `node scripts/monitor.mjs`. Behind a TLS-inspecting proxy add `--use-system-ca`.

## Repository settings

All in **Settings > Secrets and variables > Actions**.

| Name | Kind | Value |
| --- | --- | --- |
| `GEMINI_API_KEY` | Secret | Gemini key (see [daily-content.md](daily-content.md)) |
| `FIREBASE_SERVICE_ACCOUNT` | Secret | Full JSON key of the deploy service account (below) |
| `SITE_URL` | Variable (optional) | Public URL without a trailing slash. Default `https://knowlio-app-97a42.web.app`. The one canonical host: canonical links, `hreflang`, Open Graph URLs, the sitemap, `robots.txt` and the Pages redirect all use it (see [Day pages and search engines](#day-pages-and-search-engines)). It must be an absolute `https://` address without a query or credentials; the build fails otherwise |
| `PAGES_MODE` | Variable (optional) | `redirect` turns GitHub Pages into a redirect to `SITE_URL`. Anything else (or unset) keeps the full app on Pages |
| `VITE_CONTACT_EMAIL`, `VITE_REPORT_FORM_URL`, `VITE_CF_ANALYTICS_TOKEN`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_VAPID_KEY`, `VITE_FIREBASE_APP_CHECK_SITE_KEY` | Variables (optional) | Build-time app settings: contact email, report form, analytics, push notifications. See [setup.md](setup.md) |
| `ANDROID_PACKAGE_NAME`, `ANDROID_CERT_SHA256` | Variables (optional) | The Android app's package name and SHA-256 signing fingerprint(s), comma-separated, for `/.well-known/assetlinks.json`. See [play/release-guide.md](play/release-guide.md) |

## Set up the Firebase deploy (once)

1. Open the [Firebase console](https://console.firebase.google.com/), choose the project **knowlio-app-97a42**, then **Build > Hosting**. If you see **Get started**, click it and finish the steps (you do not need to run the commands it shows).
2. Open [Google Cloud > IAM & Admin > Service Accounts](https://console.cloud.google.com/iam-admin/serviceaccounts?project=knowlio-app-97a42) and check that the project selector at the top shows **knowlio-app-97a42**.
3. Click **+ Create service account**. Name: `github-deploy`. Click **Create and continue**.
4. Under **Grant this service account access to project** add these roles, then click **Continue** and **Done**:
   - **Firebase Hosting Admin**
   - **Service Usage Consumer**
   - **API Keys Viewer**
5. In the list, click the new `github-deploy@knowlio-app-97a42.iam.gserviceaccount.com` account, open the **Keys** tab, click **Add key > Create new key**, choose **JSON**, then **Create**. A `.json` file downloads.
6. In GitHub open **itaital/knowlio > Settings > Secrets and variables > Actions > Secrets > New repository secret**. Name: `FIREBASE_SERVICE_ACCOUNT`. Secret: paste the whole content of the JSON file. Click **Add secret**. Then delete the downloaded file.
7. Open **Actions > Deploy Site > Run workflow** on `master`. When it finishes, the **firebase** job shows a deploy and `https://knowlio-app-97a42.web.app` serves the app.

These three roles are enough for Hosting. Daily push notifications need four more roles on the same account (Cloud Datastore User, Firebase Cloud Messaging API Admin, Firebase Rules Admin, Cloud Datastore Index Admin): see [setup.md, step 6.5](setup.md#65-give-the-deploy-service-account-the-extra-roles).

If step 5 says key creation is disabled by an organisation policy, the project belongs to an organisation that blocks keys. Use keyless Workload Identity Federation instead ([google-github-actions/auth](https://github.com/google-github-actions/auth#preferred-direct-workload-identity-federation)); the Firebase job then needs that step in place of the key file. Short-lived federated credentials are also the better long-term choice when keys are allowed.

## Custom domain (later)

1. Firebase console > **Hosting > Add custom domain** and follow the DNS steps at your registrar.
2. When the domain shows **Connected**, set the repository variable `SITE_URL` to `https://your-domain` and run **Deploy Site** again.

The Android app stays on `knowlio-app-97a42.web.app` for good ([play/release-guide.md](play/release-guide.md#decided)): don't make `web.app` redirect to the custom domain.

## Cutover: retire the GitHub Pages copy

When Firebase (or the custom domain) is live:

1. Add the repository variable `PAGES_MODE` = `redirect` (and `SITE_URL` if you use a custom domain).
2. Run **Actions > Deploy Site > Run workflow**.

GitHub Pages then serves a tiny page that forwards every link to the same path and query on `SITE_URL`, for example `https://itaital.github.io/knowlio/?date=2026-01-15` goes to `https://knowlio-app-97a42.web.app/?date=2026-01-15`. It also unregisters the old service worker and deletes its caches, so phones that installed the Pages version stop showing the old copy. Saved language, theme and offline content in the old origin cannot move to the new one; users simply start fresh.

To undo, delete the `PAGES_MODE` variable and deploy again.

## Caching (firebase.json)

| Path | Cache-Control |
| --- | --- |
| `/assets/**` (hashed file names) | `public, max-age=31536000, immutable` |
| `index.html`, app routes, `service-worker.js`, `manifest.json` | `no-cache` |
| `/content/**` | `no-cache` (always revalidated, so new days show up) |
| `/.well-known/**` | `no-cache` |
| Icons and images | Firebase default (1 hour) |

Only extension-less paths fall back to `index.html`; a missing `content/<day>.json` returns a real 404. Deeper paths such as `/some/old/link` (for example old Pages links forwarded after the cutover) open the app at that same URL: a small script at the top of `index.html` adds a `<base>` element pointing at the app root, so assets, content and the service worker still load from the root. The browser's preload scanner can request `…/<deep path>/assets/<file>` before that script runs, so `firebase.json` redirects such requests (301) to `/assets/<file>`. `public/.well-known/` is deployed; the Android app's `assetlinks.json` is not committed there but written into the build at deploy time by `scripts/assetLinks.mjs` from `ANDROID_PACKAGE_NAME` and `ANDROID_CERT_SHA256` (served as JSON: the SPA rewrite only matches extension-less paths).

## App pages and static files

The app has five views with their own URLs: `/` (Today), `/history`, `/saved`, `/about/` and `/privacy/`. They all run the same `index.html`; links keep `?date=` and `?lang=`.

- **About and Privacy as static pages**: the build also writes `about/index.html` and `privacy/index.html` with the English and Hebrew text already in the HTML (own title, description and canonical link), so crawlers and store reviewers can read them without JavaScript. They contain a static `<base href="../">`, so their assets load from the app root on Firebase and on Pages. Use `https://knowlio-app-97a42.web.app/privacy/` as the privacy policy URL in Google Play. Like every static page, they end with the Wikiquote credit (CC BY-SA 4.0, with links) in the HTML itself, as the licence requires, not only in the footer the app adds with JavaScript.
- **A page per day**: `/en/day/YYYY-MM-DD/` and `/he/day/YYYY-MM-DD/`, described [below](#day-pages-and-search-engines).
- **`robots.txt` and `sitemap.xml`** are generated from `SITE_URL`: home, About, Privacy and every day page in both languages, each with `lastmod`. `robots.txt` allows everything (the app itself needs `/content/`) and names the sitemap.
- **GitHub Pages** has no rewrites, so in app mode `scripts/preparePages.mjs` also writes `404.html` (a copy of `index.html`) and links such as `/knowlio/saved` open the app.
- **Analytics**: when `VITE_CF_ANALYTICS_TOKEN` is set, the Cloudflare Web Analytics script (`static.cloudflareinsights.com/beacon.min.js`, cookieless) is added to every page.

## Day pages and search engines

Every published day gets a crawlable page in each language, written at build time from `public/content/*.json` (`i18n/pages/dayPage.ts` and `staticSite.ts`, wired into the `knowlio-static-pages` plugin in `vite.config.ts`):

| URL | Content |
| --- | --- |
| `/en/day/YYYY-MM-DD/` | The day's quotes with author and Wikiquote source link, people and facts, and a button that opens the day in the app (`/?date=YYYY-MM-DD&lang=en`) |
| `/he/day/YYYY-MM-DD/` | The same in Hebrew, right to left. The English source citations stay left to right |

- **Readable without JavaScript.** The pages are plain HTML styled by the app's stylesheet and load no script (only a tiny inline one that applies the saved dark theme and text size). Each has its own title and description, a canonical link, `hreflang` for `en`, `he` and `x-default` (English), Open Graph and Twitter tags, JSON-LD (`Article` with the quotations and the people) and the Wikiquote credit. A language gets a page only when the day has content in it, and a quote's Source link appears only when the day's JSON records one (`quoteSources`).
- **Only days up to the build date.** The build date is today's date in Israel at build time (`Asia/Jerusalem`), so a day's page is published once that day has begun in Israel, up to about three hours before it begins in UTC. Future days stay in the app's buffer with no page and no sitemap entry. The site is rebuilt by every push to master, every Daily content run (09:15 and 17:15 UTC) and the nightly deploy at 22:20 UTC ([`deploy.yml`](../.github/workflows/deploy.yml)), which publishes the new day's page just after Israeli midnight (00:20 in winter, 01:20 in summer; GitHub sometimes starts scheduled runs late). `SITE_BUILD_DATE=YYYY-MM-DD npm run build` overrides the date (tests, local previews).
- **One canonical host.** Firebase and Pages serve the same files, so every page names `SITE_URL` (default the Firebase host) in its canonical link, `hreflang` links, Open Graph URL, the sitemap and `robots.txt`. The copy on GitHub Pages therefore points search engines at the Firebase address and never competes with it. The pages use a static `<base>` and relative links, so they also work under `/knowlio/` on Pages. When you add a custom domain, set `SITE_URL` to it (one host only) and deploy again.
- **Not part of the app's offline cache.** The service worker neither precaches nor answers day-page navigations (they are indexed pages, not the app); a visitor with the app installed still gets the static page, and its button opens the app.
- **Unknown days.** A day URL without a page (for example a future day) is answered with the app on Firebase (HTTP 200, a soft 404) and with `404.html` on Pages. Only the sitemap and the prev/next links decide what search engines are told about.

### Google Search Console (once, by the owner)

1. In [Search Console](https://search.google.com/search-console) add a **URL prefix** property for `https://knowlio-app-97a42.web.app/` (or your custom domain) and verify it. For a `web.app` address use the HTML file method: put the file Google gives you in `public/` and deploy. The DNS method is not available because the DNS of `web.app` is not yours.
2. Open **Sitemaps** and submit `sitemap.xml`. `robots.txt` also names it, so other crawlers find it on their own. It is regenerated by every deploy, so new days appear without further action.
3. Optionally use **URL inspection > Request indexing** for the home page and a few day pages, and import the site into Bing Webmaster Tools.
4. Check **Pages** after a few days: the day pages should be indexed with the canonical address on the `SITE_URL` host.

## Service worker and updates

`service-worker.ts` is built with [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) (Workbox, `injectManifest`):

- **Precache**: the app shell (HTML, JS, CSS, icons, manifest). The app opens offline. The Firebase SDK (only used to turn notifications on or off) is a separate file that is downloaded on demand and not precached.
- **Daily content**: `content/*.json` is network first, falling back to the cache (up to 120 days) when offline. The app also keeps a local copy of read days, so Today can show a previously read day even when several newer days are not cached. After Today loads online, the app saves `index.json` and the next two published days in idle time, so the next morning opens offline and History lists every published day.
- **Updates**: when a new release is deployed, a small bilingual bar ("A new version of Knowlio is available" / "גרסה חדשה של Knowlio זמינה") offers **Update** (reloads into the new version) or **Later**. Open tabs and installed apps check for a new release every hour.
- **Push notifications**: the same worker receives the daily Firebase Cloud Messaging message and shows it in the subscriber's language; a click opens or focuses the app. See [push-notifications.md](push-notifications.md).
- **Migration**: the worker keeps the old URL `service-worker.js`, so devices with the previous hand-written worker update in place. It takes over without a prompt and deletes the old `knowlio-cache-*` caches.

## Icons, manifest and social images

| File | Made by |
| --- | --- |
| `public/icons/*.png`, `public/favicon.ico`, `public/og-image.png` | `npm run assets:icons` (from `public/icon.svg`) |
| `public/screenshots/narrow-en.png`, `narrow-he.png` | `npm run build && npm run assets:screenshots -- --date=YYYY-MM-DD` (needs Google Chrome) |
| `docs/play/graphics/` (Google Play icon, feature graphics, screenshots; not deployed) | `npm run build && npm run assets:screenshots -- --store` |
| `manifest.json` | Generated at build time from `vite.config.ts` |

Run the scripts again after changing the logo or the design, and commit the results.
