import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { normalizeBundle, runGenerator } from '../generateDailyContent.mjs';
import { addDays } from '../lib/content.mjs';
import { listDayDates, readJson, writeDay } from '../lib/contentStore.mjs';
import { buildUserPrompt, createGeminiProvider } from '../lib/gemini.mjs';
import { clone, makeBundle } from './fixtures.mjs';

const TODAY = '2026-01-10';
const here = path.dirname(fileURLToPath(import.meta.url));
const silent = () => {};

function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knowlio-gen-'));
  return Promise.resolve(fn(dir)).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
}

function fakeProvider(respond) {
  const calls = [];
  return {
    calls,
    async generateDay(request) {
      calls.push(clone(request));
      return respond(request, calls.length);
    },
  };
}

const validResponse = ({ date }) => ({ languages: makeBundle(date).languages });

test('fills today through today + 3 and writes a sorted index', () =>
  withTempDir(async (dir) => {
    const provider = fakeProvider(validResponse);
    const result = await runGenerator({ contentDir: dir, today: TODAY, provider, log: silent });

    assert.deepEqual(result.generated, ['2026-01-10', '2026-01-11', '2026-01-12', '2026-01-13']);
    assert.deepEqual(result.failed, []);
    assert.deepEqual(readJson(path.join(dir, 'index.json')), result.generated);
    assert.equal(readJson(path.join(dir, '2026-01-12.json')).date, '2026-01-12');
  }));

test('only missing dates are generated and nothing is called when up to date', () =>
  withTempDir(async (dir) => {
    for (const date of ['2026-01-10', '2026-01-12']) writeDay(dir, makeBundle(date));
    const provider = fakeProvider(validResponse);

    const result = await runGenerator({ contentDir: dir, today: TODAY, provider, log: silent });
    assert.deepEqual(result.generated, ['2026-01-11', '2026-01-13']);
    assert.deepEqual(provider.calls.map((call) => call.date), ['2026-01-11', '2026-01-13']);

    const again = await runGenerator({ contentDir: dir, today: TODAY, provider: undefined, log: silent });
    assert.equal(again.upToDate, true);
    assert.equal(listDayDates(dir).length, 4);
  }));

test('a rejected answer is retried with the reasons, and only the valid answer is saved', () =>
  withTempDir(async (dir) => {
    const provider = fakeProvider((request, callNumber) => {
      const raw = validResponse(request);
      if (callNumber === 1) raw.languages.en.quoteOfTheDay.pop();
      return raw;
    });

    const result = await runGenerator({ contentDir: dir, today: TODAY, ahead: 0, provider, log: silent });
    assert.deepEqual(result.generated, [TODAY]);
    assert.equal(provider.calls.length, 2);
    assert.deepEqual(provider.calls[0].previousErrors, []);
    assert.match(provider.calls[1].previousErrors.join('\n'), /exactly 3 quotes/);
    assert.equal(readJson(path.join(dir, `${TODAY}.json`)).languages.en.quoteOfTheDay.length, 3);
  }));

test('provider errors are retried; a day that never validates is not written at all', () =>
  withTempDir(async (dir) => {
    const provider = fakeProvider(({ date }, callNumber) => {
      if (date === TODAY) throw new Error('HTTP 503');
      const raw = validResponse({ date });
      if (date === '2026-01-11') raw.languages.he.whoWereThey.pop();
      return raw;
    });

    const result = await runGenerator({ contentDir: dir, today: TODAY, ahead: 2, provider, maxAttempts: 2, log: silent });
    assert.deepEqual(result.failed.map((entry) => entry.date), ['2026-01-10', '2026-01-11']);
    assert.match(result.failed[0].errors.join('\n'), /HTTP 503/);
    assert.deepEqual(result.generated, ['2026-01-12']);
    assert.deepEqual(listDayDates(dir), ['2026-01-12']);
    assert.deepEqual(readJson(path.join(dir, 'index.json')), ['2026-01-12']);
    assert.deepEqual(fs.readdirSync(dir).filter((name) => name.endsWith('.tmp')), []);
  }));

test('repeats of saved quotes or fact titles are rejected, and recent items are sent to the provider', () =>
  withTempDir(async (dir) => {
    const saved = makeBundle('2026-01-09', 'old');
    writeDay(dir, saved);
    const provider = fakeProvider((request, callNumber) => {
      const raw = validResponse(request);
      if (callNumber === 1) raw.languages.en.interestingKnowledge[0].title = saved.languages.en.interestingKnowledge[0].title;
      return raw;
    });

    const result = await runGenerator({ contentDir: dir, today: TODAY, ahead: 0, provider, log: silent });
    assert.deepEqual(result.generated, [TODAY]);
    assert.match(provider.calls[1].previousErrors.join('\n'), /fact title already used/);
    assert.deepEqual(provider.calls[0].recent.quotes, saved.languages.en.quoteOfTheDay);
    assert.deepEqual(
      provider.calls[0].recent.factTitles,
      saved.languages.en.interestingKnowledge.map((fact) => fact.title),
    );
  }));

test('the provider only sees about the last 60 days', () =>
  withTempDir(async (dir) => {
    for (let i = 1; i <= 70; i += 1) writeDay(dir, makeBundle(addDays('2025-11-01', i), `s${i}`));
    const provider = fakeProvider(validResponse);
    await runGenerator({ contentDir: dir, today: '2026-01-20', ahead: 0, provider, log: silent });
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

test('the CLI fills a directory using a substitute provider module, then the validator accepts it', () =>
  withTempDir((dir) => {
    const root = path.resolve(here, '..', '..');
    const run = (script, ...args) =>
      spawnSync(process.execPath, [path.join(root, 'scripts', script), ...args], { cwd: root, encoding: 'utf8' });

    const generated = run(
      'generateDailyContent.mjs',
      `--dir=${dir}`,
      `--today=${TODAY}`,
      `--provider=${path.join(here, 'fakeProvider.mjs')}`,
    );
    assert.equal(generated.status, 0, generated.stderr + generated.stdout);
    assert.equal(listDayDates(dir).length, 4);

    const validated = run('validateContent.mjs', `--dir=${dir}`);
    assert.equal(validated.status, 0, validated.stderr);
    assert.match(validated.stdout, /passed \(4 days/);

    fs.writeFileSync(path.join(dir, 'index.json'), '["2026-01-10"]\n');
    assert.equal(run('validateContent.mjs', `--dir=${dir}`).status, 1);
  }));

test('the CLI fails clearly without a Gemini key and does not need one when nothing is missing', () =>
  withTempDir((dir) => {
    const root = path.resolve(here, '..', '..');
    const env = { ...process.env, GEMINI_API_KEY: '' };
    const run = (...args) =>
      spawnSync(process.execPath, [path.join(root, 'scripts', 'generateDailyContent.mjs'), `--dir=${dir}`, ...args], {
        cwd: root,
        encoding: 'utf8',
        env,
      });

    const missingKey = run(`--today=${TODAY}`);
    assert.equal(missingKey.status, 1);
    assert.match(missingKey.stderr, /GEMINI_API_KEY is not set/);
    assert.deepEqual(listDayDates(dir), []);

    for (const date of ['2026-01-10', '2026-01-11']) writeDay(dir, makeBundle(date));
    assert.equal(run(`--today=${TODAY}`, '--ahead=1').status, 0);
  }));

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
}

test('the Gemini provider sends a structured JSON request and parses the answer', async () => {
  const requests = [];
  const answer = { languages: makeBundle(TODAY).languages };
  const provider = createGeminiProvider({
    apiKey: 'test-key',
    model: 'test-model',
    fetchImpl: async (url, init) => {
      requests.push({ url, init, body: JSON.parse(init.body) });
      return jsonResponse(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(answer) }] } }] });
    },
  });

  const result = await provider.generateDay({
    date: TODAY,
    recent: { quotes: ['Old quote - Someone'], factTitles: ['Old fact'] },
    previousErrors: ['en: quoteOfTheDay must contain exactly 3 quotes'],
  });

  assert.deepEqual(result, answer);
  assert.equal(requests[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent');
  assert.equal(requests[0].init.headers['x-goog-api-key'], 'test-key');
  assert.equal(requests[0].body.generationConfig.responseMimeType, 'application/json');
  assert.deepEqual(requests[0].body.generationConfig.responseJsonSchema.required, ['languages']);
  const prompt = requests[0].body.contents[0].parts[0].text;
  assert.match(prompt, /2026-01-10/);
  assert.match(prompt, /Old quote - Someone/);
  assert.match(prompt, /Old fact/);
  assert.match(prompt, /exactly 3 quotes/);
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
});
