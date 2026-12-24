import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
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

export const DAYS_AHEAD = 3;
export const HISTORY_DAYS = 60;
export const MAX_ATTEMPTS = 3;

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
          ? { title: cleanString(fact.title), text: cleanString(fact.text) }
          : fact,
      ),
    };
  }
  return { date, languages: normalized };
}

function summarizeRecent(bundles, historyDays) {
  const latest = [...bundles].sort((a, b) => b.date.localeCompare(a.date)).slice(0, historyDays);
  return {
    quotes: latest.flatMap((bundle) => bundle.languages?.en?.quoteOfTheDay ?? []),
    factTitles: latest.flatMap((bundle) => (bundle.languages?.en?.interestingKnowledge ?? []).map((fact) => fact.title)),
  };
}

// Fills every missing date from `today` through `today + ahead`. A day is written only when it passes
// every validation rule; a failing day is skipped and reported, never partially saved.
export async function runGenerator({
  contentDir = DEFAULT_CONTENT_DIR,
  today = utcDateKey(),
  ahead = DAYS_AHEAD,
  provider,
  maxAttempts = MAX_ATTEMPTS,
  historyDays = HISTORY_DAYS,
  log = console.log,
} = {}) {
  const existing = new Set(listDayDates(contentDir));
  const missing = datesFromToday(today, ahead).filter((date) => !existing.has(date));
  const result = { generated: [], failed: [], upToDate: missing.length === 0 };

  if (missing.length === 0) {
    log(`Nothing to generate: ${today} through ${datesFromToday(today, ahead).at(-1)} already exist.`);
    return result;
  }
  if (!provider) throw new Error('No content provider configured');

  const saved = readDays(contentDir)
    .filter((day) => day.bundle)
    .map((day) => day.bundle);
  const history = buildHistory(saved);
  log(`Generating ${missing.length} day(s): ${missing.join(', ')}`);

  for (const date of missing) {
    let previousErrors = [];
    let written = false;

    for (let attempt = 1; attempt <= maxAttempts && !written; attempt += 1) {
      try {
        const raw = await provider.generateDay({ date, recent: summarizeRecent(saved, historyDays), previousErrors });
        const bundle = normalizeBundle(date, raw);
        const errors = [...validateBundle(bundle, { expectedDate: date }), ...findRepeats(bundle, history)];

        if (errors.length === 0) {
          writeDay(contentDir, bundle);
          addToHistory(history, bundle);
          saved.push(bundle);
          result.generated.push(date);
          written = true;
          log(`${date}: saved (attempt ${attempt}).`);
        } else {
          previousErrors = errors;
          log(`${date}: attempt ${attempt}/${maxAttempts} rejected:\n  - ${errors.slice(0, 10).join('\n  - ')}`);
        }
      } catch (error) {
        previousErrors = [`The provider call failed: ${error.message}`];
        log(`${date}: attempt ${attempt}/${maxAttempts} failed: ${error.message}`);
      }
    }

    if (!written) result.failed.push({ date, errors: previousErrors });
  }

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
  const result = await runGenerator({ contentDir, today, ahead, provider });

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
