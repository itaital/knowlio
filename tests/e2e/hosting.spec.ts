import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const dist = path.resolve('dist');
const publishedDates = async (): Promise<string[]> => JSON.parse(await readFile(path.join(dist, 'content', 'index.json'), 'utf8'));
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
};

// Reproduce Firebase's extensionless rewrite and the Pages project's 404 fallback.
async function serveBuild(base: '/' | '/knowlio/', index?: string[]) {
  let revision = 1;
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (!pathname.startsWith(base)) {
      res.writeHead(404).end();
      return;
    }
    const relative = pathname.slice(base.length);
    const file = relative === '' || relative.endsWith('/') ? `${relative}index.html` : relative;
    if (file === 'content/index.json' && index) {
      res.writeHead(200, { 'Content-Type': types['.json'] }).end(JSON.stringify(index));
      return;
    }
    try {
      const body = await readFile(path.join(dist, file));
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
      if (file === 'service-worker.js') res.write(`/* test release ${revision} */\n`);
      res.end(body);
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') {
        res.writeHead(500).end(String(error));
      } else if (!path.extname(pathname)) {
        res.writeHead(base === '/' ? 200 : 404, { 'Content-Type': types['.html'] });
        res.end(await readFile(path.join(dist, 'index.html')));
      } else {
        res.writeHead(404).end();
      }
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
  return {
    url: `http://127.0.0.1:${address.port}${base}`,
    nextRelease: () => { revision += 1; },
    close: () => server.close(),
  };
}

test('falls back offline to a previously read day even when several newer days are not cached', async ({ page, context }) => {
  // Keep the regression independent of the size of the public content archive.
  const [cached] = await publishedDates();
  const site = await serveBuild('/', [cached, '2199-01-01', '2199-01-02', '2199-01-03']);
  try {
    await context.route(/^https:\/\//, (route) => route.abort());
    await page.goto(`${site.url}?date=${cached}`);
    const quote = page.getByTestId('quote').first();
    await expect(quote).toBeVisible();
    const quoteText = await quote.innerText();
    // History is what normally caches the index as well as the visited day.
    await page.getByRole('link', { name: 'History' }).click();
    await expect(page.getByLabel('Select a date')).toHaveValue(cached);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await context.setOffline(true);
    await page.goto(`${site.url}?date=2199-01-04`);
    await expect(page.getByTestId('latest-available-note')).toBeVisible();
    await expect(quote).toContainText(quoteText.split('\n')[0]);
  } finally {
    site.close();
  }
});

for (const base of ['/', '/knowlio/'] as const) {
  test(`install and update on a mobile viewport at ${base}`, async ({ page, context }) => {
    const site = await serveBuild(base);
    try {
      const date = (await publishedDates()).at(-1)!;
      const query = `?lang=he&date=${date}`;
      await page.setViewportSize({ width: 320, height: 640 });
      // Never contact analytics or other external services when using a synthetic build.
      await context.route(/^https:\/\//, (route) => route.abort());
      const entry = await page.goto(`${site.url}history${query}`);
      expect(entry?.status()).toBe(base === '/' ? 200 : 404);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(page.getByTestId('quote').first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

      const manifestUrl = await page.locator('link[rel=manifest]').evaluate((link: HTMLLinkElement) => link.href);
      expect(manifestUrl).toBe(`${site.url}manifest.json`);
      const manifest = await (await page.request.get(manifestUrl)).json();
      expect(new URL(manifest.start_url, manifestUrl).href).toBe(site.url);
      expect(new URL(manifest.scope, manifestUrl).href).toBe(site.url);
      expect(manifest.display).toBe('standalone');
      const icon = manifest.icons.find((entry: { sizes: string }) => entry.sizes === '512x512');
      expect((await page.request.get(new URL(icon.src, manifestUrl).href)).ok()).toBe(true);

      const scope = await page.evaluate(() => navigator.serviceWorker.ready.then((worker) => worker.scope));
      expect(scope).toBe(site.url);
      await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
      await expect(page.getByTestId('update-prompt')).toHaveCount(0);
      site.nextRelease();
      await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
      const update = page.getByTestId('update-prompt');
      await expect(update).toBeVisible();
      const navigated = page.waitForEvent('framenavigated', { predicate: (frame) => frame === page.mainFrame() });
      await update.getByRole('button', { name: 'עדכון', exact: true }).click();
      await navigated;
      await expect(page).toHaveURL(`${site.url}history${query}`);
      await expect(page.getByTestId('quote').first()).toBeVisible();
      await expect(update).toHaveCount(0);

      await context.setOffline(true);
      await page.goto(`${site.url}privacy/${query}`);
      await expect(page.locator('html')).toHaveAttribute('lang', 'he');
      await expect(page.getByRole('heading', { name: 'מדיניות פרטיות', level: 2 })).toBeVisible();
    } finally {
      site.close();
    }
  });

  test(`a static day page finds its styles, neighbours and the app at ${base}`, async ({ page, context }) => {
    const site = await serveBuild(base);
    try {
      const dates = (await readdir(path.join(dist, 'en', 'day'))).sort();
      expect(dates.length).toBeGreaterThan(1);
      const date = dates.at(-1)!;
      const earlier = dates.at(-2)!;
      const failures: string[] = [];
      page.on('response', (response) => {
        if (response.url().startsWith(site.url) && response.status() >= 400) failures.push(`${response.status()} ${response.url()}`);
      });
      await context.route(/^https:\/\//, (route) => route.abort());

      const entry = await page.goto(`${site.url}en/day/${date}/`);
      expect(entry?.status()).toBe(200);
      await expect(page.locator('main#day-page')).toHaveAttribute('data-date', date);
      const stylesheet = await page.locator('link[rel=stylesheet]').first().evaluate((link: HTMLLinkElement) => link.href);
      expect(stylesheet.startsWith(`${site.url}assets/`)).toBe(true);
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(248, 250, 252)');
      const href = (selector: string) => page.locator(selector).first().evaluate((link: HTMLAnchorElement) => link.href);
      expect(await href('a[rel=prev]')).toBe(`${site.url}en/day/${earlier}/`);
      expect(await href('footer a[href*="about/"]')).toBe(`${site.url}about/?lang=en`);
      const about = await page.request.get(`${site.url}about/?lang=en`);
      expect(about.status()).toBe(200);
      expect(await about.text()).toContain('creativecommons.org/licenses/by-sa/4.0');

      const open = page.getByRole('link', { name: 'Open this day in the app' }).first();
      expect(await open.evaluate((link: HTMLAnchorElement) => link.href)).toBe(`${site.url}?date=${date}&lang=en`);
      await open.click();
      await expect(page).toHaveURL(`${site.url}?date=${date}&lang=en`);
      await expect(page.getByTestId('quote').first()).toBeVisible();
      expect(failures).toEqual([]);
    } finally {
      site.close();
    }
  });
}

test('optional configuration changes the UI without requiring an account or loading Firebase', async ({ page, context, request }) => {
  const mode = process.env.CHECK_OPTIONAL_CONFIG;
  test.skip(!mode, 'Requires a build with the known validation configuration');
  const configured = mode === 'configured';
  const mail = 'mailto:knowlio-test@example.invalid';
  const issues = 'https://github.com/itaital/knowlio/issues';
  const beacon = 'https://static.cloudflareinsights.com/beacon.min.js';
  const otherExternalRequests: string[] = [];
  await context.route(/^https:\/\//, (route) => {
    const url = route.request().url();
    if (url === beacon) return route.fulfill({ contentType: 'text/javascript', body: '' });
    otherExternalRequests.push(url);
    return route.abort();
  });
  const firebaseAssets: string[] = [];
  page.on('request', (req) => {
    if (/\/assets\/firebase-[^/]+\.js$/.test(req.url())) firebaseAssets.push(req.url());
  });
  const site = await serveBuild('/');
  try {
    const date = (await publishedDates()).at(-1)!;
    await page.goto(`${site.url}?date=${date}`);
    await expect(page.getByTestId('quote').first()).toBeVisible();
    await expect(page.getByTestId('notification-banner')).toHaveCount(configured ? 1 : 0);
    await expect(page.locator(`script[src="${beacon}"]`)).toHaveCount(configured ? 1 : 0);

    for (const kind of ['about', 'privacy']) {
      const html = await (await request.get(`${site.url}${kind}/`)).text();
      expect(html).toContain(`href="${configured ? mail : issues}"`);
      await page.goto(`${site.url}${kind}/?lang=he`);
      const article = page.getByTestId(`legal-${kind}`);
      await expect(article.locator('[lang=he][dir=rtl]')).toBeVisible();
      await expect(article.locator(`a[href="${configured ? mail : issues}"]`).first()).toBeVisible();
    }
    expect(otherExternalRequests).toEqual([]);
    expect(firebaseAssets).toEqual([]);
    expect(await context.cookies()).toEqual([]);
  } finally {
    site.close();
  }
});
