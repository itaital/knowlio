import { type LanguageCode, DEFAULT_LANGUAGE, isLanguageCode } from './translate';

export {
  type AppLocale,
  type LanguageCode,
  DEFAULT_LANGUAGE,
  LOCALES,
  formatDateKey,
  formatDayHeading,
  formatHebrewCalendarDate,
  getLocale,
  isLanguageCode,
  translate,
} from './translate';

export const LANGUAGE_STORAGE_KEY = 'knowlio-lang';
// ?lang=he opens a page in that language without saving the choice (e.g. a shared privacy policy link).
export const LANGUAGE_URL_PARAM = 'lang';

// Legacy or alternative tags that browsers report for a supported language.
const LANGUAGE_ALIASES: Record<string, string> = { iw: 'he' };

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

export function readUrlLanguage(search = window.location.search): LanguageCode | null {
  const value = new URLSearchParams(search).get(LANGUAGE_URL_PARAM);
  return isLanguageCode(value) ? value : null;
}

// ?lang= wins, then a saved choice, otherwise the device language. Detection is not saved,
// so it keeps following the device until the user picks a language.
export function getInitialLanguage(): LanguageCode {
  return readUrlLanguage() ?? getPreferredLanguage();
}

// The user's own language, ignoring a ?lang= link: a saved choice, otherwise the device language.
// Push notifications use it, so opening a shared link does not change their language.
export function getPreferredLanguage(): LanguageCode {
  const device = navigator.languages?.length ? navigator.languages : [navigator.language];
  return readStoredLanguage() ?? detectLanguage(device);
}
