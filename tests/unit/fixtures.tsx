import { render } from '@testing-library/react';
import React from 'react';
import { vi } from 'vitest';
import App from '../../App';
import { ToastProvider } from '../../components/Toast';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { DailyQuoteBundle } from '../../types';

export const QUOTE_URL = 'https://en.wikiquote.org/wiki/Ada_Lovelace';

export function makeDay(date: string, { sources = false } = {}): DailyQuoteBundle {
  return {
    date,
    ...(sources ? { contentVersion: 2 } : {}),
    languages: {
      en: {
        quoteOfTheDay: [`Imagination is the discovering faculty (${date}). - Ada Lovelace`, `Second quote of ${date}. - Marie Curie`],
        interestingKnowledge: [{ title: `Fact title ${date}`, text: `Fact text for ${date}.`, category: 'science' }],
        whoWereThey: [{ name: `Person ${date}`, bio: `Biography for ${date}.` }],
        ...(sources
          ? {
              quoteSources: [
                { author: 'Ada Lovelace', source: 'Notes (1843)', url: QUOTE_URL },
                { author: 'Marie Curie', url: 'javascript:alert(1)' },
              ],
            }
          : {}),
      },
      he: {
        quoteOfTheDay: [`הדמיון הוא כושר הגילוי (${date}). - עדה לאבלייס`, `ציטוט שני של ${date}. - מארי קירי`],
        interestingKnowledge: [{ title: `עובדה ${date}`, text: `טקסט העובדה ${date}.` }],
        whoWereThey: [{ name: `אישיות ${date}`, bio: `ביוגרפיה ${date}.` }],
      },
    },
  };
}

// Serves content/index.json and content/<date>.json from memory; any other day is a 404.
export function mockContent(days: DailyQuoteBundle[], index = days.map((day) => day.date)) {
  const byFile = new Map<string, unknown>(days.map((day) => [`${day.date}.json`, day]));
  byFile.set('index.json', index);
  return vi.spyOn(window, 'fetch').mockImplementation(async (input) => {
    const url = new URL(String(input instanceof Request ? input.url : input), window.location.href);
    const file = url.pathname.split('/content/')[1];
    if (file && byFile.has(file)) {
      return new Response(JSON.stringify(byFile.get(file)), { headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('Not found', { status: 404 });
  });
}

// Opens the app at `path` (e.g. "/?date=2026-12-25" or "/saved").
export function renderApp(path = '/') {
  window.history.replaceState(null, '', path);
  return render(
    <I18nProvider>
      <ToastProvider>
        <App />
      </ToastProvider>
    </I18nProvider>,
  );
}
