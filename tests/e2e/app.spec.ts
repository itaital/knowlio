import fs from 'node:fs';
import path from 'node:path';
import { type Page, expect, test } from '@playwright/test';

// The tests use the days in the build and set the browser clock, so they do not depend on the
// real date: "today" is the newest published day.
const contentDir = path.resolve('dist', 'content');
const dates: string[] = JSON.parse(fs.readFileSync(path.join(contentDir, 'index.json'), 'utf8')).sort();
const latest = dates.at(-1)!;
const day = (date: string) => JSON.parse(fs.readFileSync(path.join(contentDir, `${date}.json`), 'utf8'));
const factTitle = (date: string, language: 'en' | 'he') => day(date).languages[language].interestingKnowledge[0].title as string;

function nextDay(date: string): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

async function openOn(page: Page, date: string, url = '/') {
  await page.clock.setFixedTime(new Date(`${date}T09:00:00Z`));
  return page.goto(url);
}

// Fails the test on any request the site answers with an error (e.g. a wrong asset path).
function collectFailedRequests(page: Page): string[] {
  const failed: string[] = [];
  page.on('response', (response) => {
    if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
  });
  return failed;
}

test('English: today, history and the daily streak', async ({ page }) => {
  const failed = collectFailedRequests(page);
  await openOn(page, latest);

  await expect(page.getByText(factTitle(latest, 'en'))).toBeVisible();
  await expect(page.getByTestId('quote').first()).toBeVisible();
  await expect(page.getByTestId('latest-available-note')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('streak')).toContainText('1');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

  await page.getByRole('link', { name: 'History' }).click();
  await expect(page).toHaveURL(/\/history$/);
  const options = page.getByLabel('Select a date').locator('option');
  await expect(options).toHaveCount(dates.length);
  await expect(options.first()).toHaveAttribute('value', latest);
  expect(failed).toEqual([]);
});

test('Hebrew: translated UI, Hebrew content and right-to-left layout', async ({ page }) => {
  await openOn(page, latest);
  await page.getByLabel('Select language').selectOption('he');

  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'he');
  await expect(page.getByRole('link', { name: 'היום' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText(factTitle(latest, 'he'))).toBeVisible();

  // The choice is remembered.
  await page.reload();
  await expect(page.getByText(factTitle(latest, 'he'))).toBeVisible();
});

test('a day that is not published yet shows the latest available day', async ({ page }) => {
  await openOn(page, nextDay(latest));
  await expect(page.getByTestId('latest-available-note')).toBeVisible();
  await expect(page.getByText(factTitle(latest, 'en'))).toBeVisible();
});

test('works offline after the first visit', async ({ page, context }) => {
  await openOn(page, latest);
  await expect(page.getByText(factTitle(latest, 'en'))).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  // The new service worker controls the page from the next load on.
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await expect(page.getByText(factTitle(latest, 'en'))).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(factTitle(latest, 'en'))).toBeVisible();
  await page.goto('/saved');
  await expect(page.getByRole('heading', { name: 'Saved' })).toBeVisible();
  await context.setOffline(false);
});

test('favorites: save, find in Saved after a reload, remove', async ({ page }) => {
  await openOn(page, latest);
  const heart = page.getByTestId('quote').first().getByRole('button', { name: 'Save' });
  await heart.click();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('link', { name: 'Saved' }).click();
  await expect(page).toHaveURL(/\/saved$/);
  await page.reload();
  const saved = page.getByTestId('saved-item');
  await expect(saved).toHaveCount(1);

  await saved.getByRole('button', { name: 'Save' }).click();
  await expect(saved).toHaveCount(0);
  await expect(page.getByText(/Nothing saved yet/)).toBeVisible();
});

test('share one item as an image with the Web Share API', async ({ page }) => {
  await page.addInitScript(() => {
    const shared: unknown[] = [];
    (window as unknown as { shared: unknown[] }).shared = shared;
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        const file = data.files?.[0];
        shared.push({ name: file?.name, type: file?.type, size: file?.size, text: data.text });
      },
    });
  });
  await openOn(page, latest);
  await page.getByTestId('quote').first().getByRole('button', { name: 'More actions' }).click();
  await page.getByTestId('quote').first().getByRole('menuitem', { name: 'Share as image' }).click();

  await expect.poll(() => page.evaluate(() => (window as unknown as { shared: unknown[] }).shared.length)).toBe(1);
  const [shared] = await page.evaluate(() => (window as unknown as { shared: { name: string; type: string; size: number; text: string }[] }).shared);
  expect(shared.name).toBe(`knowlio-${latest}-quote-1.png`);
  expect(shared.type).toBe('image/png');
  expect(shared.size).toBeGreaterThan(20_000);
  expect(shared.text).toMatch(/\n\nhttps?:\/\/\S+\/$/);
});

test('share falls back to downloading the image', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
  });
  await openOn(page, latest);
  const download = page.waitForEvent('download');
  await page.getByTestId('quote').first().getByRole('button', { name: 'More actions' }).click();
  await page.getByTestId('quote').first().getByRole('menuitem', { name: 'Share as image' }).click();
  expect((await download).suggestedFilename()).toBe(`knowlio-${latest}-quote-1.png`);
  await expect(page.getByText('Image downloaded.', { exact: false })).toBeVisible();
});

test('the service worker shows the daily notification in the subscriber\'s language', async ({ page, context }) => {
  await context.grantPermissions(['notifications']);
  await openOn(page, latest);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

  const cdp = await context.newCDPSession(page);
  const registrationIds = new Set<string>();
  cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
    for (const registration of registrations) if (!registration.isDeleted) registrationIds.add(registration.registrationId);
  });
  await cdp.send('ServiceWorker.enable');
  await expect.poll(() => registrationIds.size).toBeGreaterThan(0);

  // The FCM data message sent by scripts/sendDailyPush.mjs.
  const payload = { data: { type: 'daily', lang: 'he', date: latest, topic: 'כרישים קדמו לעצים' }, from: '1234', priority: 'normal' };
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin: new URL(page.url()).origin,
    registrationId: [...registrationIds][0],
    data: JSON.stringify(payload),
  });

  const notifications = () =>
    page.evaluate(async () =>
      (await (await navigator.serviceWorker.ready).getNotifications()).map(({ title, body, lang, dir, tag, icon }) => ({
        title,
        body,
        lang,
        dir,
        tag,
        icon,
      })),
    );
  await expect.poll(async () => (await notifications()).length).toBe(1);
  const [notification] = await notifications();
  expect(notification).toMatchObject({ lang: 'he', dir: 'rtl', tag: 'knowlio-daily' });
  expect(notification.body).toContain('כרישים קדמו לעצים');
  expect(notification.icon).toMatch(/\/icons\/icon-192\.png$/);
});

test('privacy policy and about pages work as direct links', async ({ page }) => {
  const failed = collectFailedRequests(page);
  const response = await openOn(page, latest, '/privacy/');
  const html = await response!.text();
  // Readable without JavaScript, in both languages.
  expect(html).toContain('<h1');
  expect(html).toContain('Privacy policy');
  expect(html).toContain('מדיניות פרטיות');
  expect(html).toContain('<base href="../" />');
  // The page's own address is /privacy/; the policy text does not show the site's address.
  const canonical = /<link rel="canonical" href="([^"]+)\/privacy\/" \/>/.exec(html)?.[1];
  expect(canonical).toMatch(/^https:\/\//);
  expect(html).toContain(`<meta property="og:url" content="${canonical}/privacy/" />`);
  const host = canonical!.replace(/^https:\/\//, '');
  expect(html.slice(html.indexOf('<div id="root">'))).not.toContain(host);

  await expect(page.getByRole('heading', { level: 2, name: 'Privacy policy' })).toBeVisible();
  await expect(page).toHaveTitle('Privacy policy - Knowlio');
  // A first visit below the app root is not an update.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.waitForTimeout(500);
  await expect(page.getByTestId('update-prompt')).toHaveCount(0);

  await page.goto('/about/?lang=he');
  await expect(page.getByRole('heading', { level: 2, name: 'אודות Knowlio' })).toBeVisible();
  await page.getByRole('link', { name: 'היום' }).click();
  await expect(page).toHaveURL(/\/\?lang=he$|\/$/);
  await expect(page.getByText(factTitle(latest, 'he'))).toBeVisible();
  expect(failed).toEqual([]);
});
