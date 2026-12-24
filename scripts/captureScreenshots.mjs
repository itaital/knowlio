// Captures the narrow manifest screenshots (English and Hebrew) from the production build.
// Needs Google Chrome installed. Run: npm run build && npm run assets:screenshots [-- --date=YYYY-MM-DD]
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'screenshots');
const dateArg = process.argv.find((arg) => arg.startsWith('--date='))?.slice('--date='.length);

// 360x640 CSS pixels at 3x = 1080x1920, the size declared in the manifest.
const VIEWPORT = { width: 360, height: 640 };
const SCALE = 3;

const server = await preview({ root, preview: { port: 0, strictPort: false }, logLevel: 'warn' });
const baseUrl = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });

try {
  await fs.mkdir(outDir, { recursive: true });
  for (const lang of ['en', 'he']) {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: SCALE,
      isMobile: true,
      hasTouch: true,
      locale: lang === 'he' ? 'he-IL' : 'en-US',
      // A user who already enabled reminders: no permission banner in the screenshot.
      permissions: ['notifications'],
      serviceWorkers: 'block',
    });
    await context.addInitScript((code) => localStorage.setItem('knowlio-lang', JSON.stringify(code)), lang);
    const page = await context.newPage();
    await page.goto(dateArg ? `${baseUrl}?date=${dateArg}` : baseUrl, { waitUntil: 'networkidle' });
    await page.waitForSelector('h2');
    await page.waitForTimeout(400);
    const file = path.join(outDir, `narrow-${lang}.png`);
    await page.screenshot({ path: file });
    console.log(`wrote ${path.relative(root, file)}`);
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
