import fs from 'node:fs';
import path from 'node:path';
import { type Page, expect, test } from '@playwright/test';

// The unit tests cover the reading with a fake speech engine. These tests look at the production build,
// where only the real CSS shows that the button sits above the cards and mirrors in Hebrew, and where a
// device without a voice for the language must show no button. Nothing is spoken: the engine is a stand-in.
const contentDir = path.resolve('dist', 'content');
const dates: string[] = JSON.parse(fs.readFileSync(path.join(contentDir, 'index.json'), 'utf8')).sort();
const latest = dates.at(-1)!;

async function openOnDeviceWithVoices(page: Page, languages: string[]) {
  await page.addInitScript((voiceLanguages) => {
    class Utterance {
      text: string;
      lang = '';
      voice: unknown = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    let speaking = false;
    const voices = voiceLanguages.map((lang) => ({ name: `Voice ${lang}`, lang, localService: true, default: false, voiceURI: lang }));
    const engine = {
      getVoices: () => voices,
      addEventListener: () => {},
      removeEventListener: () => {},
      get speaking() {
        return speaking;
      },
      pending: false,
      paused: false,
      speak: () => {
        speaking = true;
      },
      cancel: () => {
        speaking = false;
      },
    };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: engine });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: Utterance });
  }, languages);
  await page.clock.setFixedTime(new Date(`${latest}T09:00:00Z`));
  await page.goto('/');
}

test('Listen: sits above the cards, toggles, and mirrors in Hebrew', async ({ page }) => {
  await openOnDeviceWithVoices(page, ['en-US', 'he-IL']);
  const firstCard = page.locator('section').filter({ has: page.getByTestId('quote') });

  const listen = page.getByRole('button', { name: 'Listen to this day' });
  await expect(listen).toBeVisible();
  const button = (await listen.boundingBox())!;
  const card = (await firstCard.boundingBox())!;
  expect(button.y + button.height).toBeLessThanOrEqual(card.y);
  expect(Math.abs(button.x - card.x)).toBeLessThan(1);
  expect(button.height).toBeGreaterThanOrEqual(44);

  await listen.click();
  await expect(listen).toHaveAttribute('aria-pressed', 'true');
  await listen.click();
  await expect(listen).toHaveAttribute('aria-pressed', 'false');

  await page.getByLabel('Select language').selectOption('he');
  const listenHebrew = page.getByRole('button', { name: 'האזנה ליום הזה' });
  await expect(listenHebrew).toBeVisible();
  const mirrored = (await listenHebrew.boundingBox())!;
  const hebrewCard = (await firstCard.boundingBox())!;
  expect(Math.abs(mirrored.x + mirrored.width - (hebrewCard.x + hebrewCard.width))).toBeLessThan(1);
});

test('Listen: there is no button when the device has no voice for the language', async ({ page }) => {
  await openOnDeviceWithVoices(page, ['en-US']);
  await expect(page.getByRole('button', { name: 'Listen to this day' })).toBeVisible();

  await page.getByLabel('Select language').selectOption('he');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('quote').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'האזנה ליום הזה' })).toHaveCount(0);
});
