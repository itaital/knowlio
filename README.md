# Knowlio

Knowlio is a daily knowledge page in **English and Hebrew**: three quotes, short biographies of their authors, and five interesting facts. Everyone sees the same page for the same calendar date (each user's own local date). It is free, has no ads and no accounts, installs as an app (PWA) and works offline.

The site is static. Daily content is not in a database: a scheduled GitHub Action generates it and stores it as JSON files in this repository. The built site is published to **Firebase Hosting** (production) and to **GitHub Pages** (until the cutover). See [`docs/hosting.md`](docs/hosting.md). The only server-side data is the optional push notification subscriptions in Cloud Firestore.

## Features

- **Today and History**: today's page in the user's local date (with the weekday, and the Hebrew-calendar date in Hebrew), or the latest published day with a note; earlier days in History, with previous/next day buttons. The next two days are saved ahead of time, so the next morning opens offline too. Offline, a day that was never opened points to History and Saved.
- **Saved**: a heart on every quote, fact and person keeps it (with its date and language) on the device. Removing one offers Undo.
- **Share as image**: from the "⋯" menu on every item, a branded picture of one item (app icon, language, right-to-left and dark mode aware) through the phone's share sheet, or downloaded with the text copied. The "Share" button in the quotes card shares all of today's quotes as text.
- **Listen**: a "Listen" button above the day's cards reads the day aloud in the page's language with the device's own voice (the browser's speech synthesis: the app has no speech service and downloads nothing). Local voices come first and also work offline; a browser's online voice is used only when the device has no local voice for the language, and then the browser, not the app, sends the text to its voice provider. Tap the button again to stop; it also stops when the day, the language or the page changes. It is hidden when the device has no voice for the language, which can happen for Hebrew.
- **Report a mistake**: in the "⋯" menu on every item; opens a pre-filled Google Form (or a GitHub issue until the form is set up).
- **Quote sources**: a "Source" link to Wikiquote when the day records one.
- **Daily streak**: days in a row the app was opened on this device, shown at the end of Today.
- **Settings**: three text sizes for the reading text, light or dark mode, and daily push notifications at about 8 AM local time (Firebase Cloud Messaging, opt-in). See [`docs/push-notifications.md`](docs/push-notifications.md).
- **About** and **Privacy policy** pages in both languages, also as static pages at `/about/` and `/privacy/` for the Google Play listing.
- **A page per day for search engines**: `/en/day/YYYY-MM-DD/` and `/he/day/YYYY-MM-DD/` show the day's quotes (with their Wikiquote links), people and facts as plain HTML, with a button that opens the day in the app. Only days up to today (Israel) get a page, and `sitemap.xml` lists them all. Every static page carries the Wikiquote CC BY-SA credit. See [`docs/hosting.md`](docs/hosting.md#day-pages-and-search-engines).
- Cookieless analytics (Cloudflare Web Analytics), only when its token is set.

Owner setup for all of these, in order: [`docs/setup.md`](docs/setup.md).

## How the daily flow works

```text
GitHub Action (daily + manual) ── Gemini ──> validate ──> public/content/YYYY-MM-DD.json
                                                          public/content/index.json
                                          commit to master ──> test + build ──> Firebase Hosting
                                                                              └─> GitHub Pages
Browser ── fetch content/<today>.json (cached for offline) <──────────────────┘
```

- The workflow [`daily-content.yml`](.github/workflows/daily-content.yml) runs every day and fills every missing date from today through today + 7 (UTC). The buffer covers time zones ahead of UTC and a week of failed runs. Quotes come from a sourced Wikiquote bank and every day passes an AI fact-check before it is saved; see [docs/daily-content.md](docs/daily-content.md).
- A day is committed only after it passes validation. There is no pull request to approve.
- The app reads today's file using the user's local date. If it is not published yet, it shows the latest earlier day with a small "latest available" note. History lists only dates up to today.

Details, validation rules and troubleshooting: [`docs/daily-content.md`](docs/daily-content.md).

## One-time setup (repository owner)

1. Get a free Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).
2. In the repository open **Settings > Secrets and variables > Actions > New repository secret**, name it `GEMINI_API_KEY` and paste the key.
3. Open **Settings > Pages** and set **Source** to **GitHub Actions**.
4. Open the **Actions** tab, choose **Daily content**, then **Run workflow** (on `master`). This creates the first days and deploys the site. After that it runs by itself every day.
5. Set up the Firebase deploy: follow [Set up the Firebase deploy](docs/hosting.md#set-up-the-firebase-deploy-once) (creates the `FIREBASE_SERVICE_ACCOUNT` secret). Until then, deploys skip Firebase and only update GitHub Pages.
6. Turn on the optional services (contact email, report form, analytics, push notifications, Telegram channel): [`docs/setup.md`](docs/setup.md).

Optional: set a repository variable `GEMINI_MODEL` (Settings > Secrets and variables > Actions > Variables) to use a different Gemini model. The default is `gemini-helium`. `GEMINI_FALLBACK_MODEL` (a second free-tier model, e.g. `gemini-4-hydrogen`) and `GEMINI_DAILY_REQUESTS` (default 18, under the free tier's 20 requests per model per day) are explained in [`docs/daily-content.md`](docs/daily-content.md#the-free-tier-daily-quota). `SITE_URL` and `PAGES_MODE` are described in [`docs/hosting.md`](docs/hosting.md); the `VITE_*` variables in [`docs/setup.md`](docs/setup.md).

## Run locally

Prerequisites: Node.js 22 and Google Chrome (the tests run in it).

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # everything below except the emulator and Lighthouse checks
npm run build && npm run preview   # production build with the service worker
```

Optional settings for local runs go in `.env.local` (copy [`.env.example`](.env.example)).

| Command | What it runs |
| --- | --- |
| `npm run validate:content` | Content rules for `public/content/` |
| `npm run test:scripts` | Node tests for the generator, sender, smoke check (`scripts/tests/`) |
| `npm run typecheck`, `npm run lint` | TypeScript and ESLint |
| `npm run test:unit` | Vitest + React Testing Library in Chrome (`tests/unit/`): Today, latest-available fallback, History, Saved, streak, language and RTL, text size, report links (GitHub fallback and a configured Google Form), sharing, the Listen button with a fake speech engine. Ignores any `VITE_*` settings from the environment or `.env` files |
| `npm run test:e2e` | Playwright on the production build (`tests/e2e/`, run `npm run build` first): English, Hebrew, offline, missing day, favorites, share, Listen button layout, push notification display, About/Privacy, day pages and sitemap |
| `npm run test:emulators` | Firestore rules, the push sender and the push opt-in flow against the Firebase emulators (needs Java 25+; run `npm run tools:firebase` once to install the locked Firebase CLI) |
| `npm run test:lighthouse` | Lighthouse CI on the build (accessibility must be 100) |

`npm test` runs the first five plus the build. CI (`validate.yml`) also runs the emulator and Lighthouse checks. Set `PLAYWRIGHT_CHANNEL=chromium` to use Playwright's own browser instead of Chrome (`npx playwright install chromium`).

Generate content locally (needs a key; the key is only read from the environment and never reaches the browser bundle):

```bash
# PowerShell: $env:GEMINI_API_KEY = "..."
GEMINI_API_KEY=... npm run generate:content
npm run validate:content
```

Preview a specific day in the app with `?date=YYYY-MM-DD`, for example `http://localhost:3000/?date=2026-01-15`. Add `&lang=he` to open it in Hebrew without changing the saved language.

## Languages

The app starts in the language the user picked before; otherwise Hebrew when the device language is Hebrew, else English. All UI text lives in `i18n/locales/<code>.ts` and is read with `t('key')` from `useI18n()`; `i18n/languages.ts` holds the single list of languages (name, direction, date format). The About, Privacy and day-page texts are in `i18n/pages/<code>.ts`.

To add a language (for example Arabic `ar` or Russian `ru`):

1. Copy `i18n/locales/he.ts` to `i18n/locales/<code>.ts`, set `code`, `nativeName`, `dir` and `dateLocale`, and translate every message. TypeScript reports any missing key. Do the same for `i18n/pages/he.ts` (About, Privacy and the day pages).
2. Add it to `LOCALES` in `i18n/translate.ts` and `LEGAL_PAGES` in `i18n/pages/index.ts`.
3. Make the content pipeline generate the same language code in `public/content/*.json`, and allow it in `firestore.rules` and `scripts/lib/push.mjs` (push notifications).

## Project layout

| Path | Purpose |
| --- | --- |
| `public/content/` | One JSON file per day plus `index.json` (the stored data) |
| `scripts/generateDailyContent.mjs` | Fills missing days using an AI provider |
| `scripts/lib/gemini.mjs` | The only module that talks to Gemini (replaceable) |
| `scripts/validateContent.mjs`, `scripts/lib/content.mjs` | Content rules used by the generator, CI and `npm test` |
| `scripts/tests/` | Offline tests for the generator, Gemini client, validator, push sender, smoke check and monitor |
| `scripts/sendDailyPush.mjs`, `scripts/lib/push.mjs` | Hourly push notification sender |
| `scripts/smokeCheck.mjs`, `scripts/monitor.mjs` | Post-deploy check of the live site (app, privacy policy, sitemap, day pages, content); scheduled check of both hosts that opens an issue ([hosting.md](docs/hosting.md#monitoring)) |
| `scripts/generateIcons.mjs`, `scripts/captureScreenshots.mjs` | Regenerate icons, favicon, Open Graph image and store screenshots |
| `scripts/preparePages.mjs` | Builds the GitHub Pages artifact (full app or redirect) |
| `components/` | React UI (`ItemActions.tsx`: save, share, report; `ListenButton.tsx`: read the day aloud; `Saved.tsx`; `SettingsDialog.tsx`; `LegalPage.tsx`) |
| `services/` | App logic: content fetching (`factsService.ts`), favorites, streak, text size, share card, report links, routes, push, read aloud (`speech.ts`, `daySpeech.ts`) |
| `config.ts` | Build-time settings from the `VITE_*` variables |
| `i18n/` | Languages, UI dictionaries, the `t()` helper, and the static pages (About, Privacy, day pages, sitemap) in `i18n/pages/` |
| `service-worker.ts` | Offline cache, update flow and push notifications (Workbox) |
| `firebase.json`, `firestore.rules`, `firestore.indexes.json` | Firebase Hosting, Firestore security rules and emulator settings |
| `tests/` | `unit/` (Vitest in the browser), `e2e/` (Playwright), `rules/` and `emulator-e2e/` (Firebase emulators) |
| `.github/workflows/` | `daily-content.yml` (generate + publish), `deploy.yml` (publish on push and nightly, just after midnight in Israel), `publish-site.yml` (shared build, deploy and live check), `daily-push.yml` (hourly notifications), `monitor.yml` (live check every four hours), `validate.yml` |
