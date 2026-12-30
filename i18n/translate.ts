import en from './locales/en';
import he from './locales/he';
import type { MessageKey } from './types';

// Pure language data and helpers, safe to import from the service worker (no DOM or storage).

// The single list of UI languages. To add one (e.g. Arabic or Russian), add a locale file
// next to en.ts, list it here, and generate content for the same language code.
export const LOCALES = [en, he] as const;

export type LanguageCode = (typeof LOCALES)[number]['code'];
export type AppLocale = (typeof LOCALES)[number];

export const DEFAULT_LANGUAGE: LanguageCode = 'en';

export function isLanguageCode(value: unknown): value is LanguageCode {
  return LOCALES.some((locale) => locale.code === value);
}

export function getLocale(code: LanguageCode): AppLocale {
  return LOCALES.find((locale) => locale.code === code) ?? LOCALES[0];
}

export function translate(
  code: LanguageCode,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  const template = getLocale(code).messages[key] ?? en.messages[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

export function formatDateKey(code: LanguageCode, dateKey: string): string {
  return new Date(`${dateKey}T00:00:00`).toLocaleDateString(getLocale(code).dateLocale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

// "Tuesday, December 29, 2026" for the top of a day.
export function formatDayHeading(code: LanguageCode, dateKey: string): string {
  return new Date(`${dateKey}T00:00:00`).toLocaleDateString(getLocale(code).dateLocale, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

const HEBREW_ONES = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
const HEBREW_TENS = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
const HEBREW_HUNDREDS = ['', 'ק', 'ר', 'ש', 'ת', 'תק', 'תר', 'תש', 'תת', 'תתק'];

// Hebrew numerals for 1-999: 19 = י״ט, 15 = ט״ו, 787 = תשפ״ז.
export function hebrewNumeral(value: number): string {
  const rest = value % 100;
  const tensAndOnes =
    rest === 15 ? 'טו' : rest === 16 ? 'טז' : HEBREW_TENS[Math.floor(rest / 10)] + HEBREW_ONES[rest % 10];
  const letters = HEBREW_HUNDREDS[Math.floor(value / 100) % 10] + tensAndOnes;
  return letters.length === 1 ? `${letters}׳` : `${letters.slice(0, -1)}״${letters.slice(-1)}`;
}

// The Hebrew-calendar date ("י״ט בטבת תשפ״ז"), or '' where the browser has no Hebrew calendar.
export function formatHebrewCalendarDate(dateKey: string): string {
  const format = new Intl.DateTimeFormat('he-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric' });
  if (format.resolvedOptions().calendar !== 'hebrew') return '';
  const parts = format.formatToParts(new Date(`${dateKey}T00:00:00`));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  const day = Number(part('day'));
  const year = Number(part('year'));
  if (!day || !year || !part('month')) return '';
  return `${hebrewNumeral(day)} ב${part('month')} ${hebrewNumeral(year % 1000)}`;
}
