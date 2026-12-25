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

Days written by the current generator also carry optional metadata that the app ignores today:

```json
{
  "date": "2026-01-15",
  "contentVersion": 2,
  "languages": {
    "en": {
      "quoteOfTheDay": ["..."],
      "quoteSources": [{ "id": "3f2a…", "author": "Marie Curie", "source": "Letter to her brother (1894)", "url": "https://en.wikiquote.org/wiki/Marie_Curie" }],
      "whoWereThey": ["..."],
      "interestingKnowledge": [{ "title": "...", "text": "...", "category": "space" }]
    },
    "he": { "quoteSources": "same as en", "interestingKnowledge": "same categories as en" }
  }
}
```

`quoteSources[i]` describes `quoteOfTheDay[i]`. Fact categories are `space`, `nature`, `history`, `human-body`, `language`, `technology`, `art`, `food`, `geography` and `science`.

## Quote bank

`data/quoteBank.json` holds about 3,100 short quotes by 279 people, taken only from the sourced quote sections of [English Wikiquote](https://en.wikiquote.org). Every entry has `text`, `author`, `source` (the citation given on Wikiquote) and `url` (the Wikiquote page).

The bank is built by `scripts/buildQuoteBank.mjs` from the curated author list in `scripts/lib/quoteAuthors.mjs` (writers, scientists, artists, musicians, philosophers and other notable people from many eras, cultures and fields; no current political figures). The builder:

- reads only the main quote sections, and skips Disputed, Misattributed, Attributed, Unsourced and "Quotes about" sections, and any quote whose notes cast doubt on it
- keeps quotes that have a citation, are 200 characters or less, are complete sentences in English, and do not need context (no elisions, dialogue, verse fragments or leading "And/But/This")
- leaves out quotes on sensitive topics (religion, war and violence, politics, alcohol and drugs, and similar)
- ranks quotes, preferring those Wikiquote highlights (bold text and image captions), and keeps up to 20 per author
- records the page revision of every author, and keeps any quote already used by a published day

```bash
node scripts/buildQuoteBank.mjs                 # current pages
node scripts/buildQuoteBank.mjs --pinned        # the exact revisions recorded in the bank
node --use-system-ca scripts/buildQuoteBank.mjs # behind a TLS-inspecting proxy
```

To add people, add their Wikiquote page titles to `scripts/lib/quoteAuthors.mjs` and rebuild. With the 60-day author rule the current bank lasts about 1.7 years of daily pages; the generator fails with a clear message when no three authors are free, so add authors before then.

### License and attribution

The quote texts and citations come from English Wikiquote, written by Wikiquote contributors, and are licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Each entry links to its source page, whose history lists its authors. `data/quoteBank.json` is an adaptation (selected and filtered quotes) and is shared under the same license. When the app shows a quote it should credit Wikiquote and link the entry's `url`.

## Validation rules

Implemented in `scripts/lib/content.mjs` and run by the generator, by `npm run validate:content`, and by CI (`npm test`):

- exactly the languages `en` and `he`
- each language: exactly 3 quotes formatted `Quote - Author`, 3 `whoWereThey` biographies whose names match those authors, and 5 `interestingKnowledge` facts `{title, text}` with 35-70 words of text (target 40-60)
- Hebrew fields contain Hebrew characters; English fields contain none
- no encoding artifacts (for example `Ã©`)
- no quote or fact title repeated, inside a day or on any other saved day
- `index.json` is sorted, has no duplicates and matches the files on disk

Days with `"contentVersion": 2` (everything the generator writes now) must also pass these rules. Older days have no `contentVersion` and are not affected:

- each English quote is exactly a quote bank entry, `"<text> - <author>"`, and `quoteSources` matches that entry in both languages
- every fact has a category from the list above, the five categories of a day are different, and Hebrew uses the same categories as English
- Hebrew has no niqqud
- an author does not appear again within 60 days
- no fact is a near duplicate of another fact that day or of any fact on an earlier day. The check compares the content words (without stop words, with simple stemming) of title and text; a Jaccard overlap of 0.25 or more, or two titles sharing at least two content words with an overlap of 0.6 or more, counts as the same fact. On real content, unrelated facts score below 0.1 and rewordings of one fact score 0.28-0.42.

## What the generator does

`npm run generate:content` (`scripts/generateDailyContent.mjs`):

- finds missing dates from today through today + 7 in UTC and does nothing (and needs no API key) when none are missing
- picks the day's 3 quotes from the quote bank: unused quotes, authors not used within 60 days before or after the date, three different authors from different fields when possible. The choice is deterministic for a date
- picks the day's 5 fact categories, preferring those least used in the 10 days around the date, so topics rotate
- asks Gemini to write only the biographies, the Hebrew quote translations (using an established translation when one exists) and the 5 facts. The generator writes the English quotes, author names, sources and categories itself, so the model cannot change them
- writes one **draft** per day, then corrects that draft until it passes; it never throws a draft away and starts over:
  1. offline checks (all rules above). If the draft fails, it goes to a **revise** call with the list of errors, which returns the corrected draft (no review is spent on a broken draft)
  2. the **AI review**, a separate Gemini call that checks fact accuracy (including contested "only/first/largest" claims), that quotes, authors and biographies match, natural and grammatical Hebrew (no calques, correct agreement, consistent name spelling, no niqqud), and sensitive content (no current politics, contested religious claims, graphic violence or medical advice; suitable for all ages). It returns `{ approved, problems, fixes, replaceQuotes }`
  3. if the review lists `fixes` (the corrected text of each flagged field), the generator applies them to the draft, re-checks it offline and reviews it again, telling the reviewer what was fixed. Problems without fixes go to a revise call. Fixes can never change the English quotes or names, which come from the bank
  4. a quote listed in `replaceQuotes` is swapped for another bank quote, the reviser writes the new Hebrew quote and biographies, and the rejected quote is recorded in `data/rejectedQuotes.json` so it is never picked again. The workflow commits that file with the content
- writes a day only when it passed every rule and a review approved it (atomic write), then rebuilds `index.json`
- fills the earliest missing days first, so a limit or outage never leaves today missing while later days are filled

Options: `--today=YYYY-MM-DD`, `--ahead=7`, `--dir=public/content`, `--provider=<path>`, `--bank=data/quoteBank.json`, `--rejected=data/rejectedQuotes.json`.

### When the run is red

The run fails only when **today or tomorrow in UTC+14** (the earliest time zone, so the dates any user may open next) has no file after the run. Any other day it could not fill is reported as a warning, and the next daily run retries it; the 7-day buffer leaves plenty of room. The job summary lists the days saved, the days missed with the reason, and the number of model calls.

### Gemini calls, limits and timing

| | Model calls |
| --- | --- |
| A day approved at the first review | 2 (draft + review) |
| A day with one round of fixes | 3 (draft + review + review) |
| A day with a revision or a swapped quote | 4 (draft + review + revise + review) |
| Most calls for one day (`MAX_CALLS_PER_DAY`, at most 4 reviews) | 7 |
| Most calls in one run (`MAX_CALLS_PER_RUN`) | 40 |

- A normal daily run adds one day: 2-4 calls. Filling 8 missing days typically takes 20-30 calls, under the cap of 40. When the cap is reached, the remaining (later) days wait for the next run.
- Each call takes about 1-4 minutes (the model reasons before answering), so 40 calls take about 1.5-2.5 hours. The generator starts no new day after 200 minutes, and the step times out at 240 minutes, inside the 6-hour job limit.
- **Pacing**: at least 20 s between the starts of two requests, so at most 3 requests per minute.
- **HTTP 429 (per-minute quota)**: the client reads `RetryInfo.retryDelay` from the error body, waits that long (60 s if missing) plus a few seconds, and retries, up to 6 times per call.
- **HTTP 429 with a per-day quota** (`quotaId` containing `PerDay`): the run stops at once, keeps every saved day and reports the rest as missed.
- **HTTP 5xx / network errors**: exponential backoff with jitter (about 20 s, 40 s, 80 s, 160 s, 300 s), up to 5 retries per call.
- None of these temporary failures counts as a content attempt: the same step is tried again with the same draft. A day that still fails after two such outages is left for the next run, and the generator moves on to the next day.
- Error logs show the status, `quotaId`, `quotaValue` and `retryDelay` instead of the raw body, for example `HTTP 429 RESOURCE_EXHAUSTED quotaId=GenerateRequestsPerMinutePerProjectPerModel-FreeTier quotaValue=10 retryDelay=37s`.
## Setting up the repository

1. Create a free key in [Google AI Studio](https://aistudio.google.com/apikey).
2. **Settings > Secrets and variables > Actions > New repository secret**: name `GEMINI_API_KEY`.
3. **Settings > Pages > Source: GitHub Actions**. For Firebase Hosting add the `FIREBASE_SERVICE_ACCOUNT` secret ([hosting.md](hosting.md#set-up-the-firebase-deploy-once)).
4. If `master` is protected, allow `github-actions[bot]` to push to it, otherwise the commit step of the workflow fails.
5. Optional: repository variable `GEMINI_MODEL` (default `gemini-helium`, which has a free tier). Model names change over time; set this variable if Google retires the default.

## Running the workflow manually

**Actions > Daily content > Run workflow** (choose `master`). Use this for the first run and any time you want to refill after a failure. It is safe to run repeatedly: existing days are never overwritten.

The scheduled run happens daily at 02:37 UTC. Exact timing does not matter because content is always generated 7 days ahead.

## How the app shows content

- **Today**: fetches `content/<local date>.json`. If that file is missing it shows the latest earlier day with a "latest available" note (English and Hebrew) instead of an error.
- **History**: reads `index.json` and lists only dates up to today, so pre-generated future days stay hidden.
- **Offline**: successful fetches are cached in `localStorage`, and the service worker serves `content/*.json` network first, then from its cache.
- **Preview**: `?date=YYYY-MM-DD` shows that day (and History up to that day).

## Replacing Gemini

The only Gemini-specific code is `scripts/lib/gemini.mjs`. A provider is an object with these methods:

```js
generateDay({ date, recent, previousErrors, quotes, categories }) // => Promise<{ languages: { en, he } }>
reviewDay({ date, bundle, previousProblems }) // => Promise<{ approved, problems: string[], fixes: { path, value }[], replaceQuotes: number[] }>
reviseDay({ date, draft, problems, quotes, categories }) // => Promise<{ languages: { en, he } }>  (optional)
```

`recent` has `quotes` and `factTitles` to avoid, `previousErrors` explains why the last attempt was rejected, `quotes` are the day's bank quotes (`{ text, author, source }`) and `categories` the 5 fact topics in order. The generator refuses a provider without `reviewDay`, because no day is saved without a review. Without `reviseDay` it falls back to `generateDay` with the problems as `previousErrors`. A provider error with `transient: true` is retried without using up content attempts; `quotaExhausted: true` stops the run. To use another provider, write a module exporting `createProvider(env)` and run:

```bash
node scripts/generateDailyContent.mjs --provider=./my-provider.mjs
```

or change `createProviderFromEnv` in `scripts/lib/gemini.mjs`. The generator validates whatever a provider returns, so a provider never needs to be trusted.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Run fails with `GEMINI_API_KEY is not set` | The repository secret is missing or misspelled |
| `HTTP 404` / model not found from Gemini | Set the `GEMINI_MODEL` repository variable to a current free-tier model |
| `HTTP 429 ... PerMinute` in the log | Free-tier rate limit; the client waits the `retryDelay` and continues |
| `Gemini daily quota exhausted` | The free daily quota is used up; the run keeps what it saved and the next run continues |
| `HTTP 503 UNAVAILABLE` | Gemini is overloaded; the client backs off and retries, and missed days are retried by the next run |
| A day keeps being rejected | The run log lists the validation errors and review problems; re-running usually fixes it |
| `the quote bank has only N author(s) available` | Too few authors are free under the 60-day rule; add authors and rebuild the bank |
| `the run reached its limit of 40 model calls` | Many days were missing; the rest are generated on the next run |
| The same bank quote keeps getting rejected | It is recorded in `data/rejectedQuotes.json` and never picked again |
| Site says no content found | The first run has not happened yet. Run the workflow manually |
| Commit step fails | `master` is protected; allow the Actions bot to push |
