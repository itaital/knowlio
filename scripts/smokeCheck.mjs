// Post-deploy check of the live site: the app shell, the privacy page, robots.txt, the sitemap, the
// static page of the newest day (English and Hebrew), today's content and the latest published day
// must be served. Exits with an error otherwise.
//
//   node scripts/smokeCheck.mjs --url=https://knowlio-app-97a42.web.app [--dist=dist] [--today=YYYY-MM-DD]
//
// --dist compares with the build that was just deployed: the live index must contain its newest day
// and the newest day page of the build must be served, so a stale CDN copy is noticed. The check
// retries for a while because a new release can take a minute to reach every edge location.
// scripts/monitor.mjs runs the same checks on a schedule.
//
// The sitemap and the day pages name the canonical host, which need not be the host that is being
// checked (GitHub Pages serves a full copy), so addresses are compared by path.
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const REQUEST_TIMEOUT_MS = 30_000;
const LANGUAGES = ['en', 'he'];
const DAY_PATH = /\/(?:en|he)\/day\/(\d{4}-\d{2}-\d{2})\/$/;
const dayPath = (language, date) => `/${language}/day/${date}/`;

// The licence of the Wikiquote text must be credited in the static HTML, not only by the app's script.
const hasWikiquoteCredit = (html) => html.includes('wikiquote.org') && html.includes('creativecommons.org/licenses/by-sa/4.0');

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

export async function get(url, fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { 'Cache-Control': 'no-cache' },
      redirect: 'follow',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    // fetch() only says "fetch failed"; the cause names the network error (DNS, TLS, refused).
    throw new Error(`${url}: ${error.cause?.message ?? error.message}`);
  }
  const body = await response.text();
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return body;
}

async function getJson(url, fetchImpl) {
  const body = await get(url, fetchImpl);
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`${url}: not JSON (is the file missing and the app shell served instead?)`);
  }
}

async function checkDay(baseUrl, date, fetchImpl) {
  const day = await getJson(`${baseUrl}/content/${date}.json`, fetchImpl);
  if (day?.date !== date) throw new Error(`content/${date}.json has date ${day?.date}`);
  for (const language of ['en', 'he']) {
    if (!day.languages?.[language]?.quoteOfTheDay?.length) throw new Error(`content/${date}.json has no ${language} quotes`);
  }
}

function addDays(date, days) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function sitemapAddresses(xml) {
  const unescape = (text) => text.replace(/&(lt|gt|quot|apos|amp);/g, (_, name) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[name]);
  return [...xml.matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/g)].map(([, address]) => {
    try {
      return new URL(unescape(address));
    } catch {
      throw new Error(`has an invalid address: ${address}`);
    }
  });
}

async function checkSitemap(baseUrl, { today, dates }, fetchImpl) {
  const xml = await get(`${baseUrl}/sitemap.xml`, fetchImpl);
  if (!xml.includes('<urlset')) throw new Error('not a sitemap (is the app shell served instead?)');
  const addresses = sitemapAddresses(xml);
  if (new Set(addresses.map((address) => address.origin)).size > 1) throw new Error('the addresses are on more than one host');
  const paths = addresses.map((address) => address.pathname);
  const wanted = ['/about/', '/privacy/', ...dates.flatMap((date) => LANGUAGES.map((language) => dayPath(language, date)))];
  const missing = wanted.find((suffix) => !paths.some((candidate) => candidate.endsWith(suffix)));
  if (missing) throw new Error(`lacks ${missing}`);
  // A day page is built for the build date in Israel, which can be one day ahead of the UTC date.
  const latestAllowed = addDays(today, 1);
  for (const candidate of paths) {
    const match = DAY_PATH.exec(candidate);
    if (match && match[1] > latestAllowed) throw new Error(`${match[0]} is more than a day after today (${today})`);
  }
}

async function checkDayPage(baseUrl, language, date, fetchImpl) {
  const html = await get(`${baseUrl}${dayPath(language, date)}`, fetchImpl);
  const main = /<main\b[^>]*\bid="day-page"[^>]*>/.exec(html)?.[0];
  if (!main) throw new Error('not a static day page (is the app shell served instead?)');
  const attribute = (tag, name) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];
  if (attribute(main, 'data-date') !== date) throw new Error(`is for ${attribute(main, 'data-date')}, not ${date}`);
  if (attribute(main, 'data-lang') !== language) throw new Error(`is in ${attribute(main, 'data-lang')}, not ${language}`);
  const canonicalTag = /<link\b[^>]*\brel="canonical"[^>]*>/.exec(html)?.[0];
  if (!canonicalTag) throw new Error('has no canonical link');
  const canonical = attribute(canonicalTag, 'href') ?? '';
  if (!canonical.endsWith(dayPath(language, date))) throw new Error(`canonical ${canonical} is not its own address`);
  if (!hasWikiquoteCredit(html)) throw new Error('lacks the Wikiquote CC BY-SA credit');
}

// Returns a list of problems (empty when the site is fine). With minAhead, the days right after
// `today` must be published for at least that many days in a row.
export async function checkSite({ url, today, expectedLatest = '', expectedLatestPage = '', minAhead = 0, fetch: fetchImpl = fetch }) {
  const problems = [];
  const attempt = async (label, check) => {
    try {
      await check();
    } catch (error) {
      problems.push(`${label}: ${error.message}`);
    }
  };

  await attempt('app shell', async () => {
    const html = await get(`${url}/`, fetchImpl);
    if (!html.includes('id="root"')) throw new Error('the page is not the Knowlio app');
  });
  await attempt('privacy policy', async () => {
    const html = await get(`${url}/privacy/`, fetchImpl);
    if (!html.includes('Privacy policy')) throw new Error('the page has no privacy policy text');
    if (!hasWikiquoteCredit(html)) throw new Error('the page lacks the Wikiquote CC BY-SA credit');
  });
  await attempt('robots.txt', async () => {
    const robots = await get(`${url}/robots.txt`, fetchImpl);
    if (/^\s*Disallow:\s*\/\s*$/im.test(robots)) throw new Error('blocks the whole site');
    if (!/^\s*Sitemap:\s*\S+\/sitemap\.xml\s*$/im.test(robots)) throw new Error('does not name the sitemap');
  });

  let index = [];
  await attempt('content index', async () => {
    const data = await getJson(`${url}/content/index.json`, fetchImpl);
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
    await checkDay(url, today, fetchImpl);
  });
  await attempt(`latest day (${latest})`, () => checkDay(url, latest, fetchImpl));
  if (minAhead > 0) {
    await attempt('content buffer', async () => {
      const listed = new Set(index);
      let ahead = 0;
      while (ahead < minAhead && listed.has(addDays(today, ahead + 1))) ahead++;
      if (ahead < minAhead) {
        throw new Error(`${ahead} days after ${today} are published (${addDays(today, ahead + 1)} is missing), expected at least ${minAhead}`);
      }
    });
  }
  if (expectedLatest) {
    await attempt('deployed version', async () => {
      if (!index.includes(expectedLatest)) throw new Error(`the live index does not list ${expectedLatest} from this build yet`);
    });
  }

  // The newest day that has begun, and the newest page of the deployed build.
  const pageDates = [...new Set([published.at(-1), expectedLatestPage].filter(Boolean))];
  await attempt('sitemap', () => checkSitemap(url, { today, dates: pageDates }, fetchImpl));
  for (const date of pageDates) {
    for (const language of LANGUAGES) {
      await attempt(`day page ${dayPath(language, date)}`, () => checkDayPage(url, language, date, fetchImpl));
    }
  }
  return problems;
}

async function newestInBuild(dist) {
  const index = JSON.parse(await fs.readFile(path.join(dist, 'content', 'index.json'), 'utf8'));
  return [...index].sort().at(-1) ?? '';
}

async function newestDayPageInBuild(dist) {
  try {
    return (await fs.readdir(path.join(dist, 'en', 'day'))).filter((name) => DATE_KEY.test(name)).sort().at(-1) ?? '';
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    throw error;
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const expectedLatest = options.dist ? await newestInBuild(options.dist) : '';
  const expectedLatestPage = options.dist ? await newestDayPageInBuild(options.dist) : '';
  for (let attempt = 1; attempt <= options.attempts; attempt++) {
    const problems = await checkSite({ url: options.url, today: options.today, expectedLatest, expectedLatestPage });
    if (problems.length === 0) {
      console.log(`${options.url}: app, privacy policy, sitemap, today's page (${options.today}) and the latest day are served.`);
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
