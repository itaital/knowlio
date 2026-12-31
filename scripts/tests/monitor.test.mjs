import assert from 'node:assert/strict';
import test from 'node:test';
import { MIN_DAYS_AHEAD, checkTargets, monitorTargets, reportToGitHub } from '../monitor.mjs';

// Every test uses a stand-in for fetch: nothing here reaches the live sites or GitHub.
const APP = '<!DOCTYPE html><html><body><div id="root"></div></body></html>';
const CREDIT =
  '<p><a href="https://en.wikiquote.org/">Wikiquote</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a></p>';
const PRIVACY = `<!DOCTYPE html><html><body><div id="root"><h1>Privacy policy</h1></div>${CREDIT}</body></html>`;
const ROBOTS = 'User-agent: *\nAllow: /\n\nSitemap: https://knowlio.example/sitemap.xml\n';
const day = (date) => JSON.stringify({ date, languages: { en: { quoteOfTheDay: ['"Hi" - A'] }, he: { quoteOfTheDay: ['"שלום" - א'] } } });
const dayPath = (language, date) => `/${language}/day/${date}/`;
const dayPage = (language, date) =>
  `<!DOCTYPE html><html lang="${language}"><head><link rel="canonical" href="https://knowlio.example${dayPath(language, date)}"></head>` +
  `<body><main id="day-page" data-date="${date}" data-lang="${language}"></main>${CREDIT}</body></html>`;
const sitemap = (paths) =>
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths
    .map((path) => `<url><loc>https://knowlio.example${path}</loc></url>`)
    .join('')}</urlset>`;

function addDays(date, days) {
  const [year, month, dayOfMonth] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, dayOfMonth + days)).toISOString().slice(0, 10);
}

// A healthy deployed site at `base` with `ahead` published days after `today`.
function siteFiles(base, today, ahead) {
  const dates = Array.from({ length: ahead + 2 }, (_, index) => addDays(today, index - 1));
  const files = { [`${base}/`]: APP, [`${base}/privacy/`]: PRIVACY, [`${base}/content/index.json`]: JSON.stringify(dates) };
  for (const date of dates) files[`${base}/content/${date}.json`] = day(date);
  // The static pages of the days that have begun, and the sitemap and robots.txt that list them.
  const begun = dates.filter((date) => date <= today);
  const pages = begun.flatMap((date) => ['en', 'he'].map((language) => [dayPath(language, date), dayPage(language, date)]));
  Object.assign(files, Object.fromEntries(pages.map(([page, html]) => [`${base}${page}`, html])));
  files[`${base}/robots.txt`] = ROBOTS;
  files[`${base}/sitemap.xml`] = sitemap(['/', '/about/', '/privacy/', ...pages.map(([page]) => page)]);
  return files;
}

// Like Firebase Hosting, unknown paths get the app shell. A function value is called per request.
function fakeFetch(files, requests = []) {
  return async (url) => {
    requests.push(url);
    const { origin, pathname } = new URL(url);
    const entry = files[`${origin}${pathname}`];
    const value = typeof entry === 'function' ? entry() : entry;
    if (value instanceof Response) return value;
    return new Response(value ?? APP, { status: 200 });
  };
}

const quiet = { log: () => {}, delayMs: 0 };

test('both hosts are monitored, and GitHub Pages as a redirect after the cutover', () => {
  const env = { GITHUB_REPOSITORY: 'itaital/knowlio' };
  assert.deepEqual(monitorTargets(env), [
    { url: 'https://knowlio-app-97a42.web.app' },
    { url: 'https://itaital.github.io/knowlio' },
  ]);
  assert.deepEqual(monitorTargets({ ...env, SITE_URL: 'https://knowlio.example/', PAGES_MODE: ' Redirect ' }), [
    { url: 'https://knowlio.example' },
    { url: 'https://itaital.github.io/knowlio', redirectTo: 'https://knowlio.example' },
  ]);
});

test('healthy hosts with a full content buffer pass', async () => {
  const today = '2026-12-31';
  const fetch = fakeFetch({ ...siteFiles('https://a.test', today, 7), ...siteFiles('https://b.test', today, 7) });
  const targets = [{ url: 'https://a.test' }, { url: 'https://b.test' }];
  assert.deepEqual(await checkTargets({ targets, today, fetch, ...quiet }), []);
});

test(`fewer than ${MIN_DAYS_AHEAD} days after today and a down host are reported, each with its host`, async () => {
  const today = '2026-12-31';
  const files = { ...siteFiles('https://a.test', today, 2), 'https://b.test/': new Response('', { status: 503 }) };
  const targets = [{ url: 'https://a.test' }, { url: 'https://b.test' }];
  const problems = await checkTargets({ targets, today, fetch: fakeFetch(files), attempts: 1, ...quiet });
  assert.deepEqual(problems.slice(0, 2), [
    'https://a.test: content buffer: 2 days after 2026-12-31 are published (2027-01-03 is missing), expected at least 3',
    'https://b.test: app shell: https://b.test/: HTTP 503',
  ]);
});

test('a redirecting host must forward to the site', async () => {
  const files = { 'https://pages.test/': '<link rel="canonical" href="https://site.test/" />' };
  const check = (redirectTo) =>
    checkTargets({ targets: [{ url: 'https://pages.test', redirectTo }], today: '2026-12-31', fetch: fakeFetch(files), attempts: 1, ...quiet });
  assert.deepEqual(await check('https://site.test'), []);
  assert.deepEqual(await check('https://other.test'), ['https://pages.test: redirect: the page does not forward to https://other.test/']);
});

test('a problem that is gone on the next attempt is not reported', async () => {
  const today = '2026-12-31';
  const files = siteFiles('https://a.test', today, 7);
  let failures = 1;
  files['https://a.test/'] = () => (failures-- > 0 ? new Response('', { status: 502 }) : new Response(APP));
  const requests = [];
  const problems = await checkTargets({ targets: [{ url: 'https://a.test' }], today, fetch: fakeFetch(files, requests), attempts: 3, ...quiet });
  assert.deepEqual(problems, []);
  assert.equal(requests.filter((url) => url === 'https://a.test/').length, 2);
});

// The parts of the GitHub REST API the monitor uses, for the repository o/r.
function fakeGitHub(issues = []) {
  const comments = [];
  const fetch = async (url, init = {}) => {
    const { pathname, searchParams } = new URL(url);
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body) : {};
    const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
    if (init.headers?.Authorization !== 'Bearer test-token') return json(401, { message: 'Bad credentials' });
    const comment = pathname.match(/^\/repos\/o\/r\/issues\/(\d+)\/comments$/);
    const single = pathname.match(/^\/repos\/o\/r\/issues\/(\d+)$/);
    if (method === 'GET' && pathname === '/repos/o/r/issues') {
      const label = searchParams.get('labels');
      return json(200, issues.filter((issue) => issue.state === searchParams.get('state') && issue.labels.includes(label)));
    }
    if (method === 'POST' && pathname === '/repos/o/r/labels') return json(422, { message: 'Validation Failed' });
    if (method === 'POST' && pathname === '/repos/o/r/issues') {
      const issue = { number: issues.length + 1, state: 'open', ...body };
      issues.push(issue);
      return json(201, issue);
    }
    if (method === 'POST' && comment) {
      comments.push({ issue: Number(comment[1]), body: body.body });
      return json(201, {});
    }
    if (method === 'PATCH' && single) {
      const issue = issues.find((candidate) => candidate.number === Number(single[1]));
      Object.assign(issue, body);
      return json(200, issue);
    }
    return json(404, { message: 'Not Found' });
  };
  return { fetch, issues, comments };
}

const report = (github, problems, token = 'test-token') =>
  reportToGitHub({
    problems,
    repo: 'o/r',
    token,
    apiUrl: 'https://api.github.test',
    mention: 'itaital',
    runUrl: 'https://github.test/o/r/actions/runs/1',
    fetch: github.fetch,
    log: () => {},
  });

test('one issue is opened and kept up to date while a problem lasts, then closed when healthy', async () => {
  const github = fakeGitHub();
  assert.equal(await report(github, []), 'healthy');
  assert.equal(github.issues.length, 0);

  assert.equal(await report(github, ['https://a.test: app shell: HTTP 500']), 'opened');
  const [issue] = github.issues;
  assert.deepEqual(issue.labels, ['monitor']);
  assert.match(issue.body, /@itaital/);
  assert.match(issue.body, /- https:\/\/a\.test: app shell: HTTP 500/);
  assert.match(issue.body, /actions\/runs\/1/);

  // The same problems again: nothing new to say, so no comment and no email.
  assert.equal(await report(github, ['https://a.test: app shell: HTTP 500']), 'unchanged');
  assert.equal(github.comments.length, 0);

  assert.equal(await report(github, ['https://a.test: app shell: HTTP 503']), 'updated');
  assert.equal(github.issues.length, 1);
  assert.deepEqual(github.comments.map((comment) => comment.issue), [1]);
  assert.match(github.comments[0].body, /HTTP 503/);
  assert.match(issue.body, /HTTP 503/);
  assert.doesNotMatch(issue.body, /HTTP 500/);

  assert.equal(await report(github, []), 'closed');
  assert.equal(issue.state, 'closed');
  assert.match(github.comments[1].body, /all checks pass/i);

  assert.equal(await report(github, ['https://a.test: app shell: HTTP 500']), 'opened');
  assert.equal(github.issues.length, 2);
});

test("issues the monitor did not open and pull requests are left alone", async () => {
  const github = fakeGitHub([
    { number: 1, state: 'open', labels: ['monitor'], body: 'Idea: also monitor the Play Store listing' },
    { number: 2, state: 'open', labels: ['monitor'], body: '<!-- knowlio-monitor -->', pull_request: {} },
  ]);
  await report(github, []);
  assert.deepEqual(github.issues.map((issue) => issue.state), ['open', 'open']);
  assert.equal(await report(github, ['broken']), 'opened');
  assert.equal(github.issues.length, 3);
  assert.equal(github.comments.length, 0);
});

test('a GitHub API error fails the report', async () => {
  await assert.rejects(report(fakeGitHub(), ['broken'], 'wrong-token'), /HTTP 401: Bad credentials/);
});
