// Dates and captions of the daily share image and the Telegram post. No I/O, so it is tested
// offline (scripts/tests/share.test.mjs).
import { localDateKey, localParts } from './push.mjs';

export const DEFAULT_TIME_ZONE = 'Asia/Jerusalem';
export const LANGUAGES = ['en', 'he'];
// Telegram's limit for a photo caption.
export const CAPTION_LIMIT = 1024;
// Posts go out from 08:00; a run GitHub delays past 22:00 gives up rather than post at night.
export const POST_FROM_HOUR = 8;
export const POST_UNTIL_HOUR = 22;
// Days rendered around today at publish time, so the images survive a late or missed deploy.
const DAYS_BEFORE = 1;
const DAYS_AFTER = 2;

const CAPTION_TEXT = {
  en: { locale: 'en-US', more: 'Quotes, facts and people, every day:' },
  he: { locale: 'he-IL', more: 'ציטוטים, עובדות ואנשים מההיסטוריה, כל יום:' },
};

export function shareDate(now, timeZone = DEFAULT_TIME_ZONE) {
  return localDateKey(now, timeZone);
}

export function isPostingHour(now, timeZone = DEFAULT_TIME_ZONE) {
  const { hour } = localParts(now, timeZone);
  return hour >= POST_FROM_HOUR && hour < POST_UNTIL_HOUR;
}

function addDays(dateKey, days) {
  return new Date(Date.parse(`${dateKey}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

// Which days to render, and which of them "today-<lang>.png" shows.
export function planImages(publishedDates, today) {
  const sorted = [...publishedDates].sort();
  const shown = sorted.filter((date) => date <= today).at(-1) ?? null;
  const from = addDays(today, -DAYS_BEFORE);
  const to = addDays(today, DAYS_AFTER);
  const dates = sorted.filter((date) => date === shown || (date >= from && date <= to));
  return { dates, today: shown };
}

export function shareLanguages(value) {
  const choice = (value || 'both').trim().toLowerCase();
  if (choice === 'both') return LANGUAGES;
  if (LANGUAGES.includes(choice)) return [choice];
  throw new Error(`TELEGRAM_LANGUAGE must be "en", "he" or "both", not "${value}"`);
}

export function hasShareContent(bundle, language) {
  const content = bundle?.languages?.[language];
  return Boolean(content?.quoteOfTheDay?.[0] && content?.interestingKnowledge?.[0]?.title);
}

// The address as shown on the image.
export function siteLabel(siteUrl) {
  return siteUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '');
}

function captionPart(bundle, language, siteUrl, maxTitle) {
  const { locale, more } = CAPTION_TEXT[language];
  const date = new Date(`${bundle.date}T00:00:00Z`).toLocaleDateString(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
  let title = bundle.languages[language].interestingKnowledge[0].title.replace(/\s+/g, ' ').trim();
  if (title.length > maxTitle) title = `${title.slice(0, maxTitle - 1).trimEnd()}…`;
  return `Knowlio · ${date}\n💡 ${title}\n${more}\n${siteUrl}/?lang=${language}`;
}

export function buildCaption(bundle, languages, siteUrl) {
  const join = (maxTitle) => languages.map((language) => captionPart(bundle, language, siteUrl, maxTitle)).join('\n\n');
  let maxTitle = 300;
  let caption = join(maxTitle);
  while (caption.length > CAPTION_LIMIT && maxTitle > 20) caption = join((maxTitle -= 20));
  return caption;
}
