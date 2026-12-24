import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { DAYS_AHEAD, normalizeBundle, runGenerator } from '../generateDailyContent.mjs';
import { addDays, parseQuote } from '../lib/content.mjs';
import { listDayDates, readJson, writeDay } from '../lib/contentStore.mjs';
import { buildReviewPrompt, buildUserPrompt, createGeminiProvider } from '../lib/gemini.mjs';
import { indexBank, quoteId } from '../lib/quoteBank.mjs';
import { FACT_CATEGORIES } from '../lib/variety.mjs';
import { clone, fakeAnswer, makeBankData, makeBundle } from './fixtures.mjs';

const TODAY = '2026-01-10';
const here = path.dirname(fileURLToPath(import.meta.url));
const silent = () => {};
const APPROVE = { approved: true, problems: [], replaceQuotes: [] };

function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knowlio-gen-'));
  return Promise.resolve(fn(dir)).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
}

function testBank(options = { authors: 40, perAuthor: 2 }) {
  return indexBank(makeBankData(options, quoteId));
}

// respond(request, callNumber) answers generateDay; review(request, reviewNumber) answers reviewDay.
function fakeProvider(respond = (request) => fakeAnswer(request), review = () => APPROVE) {
  const calls = [];
  const reviews = [];
  return {
    calls,
    reviews,
    async generateDay(request) {
      calls.push(clone(request));
      return respond(request, calls.length);
    },
    async reviewDay(request) {
      reviews.push(clone(request));
      return review(request, reviews.length);
    },
  };
}

const run = (dir, options) => runGenerator({ contentDir: dir, today: TODAY, bank: testBank(), log: silent, ...options });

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

test('an answer that fails the offline checks is retried with the reasons and costs no review', () =>
  withTempDir(async (dir) => {
    const provider = fakeProvider((request, callNumber) => {
      const raw = fakeAnswer(request);
      if (callNumber === 1) raw.languages.he.quoteOfTheDay.pop();
      if (callNumber === 2) raw.languages.he.whoWereThey[0].bio = 'ביוגרפיה עם ניקוד שָׁלוֹם ' + raw.languages.he.whoWereThey[0].bio;
      return raw;
    });

    const result = await run(dir, { provider, ahead: 0 });
    assert.deepEqual(result.generated, [TODAY]);
    assert.equal(provider.calls.length, 3);
    assert.equal(provider.reviews.length, 1);
    assert.deepEqual(provider.calls[0].previousErrors, []);
    assert.match(provider.calls[1].previousErrors.join('\n'), /he: quoteOfTheDay must contain exactly 3 quotes/);
    assert.match(provider.calls[2].previousErrors.join('\n'), /niqqud/);
  }));

test('a day that fails the AI review is regenerated with the review feedback', () =>
  withTempDir(async (dir) => {
    const provider = fakeProvider(undefined, (request, reviewNumber) =>
      reviewNumber === 1
        ? { approved: false, problems: ['en: interestingKnowledge[1] gives the wrong year'], replaceQuotes: [] }
        : APPROVE,
    );

    const result = await run(dir, { provider, ahead: 0 });
    assert.deepEqual(result.generated, [TODAY]);
    assert.equal(result.calls, 4);
    assert.match(provider.calls[1].previousErrors.join('\n'), /Review: en: interestingKnowledge\[1\] gives the wrong year/);
    assert.deepEqual(provider.calls[1].quotes, provider.calls[0].quotes);
  }));

test('the review can swap an unsuitable quote for another bank quote', () =>
  withTempDir(async (dir) => {
    const provider = fakeProvider(undefined, (request, reviewNumber) =>
      reviewNumber === 1 ? { approved: false, problems: ['quote 2 needs context'], replaceQuotes: [1] } : APPROVE,
    );

    await run(dir, { provider, ahead: 0 });
    const [first, second] = provider.calls.map((call) => call.quotes);
    assert.deepEqual(second[0], first[0]);
    assert.deepEqual(second[2], first[2]);
    assert.notEqual(second[1].text, first[1].text);
    const saved = readJson(path.join(dir, `${TODAY}.json`));
    assert.equal(saved.languages.en.quoteOfTheDay[1], `${second[1].text} - ${second[1].author}`);
  }));

test('a day the review never approves is not saved, and a day costs at most 6 calls', () =>
  withTempDir(async (dir) => {
    const provider = fakeProvider(undefined, () => ({ approved: false, problems: ['he: awkward Hebrew'], replaceQuotes: [] }));

    const result = await run(dir, { provider, ahead: 0 });
    assert.deepEqual(result.generated, []);
    assert.equal(result.failed[0].date, TODAY);
    assert.match(result.failed[0].errors.join('\n'), /Review: he: awkward Hebrew/);
    assert.equal(result.calls, 6);
    assert.deepEqual(listDayDates(dir), []);
  }));

test('approved:true with listed problems still counts as a failed review', () =>
  withTempDir(async (dir) => {
    const provider = fakeProvider(undefined, () => ({ approved: true, problems: ['en: bio is wrong'], replaceQuotes: [] }));
    const result = await run(dir, { provider, ahead: 0, maxAttempts: 1 });
    assert.deepEqual(result.generated, []);
  }));

test('provider errors are retried; a day that never validates is not written at all', () =>
  withTempDir(async (dir) => {
    const provider = fakeProvider((request) => {
      if (request.date === TODAY) throw new Error('HTTP 503');
      const raw = fakeAnswer(request);
      if (request.date === '2026-01-11') raw.languages.he.whoWereThey.pop();
      return raw;
    });

    const result = await run(dir, { provider, ahead: 2, maxAttempts: 2 });
    assert.deepEqual(result.failed.map((entry) => entry.date), ['2026-01-10', '2026-01-11']);
    assert.match(result.failed[0].errors.join('\n'), /HTTP 503/);
    assert.deepEqual(result.generated, ['2026-01-12']);
    assert.deepEqual(listDayDates(dir), ['2026-01-12']);
    assert.deepEqual(readJson(path.join(dir, 'index.json')), ['2026-01-12']);
    assert.deepEqual(fs.readdirSync(dir).filter((name) => name.endsWith('.tmp')), []);
  }));

test('the run stops at its call limit and leaves later days for the next run', () =>
  withTempDir(async (dir) => {
    const provider = fakeProvider();
    const result = await run(dir, { provider, maxCalls: 5 });
    assert.deepEqual(result.generated, ['2026-01-10', '2026-01-11']);
    assert.equal(result.calls, 5);
    assert.deepEqual(result.failed.map((entry) => entry.date), ['2026-01-12']);
    assert.equal(result.deferred.length, 5);
  }));

test('a provider without reviewDay is refused', () =>
  withTempDir(async (dir) => {
    await assert.rejects(run(dir, { provider: { generateDay: async () => ({}) } }), /no reviewDay method/);
  }));

test('repeated or near-duplicate facts are rejected, and recent fact titles are sent to the provider', () =>
  withTempDir(async (dir) => {
    const saved = makeBundle('2026-01-09', 'old');
    saved.languages.en.interestingKnowledge[0] = {
      title: 'A Day on Venus Exceeds Its Year',
      text: 'Venus rotates backward compared with most planets, so the Sun would rise in the west. It spins slowly, taking about 243 Earth days to complete one rotation on its axis, which is longer than its 225-day orbit around the Sun.',
    };
    writeDay(dir, saved);
    const provider = fakeProvider((request, callNumber) => {
      const raw = fakeAnswer(request);
      if (callNumber === 1) {
        raw.languages.en.interestingKnowledge[0] = {
          title: 'Venus: Where a Day Lasts Longer Than a Year',
          text: 'On Venus one rotation takes about 243 Earth days, while the planet circles the Sun in roughly 225 days. Because Venus also spins backward compared with most planets, an observer there would see the Sun rise in the west and set in the east.',
        };
      }
      return raw;
    });

    const result = await run(dir, { provider, ahead: 0 });
    assert.deepEqual(result.generated, [TODAY]);
    assert.match(provider.calls[1].previousErrors.join('\n'), /too similar to "A Day on Venus Exceeds Its Year" from 2026-01-09/);
    assert.deepEqual(provider.calls[0].recent.factTitles, saved.languages.en.interestingKnowledge.map((fact) => fact.title));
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

test('the Gemini provider sends structured generation and review requests', async () => {
  const requests = [];
  const answer = { languages: makeBundle(TODAY).languages };
  let next = answer;
  const provider = createGeminiProvider({
    apiKey: 'test-key',
    model: 'test-model',
    fetchImpl: async (url, init) => {
      requests.push({ url, init, body: JSON.parse(init.body) });
      return answerOf(next);
    },
  });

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
  assert.match(prompt, /2026-01-10/);
  assert.match(prompt, /"Bank quote one\." - Ada Example \(source: Book \(1900\)\)/);
  assert.match(prompt, /space, food/);
  assert.match(prompt, /Old fact/);
  assert.match(prompt, /exactly 3 quotes/);

  next = { approved: false, problems: ['he: bad grammar'], replaceQuotes: [] };
  const verdict = await provider.reviewDay({ date: TODAY, bundle: { date: TODAY, languages: { en: { quoteSources: [1], quoteOfTheDay: ['Q - A'] } } } });
  assert.deepEqual(verdict, next);
  assert.deepEqual(requests[1].body.generationConfig.responseJsonSchema.required, ['approved', 'problems', 'replaceQuotes']);
  assert.match(requests[1].body.systemInstruction.parts[0].text, /niqqud/);
  assert.match(requests[1].body.systemInstruction.parts[0].text, /medical advice/);
  const reviewPrompt = requests[1].body.contents[0].parts[0].text;
  assert.match(reviewPrompt, /Q - A/);
  assert.doesNotMatch(reviewPrompt, /quoteSources/);
});

test('the Gemini provider retries rate limits but not client errors, and never leaks the key', async () => {
  let calls = 0;
  const waits = [];
  const okBody = { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '```json\n{"languages":{}}\n```' }] } }] };
  const flaky = createGeminiProvider({
    apiKey: 'secret-key',
    sleep: async (ms) => waits.push(ms),
    fetchImpl: async () => (++calls < 3 ? jsonResponse(429, { error: 'slow down' }) : jsonResponse(200, okBody)),
  });
  assert.deepEqual(await flaky.generateDay({ date: TODAY }), { languages: {} });
  assert.equal(calls, 3);
  assert.equal(waits.length, 2);

  calls = 0;
  const rejected = createGeminiProvider({
    apiKey: 'secret-key',
    sleep: async () => {},
    fetchImpl: async () => (calls++, jsonResponse(400, { error: 'bad request' })),
  });
  await assert.rejects(rejected.generateDay({ date: TODAY }), (error) => {
    assert.match(error.message, /HTTP 400/);
    assert.equal(error.message.includes('secret-key'), false);
    return true;
  });
  assert.equal(calls, 1);

  assert.throws(() => createGeminiProvider({ apiKey: '' }), /GEMINI_API_KEY is not set/);
  assert.match(buildUserPrompt({ date: TODAY }), /Write the Knowlio page for 2026-01-10/);
  assert.match(buildReviewPrompt({ date: TODAY, bundle: makeBundle(TODAY) }), /Review the Knowlio page for 2026-01-10/);
});
