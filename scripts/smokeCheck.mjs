// Post-deploy check of the live site: the app shell, the privacy page, today's content and the
// latest published day must be served. Exits with an error otherwise.
//
//   node scripts/smokeCheck.mjs --url=https://knowlio-app-97a42.web.app [--dist=dist] [--today=YYYY-MM-DD]
//
// --dist compares with the build that was just deployed: the live index must contain its newest day,
// so a stale CDN copy is noticed. The check retries for a while because a new release can take a
// minute to reach every edge location.
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function parseArgs(argv) {
  const options = { url: '', dist: '', today: new Date().toISOString().slice(0, 10), attempts: 6, delayMs: 15_000 };
  for (const arg of argv) {
    const [name, ...rest] = arg.replace(/^--/, '').split('=');
    const value = rest.join('=');
    if (name === 'url') options.url = value.replace(/\/+$/, '');
    else if (name === 'dist') options.dist = value;
    else if (name === 'today') options.today = value;
    else if (name === 'attempts') options.attempts = Number(value);
    else if (name === 'delay') options.delayMs = Number(value);
    else throw new Error(`Unknown option: ${arg}`);
  }
  if (!/^https?:\/\//.test(options.url)) throw new Error('--url=https://... is required');
  if (!DATE_KEY.test(options.today)) throw new Error('--today must be YYYY-MM-DD');
  return options;
}

async function get(url) {
  const response = await fetch(url, { headers: { 'Cache-Control': 'no-cache' }, redirect: 'follow' });
  const body = await response.text();
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return body;
}

async function getJson(url) {
  const body = await get(url);
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`${url}: not JSON (is the file missing and the app shell served instead?)`);
  }
}

async function checkDay(baseUrl, date) {
  const day = await getJson(`${baseUrl}/content/${date}.json`);
  if (day?.date !== date) throw new Error(`content/${date}.json has date ${day?.date}`);
  for (const language of ['en', 'he']) {
    if (!day.languages?.[language]?.quoteOfTheDay?.length) throw new Error(`content/${date}.json has no ${language} quotes`);
  }
}

// Returns a list of problems (empty when the site is fine).
export async function checkSite({ url, today, expectedLatest = '' }) {
  const problems = [];
  const attempt = async (label, check) => {
    try {
      await check();
    } catch (error) {
      problems.push(`${label}: ${error.message}`);
    }
  };

  await attempt('app shell', async () => {
    const html = await get(`${url}/`);
    if (!html.includes('id="root"')) throw new Error('the page is not the Knowlio app');
  });
  await attempt('privacy policy', async () => {
    const html = await get(`${url}/privacy/`);
    if (!html.includes('Privacy policy')) throw new Error('the page has no privacy policy text');
  });

  let index = [];
  await attempt('content index', async () => {
    const data = await getJson(`${url}/content/index.json`);
    if (!Array.isArray(data) || !data.every((date) => typeof date === 'string' && DATE_KEY.test(date))) {
      throw new Error('index.json is not a list of dates');
    }
    if (data.length === 0) throw new Error('no published days');
    index = data;
  });
  if (index.length === 0) return problems;

  const published = index.filter((date) => date <= today).sort();
  const latest = [...index].sort().at(-1);
  await attempt(`today (${today})`, async () => {
    if (!index.includes(today)) throw new Error(`not published; the newest day up to today is ${published.at(-1) ?? 'none'}`);
    await checkDay(url, today);
  });
  await attempt(`latest day (${latest})`, () => checkDay(url, latest));
  if (expectedLatest) {
    await attempt('deployed version', async () => {
      if (!index.includes(expectedLatest)) throw new Error(`the live index does not list ${expectedLatest} from this build yet`);
    });
  }
  return problems;
}

async function newestInBuild(dist) {
  const index = JSON.parse(await fs.readFile(path.join(dist, 'content', 'index.json'), 'utf8'));
  return [...index].sort().at(-1) ?? '';
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const expectedLatest = options.dist ? await newestInBuild(options.dist) : '';
  for (let attempt = 1; attempt <= options.attempts; attempt++) {
    const problems = await checkSite({ url: options.url, today: options.today, expectedLatest });
    if (problems.length === 0) {
      console.log(`${options.url}: app, privacy policy, today (${options.today}) and the latest day are served.`);
      return;
    }
    console.log(`Attempt ${attempt}/${options.attempts}:\n  ${problems.join('\n  ')}`);
    if (attempt < options.attempts) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
    else {
      for (const problem of problems) console.log(`::error::${problem}`);
      process.exitCode = 1;
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}
