// Builds data/quoteBank.json from the sourced quotes of English Wikiquote.
//
//   node scripts/buildQuoteBank.mjs            fetch the current version of every author page
//   node scripts/buildQuoteBank.mjs --pinned   re-fetch the exact page revisions recorded in the bank
//
// Options: --out=data/quoteBank.json, --content=public/content, --max-per-author=20, --delay-ms=400,
//          --cache-dir=<dir> (keep downloaded pages there and reuse them on the next run)
// Behind a TLS-inspecting proxy, run Node with --use-system-ca.
//
// Wikiquote text is licensed CC BY-SA 4.0; see docs/daily-content.md.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { hasQualityRules, normalizeKey } from './lib/content.mjs';
import { DEFAULT_CONTENT_DIR, formatJson, readDays, readJson } from './lib/contentStore.mjs';
import { QUOTE_AUTHORS } from './lib/quoteAuthors.mjs';
import { DEFAULT_BANK_PATH, quoteId, validateBankData } from './lib/quoteBank.mjs';
import { extractSourcedQuotes, wikiquoteUrl } from './lib/wikiquote.mjs';

const API = 'https://en.wikiquote.org/w/api.php';
const USER_AGENT = 'KnowlioQuoteBank/1.0 (https://github.com/itaital/knowlio)';
export const MAX_QUOTES_PER_AUTHOR = 20;
export const MIN_QUOTE_SCORE = 1;
export const LICENSE = {
  name: 'CC BY-SA 4.0',
  url: 'https://creativecommons.org/licenses/by-sa/4.0/',
  attribution:
    'Quotes and citations from English Wikiquote (https://en.wikiquote.org), by Wikiquote contributors. ' +
    'Each entry links to its page; the page history lists the authors. Licensed under CC BY-SA 4.0.',
};

// pages: [{ author: { name, page, field }, title, revision, wikitext }]
// retained: bank entries still used by published days, kept even if they are no longer extracted.
export function buildBank({ pages, maxPerAuthor = MAX_QUOTES_PER_AUTHOR, retained = [], generatedAt }) {
  const seenTexts = new Set();
  const authors = [];
  const quotes = [];
  const stats = { rejected: {}, emptyAuthors: [] };

  for (const { author, title, revision, wikitext } of pages) {
    const { quotes: found, rejected } = extractSourcedQuotes(wikitext);
    for (const [reason, count] of Object.entries(rejected)) stats.rejected[reason] = (stats.rejected[reason] ?? 0) + count;

    const url = wikiquoteUrl(title);
    const unique = found.filter((quote) => {
      const key = normalizeKey(quote.text);
      if (seenTexts.has(key)) return false;
      seenTexts.add(key);
      return true;
    });
    // Best-scored quotes first (stable, so page order breaks ties); weak ones are left out.
    const ordered = unique.filter((quote) => quote.score >= MIN_QUOTE_SCORE).sort((a, b) => b.score - a.score);
    const kept = ordered.slice(0, maxPerAuthor);
    if (kept.length === 0) {
      stats.emptyAuthors.push(author.name);
      continue;
    }
    authors.push({ name: author.name, page: title, field: author.field, url, revision, quotes: kept.length });
    for (const quote of kept) {
      quotes.push({
        id: quoteId(author.name, quote.text),
        author: author.name,
        text: quote.text,
        source: quote.source,
        url,
        score: quote.score,
      });
    }
  }

  const ids = new Set(quotes.map((quote) => quote.id));
  for (const entry of retained) {
    if (ids.has(entry.id)) continue;
    quotes.push({ ...entry, retained: true });
    ids.add(entry.id);
    if (!authors.some((author) => author.name === entry.author)) {
      authors.push({ name: entry.author, page: null, field: 'other', url: entry.url, revision: null, quotes: 0 });
    }
  }

  return {
    bank: {
      about: 'Sourced quotes for Knowlio, built by scripts/buildQuoteBank.mjs from English Wikiquote "Quotes" sections.',
      license: LICENSE,
      generatedAt,
      authorCount: authors.length,
      quoteCount: quotes.length,
      authors,
      quotes,
    },
    stats,
  };
}

// Bank entries referenced by published days, so rebuilding never invalidates a published day.
export function usedBankEntries(contentDir, oldBank) {
  if (!oldBank?.quotes) return [];
  const byId = new Map(oldBank.quotes.map((quote) => [quote.id, quote]));
  const used = [];
  for (const { bundle } of readDays(contentDir)) {
    if (!hasQualityRules(bundle)) continue;
    for (const source of bundle.languages?.en?.quoteSources ?? []) {
      const entry = byId.get(source?.id);
      if (entry) used.push(entry);
    }
  }
  return used;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchPage({ page, revision }, { fetchImpl = globalThis.fetch, retries = 4 } = {}) {
  const params = new URLSearchParams({
    action: 'parse',
    prop: 'wikitext|revid',
    format: 'json',
    formatversion: '2',
    redirects: '1',
    maxlag: '5',
  });
  if (revision) params.set('oldid', String(revision));
  else params.set('page', page);

  let lastError;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const response = await fetchImpl(`${API}?${params}`, { headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT } });
      if (response.status === 429 || response.status >= 500) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data.error?.code === 'maxlag') throw new Error('server lagged');
      if (data.error) return { missing: true, error: `${data.error.code}: ${data.error.info}` };
      return { title: data.parse.title, revision: data.parse.revid, wikitext: data.parse.wikitext };
    } catch (error) {
      lastError = error;
      if (attempt < retries) await sleep(2000 * attempt);
    }
  }
  throw new Error(`Wikiquote request for "${page}" failed: ${lastError?.message ?? 'unknown error'}`);
}

function parseArgs(argv) {
  const args = {};
  for (const arg of argv) {
    const match = /^--([^=]+)(?:=(.*))?$/.exec(arg);
    if (match) args[match[1]] = match[2] ?? true;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const out = args.out ?? DEFAULT_BANK_PATH;
  const contentDir = args.content ?? DEFAULT_CONTENT_DIR;
  const maxPerAuthor = args['max-per-author'] ? Number(args['max-per-author']) : MAX_QUOTES_PER_AUTHOR;
  const delayMs = args['delay-ms'] ? Number(args['delay-ms']) : 400;
  const oldBank = fs.existsSync(out) ? readJson(out) : null;
  const pinned = new Map((oldBank?.authors ?? []).filter((author) => author.revision).map((author) => [author.name, author.revision]));
  if (args.pinned && !oldBank) throw new Error(`--pinned needs an existing bank at ${out}`);

  const pages = [];
  const missing = [];
  const cacheDir = typeof args['cache-dir'] === 'string' ? args['cache-dir'] : null;
  if (cacheDir) fs.mkdirSync(cacheDir, { recursive: true });
  for (const [index, author] of QUOTE_AUTHORS.entries()) {
    const revision = args.pinned ? pinned.get(author.name) : undefined;
    if (args.pinned && !revision) continue;
    const cacheFile = cacheDir && path.join(cacheDir, `${encodeURIComponent(author.page)}${revision ? `.${revision}` : ''}.json`);
    let page;
    if (cacheFile && fs.existsSync(cacheFile)) {
      page = readJson(cacheFile);
    } else {
      page = await fetchPage({ page: author.page, revision });
      if (cacheFile) fs.writeFileSync(cacheFile, JSON.stringify(page), 'utf8');
      await sleep(delayMs);
    }
    if (page.missing) {
      missing.push(`${author.page} (${page.error})`);
    } else {
      pages.push({ author, ...page });
    }
    process.stdout.write(`\r${index + 1}/${QUOTE_AUTHORS.length} pages`);
  }
  process.stdout.write('\n');

  const { bank, stats } = buildBank({
    pages,
    maxPerAuthor,
    retained: usedBankEntries(contentDir, oldBank),
    generatedAt: new Date().toISOString().slice(0, 10),
  });
  const errors = validateBankData(bank);
  if (errors.length) throw new Error(`the new bank is invalid:\n  ${errors.slice(0, 10).join('\n  ')}`);

  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, formatJson(bank), 'utf8');

  const thin = bank.authors.filter((author) => author.quotes > 0 && author.quotes < 3).map((author) => author.name);
  console.log(`Wrote ${out}: ${bank.quoteCount} quotes by ${bank.authorCount} authors.`);
  if (missing.length) console.log(`Pages not found (${missing.length}): ${missing.join('; ')}`);
  if (stats.emptyAuthors.length) console.log(`No usable quotes (${stats.emptyAuthors.length}): ${stats.emptyAuthors.join(', ')}`);
  if (thin.length) console.log(`Fewer than 3 quotes (${thin.length}): ${thin.join(', ')}`);
  console.log(`Rejected entries by reason: ${JSON.stringify(stats.rejected)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`Quote bank build failed: ${error.message}`);
    process.exit(1);
  });
}
