# Knowlio

Knowlio is a daily knowledge page in **English and Hebrew**: three quotes, short biographies of their authors, and five interesting facts. Everyone sees the same page for the same calendar date (each user's own local date).

The site is static. There is no server and no database: a scheduled GitHub Action generates the content, stores it as JSON files in this repository, and GitHub Pages serves it.

## How the daily flow works

```text
GitHub Action (daily + manual) ── Gemini ──> validate ──> public/content/YYYY-MM-DD.json
                                                          public/content/index.json
                                          commit to master ──> build ──> deploy to GitHub Pages
                                                                              │
Browser ── fetch content/<today>.json (cached in localStorage for offline) <──┘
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

Optional: set a repository variable `GEMINI_MODEL` (Settings > Secrets and variables > Actions > Variables) to use a different Gemini model. The default is `gemini-helium`.

## Run locally

Prerequisite: Node.js 22.

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # validate content + generator tests + production build
```

Generate content locally (needs a key; the key is only read from the environment and never reaches the browser bundle):

```bash
# PowerShell: $env:GEMINI_API_KEY = "..."
GEMINI_API_KEY=... npm run generate:content
npm run validate:content
```

Preview a specific day in the app with `?date=YYYY-MM-DD`, for example `http://localhost:3000/?date=2026-01-15`.

## Project layout

| Path | Purpose |
| --- | --- |
| `public/content/` | One JSON file per day plus `index.json` (the stored data) |
| `scripts/generateDailyContent.mjs` | Fills missing days using an AI provider |
| `scripts/lib/gemini.mjs` | The only module that talks to Gemini (replaceable) |
| `scripts/validateContent.mjs`, `scripts/lib/content.mjs` | Content rules used by the generator, CI and `npm test` |
| `scripts/tests/` | Offline tests for the generator, Gemini client and validator |
| `services/factsService.ts` | Fetches and caches content in the app |
| `.github/workflows/` | `daily-content.yml` (generate + deploy), `deploy.yml`, `validate.yml` |
