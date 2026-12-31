// The sourced quote bank (data/quoteBank.json, built by scripts/buildQuoteBank.mjs from English Wikiquote).
// New days take their English quotes from here, word for word.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { QUOTES_PER_DAY, normalizeKey, parseQuote } from './content.mjs';
import { formatJson, readJson } from './contentStore.mjs';
import { AUTHOR_COOLDOWN_DAYS, authorsInCooldown, createRng } from './variety.mjs';

export const DEFAULT_BANK_PATH = 'data/quoteBank.json';
// How strongly authors with more unused quotes are preferred (see selectQuotes).
export const AUTHOR_WEIGHT_POWER = 2;

export function quoteId(author, text) {
  return crypto.createHash('sha1').update(`${author}\n${text}`).digest('hex').slice(0, 12);
}

// The exact "Quote - Author" string used in day files.
export function quoteString(entry) {
  return `${entry.text} - ${entry.author}`;
}

// The metadata stored next to each day's quotes (quoteSources). Optional for the app.
export function quoteSource(entry) {
  return { id: entry.id, author: entry.author, source: entry.source, url: entry.url };
}

export function indexBank(data) {
  const quotes = Array.isArray(data?.quotes) ? data.quotes : [];
  const fields = new Map((data?.authors ?? []).map((author) => [normalizeKey(author.name), author.field]));
  return {
    ...data,
    quotes,
    byId: new Map(quotes.map((quote) => [quote.id, quote])),
    fieldOf: (author) => fields.get(normalizeKey(author)) ?? 'other',
  };
}

export function loadQuoteBank(file = DEFAULT_BANK_PATH) {
  return indexBank(readJson(file));
}

// Checks one bank file entry by entry. Returns error strings.
export function validateBankData(data) {
  const errors = [];
  if (!Array.isArray(data?.quotes) || data.quotes.length === 0) return ['quote bank has no quotes'];
  const ids = new Set();
  for (const [index, quote] of data.quotes.entries()) {
    const label = `quote bank entry ${index}`;
    for (const key of ['id', 'text', 'author', 'source', 'url']) {
      if (typeof quote[key] !== 'string' || !quote[key].trim()) errors.push(`${label} is missing "${key}"`);
    }
    if (ids.has(quote.id)) errors.push(`${label} repeats id ${quote.id}`);
    ids.add(quote.id);
    if (quote.id && quote.text && quote.author && quote.id !== quoteId(quote.author, quote.text)) {
      errors.push(`${label} id does not match its text and author`);
    }
    if (typeof quote.url === 'string' && !quote.url.startsWith('https://en.wikiquote.org/wiki/')) {
      errors.push(`${label} url is not an English Wikiquote page`);
    }
    if (quote.text && parseQuote(quoteString(quote)).text !== quote.text) {
      errors.push(`${label} text cannot be stored as "Quote - Author"`);
    }
  }
  return errors;
}

// Picks `count` bank quotes for `date`:
// - never a quote already used on any saved day, or on the blocklist (`blockedTexts`),
// - never an author used within AUTHOR_COOLDOWN_DAYS before or after `date`,
// - three different authors, from different fields when possible,
// - each author's best-scored remaining quote (Wikiquote's best-known quotes first).
// `keep` holds entries to keep at their positions (null = pick); `exclude` holds rejected quote ids.
// The result is deterministic for the same inputs.
export function selectQuotes({
  bank,
  date,
  bundles = [],
  keep = [],
  exclude = new Set(),
  blockedTexts = new Set(),
  count = QUOTES_PER_DAY,
  cooldownDays = AUTHOR_COOLDOWN_DAYS,
  weightPower = AUTHOR_WEIGHT_POWER,
}) {
  const usedTexts = new Set(
    bundles.flatMap((bundle) => (bundle?.languages?.en?.quoteOfTheDay ?? []).map((quote) => normalizeKey(parseQuote(quote).text))),
  );
  const cooling = authorsInCooldown(date, bundles, cooldownDays);
  const chosen = Array.from({ length: count }, (_, index) => keep[index] ?? null);
  const chosenAuthors = new Set(chosen.filter(Boolean).map((entry) => normalizeKey(entry.author)));

  const byAuthor = new Map();
  for (const quote of bank.quotes) {
    const author = normalizeKey(quote.author);
    const text = normalizeKey(quote.text);
    if (exclude.has(quote.id) || usedTexts.has(text) || blockedTexts.has(text)) continue;
    if (cooling.has(author) || chosenAuthors.has(author)) continue;
    if (!byAuthor.has(author)) byAuthor.set(author, []);
    byAuthor.get(author).push(quote);
  }

  const rng = createRng(`quotes:${date}:${[...exclude].sort().join(',')}`);
  // Weighted shuffle (Efraimidis-Spirakis): authors with more unused quotes come up more often, so
  // small authors are not used up early and the bank lasts as long as possible under the cooldown.
  const authors = [...byAuthor.keys()]
    .map((author) => ({ author, key: rng() ** (1 / byAuthor.get(author).length ** weightPower) }))
    .sort((a, b) => b.key - a.key)
    .map((item) => item.author);
  const open = chosen.filter((entry) => !entry).length;
  if (authors.length < open) {
    throw new Error(
      `the quote bank has only ${authors.length} author(s) available for ${date} (need ${open}; ` +
        `authors repeat only after ${cooldownDays} days). Add authors and rebuild it with scripts/buildQuoteBank.mjs`,
    );
  }

  const fields = new Set(chosen.filter(Boolean).map((entry) => bank.fieldOf(entry.author)));
  const picked = [];
  for (const author of authors) {
    if (picked.length === open) break;
    const field = bank.fieldOf(byAuthor.get(author)[0].author);
    if (fields.has(field)) continue;
    fields.add(field);
    picked.push(author);
  }
  for (const author of authors) {
    if (picked.length === open) break;
    if (!picked.includes(author)) picked.push(author);
  }

  for (const author of picked) {
    const quotes = byAuthor.get(author);
    const best = Math.max(...quotes.map((quote) => quote.score ?? 0));
    const pool = quotes.filter((quote) => (quote.score ?? 0) === best);
    chosen[chosen.indexOf(null)] = pool[Math.floor(rng() * pool.length)];
  }
  return chosen;
}

// Errors when an English "Quote - Author" string is not exactly the given bank entry.
export function bankMismatch(quote, entry) {
  if (!entry) return 'is not in the quote bank';
  if (quote !== quoteString(entry)) return `must be exactly the bank quote "${quoteString(entry)}"`;
  return null;
}

// Bank quotes screened out by hand before they are ever picked. Matched by normalized text, so an entry
// still applies after the bank is rebuilt with different punctuation, casing or author spelling.
export const DEFAULT_BLOCKED_PATH = 'data/blockedQuotes.json';

export function loadBlockedTexts(file = DEFAULT_BLOCKED_PATH) {
  if (!fs.existsSync(file)) return new Set();
  return new Set((readJson(file).quotes ?? []).map((entry) => normalizeKey(entry.text)));
}

// Bank quotes the AI review rejected (out of context, poor translation, ...). They are never picked again.
// The file is committed by the daily workflow so later runs see it.
export const DEFAULT_REJECTED_PATH = 'data/rejectedQuotes.json';

export function loadRejectedQuotes(file = DEFAULT_REJECTED_PATH) {
  if (!fs.existsSync(file)) return { quotes: [] };
  const data = readJson(file);
  return { ...data, quotes: Array.isArray(data?.quotes) ? data.quotes : [] };
}

export function rejectedIds(data) {
  return new Set((data?.quotes ?? []).map((entry) => entry.id));
}

// entries: [{ id, author, text, date, reason }]. Returns the updated data; writes it when anything changed.
export function addRejectedQuotes(file, data, entries) {
  const ids = rejectedIds(data);
  const added = entries.filter((entry) => entry?.id && !ids.has(entry.id));
  if (!added.length) return data;
  const next = {
    about: 'Quote bank entries rejected by the AI review. scripts/generateDailyContent.mjs never picks them again.',
    quotes: [...data.quotes, ...added],
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, formatJson(next), 'utf8');
  return next;
}
