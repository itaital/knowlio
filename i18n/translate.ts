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
