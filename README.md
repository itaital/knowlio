# Knowlio

Knowlio is a daily knowledge page in **English and Hebrew**: three quotes, short biographies of their authors, and five interesting facts. Everyone sees the same page for the same calendar date (each user's own local date).

The site is static. There is no server and no database: a scheduled GitHub Action generates the content and stores it as JSON files in this repository. The built site is published to **Firebase Hosting** (production) and to **GitHub Pages** (until the cutover). See [`docs/hosting.md`](docs/hosting.md).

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

Optional: set a repository variable `GEMINI_MODEL` (Settings > Secrets and variables > Actions > Variables) to use a different Gemini model. The default is `gemini-helium`. `SITE_URL` and `PAGES_MODE` are described in [`docs/hosting.md`](docs/hosting.md).

## Run locally

Prerequisite: Node.js 22.

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # validate content + script tests + typecheck + ESLint + production build
npm run build && npm run preview   # production build with the service worker
```

Generate content locally (needs a key; the key is only read from the environment and never reaches the browser bundle):

```bash
# PowerShell: $env:GEMINI_API_KEY = "..."
GEMINI_API_KEY=... npm run generate:content
npm run validate:content
```

Preview a specific day in the app with `?date=YYYY-MM-DD`, for example `http://localhost:3000/?date=2026-01-15`.

## Languages

The app starts in the language the user picked before; otherwise Hebrew when the device language is Hebrew, else English. All UI text lives in `i18n/locales/<code>.ts` and is read with `t('key')` from `useI18n()`; `i18n/languages.ts` holds the single list of languages (name, direction, date format).

To add a language (for example Arabic `ar` or Russian `ru`):

1. Copy `i18n/locales/he.ts` to `i18n/locales/<code>.ts`, set `code`, `nativeName`, `dir` and `dateLocale`, and translate every message. TypeScript reports any missing key.
2. Add it to `LOCALES` in `i18n/languages.ts`.
3. Make the content pipeline generate the same language code in `public/content/*.json`.

## Project layout

| Path | Purpose |
| --- | --- |
| `public/content/` | One JSON file per day plus `index.json` (the stored data) |
| `scripts/generateDailyContent.mjs` | Fills missing days using an AI provider |
| `scripts/lib/gemini.mjs` | The only module that talks to Gemini (replaceable) |
| `scripts/validateContent.mjs`, `scripts/lib/content.mjs` | Content rules used by the generator, CI and `npm test` |
| `scripts/tests/` | Offline tests for the generator, Gemini client and validator |
| `scripts/generateIcons.mjs`, `scripts/captureScreenshots.mjs` | Regenerate icons, favicon, Open Graph image and store screenshots |
| `scripts/preparePages.mjs` | Builds the GitHub Pages artifact (full app or redirect) |
| `services/factsService.ts` | Fetches and caches content in the app |
| `i18n/` | Languages, UI dictionaries and the `t()` helper |
| `service-worker.ts` | Offline cache and update flow (Workbox) |
| `firebase.json` | Firebase Hosting rewrites and cache headers |
| `.github/workflows/` | `daily-content.yml` (generate + publish), `deploy.yml` (publish on push), `publish-site.yml` (shared build and deploy), `validate.yml` |
