// Daily share image and Telegram post: dates, captions, skip-when-unconfigured and at most one
// post a day. The Telegram and GitHub APIs are faked; nothing is sent anywhere.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { runTelegramPost } from '../postTelegram.mjs';
import {
  CAPTION_LIMIT,
  buildCaption,
  isPostingHour,
  planImages,
  shareDate,
  shareLanguages,
  siteLabel,
} from '../lib/share.mjs';

const SITE = 'https://knowlio.example';
const DATE = '2027-01-02';

const day = (date) => ({
  date,
  languages: {
    en: {
      quoteOfTheDay: ['Know thyself. - Socrates'],
      interestingKnowledge: [{ title: 'Why the sky is blue', text: 'Light scatters.' }],
    },
    he: {
      quoteOfTheDay: ['דע את עצמך. - סוקרטס'],
      interestingKnowledge: [{ title: 'למה השמיים כחולים', text: 'האור מתפזר.' }],
    },
  },
});

let contentDir;
before(async () => {
  contentDir = await fs.mkdtemp(path.join(os.tmpdir(), 'knowlio-share-'));
  await fs.writeFile(path.join(contentDir, `${DATE}.json`), JSON.stringify(day(DATE)));
});
after(() => fs.rm(contentDir, { recursive: true, force: true }));

test('the share day follows Israel time, not UTC', () => {
  assert.equal(shareDate(new Date('2027-01-01T22:30:00Z'), 'Asia/Jerusalem'), DATE);
  assert.equal(shareDate(new Date('2027-01-01T21:30:00Z'), 'Asia/Jerusalem'), '2027-01-01');
  // Summer time is UTC+3.
  assert.equal(shareDate(new Date('2027-07-01T21:30:00Z'), 'Asia/Jerusalem'), '2027-07-02');
});

test('posts only between 08:00 and 22:00 local time', () => {
  const at = (iso) => isPostingHour(new Date(iso), 'Asia/Jerusalem');
  assert.equal(at('2027-01-02T05:59:00Z'), false); // 07:59
  assert.equal(at('2027-01-02T06:00:00Z'), true); // 08:00
  assert.equal(at('2027-01-02T19:59:00Z'), true); // 21:59
  assert.equal(at('2027-01-02T20:00:00Z'), false); // 22:00
});

test('renders yesterday to two days ahead; "today" falls back to the newest earlier day', () => {
  const index = ['2026-12-25', '2027-01-01', '2027-01-02', '2027-01-04', '2027-01-05'];
  assert.deepEqual(planImages(index, DATE), { dates: ['2027-01-01', '2027-01-02', '2027-01-04'], today: DATE });
  assert.equal(planImages(index, '2027-01-03').today, '2027-01-02');
  // The fallback day is rendered even when it is older than yesterday.
  assert.deepEqual(planImages(['2026-12-25'], DATE), { dates: ['2026-12-25'], today: '2026-12-25' });
  assert.deepEqual(planImages([], DATE), { dates: [], today: null });
});

test('the caption names the day and the fact and links to the app in that language', () => {
  assert.equal(
    buildCaption(day(DATE), ['en'], SITE),
    `Knowlio · January 2, 2027\n💡 Why the sky is blue\nQuotes, facts and people, every day:\n${SITE}/?lang=en`,
  );
  const both = buildCaption(day(DATE), ['en', 'he'], SITE);
  assert.match(both, /\?lang=en\n\nKnowlio · 2 בינואר 2027\n💡 למה השמיים כחולים\n/);
  assert.match(both, /\?lang=he$/);
});

test('a long fact title is cut so the caption fits Telegram, keeping the link', () => {
  const long = day(DATE);
  long.languages.en.interestingKnowledge[0].title = 'word '.repeat(400);
  const caption = buildCaption(long, ['en', 'he'], SITE);
  assert.ok(caption.length <= CAPTION_LIMIT);
  assert.match(caption, /…\n/);
  assert.match(caption, /\?lang=he$/);
});

test('languages and site label', () => {
  assert.deepEqual(shareLanguages(undefined), ['en', 'he']);
  assert.deepEqual(shareLanguages(' HE '), ['he']);
  assert.throws(() => shareLanguages('fr'), /TELEGRAM_LANGUAGE/);
  assert.equal(siteLabel('https://itaital.github.io/knowlio/'), 'itaital.github.io/knowlio');
});

const ENV = {
  TELEGRAM_BOT_TOKEN: '123:secret-token',
  TELEGRAM_CHAT_ID: '@knowlio_test',
  GITHUB_TOKEN: 'gh-token',
  GITHUB_REPOSITORY: 'owner/repo',
  GITHUB_SHA: 'abc123',
};
const MORNING = new Date('2027-01-02T07:00:00Z'); // 09:00 in Israel

// GitHub's git refs API plus the Telegram Bot API.
function fakeApis({ telegram = () => ({ status: 200, body: { ok: true } }) } = {}) {
  const refs = new Set();
  const sends = [];
  const json = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status });
  const fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (url.startsWith('https://api.telegram.org/')) {
      sends.push({ url, form: options.body });
      const { status, body } = telegram();
      return json(status, body);
    }
    const { pathname } = new URL(url);
    if (method === 'GET') return json(refs.has(pathname.split('/git/ref/')[1]) ? 200 : 404, {});
    if (method === 'DELETE') {
      refs.delete(pathname.split('/git/refs/')[1]);
      return json(204);
    }
    const name = JSON.parse(options.body).ref.replace(/^refs\//, '');
    if (refs.has(name)) return json(422, { message: 'Reference already exists' });
    refs.add(name);
    return json(201, {});
  };
  return { fetch, refs, sends };
}

function run(apis, overrides = {}) {
  const logs = [];
  const rendered = [];
  return runTelegramPost({
    env: ENV,
    now: MORNING,
    contentDir,
    siteUrl: SITE,
    fetch: apis.fetch,
    render: async (jobs) => {
      rendered.push(...jobs);
      return jobs.map(() => Buffer.from('png'));
    },
    log: (line) => logs.push(line),
    ...overrides,
  }).then((status) => ({ status, logs, rendered }));
}

test('without the Telegram secrets it prints a notice and does nothing', async () => {
  for (const env of [{}, { TELEGRAM_BOT_TOKEN: '123:abc' }, { TELEGRAM_CHAT_ID: '@x', TELEGRAM_BOT_TOKEN: ' ' }]) {
    const apis = fakeApis();
    const result = await run(apis, {
      env,
      fetch: async () => assert.fail('no request expected'),
      render: async () => assert.fail('no render expected'),
    });
    assert.equal(result.status, 'unconfigured');
    assert.match(result.logs.join('\n'), /^::notice::/);
  }
});

test('posts both images once a day, whatever the number of runs', async () => {
  const apis = fakeApis();
  assert.equal((await run(apis)).status, 'posted');
  assert.equal((await run(apis)).status, 'already-posted');
  assert.equal(apis.sends.length, 1);
  assert.ok(apis.sends[0].url.endsWith('/bot123:secret-token/sendMediaGroup'));
  const form = apis.sends[0].form;
  assert.equal(form.get('chat_id'), '@knowlio_test');
  const media = JSON.parse(form.get('media'));
  assert.deepEqual(
    media.map((item) => item.media),
    ['attach://en', 'attach://he'],
  );
  assert.match(media[0].caption, /\?lang=he$/);
  assert.equal(media[1].caption, undefined);
  assert.ok(apis.refs.has('telegram-posted/2027-01-02'));
});

test('two runs racing send one post', async () => {
  const apis = fakeApis();
  const results = await Promise.all([run(apis), run(apis)]);
  assert.deepEqual(results.map((result) => result.status).sort(), ['already-posted', 'posted']);
  assert.equal(apis.sends.length, 1);
});

test('one language uses sendPhoto', async () => {
  const apis = fakeApis();
  const { rendered } = await run(apis, { env: { ...ENV, TELEGRAM_LANGUAGE: 'he' } });
  assert.deepEqual(rendered.map((job) => job.language), ['he']);
  assert.ok(apis.sends[0].url.endsWith('/sendPhoto'));
  assert.match(apis.sends[0].form.get('caption'), /\?lang=he$/);
});

test('a post Telegram refused is retried by a later run', async () => {
  let refuse = true;
  const apis = fakeApis({
    telegram: () =>
      refuse
        ? { status: 403, body: { ok: false, description: 'bot is not a member of the channel chat' } }
        : { status: 200, body: { ok: true } },
  });
  await assert.rejects(run(apis), /refused the post.*not a member/);
  assert.equal(apis.refs.size, 0);
  refuse = false;
  assert.equal((await run(apis)).status, 'posted');
});

test('an unclear failure is not retried, and the token stays out of the error', async () => {
  const apis = fakeApis();
  const failing = async (url, options) => {
    if (url.startsWith('https://api.telegram.org/')) throw new TypeError(`fetch failed: ${url}`);
    return apis.fetch(url, options);
  };
  await assert.rejects(run(apis, { fetch: failing }), (error) => {
    assert.match(error.message, /may have been posted/);
    assert.doesNotMatch(error.message, /secret-token/);
    return true;
  });
  assert.equal((await run(apis)).status, 'already-posted');
  assert.equal(apis.sends.length, 0);
});

test('outside posting hours, without content, or in a dry run nothing is sent or claimed', async () => {
  const apis = fakeApis();
  assert.equal((await run(apis, { now: new Date('2027-01-02T03:00:00Z') })).status, 'outside-hours');
  assert.equal((await run(apis, { now: new Date('2027-01-03T07:00:00Z') })).status, 'no-content');
  assert.equal((await run(apis, { dryRun: true })).status, 'dry-run');
  assert.equal((await run(apis, { check: true })).status, 'pending');
  assert.equal(apis.sends.length, 0);
  assert.equal(apis.refs.size, 0);
});

test('without a way to record the post nothing is sent', async () => {
  const apis = fakeApis();
  await assert.rejects(run(apis, { env: { ...ENV, GITHUB_TOKEN: '' } }), /GITHUB_TOKEN/);
  assert.equal(apis.sends.length, 0);
});
