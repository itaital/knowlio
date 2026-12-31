// Captures app screenshots from the production build. Needs Google Chrome installed (or Microsoft
// Edge with CHROME_CHANNEL=msedge).
//
// The narrow manifest screenshots (English and Hebrew), in public/screenshots/:
//   npm run build && npm run assets:screenshots [-- --date=YYYY-MM-DD]
// The Google Play graphics, in docs/play/graphics/ (not deployed): five captioned 1080x1920 phone
// screenshots and a 1024x500 feature graphic per language, and the 512x512 store icon. The day is
// the newest published day up to today unless --date is given. Run again after UI changes.
//   npm run build && npm run assets:screenshots -- --store [--date=YYYY-MM-DD]
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'screenshots');
const dateArg = process.argv.find((arg) => arg.startsWith('--date='))?.slice('--date='.length);
const storeMode = process.argv.includes('--store');

// 360x640 CSS pixels at 3x = 1080x1920, the size declared in the manifest.
const VIEWPORT = { width: 360, height: 640 };
const SCALE = 3;

// --- Google Play graphics -------------------------------------------------------------------

const storeDir = path.join(root, 'docs', 'play', 'graphics');
// The app fills 360x530 CSS pixels under a 110px caption band (17% of the image; Play asks for
// text on at most 20%), 1080x1920 in total.
const STORE_APP_VIEWPORT = { width: 360, height: 530 };
const CAPTION_HEIGHT = 110;
// The streak shown on the last screenshot.
const STORE_STREAK = 7;

// DESIGN.md: the system font stack, indigo as the brand color, amber for facts, teal for people.
const FONT = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
const INDIGO = '#4f46e5';
const INDIGO_DEEP = '#4338ca';
const INDIGO_NIGHT = '#312e81';

// Material Icons (Apache License 2.0), as in components/iconPaths.ts.
const ICONS = {
  quote: 'M6 17h3l2-4V7H5v6h3zm8 0h3l2-4V7h-6v6h3z',
  lightbulb:
    'M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9v1zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7z',
  person: 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
};

// Captions describe what is on screen: no prices, rankings or calls to action (Play's rules).
// Hebrew addresses no gender (PRODUCT.md). docs/play/store-listing.md has the alt text for each.
// scrollIntoView respects the sticky header's scroll-padding-top.
const scrollToTop = (locator) => locator.first().evaluate((element) => element.scrollIntoView({ block: 'start' }));

const STORE_SHOTS = [
  {
    name: '01-today',
    title: { en: '3 minutes a day', he: '3 דקות ביום' },
    subtitle: { en: '3 quotes, 3 people, 5 facts', he: '3 ציטוטים, 3 דמויות, 5 עובדות' },
  },
  {
    name: '02-facts',
    title: { en: '5 facts worth knowing', he: '5 עובדות שכדאי להכיר' },
    subtitle: { en: 'A new mix of topics every day', he: 'נושאים אחרים בכל יום' },
    scroll: (page) => scrollToTop(page.locator('section', { has: page.getByTestId('fact') })),
  },
  {
    name: '03-people',
    title: { en: 'The people behind the quotes', he: 'מאחורי הציטוטים' },
    subtitle: { en: 'A short bio of each one', he: 'ביוגרפיה קצרה על כל דמות' },
    scroll: (page) => scrollToTop(page.locator('section', { has: page.getByTestId('person') })),
  },
  {
    name: '04-saved',
    title: { en: 'Keep what you love', he: 'שומרים את מה שאוהבים' },
    subtitle: { en: 'Save items and share them as images', he: 'ומשתפים כל פריט כתמונה' },
    saved: true,
  },
  {
    name: '05-streak',
    title: { en: 'A new page every day', he: 'עמוד חדש בכל יום' },
    subtitle: { en: 'Light or dark, with a daily streak', he: 'בהיר או כהה, עם רצף יומי' },
    theme: 'dark',
    // The last person and the end of the day; just the end when a long bio leaves no room.
    scroll: async (page) => {
      await scrollToTop(page.getByTestId('person').last());
      const streak = await page.getByTestId('streak').boundingBox();
      if (!streak || streak.y + streak.height > STORE_APP_VIEWPORT.height) {
        await page.getByTestId('day-closing').evaluate((element) => element.scrollIntoView({ block: 'end' }));
      }
    },
  },
];

const FEATURE_TEXT = {
  en: { title: '3 minutes a day', pills: ['3 quotes', '3 people', '5 facts'], subtitle: 'In English and Hebrew' },
  he: { title: '3 דקות ביום', pills: ['3 ציטוטים', '3 דמויות', '5 עובדות'], subtitle: 'בעברית ובאנגלית' },
};

const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const iconSvg = (name, fill, size, extra = '') =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" ${extra}><path fill="${fill}" d="${ICONS[name]}"/></svg>`;
const localDateKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

async function storeDate() {
  if (dateArg) return dateArg;
  const index = JSON.parse(await fs.readFile(path.join(root, 'dist', 'content', 'index.json'), 'utf8')).sort();
  const today = localDateKey(new Date());
  return index.filter((date) => date <= today).at(-1) ?? index[0];
}

async function writeStoreFile(name, data) {
  const file = path.join(storeDir, name);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, data);
  console.log(`wrote ${path.relative(root, file)} (${Math.round(data.length / 1024)} KB)`);
}

// Play wants screenshots and the feature graphic without an alpha channel.
const opaquePng = (buffer) => sharp(buffer).removeAlpha().png({ compressionLevel: 9 }).toBuffer();

// The app as a returning reader sees it: a streak, the one-time save hint already shown, reminders
// already allowed (no permission banner), and nothing loaded from other sites.
async function openStoreApp(browser, baseUrl, date, lang, theme) {
  const context = await browser.newContext({
    viewport: STORE_APP_VIEWPORT,
    deviceScaleFactor: SCALE,
    isMobile: true,
    hasTouch: true,
    locale: lang === 'he' ? 'he-IL' : 'en-US',
    reducedMotion: 'reduce',
    permissions: ['notifications'],
    serviceWorkers: 'block',
  });
  await context.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort());
  await context.addInitScript(
    ({ lang, theme, streak, today }) => {
      localStorage.setItem('knowlio-lang', JSON.stringify(lang));
      localStorage.setItem('knowlio-theme', JSON.stringify(theme));
      localStorage.setItem('knowlio-save-hint-shown', 'true');
      localStorage.setItem('knowlio-streak', JSON.stringify({ count: streak, lastDate: today, best: streak }));
    },
    { lang, theme, streak: STORE_STREAK, today: localDateKey(new Date()) },
  );
  // Phones usually have an English and a Hebrew voice, so the Listen button shows; the browser used
  // here may have neither. A silent stand-in engine with both voices (nothing is ever spoken).
  await context.addInitScript(() => {
    const voices = ['en-US', 'he-IL'].map((lang) => ({ name: `Voice ${lang}`, lang, localService: true, default: false, voiceURI: lang }));
    const engine = {
      getVoices: () => voices,
      addEventListener: () => {},
      removeEventListener: () => {},
      speaking: false,
      pending: false,
      paused: false,
      speak: () => {},
      cancel: () => {},
    };
    class Utterance {
      constructor(text) {
        this.text = text;
      }
    }
    Object.defineProperty(globalThis, 'speechSynthesis', { configurable: true, value: engine });
    Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', { configurable: true, value: Utterance });
  });
  const page = await context.newPage();
  await page.goto(`${baseUrl}?date=${date}`, { waitUntil: 'networkidle' });
  await page.getByTestId('day-heading').waitFor();
  return { context, page };
}

function captionedHtml(lang, shot, appPng) {
  return `<!DOCTYPE html><html lang="${lang}" dir="${lang === 'he' ? 'rtl' : 'ltr'}"><body style="margin:0;width:360px;height:640px;overflow:hidden;font-family:${FONT}">
<div style="box-sizing:border-box;height:${CAPTION_HEIGHT}px;padding:0 16px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;color:#fff;background:linear-gradient(135deg,${INDIGO},${INDIGO_DEEP})">
<div data-fit style="width:100%;white-space:nowrap;font-size:26px;font-weight:700;line-height:1.2">${escapeHtml(shot.title[lang])}</div>
<div data-fit style="width:100%;white-space:nowrap;margin-top:6px;font-size:16px;line-height:1.3;color:#e0e7ff">${escapeHtml(shot.subtitle[lang])}</div>
</div>
<img alt="" src="data:image/png;base64,${appPng.toString('base64')}" style="display:block;width:${STORE_APP_VIEWPORT.width}px;height:${STORE_APP_VIEWPORT.height}px">
</body></html>`;
}

async function captureStoreScreenshot(browser, baseUrl, date, lang, shot) {
  const { context, page } = await openStoreApp(browser, baseUrl, date, lang, shot.theme ?? 'light');
  try {
    if (shot.saved) {
      // Save a quote, a fact and a person with the real buttons, then open Saved.
      for (const testId of ['quote', 'fact', 'person']) {
        await page.getByTestId(testId).first().locator('button[data-save-id]').click();
      }
      await page.locator('header nav a').nth(2).click();
      await page.getByTestId('saved-item').nth(2).waitFor();
    }
    if (shot.scroll) await shot.scroll(page);
    await page.waitForTimeout(400);
    const appPng = await page.screenshot();
    const frame = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: SCALE });
    await frame.setContent(captionedHtml(lang, shot, appPng), { waitUntil: 'load' });
    // Each caption line stays on one line: a longer caption gets a smaller font.
    await frame.$$eval('[data-fit]', (lines) => {
      for (const line of lines) {
        let size = parseFloat(line.ownerDocument.defaultView.getComputedStyle(line).fontSize);
        while (line.scrollWidth > line.clientWidth && size > 12) line.style.fontSize = `${--size}px`;
      }
    });
    await writeStoreFile(path.join('screenshots', lang, `${shot.name}.png`), await opaquePng(await frame.screenshot()));
    await frame.close();
  } finally {
    await context.close();
  }
}

// 1024x500. The text stays in the middle, where Play never crops it; the faint marks sit at the edges.
function featureGraphicHtml(lang) {
  const text = FEATURE_TEXT[lang];
  const pillColors = [
    { icon: 'quote', color: INDIGO, background: '#eef2ff' },
    { icon: 'person', color: '#0f766e', background: '#ccfbf1' },
    { icon: 'lightbulb', color: '#b45309', background: '#fef3c7' },
  ];
  const pills = text.pills
    .map(
      (label, i) =>
        `<span style="display:inline-flex;align-items:center;gap:10px;height:56px;padding:0 24px;border-radius:9999px;background:${pillColors[i].background};color:${pillColors[i].color};font-size:26px;font-weight:600">${iconSvg(pillColors[i].icon, pillColors[i].color, 28)}${escapeHtml(label)}</span>`,
    )
    .join('');
  const mark = (name, position) => iconSvg(name, 'rgba(255,255,255,0.08)', 300, `style="position:absolute;${position}"`);
  return `<!DOCTYPE html><html lang="${lang}" dir="${lang === 'he' ? 'rtl' : 'ltr'}"><body style="margin:0;width:1024px;height:500px;overflow:hidden;font-family:${FONT}">
<div style="position:relative;width:1024px;height:500px;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:#fff;background:linear-gradient(135deg,${INDIGO} 0%,${INDIGO_DEEP} 55%,${INDIGO_NIGHT} 100%)">
${mark('quote', 'top:-70px;inset-inline-start:-60px')}
${mark('lightbulb', 'bottom:-90px;inset-inline-end:-70px')}
<div style="font-size:24px;font-weight:600;letter-spacing:0.04em;color:#c7d2fe">Knowlio</div>
<div style="margin-top:6px;font-size:68px;font-weight:700;line-height:1.15">${escapeHtml(text.title)}</div>
<div style="margin-top:28px;display:flex;gap:16px">${pills}</div>
<div style="margin-top:26px;font-size:24px;color:#e0e7ff">${escapeHtml(text.subtitle)}</div>
</div>
</body></html>`;
}

async function captureFeatureGraphic(browser, lang) {
  // Rendered at 2x and scaled down for smoother text.
  const page = await browser.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 2 });
  await page.setContent(featureGraphicHtml(lang), { waitUntil: 'load' });
  const png = await sharp(await page.screenshot()).resize(1024, 500).toBuffer();
  await page.close();
  await writeStoreFile(`feature-graphic-${lang}.png`, await opaquePng(png));
}

// Play's 512x512 icon is a full square (Play rounds the corners itself) and a 32-bit PNG, so the
// rounded corners of public/icon.svg are filled with the brand color.
async function renderStoreIcon() {
  const svg = await fs.readFile(path.join(root, 'public', 'icon.svg'), 'utf8');
  const square = svg.replace(/<rect([^>]*?)\srx="[^"]*"/, '<rect$1').replace('<svg ', '<svg width="512" height="512" ');
  const png = await sharp(Buffer.from(square)).resize(512, 512).ensureAlpha().png({ compressionLevel: 9 }).toBuffer();
  await writeStoreFile('icon-512.png', png);
}

async function captureStoreAssets(browser, baseUrl) {
  const date = await storeDate();
  console.log(`Google Play graphics for ${date}`);
  for (const lang of ['en', 'he']) {
    for (const shot of STORE_SHOTS) await captureStoreScreenshot(browser, baseUrl, date, lang, shot);
    await captureFeatureGraphic(browser, lang);
  }
  await renderStoreIcon();
}

// --- Manifest screenshots -------------------------------------------------------------------

async function captureManifestScreenshots(browser, baseUrl) {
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
}

// --- Main -----------------------------------------------------------------------------------

const server = await preview({ root, preview: { port: 0, strictPort: false }, logLevel: 'warn' });
const baseUrl = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });

try {
  if (storeMode) await captureStoreAssets(browser, baseUrl);
  else await captureManifestScreenshots(browser, baseUrl);
} finally {
  await browser.close();
  await server.close();
}
