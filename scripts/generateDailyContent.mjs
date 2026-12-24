import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  CONTENT_VERSION,
  LANGUAGES,
  addToHistory,
  buildHistory,
  datesFromToday,
  findRepeats,
  isDateKey,
  utcDateKey,
  validateBundle,
} from './lib/content.mjs';
import { DEFAULT_CONTENT_DIR, listDayDates, readDays, writeDay } from './lib/contentStore.mjs';
import { createProviderFromEnv } from './lib/gemini.mjs';
import { findVarietyProblems, validateQualityBundle } from './lib/qualityRules.mjs';
import { DEFAULT_BANK_PATH, loadQuoteBank, quoteSource, quoteString, selectQuotes } from './lib/quoteBank.mjs';
import { chooseCategories } from './lib/variety.mjs';

export const DAYS_AHEAD = 7;
export const HISTORY_DAYS = 60;
// Generation attempts per day. Each attempt is one generation call, plus one review call when the
// generated day passes the offline checks, so a day costs at most 2 * MAX_ATTEMPTS model calls.
export const MAX_ATTEMPTS = 3;
// Hard cap on model calls (generation + review) in one run, to stay inside the free tier.
export const MAX_CALLS_PER_RUN = 30;

function cleanString(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : value;
}

function cleanList(value, mapItem) {
  return Array.isArray(value) ? value.map(mapItem) : value;
}

// Keeps only the known fields, so nothing unexpected from the model is ever written to disk.
export function normalizeBundle(date, raw) {
  const languages = raw?.languages ?? {};
  const normalized = {};
  for (const lang of LANGUAGES) {
    const content = languages[lang];
    if (!content || typeof content !== 'object') continue;
    normalized[lang] = {
      quoteOfTheDay: cleanList(content.quoteOfTheDay, cleanString),
      whoWereThey: cleanList(content.whoWereThey, (person) =>
        person && typeof person === 'object'
          ? { name: cleanString(person.name), bio: cleanString(person.bio) }
          : person,
      ),
      interestingKnowledge: cleanList(content.interestingKnowledge, (fact) =>
        fact && typeof fact === 'object'
          ? {
              title: cleanString(fact.title),
              text: cleanString(fact.text),
              ...(typeof fact.category === 'string' ? { category: fact.category } : {}),
            }
          : fact,
      ),
    };
  }
  return { date, languages: normalized };
}

// Builds the day to save from the model answer. The English quotes, the English author names, the quote
// sources and the fact categories come from the generator, never from the model.
export function assembleBundle({ date, raw, quotes, categories }) {
  const bundle = normalizeBundle(date, raw);
  const sources = quotes.map(quoteSource);
  for (const lang of LANGUAGES) {
    const content = bundle.languages[lang];
    if (!content) continue;
    if (lang === 'en') {
      content.quoteOfTheDay = quotes.map(quoteString);
      if (Array.isArray(content.whoWereThey)) {
        content.whoWereThey.forEach((person, index) => {
          if (person && typeof person === 'object' && quotes[index]) person.name = quotes[index].author;
        });
      }
    }
    content.quoteSources = sources.map((source) => ({ ...source }));
    if (Array.isArray(content.interestingKnowledge)) {
      content.interestingKnowledge.forEach((fact, index) => {
        if (fact && typeof fact === 'object' && categories[index]) fact.category = categories[index];
      });
    }
  }
  return { date, contentVersion: CONTENT_VERSION, languages: bundle.languages };
}

function summarizeRecent(bundles, historyDays) {
  const latest = [...bundles].sort((a, b) => b.date.localeCompare(a.date)).slice(0, historyDays);
  return {
    quotes: latest.flatMap((bundle) => bundle.languages?.en?.quoteOfTheDay ?? []),
    factTitles: latest.flatMap((bundle) => (bundle.languages?.en?.interestingKnowledge ?? []).map((fact) => fact.title)),
  };
}

function normalizeVerdict(verdict) {
  const problems = Array.isArray(verdict?.problems) ? verdict.problems.filter((p) => typeof p === 'string' && p.trim()) : [];
  const replaceQuotes = Array.isArray(verdict?.replaceQuotes)
    ? verdict.replaceQuotes.filter((index) => Number.isInteger(index) && index >= 0)
    : [];
  const approved = verdict?.approved === true && problems.length === 0 && replaceQuotes.length === 0;
  return { approved, problems, replaceQuotes };
}

// Fills every missing date from `today` through `today + ahead`. A day is written only when it passes
// every offline rule and the AI review; a failing day is skipped and reported, never partially saved.
export async function runGenerator({
  contentDir = DEFAULT_CONTENT_DIR,
  today = utcDateKey(),
  ahead = DAYS_AHEAD,
  provider,
  bank,
  bankPath = DEFAULT_BANK_PATH,
  maxAttempts = MAX_ATTEMPTS,
  maxCalls = MAX_CALLS_PER_RUN,
  historyDays = HISTORY_DAYS,
  log = console.log,
} = {}) {
  const existing = new Set(listDayDates(contentDir));
  const missing = datesFromToday(today, ahead).filter((date) => !existing.has(date));
  const result = { generated: [], failed: [], deferred: [], calls: 0, upToDate: missing.length === 0 };

  if (missing.length === 0) {
    log(`Nothing to generate: ${today} through ${datesFromToday(today, ahead).at(-1)} already exist.`);
    return result;
  }
  if (!provider) throw new Error('No content provider configured');
  if (typeof provider.reviewDay !== 'function') {
    throw new Error('The content provider has no reviewDay method; days are never saved without the AI review');
  }
  const quoteBank = bank ?? loadQuoteBank(bankPath);

  const saved = readDays(contentDir)
    .filter((day) => day.bundle)
    .map((day) => day.bundle);
  const history = buildHistory(saved);
  log(`Generating ${missing.length} day(s): ${missing.join(', ')}`);

  for (const date of missing) {
    if (result.calls >= maxCalls) {
      result.deferred.push(date);
      continue;
    }
    let previousErrors = [];
    let written = false;
    const excluded = new Set();
    let quotes;
    const categories = chooseCategories({ date, bundles: saved });

    try {
      quotes = selectQuotes({ bank: quoteBank, date, bundles: saved });
    } catch (error) {
      result.failed.push({ date, errors: [error.message] });
      log(`${date}: ${error.message}`);
      continue;
    }

    for (let attempt = 1; attempt <= maxAttempts && !written; attempt += 1) {
      if (result.calls >= maxCalls) {
        previousErrors = [...previousErrors, `stopped: the run reached its limit of ${maxCalls} model calls`];
        break;
      }
      try {
        result.calls += 1;
        const raw = await provider.generateDay({
          date,
          recent: summarizeRecent(saved, historyDays),
          previousErrors,
          quotes: quotes.map((quote) => ({ text: quote.text, author: quote.author, source: quote.source })),
          categories,
        });
        const bundle = assembleBundle({ date, raw, quotes, categories });
        const errors = [
          ...validateBundle(bundle, { expectedDate: date }),
          ...findRepeats(bundle, history),
          ...validateQualityBundle(bundle, { bank: quoteBank }),
          ...findVarietyProblems(bundle, saved),
        ];
        if (errors.length) {
          previousErrors = errors;
          log(`${date}: attempt ${attempt}/${maxAttempts} rejected:\n  - ${errors.slice(0, 10).join('\n  - ')}`);
          continue;
        }

        if (result.calls >= maxCalls) {
          previousErrors = [`stopped: the run reached its limit of ${maxCalls} model calls before the review`];
          break;
        }
        result.calls += 1;
        const verdict = normalizeVerdict(await provider.reviewDay({ date, bundle }));
        if (!verdict.approved) {
          const problems = verdict.problems.length ? verdict.problems : ['the reviewer did not approve the day'];
          previousErrors = problems.map((problem) => `Review: ${problem}`);
          const replace = verdict.replaceQuotes.filter((index) => index < quotes.length);
          if (replace.length) {
            for (const index of replace) excluded.add(quotes[index].id);
            const keep = quotes.map((quote, index) => (replace.includes(index) ? null : quote));
            quotes = selectQuotes({ bank: quoteBank, date, bundles: saved, keep, exclude: excluded });
            previousErrors.push(`Review replaced quote(s) ${replace.join(', ')} with new bank quotes`);
          }
          log(`${date}: attempt ${attempt}/${maxAttempts} failed review:\n  - ${previousErrors.slice(0, 10).join('\n  - ')}`);
          continue;
        }

        writeDay(contentDir, bundle);
        addToHistory(history, bundle);
        saved.push(bundle);
        result.generated.push(date);
        written = true;
        log(`${date}: saved (attempt ${attempt}, reviewed).`);
      } catch (error) {
        previousErrors = [`The provider call failed: ${error.message}`];
        log(`${date}: attempt ${attempt}/${maxAttempts} failed: ${error.message}`);
      }
    }

    if (!written) result.failed.push({ date, errors: previousErrors });
  }

  if (result.deferred.length) {
    log(`Call limit of ${maxCalls} reached; left for the next run: ${result.deferred.join(', ')}`);
  }
  log(`Model calls this run: ${result.calls}.`);
  return result;
}

function parseArgs(argv) {
  const args = {};
  for (const arg of argv) {
    const match = /^--([^=]+)=(.*)$/.exec(arg);
    if (match) args[match[1]] = match[2];
  }
  return args;
}

async function loadProvider(providerPath) {
  if (!providerPath) return createProviderFromEnv();
  const mod = await import(pathToFileURL(path.resolve(providerPath)).href);
  return mod.createProvider ? mod.createProvider(process.env) : mod.default;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const today = args.today ?? utcDateKey();
  if (!isDateKey(today)) throw new Error(`--today must be YYYY-MM-DD, got "${args.today}"`);
  const ahead = args.ahead === undefined ? DAYS_AHEAD : Number(args.ahead);
  if (!Number.isInteger(ahead) || ahead < 0) throw new Error('--ahead must be a non-negative integer');
  const contentDir = args.dir ?? DEFAULT_CONTENT_DIR;

  const missing = datesFromToday(today, ahead).filter((date) => !listDayDates(contentDir).includes(date));
  const provider = missing.length ? await loadProvider(args.provider) : undefined;
  const result = await runGenerator({ contentDir, today, ahead, provider, bankPath: args.bank ?? DEFAULT_BANK_PATH });

  if (result.failed.length) {
    console.error(`Could not generate: ${result.failed.map((entry) => entry.date).join(', ')}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`Content generation failed: ${error.message}`);
    process.exit(1);
  });
}
