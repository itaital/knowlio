// Renders the daily share images (services/dailyCard.ts) in a headless browser.
//
//   node scripts/renderShareImages.mjs [--out=dist/share] [--date=YYYY-MM-DD]
//
// Writes <date>-en.png and <date>-he.png for yesterday to two days ahead, and today-en.png and
// today-he.png. --date renders just that day as "today". Run after `npm run build` (publish-site.yml),
// so the images are part of the deployed site and never committed.
//
// PLAYWRIGHT_CHANNEL: browser to use (default the installed Google Chrome; "chromium" for
// Playwright's own, `npx playwright install chromium`).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { listDayDates, readJson, dayFilePath } from './lib/contentStore.mjs';
import { DEFAULT_TIME_ZONE, LANGUAGES, hasShareContent, planImages, shareDate, siteLabel } from './lib/share.mjs';
import { resolveSiteUrl } from './site.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function bundleDrawingCode() {
  const { build } = await import('vite');
  const result = await build({
    configFile: false,
    root,
    publicDir: false,
    logLevel: 'error',
    build: {
      write: false,
      lib: { entry: path.join(root, 'services', 'dailyCard.ts'), formats: ['iife'], name: 'DailyCard' },
    },
  });
  return [result].flat()[0].output[0].code;
}

// jobs: [{ date, language, content }] (content = the day's content in that language) -> PNG buffers.
export async function renderCards(jobs, { siteUrl = resolveSiteUrl() } = {}) {
  const code = await bundleDrawingCode();
  const { chromium } = await import('playwright-core');
  const channel = process.env.PLAYWRIGHT_CHANNEL || 'chrome';
  const browser = await chromium.launch({ channel: channel === 'chromium' ? undefined : channel });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ content: code });
    const images = [];
    for (const job of jobs) {
      const dataUrl = await page.evaluate((options) => globalThis.DailyCard.createDailyCardDataUrl(options), {
        ...job,
        siteLabel: siteLabel(siteUrl),
      });
      images.push(Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));
    }
    return images;
  } finally {
    await browser.close();
  }
}

async function main() {
  const options = { out: path.join(root, 'dist', 'share'), date: '' };
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--out=')) options.out = path.resolve(arg.slice('--out='.length));
    else if (arg.startsWith('--date=')) options.date = arg.slice('--date='.length);
    else throw new Error(`Unknown option: ${arg}`);
  }
  const contentDir = path.join(root, 'public', 'content');
  const timeZone = process.env.SHARE_TIME_ZONE || DEFAULT_TIME_ZONE;
  const published = listDayDates(contentDir);
  const plan = options.date
    ? { dates: published.filter((date) => date === options.date), today: options.date }
    : planImages(published, shareDate(new Date(), timeZone));

  const jobs = [];
  for (const date of plan.dates) {
    const bundle = readJson(dayFilePath(contentDir, date));
    for (const language of LANGUAGES) {
      if (hasShareContent(bundle, language)) jobs.push({ date, language, content: bundle.languages[language] });
    }
  }
  if (!jobs.some((job) => job.date === plan.today)) throw new Error(`No content to render for ${plan.today ?? 'today'}`);

  const images = await renderCards(jobs);
  await fs.mkdir(options.out, { recursive: true });
  for (const [index, { date, language }] of jobs.entries()) {
    const names = [`${date}-${language}.png`, ...(date === plan.today ? [`today-${language}.png`] : [])];
    for (const name of names) await fs.writeFile(path.join(options.out, name), images[index]);
  }
  console.log(`Share images for ${plan.dates.join(', ')} (today: ${plan.today}) written to ${options.out}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}
