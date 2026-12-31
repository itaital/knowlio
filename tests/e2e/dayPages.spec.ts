import fs from 'node:fs';
import path from 'node:path';
import { type Page, expect, test } from '@playwright/test';

// Tests the pages `vite build` wrote to dist/, served by `vite preview`.
const dist = path.resolve('dist');
const read = (...parts: string[]) => fs.readFileSync(path.join(dist, ...parts), 'utf8');
const contentDates: string[] = JSON.parse(read('content', 'index.json')).sort();
const day = (date: string) => JSON.parse(read('content', `${date}.json`));
const pageDates = (lang: 'en' | 'he') => (fs.existsSync(path.join(dist, lang, 'day')) ? fs.readdirSync(path.join(dist, lang, 'day')).sort() : []);
const enDates = pageDates('en');
const heDates = pageDates('he');
const newest = enDates.at(-1)!;
const oldest = enDates[0];
// A published day that has Wikiquote sources (days before contentVersion 2 do not).
const withSources = enDates.filter((date) => day(date).languages.en.quoteSources?.length).at(-1)!;

// The build publishes the days up to today's date in Israel.
const israelDate = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(at);

const quoteText = (quote: string) => quote.split(/\s[-–—]\s/).slice(0, -1).join(' - ');

function collectFailedRequests(page: Page): string[] {
  const failed: string[] = [];
  page.on('response', (response) => {
    if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
  });
  return failed;
}

test('has a page in each language for every day up to today in Israel and none for later days', () => {
  const now = Date.now();
  const latestContent = contentDates.at(-1)!;
  // The build may have started a few minutes before midnight in Israel.
  const expected = new Set(
    [process.env.SITE_BUILD_DATE ?? israelDate(new Date(now)), israelDate(new Date(now - 15 * 60_000))].map((date) =>
      date < latestContent ? date : latestContent,
    ),
  );
  expect(enDates.length).toBeGreaterThan(0);
  expect(heDates).toEqual(enDates);
  expect([...expected]).toContain(newest);
  expect(enDates).toEqual(contentDates.filter((date) => date <= newest));
  for (const date of contentDates.filter((value) => value > newest)) {
    expect(fs.existsSync(path.join(dist, 'en', 'day', date))).toBe(false);
    expect(fs.existsSync(path.join(dist, 'he', 'day', date))).toBe(false);
  }
});

test('lists the home page, About, Privacy and every day page in the sitemap, and robots.txt points to it', () => {
  const xml = read('sitemap.xml');
  const entries = [...xml.matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?<\/url>/g)].map(([, loc, lastmod]) => ({ loc, lastmod }));
  const origin = new URL(entries[0].loc).origin;
  const days = [...enDates].reverse();
  expect(entries.map((entry) => entry.loc)).toEqual([
    `${origin}/`,
    `${origin}/about/`,
    `${origin}/privacy/`,
    ...days.flatMap((date) => [`${origin}/en/day/${date}/`, `${origin}/he/day/${date}/`]),
  ]);
  for (const { loc, lastmod } of entries) {
    expect(lastmod, loc).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const date = /\/day\/(\d{4}-\d{2}-\d{2})\/$/.exec(loc)?.[1];
    if (date) expect(lastmod).toBe(date);
  }
  expect(entries[0].lastmod).toBe(newest);

  const robots = read('robots.txt');
  expect(robots).toMatch(/^User-agent: \*$/m);
  expect(robots).toMatch(/^Allow: \/$/m);
  expect(robots).not.toMatch(/^\s*Disallow:\s*\S/im);
  expect(robots).toContain(`Sitemap: ${origin}/sitemap.xml`);
});

test('uses one canonical host in every page, and every sitemap address is a canonical address', () => {
  const sitemap = read('sitemap.xml');
  const origin = new URL(/<loc>([^<]+)<\/loc>/.exec(sitemap)![1]).origin;
  const files = [
    'index.html',
    'about/index.html',
    'privacy/index.html',
    ...(['en', 'he'] as const).flatMap((lang) => pageDates(lang).map((date) => `${lang}/day/${date}/index.html`)),
  ];
  for (const file of files) {
    const html = read(file);
    const canonical = /<link rel="canonical" href="([^"]+)" \/>/.exec(html)?.[1];
    expect(canonical, file).toBeTruthy();
    expect(canonical!.startsWith(`${origin}/`), file).toBe(true);
    expect(html, file).not.toContain('github.io');
    for (const [, href] of html.matchAll(/<link rel="alternate" hreflang="[^"]+" href="([^"]+)"/g)) {
      expect(href.startsWith(`${origin}/`), file).toBe(true);
    }
    if (file.includes('/day/')) expect(sitemap, file).toContain(`<loc>${canonical}</loc>`);
  }
});

test('the static About and Privacy pages carry the Wikiquote credit in both languages', async ({ request }) => {
  for (const kind of ['about', 'privacy']) {
    const html = await (await request.get(`/${kind}/`)).text();
    expect(html).toContain('Quotes:');
    expect(html).toContain('ציטוטים:');
    expect(html.match(/href="https:\/\/en\.wikiquote\.org"/g)).toHaveLength(2);
    expect(html.match(/href="https:\/\/creativecommons\.org\/licenses\/by-sa\/4\.0\/"/g)).toHaveLength(2);
    expect(html.match(/>CC BY-SA 4\.0</g)).toHaveLength(2);
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  for (const lang of ['en', 'he'] as const) {
    test(`the ${lang} day page shows the day's content, styled`, async ({ page }) => {
      const failed = collectFailedRequests(page);
      const response = await page.goto(`/${lang}/day/${withSources}/`);
      expect(response?.status()).toBe(200);
      const content = day(withSources).languages[lang];

      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const quotes = page.locator('section[data-section="quotes"] blockquote');
      await expect(quotes).toHaveCount(content.quoteOfTheDay.length);
      await expect(quotes.first()).toContainText(quoteText(content.quoteOfTheDay[0]));
      await expect(page.locator('section[data-section="facts"] h3')).toHaveCount(content.interestingKnowledge.length);
      await expect(page.locator('section[data-section="facts"] h3').first()).toHaveText(content.interestingKnowledge[0].title);
      await expect(page.locator('section[data-section="people"] strong').first()).toContainText(content.whoWereThey[0].name);

      // Every quote links to its Wikiquote page, and the footer credits Wikiquote and the licence.
      const sources = page.locator('section[data-section="quotes"] a[href^="https://en.wikiquote.org/wiki/"]');
      await expect(sources).toHaveCount(content.quoteOfTheDay.length);
      await expect(sources.first()).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(page.locator('footer a[href="https://en.wikiquote.org"]')).toHaveCount(1);
      await expect(page.locator('footer a[href="https://creativecommons.org/licenses/by-sa/4.0/"]')).toHaveText('CC BY-SA 4.0');

      // The stylesheet applies: the cards are rounded and the page has the app's background.
      await expect(page.locator('section[data-section="quotes"]')).toHaveCSS('border-top-left-radius', '24px');
      await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(248, 250, 252)');
      expect(failed).toEqual([]);
    });
  }
});

test('the Hebrew day page is right to left and keeps the English citation left to right', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(`/he/day/${withSources}/`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'he');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('main')).toHaveCSS('direction', 'rtl');
  const figure = page.locator('section[data-section="quotes"] figure').first();
  await expect(figure).toHaveCSS('border-right-width', '4px');
  await expect(figure).toHaveCSS('border-left-width', '0px');
  await expect(figure.locator('blockquote')).toHaveCSS('font-style', 'normal');
  await expect(figure.locator('cite')).toHaveCSS('direction', 'ltr');
  await expect(page.locator('a[rel="prev"] svg').first()).toHaveCSS('transform', 'matrix(-1, 0, 0, 1, 0, 0)');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await page.goto(`/en/day/${withSources}/`);
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.locator('section[data-section="quotes"] figure').first()).toHaveCSS('border-left-width', '4px');
  await expect(page.locator('section[data-section="quotes"] figure blockquote').first()).toHaveCSS('font-style', 'italic');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

for (const lang of ['en', 'he'] as const) {
  test(`the ${lang} day page opens that day in the app`, async ({ page }) => {
    const failed = collectFailedRequests(page);
    await page.goto(`/${lang}/day/${oldest}/`);
    const heading = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
    const first = day(oldest).languages[lang].quoteOfTheDay[0];
    await page.locator('main a[href^="./?date="]').first().click();

    await expect(page).toHaveURL(`/?date=${oldest}&lang=${lang}`);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.getByTestId('day-heading')).toHaveText(heading);
    await expect(page.getByTestId('quote').first()).toContainText(quoteText(first));
    expect(failed).toEqual([]);
  });
}

test('a returning visitor whose service worker controls the site still gets the static day page', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  await page.goto(`/en/day/${newest}/`);
  await expect(page.locator('main#day-page')).toHaveAttribute('data-date', newest);
  await expect(page.locator('#root')).toHaveCount(0);
  await page.goto(`/he/day/${oldest}/`);
  await expect(page.locator('main#day-page')).toHaveAttribute('data-lang', 'he');
});

test('the saved dark theme applies to a day page before it is painted', async ({ context, page }) => {
  await context.addInitScript(() => {
    try {
      localStorage.setItem('knowlio-theme', JSON.stringify('dark'));
      localStorage.setItem('knowlio-text-size', JSON.stringify('large'));
    } catch {
      // Not every frame may use storage.
    }
  });
  await page.goto(`/en/day/${newest}/`);
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(15, 23, 42)');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0f172a');
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--reading-scale'))).toBe('1.15');
});

test('every link between our own pages leads to a page that exists', async ({ page, request }) => {
  const pages = [`/en/day/${newest}/`, `/he/day/${oldest}/`, `/en/day/${enDates[Math.floor(enDates.length / 2)]}/`];
  for (const url of pages) {
    await page.goto(url);
    const origin = new URL(page.url()).origin;
    const hrefs = await page.locator('a[href]').evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
    // Every heading target exists too.
    const labelled = await page
      .locator('[aria-labelledby]')
      .evaluateAll((elements) => elements.map((el) => document.getElementById(el.getAttribute('aria-labelledby') ?? '') !== null));
    expect(labelled.length).toBeGreaterThan(0);
    expect(labelled.every(Boolean)).toBe(true);
    for (const href of new Set(hrefs.filter((value) => value.startsWith(origin)))) {
      const link = new URL(href);
      const body = await (await request.get(link.href)).text();
      const dayMatch = /\/(en|he)\/day\/(\d{4}-\d{2}-\d{2})\/$/.exec(link.pathname);
      if (dayMatch) expect(body, href).toContain(`id="day-page" data-date="${dayMatch[2]}" data-lang="${dayMatch[1]}"`);
      else if (/^\/(about|privacy)\/$/.test(link.pathname)) expect(body, href).toContain('<article');
      else expect(link.pathname, href).toBe('/');
    }
  }
});
