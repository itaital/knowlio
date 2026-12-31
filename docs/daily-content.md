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

To add people, add their Wikiquote page titles to `scripts/lib/quoteAuthors.mjs` and rebuild. With the 60-day author rule and the blocklist below, the current bank lasts about 13 months of daily pages; the generator fails with a clear message when no three authors are free, so add authors before then.

### Blocklist

`data/blockedQuotes.json` lists bank quotes screened out by hand, so they are never picked: out of context, political, religious, offensive, sexual, violent, about self-harm, no longer true, broken text, or likely to upset a general Israeli family audience. Each entry has `id`, `author`, `text`, `category` and `reason`. Entries are matched by normalized text (case and punctuation are ignored), so they still apply after the bank is rebuilt. Remove an entry to allow its quote again. A rebuild can add quotes that were never screened; review the new ones and add the bad ones to the list.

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
- picks the day's 3 quotes from the quote bank: unused quotes that are not on the blocklist, authors not used within 60 days before or after the date, three different authors from different fields when possible. The choice is deterministic for a date
- picks the day's 5 fact categories, preferring those least used in the 10 days around the date, so topics rotate
- asks Gemini to write only the biographies, the Hebrew quote translations (using an established translation when one exists) and the 5 facts. The generator writes the English quotes, author names, sources and categories itself, so the model cannot change them
- writes one **draft** per day, then corrects that draft until it passes; it never throws a draft away and starts over:
  1. offline checks (all rules above). If the draft fails, it goes to a **revise** call with the list of errors, which returns the corrected draft (no review is spent on a broken draft)
  2. the **AI review**, a separate Gemini call that checks fact accuracy (including contested "only/first/largest" claims), that quotes, authors and biographies match, natural and grammatical Hebrew (no calques, correct agreement, consistent name spelling, no niqqud), and sensitive content (no current politics, contested religious claims, graphic violence or medical advice; suitable for all ages). It returns `{ approved, problems, fixes, replaceQuotes }`
  3. if the review lists `fixes` (the corrected text of each flagged field), the generator applies them to the draft, re-checks it offline and reviews it again, telling the reviewer what was fixed. Problems without fixes go to a revise call. Fixes can never change the English quotes or names, which come from the bank
  4. a quote listed in `replaceQuotes` is swapped for another bank quote, the reviser writes the new Hebrew quote and biographies, and the rejected quote is recorded in `data/rejectedQuotes.json` so it is never picked again. The workflow commits that file with the content
- writes a day only when it passed every rule and a review approved it (atomic write), then rebuilds `index.json`
- fills the earliest missing days first, so a limit or outage never leaves today missing while later days are filled

Options: `--today=YYYY-MM-DD`, `--ahead=7`, `--dir=public/content`, `--provider=<path>`, `--bank=data/quoteBank.json`, `--rejected=data/rejectedQuotes.json`, `--blocked=data/blockedQuotes.json`, `--usage=data/geminiUsage.json`.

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

#### The free-tier daily quota

The free tier allows **20 requests per day per model** (`quotaId=GenerateRequestsPerDayPerProjectPerModel-FreeTier quotaValue=20`), counted per Google Cloud project. The quota day starts at **midnight Pacific time**: 08:00 UTC in winter, 07:00 UTC in summer. Every request Google answers counts, **including 503 "high demand" and 429 answers**. Only network failures that never reached Google (`fetch failed`) are free. In run 51924912111, 9 model calls plus 11 retries after a 503 used exactly the 20 requests.

The generator therefore keeps a **daily request budget**:

- Default: 18 requests per model per quota day, a margin of 2 under 20 for requests that were answered but not recorded (a cancelled job, a manual test). Change it with the repository variable `GEMINI_DAILY_REQUESTS`.
- Every answered request is recorded in `data/geminiUsage.json` (`{ quotaDay, requests: { model: count }, exhausted: [model] }`) as soon as it is answered. The workflow commits this file, so later runs on the same quota day continue from the same count. A new quota day starts from zero.
- When the budget is used up, no request is sent. When Google answers with a per-day 429, the model is marked `exhausted` until the next quota day.
- A day is started only when at least 4 requests are left (`MIN_REQUESTS_TO_START_DAY`), which covers draft + review + fixes or revision + review. A day cut off later by the budget is not saved and is retried by the next run.

**Days per quota day:** a day costs 2-4 requests, about 3 on average. One model's 18 requests therefore fill **about 4-6 days**, enough to refill most of the 7-day buffer after an outage. A normal day only needs one new day (2-4 requests), so most of the quota is spare. Each overload costs at most 3 requests (see below) and stops the run.

#### Two runs a day

The workflow runs at **09:15 UTC** and **17:15 UTC**. Both start after the quota reset in winter and summer and share one quota day.

- The morning run fills the buffer.
- The evening run uses what is left if the morning run stopped early (overloaded model, time limit). If nothing is missing, it makes no calls.
- If the budget is already used up, it exits within a minute without calling Gemini. Missing later days are a warning; the run is red only by the rule above.
- A run can take up to 4 hours, so the morning run ends before the evening run starts. The `pages` concurrency group queues runs and never runs two at once.

The timing still fits the red rule. At 09:15 UTC it is 23:15 in UTC+14, so the run fills the next UTC+14 day before it starts there. At 17:15 UTC the dates needed next have been inside the 7-day buffer for days. The earliest missing day is always generated first.

#### Retries

- **Pacing**: at least 20 s between the starts of two requests, so at most 3 requests per minute.
- **HTTP 5xx ("high demand")**: only 2 retries, after about 3 and 7 minutes, because each answer costs quota. If the model is still overloaded, the run switches to the fallback model if one is configured. Otherwise it stops: saved days are kept, the rest are a warning, and the next run retries. An overload costs at most 3 requests.
- **HTTP 429 (per-minute quota)**: the client reads `RetryInfo.retryDelay` from the error body, waits that long (60 s if missing) plus a few seconds, and retries, up to 2 times per call. After that it is treated like an overload.
- **HTTP 429 with a per-day quota** (`quotaId` containing `PerDay`): the model is marked exhausted. The run switches to the fallback model or stops at once, keeping every saved day.
- **Network errors** (`fetch failed`) cost no quota: exponential backoff with jitter (about 15 s, 30 s, 60 s, 120 s, 240 s), up to 5 retries per call. A failed step is tried again with the same draft, without using up a content attempt. A day that still fails after two such outages is left for the next run.
- Each call takes about 1-4 minutes (the model reasons before answering). 18 requests take about 1 hour, and with a fallback model about 2 hours. The generator starts no new day after 200 minutes, and the step times out at 240 minutes.
- Error logs show the status, `quotaId`, `quotaValue` and `retryDelay` instead of the raw body, for example `HTTP 429 RESOURCE_EXHAUSTED quotaId=GenerateRequestsPerMinutePerProjectPerModel-FreeTier quotaValue=10 retryDelay=37s`. The run summary lists the requests used per model on the current quota day.

#### More quota: a fallback model or the paid tier

- **Fallback model (free).** Free-tier quotas are per model, so a second free-tier model doubles the daily budget. Set the repository variable `GEMINI_FALLBACK_MODEL`.
  - When the primary model is overloaded or out of quota, the same call and the rest of the run go to the fallback. The fallback gets the same prompts, the same offline rules and the same AI review.
  - In December 2026, Google's [pricing page](https://ai.google.dev/gemini-api/docs/pricing) lists `gemini-4-hydrogen` (stable, structured output supported) as free of charge on the Standard free tier. It is the suggested value. Google does not publish the free-tier daily limit per model on that page; check it in [AI Studio > Rate limits](https://aistudio.google.com/rate-limit).
  - Leave the variable empty to use only `GEMINI_MODEL`.
- **Paid tier.** Linking a billing account (Tier 1) raises the daily limits far above what Knowlio needs. Pricing is per token; a day is a few thousand tokens per call. Set `GEMINI_DAILY_REQUESTS` to the new per-model limit minus a small margin, for example `200`. A paid key also stops Google from using the prompts to improve its products.

## Setting up the repository

1. Create a free key in [Google AI Studio](https://aistudio.google.com/apikey).
2. **Settings > Secrets and variables > Actions > New repository secret**: name `GEMINI_API_KEY`.
3. **Settings > Pages > Source: GitHub Actions**. For Firebase Hosting add the `FIREBASE_SERVICE_ACCOUNT` secret ([hosting.md](hosting.md#set-up-the-firebase-deploy-once)).
4. If `master` is protected, allow `github-actions[bot]` to push to it, otherwise the commit step of the workflow fails.
5. Optional repository variables (**Settings > Secrets and variables > Actions > Variables**):
   - `GEMINI_MODEL`: default `gemini-helium`, which has a free tier. Model names change over time; set this variable if Google retires the default.
   - `GEMINI_FALLBACK_MODEL`: a second free-tier model with its own quota, for example `gemini-4-hydrogen`. Empty means no fallback.
   - `GEMINI_DAILY_REQUESTS`: requests per model per quota day. Default `18`; raise it on a paid tier.

## Running the workflow manually

**Actions > Daily content > Run workflow** (choose `master`). Use this for the first run and any time you want to refill after a failure. It is safe to run repeatedly: existing days are never overwritten. A manual run uses the same daily budget as the scheduled runs, so on a day whose quota is used up it changes nothing.

Scheduled runs happen daily at 09:15 and 17:15 UTC, after the quota resets at midnight Pacific time. GitHub may start them late; that is harmless because content is generated 7 days ahead.

## How the app shows content

- **Today**: fetches `content/<local date>.json`. If that file is missing it shows the latest earlier day with a "latest available" note (English and Hebrew) instead of an error.
- **History**: reads `index.json` and lists only dates up to today, so pre-generated future days stay hidden.
- **Offline**: successful fetches are cached in `localStorage`, and the service worker serves `content/*.json` network first, then from its cache. Once Today is shown online, the app also saves `index.json` and the next two published days while the browser is idle, so the next morning opens offline and History lists every published day; days ahead stay hidden until their date.
- **Preview**: `?date=YYYY-MM-DD` shows that day (and History up to that day).

## Replacing Gemini

The only Gemini-specific code is `scripts/lib/gemini.mjs`. A provider is an object with these methods:

```js
generateDay({ date, recent, previousErrors, quotes, categories }) // => Promise<{ languages: { en, he } }>
reviewDay({ date, bundle, previousProblems }) // => Promise<{ approved, problems: string[], fixes: { path, value }[], replaceQuotes: number[] }>
reviseDay({ date, draft, problems, quotes, categories }) // => Promise<{ languages: { en, he } }>  (optional)
```

`recent` has `quotes` and `factTitles` to avoid, `previousErrors` explains why the last attempt was rejected, `quotes` are the day's bank quotes (`{ text, author }`; the Wikiquote citation is kept out of every prompt, because it is third-party text the model does not need, and is added to the saved day from the bank) and `categories` the 5 fact topics in order. The generator refuses a provider without `reviewDay`, because no day is saved without a review. Without `reviseDay` it falls back to `generateDay` with the problems as `previousErrors`. A provider error with `transient: true` is retried without using up content attempts; `overloaded: true` and `quotaExhausted: true` stop the run. An optional `remainingRequests()` method lets the generator skip days the daily budget cannot finish. To use another provider, write a module exporting `createProvider(env)` and run:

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
| `Gemini daily quota exhausted` or `daily request budget ... is used up` | The day's quota is used up; the run keeps what it saved, switches to `GEMINI_FALLBACK_MODEL` if set, and the next run after the quota reset continues. Usage is in `data/geminiUsage.json` |
| `HTTP 503 UNAVAILABLE` / `overloaded after 2 retries` | Gemini is overloaded. After two slow retries the run switches to the fallback model or stops, and the evening or next run retries |
| `only N Gemini request(s) left in today's budget` | Not enough quota left to finish another day; it waits for the next quota day |
| A day keeps being rejected | The run log lists the validation errors and review problems; re-running usually fixes it |
| `the quote bank has only N author(s) available` | Too few authors are free under the 60-day rule; add authors and rebuild the bank |
| `the run reached its limit of 40 model calls` | Many days were missing; the rest are generated on the next run |
| The same bank quote keeps getting rejected | It is recorded in `data/rejectedQuotes.json` and never picked again |
| Site says no content found | The first run has not happened yet. Run the workflow manually |
| Commit step fails | `master` is protected; allow the Actions bot to push |
