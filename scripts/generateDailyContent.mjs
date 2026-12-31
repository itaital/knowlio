import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  CONTENT_VERSION,
  LANGUAGES,
  addDays,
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
import { DEFAULT_USAGE_PATH, createRequestBudget, parseDailyRequests } from './lib/requestBudget.mjs';
import { findVarietyProblems, validateQualityBundle } from './lib/qualityRules.mjs';
import {
  DEFAULT_BANK_PATH,
  DEFAULT_BLOCKED_PATH,
  DEFAULT_REJECTED_PATH,
  addRejectedQuotes,
  loadBlockedTexts,
  loadQuoteBank,
  loadRejectedQuotes,
  quoteSource,
  quoteString,
  rejectedIds,
  selectQuotes,
} from './lib/quoteBank.mjs';
import { chooseCategories } from './lib/variety.mjs';

export const DAYS_AHEAD = 7;
export const HISTORY_DAYS = 60;
// Model calls (generate, review, revise) one day may use. A typical day needs 2 (draft + review) or
// 3-4 (draft + review + fixes or a revision + review).
export const MAX_CALLS_PER_DAY = 7;
// Reviews per day. A day is saved only after a review approves it.
export const MAX_REVIEWS_PER_DAY = 4;
// A temporary network failure (Gemini unreachable after the provider's retries; no quota used) repeats
// the same step; after this many in one day the day is given up for this run. These never count as
// content attempts. An overloaded model (503 after the provider's retries) stops the run instead.
export const MAX_TRANSIENT_FAILURES_PER_DAY = 2;
// Hard cap on model calls in one run.
export const MAX_CALLS_PER_RUN = 40;
// A day is started only if at least this many requests are left in the daily budget: draft + review +
// fixes or a revision + review covers most days (see docs/daily-content.md).
export const MIN_REQUESTS_TO_START_DAY = 4;
// No new day is started after this many minutes, so the job finishes well before its timeout.
export const MAX_RUN_MINUTES = 200;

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

// Builds the day to save from a model answer. The English quotes, the English author names, the quote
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

// Fields the reviewer may rewrite. English quotes and English names come from the quote bank.
const FIX_PATH = /^(en|he)\.(quoteOfTheDay|whoWereThey|interestingKnowledge)\[(\d+)\](?:\.(name|bio|title|text))?$/;

function fixTarget(path) {
  const match = FIX_PATH.exec(String(path ?? '').trim());
  if (!match) return null;
  const [, lang, list, index, field] = match;
  const allowed =
    (list === 'quoteOfTheDay' && lang === 'he' && !field) ||
    (list === 'whoWereThey' && (field === 'bio' || (field === 'name' && lang === 'he'))) ||
    (list === 'interestingKnowledge' && (field === 'title' || field === 'text'));
  return allowed ? { lang, list, index: Number(index), field } : null;
}

// Applies the reviewer's field fixes to a copy of `bundle`. Returns { bundle, applied, ignored }.
export function applyFixes(bundle, fixes = []) {
  const copy = JSON.parse(JSON.stringify(bundle));
  const applied = [];
  const ignored = [];
  for (const fix of fixes) {
    const target = fixTarget(fix?.path);
    const value = cleanString(fix?.value);
    const list = target && copy.languages?.[target.lang]?.[target.list];
    if (!target || typeof value !== 'string' || !value || !Array.isArray(list) || target.index >= list.length) {
      ignored.push(String(fix?.path));
      continue;
    }
    if (target.field) {
      if (!list[target.index] || typeof list[target.index] !== 'object') {
        ignored.push(fix.path);
        continue;
      }
      list[target.index][target.field] = value;
    } else {
      list[target.index] = value;
    }
    applied.push(fix.path);
  }
  return { bundle: copy, applied, ignored };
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
    ? [...new Set(verdict.replaceQuotes.filter((index) => Number.isInteger(index) && index >= 0))]
    : [];
  const fixes = Array.isArray(verdict?.fixes) ? verdict.fixes.filter((fix) => fix && typeof fix === 'object') : [];
  const approved = verdict?.approved === true && problems.length === 0 && replaceQuotes.length === 0 && fixes.length === 0;
  return { approved, problems, replaceQuotes, fixes };
}

// The dates someone may open next: today and tomorrow in the earliest time zone (UTC+14).
export function criticalDates(nowMs = Date.now()) {
  const first = utcDateKey(new Date(nowMs + 14 * 3_600_000));
  return [first, addDays(first, 1)];
}

const short = (list, count = 8) => list.slice(0, count).join('\n  - ');

// Produces one day. Each loop turn makes exactly one model call:
//   draft (generate once) -> offline checks -> review -> approved: save
//                                   ^             |-> field fixes: apply, re-check, review again
//                                   |             |-> quote swap or unfixable problems: revise the draft
//                                   +-------------+
// The draft is never thrown away and regenerated; later calls correct only what was flagged.
async function produceDay(ctx, date) {
  const { provider, quoteBank, blockedTexts, saved, history, log, limits, state } = ctx;
  const categories = chooseCategories({ date, bundles: saved });
  const dayExcluded = new Set();
  const exclude = () => new Set([...rejectedIds(state.rejected), ...dayExcluded]);
  let quotes = selectQuotes({ bank: quoteBank, date, bundles: saved, exclude: exclude(), blockedTexts });
  // Only text and author: the citation (Wikiquote text) never reaches the model; assembleBundle adds it.
  const request = () => quotes.map((quote) => ({ text: quote.text, author: quote.author }));

  let step = { type: 'generate' };
  let draft = null;
  let calls = 0;
  let reviews = 0;
  let transient = 0;
  let lastProblems = [];
  let lastErrors = [];

  const fail = (reason) => ({ status: 'failed', errors: [reason, ...lastErrors].slice(0, 12) });

  const checkDraft = () => {
    const errors = [
      ...validateBundle(draft, { expectedDate: date }),
      ...findRepeats(draft, history),
      ...validateQualityBundle(draft, { bank: quoteBank }),
      ...findVarietyProblems(draft, saved),
    ];
    if (errors.length) {
      lastErrors = errors;
      log(`${date}: draft fails offline checks, revising:\n  - ${short(errors)}`);
      step = { type: 'revise', problems: errors };
    } else {
      step = { type: 'review' };
    }
  };

  for (;;) {
    if (state.calls >= limits.maxCalls) return { status: 'stopped', reason: `the run reached its limit of ${limits.maxCalls} model calls` };
    if (calls >= limits.maxDayCalls) return fail(`gave up after ${limits.maxDayCalls} model calls for this day`);
    if (step.type === 'review' && reviews >= limits.maxReviews) {
      return fail(`not approved after ${limits.maxReviews} reviews; last problems: ${lastProblems.join(' | ')}`);
    }

    calls += 1;
    state.calls += 1;
    try {
      if (step.type === 'generate') {
        const raw = await provider.generateDay({ date, recent: summarizeRecent(saved, limits.historyDays), previousErrors: [], quotes: request(), categories });
        draft = assembleBundle({ date, raw, quotes, categories });
        checkDraft();
        continue;
      }

      if (step.type === 'revise') {
        const raw = provider.reviseDay
          ? await provider.reviseDay({ date, draft, problems: step.problems, quotes: request(), categories })
          : await provider.generateDay({ date, recent: summarizeRecent(saved, limits.historyDays), previousErrors: step.problems, quotes: request(), categories });
        draft = assembleBundle({ date, raw, quotes, categories });
        checkDraft();
        continue;
      }

      reviews += 1;
      const verdict = normalizeVerdict(await provider.reviewDay({ date, bundle: draft, previousProblems: lastProblems }));
      if (verdict.approved) {
        writeDay(ctx.contentDir, draft);
        addToHistory(history, draft);
        saved.push(draft);
        log(`${date}: saved after ${reviews} review(s), ${calls} model call(s).`);
        return { status: 'saved' };
      }

      lastProblems = verdict.problems.length ? verdict.problems : ['the reviewer did not approve the day'];
      lastErrors = lastProblems.map((problem) => `Review: ${problem}`);
      log(`${date}: review ${reviews} found problems:\n  - ${short(lastProblems)}`);

      const replace = verdict.replaceQuotes.filter((index) => index < quotes.length);
      if (replace.length) {
        const rejectedNow = replace.map((index) => quotes[index]);
        state.rejected = addRejectedQuotes(
          ctx.rejectedPath,
          state.rejected,
          rejectedNow.map((quote) => ({
            id: quote.id,
            author: quote.author,
            text: quote.text,
            date,
            reason: lastProblems.find((problem) => problem.includes(`quoteOfTheDay[${quotes.indexOf(quote)}]`)) ?? lastProblems[0],
          })),
        );
        rejectedNow.forEach((quote) => dayExcluded.add(quote.id));
        const keep = quotes.map((quote, index) => (replace.includes(index) ? null : quote));
        quotes = selectQuotes({ bank: quoteBank, date, bundles: saved, keep, exclude: exclude(), blockedTexts });
        draft = assembleBundle({ date, raw: draft, quotes, categories });
        const swapped = replace.map(
          (index) =>
            `Quote ${index + 1} was replaced with "${quotes[index].text}" - ${quotes[index].author}. Write its Hebrew quote (he.quoteOfTheDay[${index}]) and new English and Hebrew biographies of ${quotes[index].author} (whoWereThey[${index}]). Problems about the old quote ${index + 1} no longer apply.`,
        );
        log(`${date}: replaced quote(s) ${replace.map((index) => index + 1).join(', ')} and recorded the rejected quote(s) in ${ctx.rejectedPath}.`);
        step = { type: 'revise', problems: [...swapped, ...lastProblems] };
        continue;
      }

      const { bundle: fixed, applied } = applyFixes(draft, verdict.fixes);
      if (applied.length) {
        draft = fixed;
        log(`${date}: applied ${applied.length} fix(es) from the review: ${applied.join(', ')}`);
        checkDraft();
      } else {
        step = { type: 'revise', problems: lastProblems };
      }
    } catch (error) {
      if (error.quotaExhausted) return { status: 'stopped', reason: error.message, quota: true };
      if (error.overloaded) return { status: 'stopped', reason: `${error.message}; the next run retries`, overloaded: true };
      if (error.transient) {
        transient += 1;
        calls -= 1;
        log(`${date}: temporary failure (${transient}/${limits.maxTransient}), the ${step.type} step will be repeated: ${error.message}`);
        if (transient >= limits.maxTransient) return fail(`Gemini kept failing temporarily: ${error.message}`);
        continue;
      }
      lastErrors = [`The provider call failed: ${error.message}`];
      log(`${date}: ${step.type} call failed: ${error.message}`);
      if (step.type === 'generate' || !draft) step = { type: 'generate' };
    }
  }
}

// Fills every missing date from `today` through `today + ahead`, earliest first. A day is written only
// when it passes every offline rule and the AI review; a failing day is skipped and reported, never
// partially saved.
export async function runGenerator({
  contentDir = DEFAULT_CONTENT_DIR,
  today = utcDateKey(),
  ahead = DAYS_AHEAD,
  provider,
  bank,
  bankPath = DEFAULT_BANK_PATH,
  rejectedPath = DEFAULT_REJECTED_PATH,
  blockedPath = DEFAULT_BLOCKED_PATH,
  maxCalls = MAX_CALLS_PER_RUN,
  maxDayCalls = MAX_CALLS_PER_DAY,
  maxReviews = MAX_REVIEWS_PER_DAY,
  maxTransient = MAX_TRANSIENT_FAILURES_PER_DAY,
  maxRunMinutes = MAX_RUN_MINUTES,
  minRequestsToStartDay = MIN_REQUESTS_TO_START_DAY,
  historyDays = HISTORY_DAYS,
  now = () => Date.now(),
  log = console.log,
} = {}) {
  const existing = new Set(listDayDates(contentDir));
  const missing = datesFromToday(today, ahead).filter((date) => !existing.has(date));
  const result = { generated: [], failed: [], deferred: [], calls: 0, stopped: null, upToDate: missing.length === 0 };

  if (missing.length === 0) {
    log(`Nothing to generate: ${today} through ${datesFromToday(today, ahead).at(-1)} already exist.`);
    return result;
  }
  if (!provider) throw new Error('No content provider configured');
  if (typeof provider.reviewDay !== 'function') {
    throw new Error('The content provider has no reviewDay method; days are never saved without the AI review');
  }

  const saved = readDays(contentDir)
    .filter((day) => day.bundle)
    .map((day) => day.bundle);
  const state = { calls: 0, rejected: loadRejectedQuotes(rejectedPath) };
  const ctx = {
    provider,
    quoteBank: bank ?? loadQuoteBank(bankPath),
    blockedTexts: loadBlockedTexts(blockedPath),
    saved,
    history: buildHistory(saved),
    log,
    contentDir,
    rejectedPath,
    state,
    limits: { maxCalls, maxDayCalls, maxReviews, maxTransient, historyDays },
  };
  const started = now();
  log(`Generating ${missing.length} day(s): ${missing.join(', ')}`);

  for (const date of missing) {
    if (result.stopped) {
      result.deferred.push(date);
      continue;
    }
    if (now() - started >= maxRunMinutes * 60_000) {
      result.stopped = `the run reached its time limit of ${maxRunMinutes} minutes`;
      result.deferred.push(date);
      continue;
    }
    const remaining = provider.remainingRequests?.() ?? Infinity;
    if (remaining < minRequestsToStartDay) {
      result.stopped = `only ${remaining} Gemini request(s) left in today's budget, starting a day needs ${minRequestsToStartDay}; the next run after the quota reset continues`;
      result.deferred.push(date);
      log(`${date}: not started: ${result.stopped}`);
      continue;
    }

    let outcome;
    try {
      outcome = await produceDay(ctx, date);
    } catch (error) {
      outcome = { status: 'failed', errors: [error.message] };
    }
    if (outcome.status === 'saved') {
      result.generated.push(date);
    } else if (outcome.status === 'stopped') {
      result.stopped = outcome.reason;
      result.deferred.push(date);
      log(`${date}: stopping the run: ${outcome.reason}`);
    } else {
      result.failed.push({ date, errors: outcome.errors });
      log(`${date}: not saved: ${outcome.errors[0]}`);
    }
  }

  result.calls = state.calls;
  log(`Model calls this run: ${result.calls}.`);
  return result;
}

// Text summary, plus GitHub annotations and a job summary when running in Actions.
export function reportRun({ result, contentDir, critical, env = process.env, write = console.log }) {
  const present = new Set(listDayDates(contentDir));
  const missingCritical = critical.filter((date) => !present.has(date));
  const missed = [...result.failed.map((entry) => entry.date), ...result.deferred];
  const lines = [
    `Saved: ${result.generated.join(', ') || 'none'}`,
    `Not generated: ${missed.join(', ') || 'none'}`,
    `Model calls: ${result.calls}`,
  ];
  if (result.stopped) lines.push(`Stopped early: ${result.stopped}`);
  if (result.quota) lines.push(result.quota);
  if (missingCritical.length) lines.push(`MISSING NEEDED DAYS: ${missingCritical.join(', ')}`);
  for (const line of lines) write(line);

  if (env.GITHUB_ACTIONS) {
    if (missingCritical.length) {
      write(`::error::Content is missing for ${missingCritical.join(', ')}, which users may open next. Re-run the workflow.`);
    }
    const later = missed.filter((date) => !missingCritical.includes(date));
    if (later.length) {
      write(`::warning::Not generated this run (still inside the 7-day buffer, the next run retries): ${later.join(', ')}`);
    }
    if (env.GITHUB_STEP_SUMMARY) {
      const failures = result.failed.map((entry) => `- ${entry.date}: ${String(entry.errors[0] ?? '').replace(/\n/g, ' ')}`);
      fs.appendFileSync(env.GITHUB_STEP_SUMMARY, ['## Daily content', '', ...lines.map((line) => `- ${line}`), '', ...failures, ''].join('\n'));
    }
  }
  return { missingCritical, exitCode: missingCritical.length ? 1 : 0 };
}

function parseArgs(argv) {
  const args = {};
  for (const arg of argv) {
    const match = /^--([^=]+)=(.*)$/.exec(arg);
    if (match) args[match[1]] = match[2];
  }
  return args;
}

async function loadProvider(providerPath, budget) {
  if (!providerPath) return createProviderFromEnv(process.env, { budget });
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
  // With --today the run behaves as if it started at midnight UTC of that day.
  const critical = criticalDates(args.today ? Date.parse(`${today}T00:00:00Z`) : Date.now());

  const missing = datesFromToday(today, ahead).filter((date) => !listDayDates(contentDir).includes(date));
  const budget = createRequestBudget({
    limit: parseDailyRequests(process.env.GEMINI_DAILY_REQUESTS),
    file: args.usage ?? DEFAULT_USAGE_PATH,
  });
  const provider = missing.length ? await loadProvider(args.provider, budget) : undefined;
  const result = await runGenerator({
    contentDir,
    today,
    ahead,
    provider,
    bankPath: args.bank ?? DEFAULT_BANK_PATH,
    rejectedPath: args.rejected ?? DEFAULT_REJECTED_PATH,
    blockedPath: args.blocked ?? DEFAULT_BLOCKED_PATH,
  });
  if (missing.length) {
    const used = Object.entries(budget.snapshot().requests).map(([model, count]) => `${model} ${count}/${budget.limit}`);
    result.quota = `Gemini requests on quota day ${budget.day} (Pacific): ${used.join(', ') || 'none'}`;
  }
  process.exitCode = reportRun({ result, contentDir, critical }).exitCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`Content generation failed: ${error.message}`);
    process.exit(1);
  });
}
