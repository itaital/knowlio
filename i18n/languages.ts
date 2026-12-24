import en from './locales/en';
import he from './locales/he';
import type { MessageKey } from './types';

// The single list of UI languages. To add one (e.g. Arabic or Russian), add a locale file
// next to en.ts, list it here, and generate content for the same language code.
export const LOCALES = [en, he] as const;

export type LanguageCode = (typeof LOCALES)[number]['code'];
export type AppLocale = (typeof LOCALES)[number];

export const DEFAULT_LANGUAGE: LanguageCode = 'en';
export const LANGUAGE_STORAGE_KEY = 'knowlio-lang';

// Legacy or alternative tags that browsers report for a supported language.
const LANGUAGE_ALIASES: Record<string, string> = { iw: 'he' };

export function isLanguageCode(value: unknown): value is LanguageCode {
  return LOCALES.some((locale) => locale.code === value);
}

export function getLocale(code: LanguageCode): AppLocale {
  return LOCALES.find((locale) => locale.code === code) ?? LOCALES[0];
}

// First device language the app supports, otherwise English.
export function detectLanguage(deviceLanguages: readonly string[]): LanguageCode {
  for (const tag of deviceLanguages) {
    const base = tag.toLowerCase().split('-')[0];
    const code = LANGUAGE_ALIASES[base] ?? base;
    if (isLanguageCode(code)) return code;
  }
  return DEFAULT_LANGUAGE;
}

export function readStoredLanguage(): LanguageCode | null {
  try {
    const raw = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    const value: unknown = raw ? JSON.parse(raw) : null;
    // Older versions also offered es/fr/de/tr; those are ignored.
    return isLanguageCode(value) ? value : null;
  } catch {
    return null;
  }
}

export function storeLanguage(code: LanguageCode): void {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, JSON.stringify(code));
  } catch (e) {
    console.error('Failed to save language', e);
  }
}

// A saved choice wins; otherwise follow the device language. Detection is not saved,
// so it keeps following the device until the user picks a language.
export function getInitialLanguage(): LanguageCode {
  const device = navigator.languages?.length ? navigator.languages : [navigator.language];
  return readStoredLanguage() ?? detectLanguage(device);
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
