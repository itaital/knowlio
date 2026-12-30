import React, { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState } from 'react';
import {
  type AppLocale,
  type LanguageCode,
  LANGUAGE_URL_PARAM,
  LOCALES,
  formatDateKey,
  getInitialLanguage,
  getLocale,
  storeLanguage,
  translate,
} from './languages';
import type { MessageKey } from './types';

interface I18nContextValue {
  language: LanguageCode;
  locale: AppLocale;
  languages: typeof LOCALES;
  setLanguage: (code: LanguageCode) => void;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
  formatDate: (dateKey: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<LanguageCode>(getInitialLanguage);

  const setLanguage = useCallback((code: LanguageCode) => {
    storeLanguage(code);
    setLanguageState(code);
    // A ?lang= link only sets the starting language; the user's own choice wins from now on.
    const url = new URL(window.location.href);
    if (url.searchParams.has(LANGUAGE_URL_PARAM)) {
      url.searchParams.delete(LANGUAGE_URL_PARAM);
      window.history.replaceState(window.history.state, '', url);
    }
  }, []);

  const locale = getLocale(language);

  // Before the first paint, so a Hebrew page never flashes left-to-right.
  useLayoutEffect(() => {
    document.documentElement.lang = locale.code;
    document.documentElement.dir = locale.dir;
  }, [locale]);

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      locale,
      languages: LOCALES,
      setLanguage,
      t: (key, params) => translate(language, key, params),
      formatDate: (dateKey) => formatDateKey(language, dateKey),
    }),
    [language, locale, setLanguage],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n must be used inside <I18nProvider>');
  return context;
}
