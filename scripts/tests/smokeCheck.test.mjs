import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { checkSite } from '../smokeCheck.mjs';

const CREDIT =
  '<p><a href="https://en.wikiquote.org/">Wikiquote</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/" dir="ltr">CC BY-SA 4.0</a></p>';
const APP = '<!DOCTYPE html><html><body><div id="root"></div></body></html>';
const PRIVACY = `<!DOCTYPE html><html><body><div id="root"><h1>Privacy policy</h1></div>${CREDIT}</body></html>`;
const ROBOTS = 'User-agent: *\nAllow: /\n\nSitemap: https://knowlio.example/sitemap.xml\n';
const day = (date) => JSON.stringify({ date, languages: { en: { quoteOfTheDay: ['"Hi" - A'] }, he: { quoteOfTheDay: ['"שלום" - א'] } } });
const dayPage = (language, date) =>
  `<!DOCTYPE html><html lang="${language}"><head><link rel="canonical" href="https://knowlio.example/${language}/day/${date}/"></head>` +
  `<body><main id="day-page" data-date="${date}" data-lang="${language}"></main>${CREDIT}</body></html>`;
// The sitemap names the canonical host, which is not the host being checked.
const sitemap = (paths, host = 'https://knowlio.example') =>
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths
    .map((path) => `<url><loc>${host}${path}</loc><lastmod>2026-12-25</lastmod></url>`)
    .join('')}</urlset>`;
const dayPaths = (dates) => dates.flatMap((date) => [`/en/day/${date}/`, `/he/day/${date}/`]);

// Everything a healthy deployment serves for the given content index and today.
function healthySite(index, today) {
  const published = index.filter((date) => date <= today);
  return {
    '/': APP,
    '/privacy/': PRIVACY,
    '/robots.txt': ROBOTS,
    '/sitemap.xml': sitemap(['/', '/about/', '/privacy/', ...dayPaths(published)]),
    '/content/index.json': JSON.stringify(index),
    ...Object.fromEntries(index.map((date) => [`/content/${date}.json`, day(date)])),
    ...Object.fromEntries(published.flatMap((date) => ['en', 'he'].map((language) => [`/${language}/day/${date}/`, dayPage(language, date)]))),
  };
}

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

async function problemsFor(files, options) {
  const site = await serve(files);
  try {
    return await checkSite({ url: site.url, ...options });
  } finally {
    await site.close();
  }
}

test('a healthy site passes', async () => {
  const files = healthySite(['2026-12-24', '2026-12-25', '2026-12-26'], '2026-12-25');
  assert.deepEqual(await problemsFor(files, { today: '2026-12-25', expectedLatest: '2026-12-26', expectedLatestPage: '2026-12-25' }), []);
});

test('a missing today, a stale index and a missing privacy page are reported', async () => {
  const files = healthySite(['2026-12-24'], '2026-12-24');
  delete files['/privacy/'];
  const problems = await problemsFor(files, { today: '2026-12-25', expectedLatest: '2026-12-25' });
  assert.equal(problems.length, 3, problems.join('\n'));
  assert.match(problems[0], /^privacy policy/);
  assert.match(problems[1], /^today \(2026-12-25\): not published; the newest day up to today is 2026-12-24/);
  assert.match(problems[2], /^deployed version/);
});

test('a listed day whose file is not deployed is reported', async () => {
  const files = healthySite(['2026-12-25'], '2026-12-25');
  delete files['/content/2026-12-25.json'];
  const problems = await problemsFor(files, { today: '2026-12-25' });
  assert.equal(problems.length, 2);
  assert.match(problems[0], /content\/2026-12-25\.json: not JSON/);
});

test('fewer published days after today than required is reported', async () => {
  const files = {
    '/': APP,
    '/privacy/': PRIVACY,
    '/content/2026-12-25.json': day('2026-12-25'),
    '/content/2026-12-31.json': day('2026-12-31'),
  };
  const site = await serve(files);
  try {
    // Past days and today do not count; the year boundary does not break the count.
    files['/content/index.json'] = JSON.stringify(['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-31']);
    assert.deepEqual(await checkSite({ url: site.url, today: '2026-12-25', minAhead: 2 }), []);
    // Only the days right after today count: a later day does not make up for a gap.
    assert.deepEqual(await checkSite({ url: site.url, today: '2026-12-25', minAhead: 3 }), [
      'content buffer: 2 days after 2026-12-25 are published (2026-12-28 is missing), expected at least 3',
    ]);
    files['/content/index.json'] = JSON.stringify(['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
    files['/content/2026-12-29.json'] = day('2026-12-29');
    files['/content/2027-01-01.json'] = day('2027-01-01');
    assert.deepEqual(await checkSite({ url: site.url, today: '2026-12-29', minAhead: 3 }), []);
  } finally {
    await site.close();
  }
});

test('a host that cannot be reached is reported with the cause', async () => {
  const fetch = async () => {
    throw new TypeError('fetch failed', { cause: Object.assign(new Error('getaddrinfo ENOTFOUND down.test'), { code: 'ENOTFOUND' }) });
  };
  const problems = await checkSite({ url: 'https://down.test', today: '2026-12-25', fetch });
  assert.deepEqual(problems.slice(0, 1), ['app shell: https://down.test/: getaddrinfo ENOTFOUND down.test']);
});

test('a malformed or empty content index is reported without aborting smoke retries', async () => {
  const files = { '/': APP, '/privacy/': PRIVACY, '/robots.txt': ROBOTS, '/content/index.json': '' };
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

test('a privacy page without the Wikiquote CC BY-SA credit is reported', async () => {
  const files = healthySite(['2026-12-25'], '2026-12-25');
  files['/privacy/'] = '<!DOCTYPE html><html><body><div id="root"><h1>Privacy policy</h1></div></body></html>';
  const problems = await problemsFor(files, { today: '2026-12-25' });
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.match(problems[0], /^privacy policy: .*CC BY-SA/);
});

test('a robots.txt that blocks the site or does not name the sitemap is reported', async () => {
  const files = healthySite(['2026-12-25'], '2026-12-25');
  for (const [robots, expected] of [
    ['User-agent: *\nDisallow: /\n', /blocks the whole site/],
    ['User-agent: *\nAllow: /\n', /does not name the sitemap/],
    [APP, /does not name the sitemap/],
  ]) {
    files['/robots.txt'] = robots;
    const problems = await problemsFor(files, { today: '2026-12-25' });
    assert.equal(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], new RegExp(`^robots\\.txt: ${expected.source}`));
  }
});

test('a sitemap that is missing, lacks pages, names a future day or mixes hosts is reported', async () => {
  const index = ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'];
  const base = ['/', '/about/', '/privacy/'];
  const cases = [
    [APP, /not a sitemap/],
    [sitemap(['/', '/privacy/', ...dayPaths(['2026-12-25'])]), /lacks \/about\//],
    [sitemap([...base, '/en/day/2026-12-25/']), /lacks \/he\/day\/2026-12-25\//],
    [sitemap([...base, ...dayPaths(['2026-12-24'])]), /lacks \/en\/day\/2026-12-25\//],
    [sitemap([...base, ...dayPaths(['2026-12-25', '2026-12-27'])]), /\/en\/day\/2026-12-27\/ is more than a day after today/],
    [
      sitemap([...base, ...dayPaths(['2026-12-25'])]).replace('</urlset>', '<url><loc>https://other.example/about/</loc></url></urlset>'),
      /the addresses are on more than one host/,
    ],
  ];
  for (const [xml, expected] of cases) {
    const files = healthySite(index, '2026-12-25');
    files['/sitemap.xml'] = xml;
    const problems = await problemsFor(files, { today: '2026-12-25' });
    assert.equal(problems.length, 1, `${expected}: ${problems.join('\n')}`);
    assert.match(problems[0], new RegExp(`^sitemap: ${expected.source}`));
  }
});

test('a sitemap may list the day that has already begun in Israel', async () => {
  const files = healthySite(['2026-12-25', '2026-12-26'], '2026-12-25');
  files['/sitemap.xml'] = sitemap(['/', '/about/', '/privacy/', ...dayPaths(['2026-12-26', '2026-12-25'])]);
  assert.deepEqual(await problemsFor(files, { today: '2026-12-25' }), []);
});

test('a day page that is missing, is the app shell, is another day or lacks the credit is reported', async () => {
  const cases = [
    [APP, /not a static day page/],
    [dayPage('en', '2026-12-24'), /is for 2026-12-24, not 2026-12-25/],
    [dayPage('he', '2026-12-25'), /is in he, not en/],
    [dayPage('en', '2026-12-25').replace(CREDIT, ''), /lacks the Wikiquote CC BY-SA credit/],
    [dayPage('en', '2026-12-25').replace('<link rel="canonical" href="https://knowlio.example/en/day/2026-12-25/">', ''), /has no canonical/],
    [dayPage('en', '2026-12-25').replace('/en/day/2026-12-25/">', '/en/">'), /canonical .* is not its own address/],
  ];
  for (const [html, expected] of cases) {
    const files = healthySite(['2026-12-25'], '2026-12-25');
    files['/en/day/2026-12-25/'] = html;
    const problems = await problemsFor(files, { today: '2026-12-25' });
    assert.equal(problems.length, 1, `${expected}: ${problems.join('\n')}`);
    assert.match(problems[0], new RegExp(`^day page /en/day/2026-12-25/: ${expected.source}`));
  }
});

test('the newest day page of the deployed build must be served, not only the one for today', async () => {
  const files = healthySite(['2026-12-24', '2026-12-25'], '2026-12-25');
  delete files['/he/day/2026-12-25/'];
  const problems = await problemsFor(files, { today: '2026-12-24', expectedLatestPage: '2026-12-25' });
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.match(problems[0], /^day page \/he\/day\/2026-12-25\/: not a static day page/);
});
