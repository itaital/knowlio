# Daily content pipeline

Knowlio publishes one page per day with no server and no database. GitHub is the whole backend:

1. A scheduled GitHub Action asks Gemini for new content.
2. The result is validated and saved as JSON files in `public/content/`.
3. The same workflow builds the site and publishes it to Firebase Hosting and GitHub Pages ([hosting.md](hosting.md)).
4. The browser fetches the JSON for the user's local date.

## Data format

```text
public/content/2026-01-15.json   one file per day
public/content/index.json        ["2026-01-14", "2026-01-15", ...]  sorted ascending
```

A day file uses the `DailyQuoteBundle` shape from `types.ts`:

```json
{
  "date": "2026-01-15",
  "languages": {
    "en": {
      "quoteOfTheDay": ["Quote text - Author Name", "... - ...", "... - ..."],
      "whoWereThey": [{ "name": "Author Name", "bio": "..." }],
      "interestingKnowledge": [{ "title": "...", "text": "40-60 words" }]
    },
    "he": { "...": "same structure, written in Hebrew" }
  }
}
```

`index.json` always lists exactly the day files that exist. The generator rebuilds it after every saved day.

## Validation rules

Implemented in `scripts/lib/content.mjs` and run by the generator, by `npm run validate:content`, and by CI (`npm test`):

- exactly the languages `en` and `he`
- each language: exactly 3 quotes formatted `Quote - Author`, 3 `whoWereThey` biographies whose names match those authors, and 5 `interestingKnowledge` facts `{title, text}` with 35-70 words of text (target 40-60)
- Hebrew fields contain Hebrew characters; English fields contain none
- no encoding artifacts (for example `Ã©`)
- no quote or fact title repeated, inside a day or on any other saved day
- `index.json` is sorted, has no duplicates and matches the files on disk

## What the generator does

`npm run generate:content` (`scripts/generateDailyContent.mjs`):

- finds missing dates from today through today + 3 in UTC and does nothing (and needs no API key) when none are missing
- sends Gemini the last ~60 days of quotes and fact titles so it avoids repeats
- validates each answer, and retries up to 3 times, telling the model what was wrong
- writes a day only when it is fully valid (atomic write); a day that never validates is skipped and the command exits with an error, while days that succeeded are kept
- rebuilds `index.json`

Options: `--today=YYYY-MM-DD`, `--ahead=3`, `--dir=public/content`, `--provider=<path>`.

## Setting up the repository

1. Create a free key in [Google AI Studio](https://aistudio.google.com/apikey).
2. **Settings > Secrets and variables > Actions > New repository secret**: name `GEMINI_API_KEY`.
3. **Settings > Pages > Source: GitHub Actions**. For Firebase Hosting add the `FIREBASE_SERVICE_ACCOUNT` secret ([hosting.md](hosting.md#set-up-the-firebase-deploy-once)).
4. If `master` is protected, allow `github-actions[bot]` to push to it, otherwise the commit step of the workflow fails.
5. Optional: repository variable `GEMINI_MODEL` (default `gemini-helium`, which has a free tier). Model names change over time; set this variable if Google retires the default.

## Running the workflow manually

**Actions > Daily content > Run workflow** (choose `master`). Use this for the first run and any time you want to refill after a failure. It is safe to run repeatedly: existing days are never overwritten.

The scheduled run happens daily at 02:37 UTC. Exact timing does not matter because content is always generated 3 days ahead.

## How the app shows content

- **Today**: fetches `content/<local date>.json`. If that file is missing it shows the latest earlier day with a "latest available" note (English and Hebrew) instead of an error.
- **History**: reads `index.json` and lists only dates up to today, so pre-generated future days stay hidden.
- **Offline**: successful fetches are cached in `localStorage`, and the service worker serves `content/*.json` network first, then from its cache.
- **Preview**: `?date=YYYY-MM-DD` shows that day (and History up to that day).

## Replacing Gemini

The only Gemini-specific code is `scripts/lib/gemini.mjs`. A provider is an object with one method:

```js
generateDay({ date, recent, previousErrors }) // => Promise<{ languages: { en, he } }>
```

`recent` has `quotes` and `factTitles` to avoid, `previousErrors` explains why the last attempt was rejected. To use another provider, write a module exporting `createProvider(env)` and run:

```bash
node scripts/generateDailyContent.mjs --provider=./my-provider.mjs
```

or change `createProviderFromEnv` in `scripts/lib/gemini.mjs`. The generator validates whatever a provider returns, so a provider never needs to be trusted.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Run fails with `GEMINI_API_KEY is not set` | The repository secret is missing or misspelled |
| `HTTP 404` / model not found from Gemini | Set the `GEMINI_MODEL` repository variable to a current free-tier model |
| `HTTP 429` | Free-tier rate limit. The client retries with backoff; re-run later |
| A day keeps being rejected | The run log lists the validation errors; re-running usually fixes it |
| Site says no content found | The first run has not happened yet. Run the workflow manually |
| Commit step fails | `master` is protected; allow the Actions bot to push |
