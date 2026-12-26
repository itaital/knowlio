import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { checkSite } from '../smokeCheck.mjs';

const APP = '<!DOCTYPE html><html><body><div id="root"></div></body></html>';
const PRIVACY = '<!DOCTYPE html><html><body><div id="root"><h1>Privacy policy</h1></div></body></html>';
const day = (date) => JSON.stringify({ date, languages: { en: { quoteOfTheDay: ['"Hi" - A'] }, he: { quoteOfTheDay: ['"שלום" - א'] } } });

// A tiny site that, like Firebase Hosting, answers unknown paths with the app shell.
async function serve(files) {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const body = files[url.pathname];
    if (body === undefined) {
      response.writeHead(200, { 'Content-Type': 'text/html' }).end(APP);
      return;
    }
    response.writeHead(200).end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((resolve) => server.close(resolve)) };
}

test('a healthy site passes', async () => {
  const site = await serve({
    '/': APP,
    '/privacy/': PRIVACY,
    '/content/index.json': JSON.stringify(['2026-12-24', '2026-12-25', '2026-12-26']),
    '/content/2026-12-25.json': day('2026-12-25'),
    '/content/2026-12-26.json': day('2026-12-26'),
  });
  try {
    assert.deepEqual(await checkSite({ url: site.url, today: '2026-12-25', expectedLatest: '2026-12-26' }), []);
  } finally {
    await site.close();
  }
});

test('a missing today, a stale index and a missing privacy page are reported', async () => {
  const site = await serve({
    '/': APP,
    '/content/index.json': JSON.stringify(['2026-12-24']),
    '/content/2026-12-24.json': day('2026-12-24'),
  });
  try {
    const problems = await checkSite({ url: site.url, today: '2026-12-25', expectedLatest: '2026-12-25' });
    assert.equal(problems.length, 3, problems.join('\n'));
    assert.match(problems[0], /^privacy policy/);
    assert.match(problems[1], /^today \(2026-12-25\): not published; the newest day up to today is 2026-12-24/);
    assert.match(problems[2], /^deployed version/);
  } finally {
    await site.close();
  }
});

test('a listed day whose file is not deployed is reported', async () => {
  const site = await serve({
    '/': APP,
    '/privacy/': PRIVACY,
    '/content/index.json': JSON.stringify(['2026-12-25']),
  });
  try {
    const problems = await checkSite({ url: site.url, today: '2026-12-25' });
    assert.equal(problems.length, 2);
    assert.match(problems[0], /content\/2026-12-25\.json: not JSON/);
  } finally {
    await site.close();
  }
});

test('a malformed or empty content index is reported without aborting smoke retries', async () => {
  const files = { '/': APP, '/privacy/': PRIVACY, '/content/index.json': '' };
  const site = await serve(files);
  try {
    for (const index of [null, {}, [null, '2026-12-25'], []]) {
      files['/content/index.json'] = JSON.stringify(index);
      const problems = await checkSite({ url: site.url, today: '2026-12-25' });
      assert.deepEqual(problems, [
        Array.isArray(index) && index.length === 0
          ? 'content index: no published days'
          : 'content index: index.json is not a list of dates',
      ]);
    }
  } finally {
    await site.close();
  }
});
