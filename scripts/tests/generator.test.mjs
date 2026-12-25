import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { DAYS_AHEAD, applyFixes, criticalDates, normalizeBundle, reportRun, runGenerator } from '../generateDailyContent.mjs';
import { addDays, parseQuote } from '../lib/content.mjs';
import { listDayDates, readJson, writeDay } from '../lib/contentStore.mjs';
import { buildReviewPrompt, buildReviseUserPrompt, buildUserPrompt, createGeminiProvider, parseGeminiError } from '../lib/gemini.mjs';
import { indexBank, loadRejectedQuotes, quoteId } from '../lib/quoteBank.mjs';
import { FACT_CATEGORIES } from '../lib/variety.mjs';
import { clone, fakeAnswer, makeBankData, makeBundle } from './fixtures.mjs';

const TODAY = '2026-01-10';
const here = path.dirname(fileURLToPath(import.meta.url));
const silent = () => {};
const APPROVE = { approved: true, problems: [], replaceQuotes: [], fixes: [] };

function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knowlio-gen-'));
  return Promise.resolve(fn(dir)).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
}

function testBank(options = { authors: 40, perAuthor: 2 }) {
  return indexBank(makeBankData(options, quoteId));
}

// respond(request, n) answers generateDay, review(request, n) answers reviewDay, revise(request, n) answers reviseDay.
function fakeProvider(respond = (request) => fakeAnswer(request), review = () => APPROVE, revise = (request) => fakeAnswer(request)) {
  const calls = [];
  const reviews = [];
  const revisions = [];
  return {
    calls,
    reviews,
    revisions,
    async generateDay(request) {
      calls.push(clone(request));
      return respond(request, calls.length);
    },
    async reviewDay(request) {
      reviews.push(clone(request));
      return review(request, reviews.length);
    },
    async reviseDay(request) {
      revisions.push(clone(request));
      return revise(request, revisions.length);
    },
  };
}

const run = (dir, options) =>
  runGenerator({ contentDir: dir, today: TODAY, bank: testBank(), rejectedPath: path.join(dir, 'rejected.json'), log: silent, ...options });

const transientError = (message = 'Gemini unavailable after 5 retries (HTTP 503 UNAVAILABLE)') => Object.assign(new Error(message), { transient: true });
test('fills today through today + 7 with reviewed days built from the quote bank', () =>
  withTempDir(async (dir) => {
    const bank = testBank();
    const provider = fakeProvider();
    const result = await run(dir, { provider, bank });

    assert.equal(DAYS_AHEAD, 7);
    assert.equal(result.generated.length, 8);
    assert.equal(result.generated.at(-1), addDays(TODAY, 7));
    assert.deepEqual(result.failed, []);
    assert.equal(result.calls, 16);
    assert.equal(provider.reviews.length, 8);
    assert.deepEqual(readJson(path.join(dir, 'index.json')), result.generated);

    const day = readJson(path.join(dir, '2026-01-12.json'));
    assert.equal(day.contentVersion, 2);
    for (const [index, quote] of day.languages.en.quoteOfTheDay.entries()) {
      const entry = bank.byId.get(day.languages.en.quoteSources[index].id);
      assert.equal(quote, `${entry.text} - ${entry.author}`);
      assert.equal(day.languages.en.whoWereThey[index].name, entry.author);
      assert.equal(day.languages.en.quoteSources[index].url, entry.url);
    }
    assert.deepEqual(day.languages.he.quoteSources, day.languages.en.quoteSources);
    const categories = day.languages.en.interestingKnowledge.map((fact) => fact.category);
    assert.equal(new Set(categories).size, 5);
    assert.ok(categories.every((category) => FACT_CATEGORIES.includes(category)));
    assert.deepEqual(day.languages.he.interestingKnowledge.map((fact) => fact.category), categories);
    // The generator tells the model the quotes and categories it must use.
    assert.deepEqual(provider.calls[2].categories, categories);
    assert.deepEqual(provider.calls[2].quotes.map((quote) => quote.author), day.languages.en.whoWereThey.map((p) => p.name));

    const authors = result.generated.flatMap((date) =>
      readJson(path.join(dir, `${date}.json`)).languages.en.quoteOfTheDay.map((quote) => parseQuote(quote).author),
    );
    assert.equal(new Set(authors).size, authors.length, 'no author repeats within the cooldown');
  }));

test('only missing dates are generated, next to older days, and nothing is called when up to date', () =>
  withTempDir(async (dir) => {
    for (const date of ['2026-01-10', '2026-01-12']) writeDay(dir, makeBundle(date));
    const provider = fakeProvider();

    const result = await run(dir, { provider, ahead: 3 });
    assert.deepEqual(result.generated, ['2026-01-11', '2026-01-13']);
    assert.deepEqual(provider.calls.map((call) => call.date), ['2026-01-11', '2026-01-13']);

    const again = await run(dir, { provider: undefined, ahead: 3 });
    assert.equal(again.upToDate, true);
    assert.equal(listDayDates(dir).length, 4);
  }));

test('a draft that fails the offline checks is revised, not regenerated, and costs no review', () =>
  withTempDir(async (dir) => {
    const provider = fakeProvider(
      (request) => {
        const raw = fakeAnswer(request);
        raw.languages.he.quoteOfTheDay.pop();
        return raw;
      },
      undefined,
      (request) => {
        const raw = fakeAnswer(request);
        raw.languages.he.whoWereThey[0].bio = 'ביוגרפיה עם ניקוד שָׁלוֹם ' + raw.languages.he.whoWereThey[0].bio;
        return raw;
      },
    );
    provider.reviseDay = async (request) => {
      provider.revisions.push(clone(request));
      const raw = fakeAnswer(request);
      if (provider.revisions.length === 1) raw.languages.he.whoWereThey[0].bio = 'ביוגרפיה שָׁלוֹם ' + raw.languages.he.whoWereThey[0].bio;
      return raw;
    };

    const result = await run(dir, { provider, ahead: 0 });
    assert.deepEqual(result.generated, [TODAY]);
    assert.equal(provider.calls.length, 1, 'the day is drafted once');
    assert.equal(provider.revisions.length, 2);
    assert.equal(provider.reviews.length, 1);
    assert.match(provider.revisions[0].problems.join('\n'), /he: quoteOfTheDay must contain exactly 3 quotes/);
    assert.equal(provider.revisions[0].draft.languages.he.quoteOfTheDay.length, 2, 'the reviser gets the current draft');
    assert.match(provider.revisions[1].problems.join('\n'), /niqqud/);
  }));

test('review fixes are applied to the draft and re-reviewed without another generation call', () =>
  withTempDir(async (dir) => {
    const newTitle = 'אגם באיקל מחזיק חמישית מהמים המתוקים העיליים';
    const provider = fakeProvider(undefined, (request, n) =>
      n === 1
        ? {
            approved: false,
            problems: ['he: interestingKnowledge[0].title omits "surface"'],
            replaceQuotes: [],
            fixes: [
              { path: 'he.interestingKnowledge[0].title', value: newTitle },
              { path: 'en.quoteOfTheDay[0]', value: 'A reworded bank quote - Someone' },
            ],
          }
        : APPROVE,
    );

    const result = await run(dir, { provider, ahead: 0 });
    assert.deepEqual(result.generated, [TODAY]);
    assert.equal(result.calls, 3);
    assert.equal(provider.calls.length, 1);
    assert.equal(provider.revisions.length, 0);
    assert.deepEqual(provider.reviews[1].previousProblems, ['he: interestingKnowledge[0].title omits "surface"']);
    const saved = readJson(path.join(dir, `${TODAY}.json`));
    assert.equal(saved.languages.he.interestingKnowledge[0].title, newTitle);
    assert.equal(saved.languages.he.interestingKnowledge[0].category, saved.languages.en.interestingKnowledge[0].category);
    assert.equal(saved.languages.en.quoteOfTheDay[0], provider.reviews[0].bundle.languages.en.quoteOfTheDay[0], 'bank quotes cannot be patched');
  }));

test('problems without fixes go to the reviser together with the current draft', () =>
  withTempDir(async (dir) => {
    const provider = fakeProvider(undefined, (request, n) =>
      n === 1 ? { approved: false, problems: ['en: interestingKnowledge[4] gives the wrong premiere city'], replaceQuotes: [], fixes: [] } : APPROVE,
    );

    const result = await run(dir, { provider, ahead: 0 });
    assert.deepEqual(result.generated, [TODAY]);
    assert.equal(result.calls, 4);
    assert.equal(provider.calls.length, 1);
    assert.deepEqual(provider.revisions[0].problems, ['en: interestingKnowledge[4] gives the wrong premiere city']);
    assert.deepEqual(provider.revisions[0].draft, provider.reviews[0].bundle);
  }));

test('a quote the review rejects is swapped, recorded, and never picked again in later runs', () =>
  withTempDir(async (dir) => {
    const bank = testBank({ authors: 6, perAuthor: 3 });
    const rejectedPath = path.join(dir, 'rejected.json');
    const provider = fakeProvider(undefined, (request, n) =>
      n === 1 ? { approved: false, problems: ['en: quoteOfTheDay[1] is a poor translation'], replaceQuotes: [1], fixes: [] } : APPROVE,
    );

    await run(dir, { provider, bank, rejectedPath, ahead: 0 });
    const first = provider.calls[0].quotes;
    const revised = provider.revisions[0];
    assert.deepEqual(revised.quotes[0], first[0]);
    assert.deepEqual(revised.quotes[2], first[2]);
    assert.notEqual(revised.quotes[1].text, first[1].text);
    assert.match(revised.problems[0], /Quote 2 was replaced with/);
    assert.equal(revised.draft.languages.en.quoteOfTheDay[1], `${revised.quotes[1].text} - ${revised.quotes[1].author}`);

    const rejected = loadRejectedQuotes(rejectedPath).quotes;
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0].text, first[1].text);
    assert.equal(rejected[0].reason, 'en: quoteOfTheDay[1] is a poor translation');

    // Later dates in later runs never get the rejected quote, even once the author is free again.
    const used = [];
    for (const offset of [60, 120, 180, 240]) {
      const later = fakeProvider();
      await run(dir, { provider: later, bank, rejectedPath, today: addDays(TODAY, offset), ahead: 0 });
      used.push(...later.calls[0].quotes.map((quote) => quote.text));
    }
    assert.equal(used.includes(first[1].text), false);
  }));

test('a day the review never approves is not saved, and a day costs at most 7 calls', () =>
  withTempDir(async (dir) => {
    const provider = fakeProvider(undefined, () => ({ approved: false, problems: ['he: awkward Hebrew'], replaceQuotes: [], fixes: [] }));

    const result = await run(dir, { provider, ahead: 1 });
    assert.deepEqual(result.generated, []);
    assert.deepEqual(result.failed.map((entry) => entry.date), [TODAY, '2026-01-11']);
    assert.match(result.failed[0].errors.join('\n'), /he: awkward Hebrew/);
    assert.equal(result.calls, 14);
    assert.equal(provider.calls.length, 2, 'one draft per day');
    assert.deepEqual(listDayDates(dir), []);
  }));

test('approved:true with listed problems still counts as a failed review', () =>
  withTempDir(async (dir) => {
    const provider = fakeProvider(undefined, () => ({ approved: true, problems: ['en: bio is wrong'], replaceQuotes: [], fixes: [] }));
    const result = await run(dir, { provider, ahead: 0, maxReviews: 1 });
    assert.deepEqual(result.generated, []);
  }));

test('temporary failures repeat the same step without using up content attempts', () =>
  withTempDir(async (dir) => {
    let failures = 0;
    const provider = fakeProvider(undefined, (request, n) => {
      if (n === 1 && failures++ === 0) throw transientError();
      return APPROVE;
    });

    const result = await run(dir, { provider, ahead: 0, maxDayCalls: 2 });
    assert.deepEqual(result.generated, [TODAY]);
    assert.equal(provider.calls.length, 1, 'the draft is kept across the outage');
    assert.equal(provider.reviews.length, 2);
  }));

test('a day that keeps failing temporarily is skipped, and the next day still runs', () =>
  withTempDir(async (dir) => {
    const provider = fakeProvider((request) => {
      if (request.date === TODAY) throw transientError();
      return fakeAnswer(request);
    });

    const result = await run(dir, { provider, ahead: 1 });
    assert.equal(result.failed[0].date, TODAY);
    assert.match(result.failed[0].errors[0], /kept failing temporarily.*HTTP 503/);
    assert.deepEqual(result.generated, ['2026-01-11']);
    assert.deepEqual(fs.readdirSync(dir).filter((name) => name.endsWith('.tmp')), []);
  }));

test('an exhausted daily quota stops the run cleanly and keeps what was saved', () =>
  withTempDir(async (dir) => {
    const provider = fakeProvider((request) => {
      if (request.date === '2026-01-11') throw Object.assign(new Error('Gemini daily quota exhausted'), { quotaExhausted: true });
      return fakeAnswer(request);
    });

    const result = await run(dir, { provider, ahead: 3 });
    assert.deepEqual(result.generated, [TODAY]);
    assert.deepEqual(result.failed, []);
    assert.deepEqual(result.deferred, ['2026-01-11', '2026-01-12', '2026-01-13']);
    assert.match(result.stopped, /daily quota/);
    assert.equal(provider.calls.length, 2);
    assert.deepEqual(listDayDates(dir), [TODAY]);
  }));

test('the run stops at its call limit and at its time limit, leaving later days for the next run', () =>
  withTempDir(async (dir) => {
    const result = await run(dir, { provider: fakeProvider(), maxCalls: 5 });
    assert.deepEqual(result.generated, ['2026-01-10', '2026-01-11']);
    assert.equal(result.calls, 5);
    assert.deepEqual(result.failed, []);
    assert.equal(result.deferred.length, 6);

    let clock = 0;
    const timed = await run(dir, {
      provider: fakeProvider((request) => ((clock += 30 * 60_000), fakeAnswer(request))),
      now: () => clock,
      maxRunMinutes: 60,
    });
    assert.deepEqual(timed.generated, ['2026-01-12', '2026-01-13']);
    assert.match(timed.stopped, /time limit of 60 minutes/);
  }));

test('a provider without reviewDay is refused', () =>
  withTempDir(async (dir) => {
    await assert.rejects(run(dir, { provider: { generateDay: async () => ({}) } }), /no reviewDay method/);
  }));

test('near-duplicate facts are sent back for revision, and recent fact titles go to the provider', () =>
  withTempDir(async (dir) => {
    const saved = makeBundle('2026-01-09', 'old');
    saved.languages.en.interestingKnowledge[0] = {
      title: 'A Day on Venus Exceeds Its Year',
      text: 'Venus rotates backward compared with most planets, so the Sun would rise in the west. It spins slowly, taking about 243 Earth days to complete one rotation on its axis, which is longer than its 225-day orbit around the Sun.',
    };
    writeDay(dir, saved);
    const provider = fakeProvider((request) => {
      const raw = fakeAnswer(request);
      raw.languages.en.interestingKnowledge[0] = {
        title: 'Venus: Where a Day Lasts Longer Than a Year',
        text: 'On Venus one rotation takes about 243 Earth days, while the planet circles the Sun in roughly 225 days. Because Venus also spins backward compared with most planets, an observer there would see the Sun rise in the west and set in the east.',
      };
      return raw;
    });

    const result = await run(dir, { provider, ahead: 0 });
    assert.deepEqual(result.generated, [TODAY]);
    assert.match(provider.revisions[0].problems.join('\n'), /too similar to "A Day on Venus Exceeds Its Year" from 2026-01-09/);
    assert.deepEqual(provider.calls[0].recent.factTitles, saved.languages.en.interestingKnowledge.map((fact) => fact.title));
  }));

test('applyFixes only touches fields the reviewer may rewrite', () => {
  const bundle = makeBundle(TODAY);
  const { bundle: fixed, applied, ignored } = applyFixes(bundle, [
    { path: 'he.whoWereThey[1].bio', value: '  ביוגרפיה   מתוקנת ' },
    { path: 'en.interestingKnowledge[4].text', value: 'New text.' },
    { path: 'en.whoWereThey[0].name', value: 'Other Name' },
    { path: 'en.quoteOfTheDay[0]', value: 'X - Y' },
    { path: 'he.interestingKnowledge[9].title', value: 'אין' },
    { path: 'he.interestingKnowledge[0].category', value: 'food' },
  ]);
  assert.deepEqual(applied, ['he.whoWereThey[1].bio', 'en.interestingKnowledge[4].text']);
  assert.equal(ignored.length, 4);
  assert.equal(fixed.languages.he.whoWereThey[1].bio, 'ביוגרפיה מתוקנת');
  assert.equal(bundle.languages.en.interestingKnowledge[4].text === 'New text.', false, 'the original draft is not changed');
});

test('the run is red only when today or tomorrow in UTC+14 is missing; other gaps are warnings', () =>
  withTempDir((dir) => {
    assert.deepEqual(criticalDates(Date.parse('2026-12-25T02:37:00Z')), ['2026-12-25', '2026-12-26']);
    assert.deepEqual(criticalDates(Date.parse('2026-12-25T12:00:00Z')), ['2026-12-26', '2026-12-27']);

    const summary = path.join(dir, 'summary.md');
    const content = path.join(dir, 'content');
    for (const date of ['2026-12-25', '2026-12-26']) writeDay(content, makeBundle(date));
    const result = { generated: ['2026-12-26'], failed: [{ date: '2026-12-28', errors: ['Review: x'] }], deferred: ['2026-12-29'], calls: 9, stopped: null };
    const lines = [];
    const env = { GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: summary };
    const ok = reportRun({ result, contentDir: content, critical: ['2026-12-25', '2026-12-26'], env, write: (line) => lines.push(line) });
    assert.equal(ok.exitCode, 0);
    assert.ok(lines.some((line) => line.startsWith('::warning::') && line.includes('2026-12-28, 2026-12-29')));
    assert.equal(lines.some((line) => line.startsWith('::error::')), false);
    assert.match(fs.readFileSync(summary, 'utf8'), /Saved: 2026-12-26[\s\S]*2026-12-28: Review: x/);

    const bad = reportRun({ result, contentDir: content, critical: ['2026-12-26', '2026-12-27'], env: {}, write: (line) => lines.push(line) });
    assert.equal(bad.exitCode, 1);
    assert.deepEqual(bad.missingCritical, ['2026-12-27']);
  }));
test('the provider only sees about the last 60 days', () =>
  withTempDir(async (dir) => {
    for (let i = 1; i <= 70; i += 1) writeDay(dir, makeBundle(addDays('2025-11-01', i), `s${i}`));
    const provider = fakeProvider();
    await runGenerator({ contentDir: dir, today: '2026-01-20', ahead: 0, provider, bank: testBank(), log: silent });
    assert.equal(provider.calls[0].recent.quotes.length, 60 * 3);
    assert.equal(provider.calls[0].recent.factTitles.length, 60 * 5);
  }));

test('normalizeBundle keeps only known fields and tidies whitespace', () => {
  const raw = {
    languages: { ...makeBundle(TODAY).languages, es: { quoteOfTheDay: [] } },
    extra: true,
  };
  raw.languages.en.quoteOfTheDay[0] = '  Spaced\n quote  - Someone ';
  raw.languages.en.whoWereThey[0].mood = 'unexpected';

  const bundle = normalizeBundle(TODAY, raw);
  assert.deepEqual(Object.keys(bundle), ['date', 'languages']);
  assert.deepEqual(Object.keys(bundle.languages), ['en', 'he']);
  assert.equal(bundle.languages.en.quoteOfTheDay[0], 'Spaced quote - Someone');
  assert.deepEqual(Object.keys(bundle.languages.en.whoWereThey[0]), ['name', 'bio']);
});

test('the CLI fills a directory from the real quote bank using a substitute provider, then the validator accepts it', () =>
  withTempDir((dir) => {
    const root = path.resolve(here, '..', '..');
    const runScript = (script, ...args) =>
      spawnSync(process.execPath, [path.join(root, 'scripts', script), ...args], { cwd: root, encoding: 'utf8' });

    const generated = runScript(
      'generateDailyContent.mjs',
      `--dir=${dir}`,
      `--today=${TODAY}`,
      `--provider=${path.join(here, 'fakeProvider.mjs')}`,
    );
    assert.equal(generated.status, 0, generated.stderr + generated.stdout);
    assert.equal(listDayDates(dir).length, 8);

    const validated = runScript('validateContent.mjs', `--dir=${dir}`);
    assert.equal(validated.status, 0, validated.stderr);
    assert.match(validated.stdout, /passed \(8 days/);

    const file = path.join(dir, `${TODAY}.json`);
    const day = readJson(file);
    day.languages.en.quoteOfTheDay[0] = day.languages.en.quoteOfTheDay[0].replace(/^(\w+)/, '$1 really');
    fs.writeFileSync(file, JSON.stringify(day));
    const tampered = runScript('validateContent.mjs', `--dir=${dir}`);
    assert.equal(tampered.status, 1);
    assert.match(tampered.stderr, /must be exactly the bank quote/);
  }));

test('the CLI fails clearly without a Gemini key and does not need one when nothing is missing', () =>
  withTempDir((dir) => {
    const root = path.resolve(here, '..', '..');
    const env = { ...process.env, GEMINI_API_KEY: '' };
    const runCli = (...args) =>
      spawnSync(process.execPath, [path.join(root, 'scripts', 'generateDailyContent.mjs'), `--dir=${dir}`, ...args], {
        cwd: root,
        encoding: 'utf8',
        env,
      });

    const missingKey = runCli(`--today=${TODAY}`);
    assert.equal(missingKey.status, 1);
    assert.match(missingKey.stderr, /GEMINI_API_KEY is not set/);
    assert.deepEqual(listDayDates(dir), []);

    for (const date of ['2026-01-10', '2026-01-11']) writeDay(dir, makeBundle(date));
    assert.equal(runCli(`--today=${TODAY}`, '--ahead=1').status, 0);
  }));

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
}

const answerOf = (value) => jsonResponse(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(value) }] } }] });

const quotaBody = (quotaId, retryDelay) => ({
  error: {
    code: 429,
    status: 'RESOURCE_EXHAUSTED',
    message: 'You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/rate-limits.',
    details: [
      { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests', quotaId, quotaValue: '10' }] },
      { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay },
    ],
  },
});

function testProvider(fetchImpl, options = {}) {
  const waits = [];
  const logs = [];
  const provider = createGeminiProvider({
    apiKey: 'secret-key',
    fetchImpl,
    sleep: async (ms) => waits.push(ms),
    now: () => 0,
    random: () => 0.5,
    log: (line) => logs.push(line),
    minIntervalMs: 0,
    ...options,
  });
  return { provider, waits, logs };
}

test('the Gemini provider sends structured generation, revision and review requests', async () => {
  const requests = [];
  const answer = { languages: makeBundle(TODAY).languages };
  let next = answer;
  const { provider } = testProvider(async (url, init) => {
    requests.push({ url, init, body: JSON.parse(init.body) });
    return answerOf(next);
  }, { model: 'test-model', apiKey: 'test-key' });

  const result = await provider.generateDay({
    date: TODAY,
    recent: { quotes: ['Old quote - Someone'], factTitles: ['Old fact'] },
    previousErrors: ['he: quoteOfTheDay must contain exactly 3 quotes'],
    quotes: [{ text: 'Bank quote one.', author: 'Ada Example', source: 'Book (1900)' }],
    categories: ['space', 'food'],
  });

  assert.deepEqual(result, answer);
  assert.equal(requests[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent');
  assert.equal(requests[0].init.headers['x-goog-api-key'], 'test-key');
  assert.equal(requests[0].body.generationConfig.responseMimeType, 'application/json');
  assert.deepEqual(requests[0].body.generationConfig.responseJsonSchema.required, ['languages']);
  const prompt = requests[0].body.contents[0].parts[0].text;
  assert.match(prompt, /"Bank quote one\." - Ada Example \(source: Book \(1900\)\)/);
  assert.match(prompt, /space, food/);
  assert.match(prompt, /Old fact/);
  assert.match(prompt, /exactly 3 quotes/);

  const draft = { date: TODAY, languages: { en: { quoteSources: [1], quoteOfTheDay: ['Q - A'], interestingKnowledge: [{ title: 'T', text: 'x', category: 'space' }] } } };
  await provider.reviseDay({ date: TODAY, draft, problems: ['he: calque in title'], quotes: [], categories: ['space'] });
  const revisePrompt = requests[1].body.contents[0].parts[0].text;
  assert.match(revisePrompt, /he: calque in title/);
  assert.match(revisePrompt, /"Q - A"/);
  assert.doesNotMatch(revisePrompt, /quoteSources|"category"/);
  assert.match(requests[1].body.systemInstruction.parts[0].text, /keep every other field word for word/);

  next = { approved: false, problems: ['he: bad grammar'], replaceQuotes: [], fixes: [{ path: 'he.whoWereThey[0].bio', value: 'x' }] };
  const verdict = await provider.reviewDay({ date: TODAY, bundle: draft, previousProblems: ['en: wrong year'] });
  assert.deepEqual(verdict, next);
  assert.deepEqual(requests[2].body.generationConfig.responseJsonSchema.required, ['approved', 'problems', 'replaceQuotes', 'fixes']);
  const reviewSystem = requests[2].body.systemInstruction.parts[0].text;
  assert.match(reviewSystem, /niqqud/);
  assert.match(reviewSystem, /medical advice/);
  assert.match(reviewSystem, /four hemispheres/);
  const reviewPrompt = requests[2].body.contents[0].parts[0].text;
  assert.match(reviewPrompt, /Q - A/);
  assert.match(reviewPrompt, /en: wrong year/);
  assert.doesNotMatch(reviewPrompt, /quoteSources/);
});

test('Gemini 429 errors are parsed for quota id and retryDelay', () => {
  const info = parseGeminiError(429, JSON.stringify(quotaBody('GenerateRequestsPerMinutePerProjectPerModel-FreeTier', '37s')));
  assert.deepEqual(info.quotaIds, ['GenerateRequestsPerMinutePerProjectPerModel-FreeTier']);
  assert.equal(info.retryDelayMs, 37_000);
  assert.equal(info.daily, false);
  assert.equal(info.message, 'You exceeded your current quota, please check your plan and billing details.');
  assert.equal(parseGeminiError(429, JSON.stringify(quotaBody('GenerateRequestsPerDayPerProjectPerModel-FreeTier', '3600s'))).daily, true);
  assert.equal(parseGeminiError(503, 'not json').message, 'not json');
});

test('a per-minute 429 waits for the server retryDelay and retries; the log keeps quota id and delay', async () => {
  let calls = 0;
  const { provider, waits, logs } = testProvider(async () =>
    ++calls === 1 ? jsonResponse(429, quotaBody('GenerateRequestsPerMinutePerProjectPerModel-FreeTier', '37s')) : answerOf({ languages: {} }),
  );
  assert.deepEqual(await provider.generateDay({ date: TODAY }), { languages: {} });
  assert.deepEqual(waits, [37_000 + 2_500]);
  assert.match(logs[0], /HTTP 429 RESOURCE_EXHAUSTED quotaId=GenerateRequestsPerMinutePerProjectPerModel-FreeTier quotaValue=10 retryDelay=37s/);
});

test('a per-day 429 stops at once with quotaExhausted', async () => {
  let calls = 0;
  const { provider, waits } = testProvider(async () => (calls++, jsonResponse(429, quotaBody('GenerateRequestsPerDayPerProjectPerModel-FreeTier', '20000s'))));
  await assert.rejects(provider.generateDay({ date: TODAY }), (error) => {
    assert.equal(error.quotaExhausted, true);
    assert.match(error.message, /PerDay/);
    return true;
  });
  assert.equal(calls, 1);
  assert.deepEqual(waits, []);
});

test('503 errors back off exponentially with jitter, then fail as transient', async () => {
  let calls = 0;
  const body = { error: { code: 503, status: 'UNAVAILABLE', message: 'The model is currently experiencing high demand. Please try again later.' } };
  const { provider, waits } = testProvider(async () => (calls++, jsonResponse(503, body)), { random: () => 1 });
  await assert.rejects(provider.reviewDay({ date: TODAY, bundle: makeBundle(TODAY) }), (error) => {
    assert.equal(error.transient, true);
    assert.match(error.message, /HTTP 503 UNAVAILABLE: The model is currently experiencing high demand\./);
    return true;
  });
  assert.equal(calls, 6);
  assert.deepEqual(waits, [20_000, 40_000, 80_000, 160_000, 300_000]);

  const jittered = testProvider(async () => jsonResponse(503, body), { random: () => 0, maxServerRetries: 2 });
  await assert.rejects(jittered.provider.generateDay({ date: TODAY }));
  assert.deepEqual(jittered.waits, [10_000, 20_000]);
});

test('requests are paced, client errors are not retried, and the key never leaks', async () => {
  let clock = 0;
  const paced = createGeminiProvider({
    apiKey: 'secret-key',
    now: () => clock,
    sleep: async (ms) => (clock += ms),
    fetchImpl: async () => ((clock += 1000), answerOf({ languages: {} })),
    minIntervalMs: 20_000,
    log: silent,
  });
  await paced.generateDay({ date: TODAY });
  await paced.generateDay({ date: TODAY });
  assert.equal(clock, 21_000);

  let calls = 0;
  const { provider } = testProvider(async () => (calls++, jsonResponse(400, { error: { code: 400, status: 'INVALID_ARGUMENT', message: 'bad request' } })));
  await assert.rejects(provider.generateDay({ date: TODAY }), (error) => {
    assert.match(error.message, /HTTP 400 INVALID_ARGUMENT: bad request/);
    assert.equal(error.message.includes('secret-key'), false);
    assert.equal(error.transient, undefined);
    return true;
  });
  assert.equal(calls, 1);

  assert.throws(() => createGeminiProvider({ apiKey: '' }), /GEMINI_API_KEY is not set/);
  assert.match(buildUserPrompt({ date: TODAY }), /Write the Knowlio page for 2026-01-10/);
  assert.match(buildReviewPrompt({ date: TODAY, bundle: makeBundle(TODAY) }), /Review the Knowlio page for 2026-01-10/);
  assert.match(buildReviseUserPrompt({ date: TODAY, draft: makeBundle(TODAY), problems: ['p'] }), /Revise the Knowlio page/);
});