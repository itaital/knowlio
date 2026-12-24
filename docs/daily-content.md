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
- validates the answer offline (all rules above). If it fails, it retries with the reasons, without spending a review call
- sends a valid day to a second Gemini call, the **AI review**, which checks fact accuracy, that quotes, authors and biographies match, natural and grammatical Hebrew with consistent name spelling and no niqqud, and sensitive content (no current politics, contested religious claims, graphic violence or medical advice; suitable for all ages). It returns `{ approved, problems, replaceQuotes }`. If it does not approve, the day is regenerated with the problems as feedback; quotes it flags in `replaceQuotes` are swapped for other bank quotes
- writes a day only when it passed every rule and the review (atomic write); a day that never passes is skipped and the command exits with an error, while days that succeeded are kept
- rebuilds `index.json`

Options: `--today=YYYY-MM-DD`, `--ahead=7`, `--dir=public/content`, `--provider=<path>`, `--bank=data/quoteBank.json`.

### Gemini calls per run

| Case | Model calls |
| --- | --- |
| A normal day (passes first time) | 2 (generate + review) |
| Worst case for one day | 6 (3 attempts, each generate + review) |
| Hard cap per run (`MAX_CALLS_PER_RUN`) | 30 |

A normal daily run adds one day, so it makes 2 calls (6 at worst). The first run after a gap fills up to 8 days; it stops at 30 calls and leaves the remaining days for the next run (they are still within the buffer). Separately, each call retries HTTP 429/5xx up to 3 more times with backoff (5 s, 15 s, 45 s), so the absolute worst case is 120 HTTP requests in one run. These numbers are well within the Gemini free tier daily request limits.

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

The only Gemini-specific code is `scripts/lib/gemini.mjs`. A provider is an object with two methods:

```js
generateDay({ date, recent, previousErrors, quotes, categories }) // => Promise<{ languages: { en, he } }>
reviewDay({ date, bundle }) // => Promise<{ approved, problems: string[], replaceQuotes: number[] }>
```

`recent` has `quotes` and `factTitles` to avoid, `previousErrors` explains why the last attempt was rejected, `quotes` are the day's bank quotes (`{ text, author, source }`) and `categories` the 5 fact topics in order. The generator refuses a provider without `reviewDay`, because no day is saved without a review. To use another provider, write a module exporting `createProvider(env)` and run:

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
| A day keeps being rejected | The run log lists the validation errors and review problems; re-running usually fixes it |
| `the quote bank has only N author(s) available` | Too few authors are free under the 60-day rule; add authors and rebuild the bank |
| `Call limit of 30 reached` | Many days were missing; the rest are generated on the next run |
| Site says no content found | The first run has not happened yet. Run the workflow manually |
| Commit step fails | `master` is protected; allow the Actions bot to push |
