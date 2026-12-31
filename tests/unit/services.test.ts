import { describe, expect, test } from 'vitest';
import { type ContentItem, parseQuote, quoteItems, quoted, safeSourceUrl, splitBio } from '../../services/contentItems';
import { getContentForDate, listPublishedDates, saveForOffline } from '../../services/factsService';
import { favoritesStore, sortFavorites, toggleFavorite } from '../../services/favorites';
import { formatDayHeading, formatHebrewCalendarDate, hebrewNumeral } from '../../i18n/translate';
import { buildFormReportUrl, buildReportUrl, reportFields, truncateText } from '../../services/report';
import { viewFromPath, viewHref } from '../../services/routes';
import { CARD_HEIGHT, CARD_WIDTH, createShareCard, drawShareCard, logoBox } from '../../services/shareCard';
import { nextStreak, parseStreak } from '../../services/streak';
import { applyTextSize } from '../../services/textSize';
import { applyTheme } from '../../services/theme';
import { makeDay, mockContent } from './fixtures';

const FORM =
  'https://docs.google.com/forms/d/e/FORM_ID/viewform?usp=pp_url&entry.1=DATE&entry.2=LANGUAGE&entry.3=Type&entry.4=TEXT';

const item = (overrides: Partial<ContentItem> = {}): ContentItem => ({
  id: '2026-12-25:en:quote:0',
  type: 'quote',
  date: '2026-12-25',
  language: 'en',
  index: 0,
  text: 'Imagination is the discovering faculty.',
  author: 'Ada Lovelace',
  ...overrides,
});

describe('saving for offline', () => {
  const days = ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'].map((date) => makeDay(date));
  const requested = (fetch: ReturnType<typeof mockContent>) =>
    fetch.mock.calls.map(([input]) => String(input).split('/content/')[1]);

  test('saves the list of days and the next two published days', async () => {
    const fetch = mockContent(days);
    await saveForOffline('2026-12-24');

    expect(requested(fetch)).toEqual(['index.json', '2026-12-25.json', '2026-12-26.json']);
    expect(JSON.parse(localStorage.getItem('knowlio-content-index') ?? '[]')).toEqual(days.map((day) => day.date));
    expect(JSON.parse(localStorage.getItem('knowlio-content:2026-12-26') ?? 'null')).toEqual(days[3]);
  });

  test('asks only for published days, and saved days ahead stay hidden until their date', async () => {
    const fetch = mockContent(days);
    await saveForOffline('2026-12-25');
    // 2026-12-27 is not in the list of days.
    expect(requested(fetch)).toEqual(['index.json', '2026-12-26.json']);

    fetch.mockRejectedValue(new TypeError('Failed to fetch'));
    expect((await listPublishedDates('2026-12-25')).dates).toEqual(['2026-12-25', '2026-12-24', '2026-12-23']);
    // A day that is not saved is not replaced by the saved day after it.
    await expect(getContentForDate('2026-12-25')).rejects.toThrow('Failed to fetch');
    expect(await getContentForDate('2026-12-26')).toMatchObject({ date: '2026-12-26', isLatestAvailable: false });
  });

  test('saves nothing when the download fails or is cancelled', async () => {
    const fetch = mockContent(days);
    const cancelled = new AbortController();
    cancelled.abort();
    await saveForOffline('2026-12-24', cancelled.signal);
    fetch.mockRejectedValue(new TypeError('Failed to fetch'));
    await saveForOffline('2026-12-24');
    expect(localStorage.length).toBe(0);
  });
});

describe('streak', () => {
  const empty = parseStreak(null);

  test('grows on consecutive days, resets after a gap and keeps the best', () => {
    let streak = nextStreak(empty, '2026-12-30');
    streak = nextStreak(streak, '2026-12-31');
    streak = nextStreak(streak, '2027-01-01');
    expect(streak).toEqual({ count: 3, lastDate: '2027-01-01', best: 3 });
    expect(nextStreak(streak, '2027-01-01')).toBe(streak);
    expect(nextStreak(streak, '2027-01-03')).toEqual({ count: 1, lastDate: '2027-01-03', best: 3 });
  });

  test('ignores a clock that moved back and repairs bad stored values', () => {
    const streak = { count: 4, lastDate: '2026-12-25', best: 6 };
    expect(nextStreak(streak, '2026-12-24')).toBe(streak);
    expect(parseStreak({ count: -3, lastDate: '2026-12-25', best: 'x' })).toEqual({ count: 1, lastDate: '2026-12-25', best: 1 });
    expect(parseStreak({ count: 2, lastDate: 'yesterday' })).toEqual(empty);
  });
});

describe('report links', () => {
  test('fills the Google Form placeholders', () => {
    const url = new URL(buildFormReportUrl(FORM, reportFields(item({ language: 'he', type: 'fact', heading: 'כותרת', text: 'טקסט' })))!);
    expect(url.searchParams.get('entry.1')).toBe('2026-12-25');
    expect(url.searchParams.get('entry.2')).toBe('he');
    expect(url.searchParams.get('entry.3')).toBe('fact');
    expect(url.searchParams.get('entry.4')).toBe('כותרת: טקסט');
    expect(url.searchParams.get('usp')).toBe('pp_url');
  });

  test('falls back to a GitHub issue when the form link is missing or unusable', () => {
    const issue = () => ({ title: 'T', body: 'B' });
    for (const template of ['', 'not a url', 'http://docs.google.com/forms?entry.1=DATE', 'https://docs.google.com/forms?entry.1=x']) {
      expect(buildReportUrl(reportFields(item()), issue, template)).toBe('https://github.com/itaital/knowlio/issues/new?title=T&body=B');
    }
    expect(buildReportUrl(reportFields(item()), issue, FORM)).toContain('docs.google.com');
  });

  test('passes the day link to the issue text and keeps long texts short', () => {
    let pageUrl = '';
    buildReportUrl(reportFields(item({ language: 'he' })), (_fields, url) => {
      pageUrl = url;
      return { title: '', body: '' };
    }, '');
    expect(pageUrl).toBe('https://knowlio.test/?date=2026-12-25&lang=he');

    const long = truncateText('word '.repeat(400));
    expect(long.length).toBeLessThanOrEqual(700);
    expect(long.endsWith('…')).toBe(true);
    expect(reportFields(item()).text).toBe('“Imagination is the discovering faculty.” - Ada Lovelace');
    expect(reportFields(item({ language: 'he', text: 'ציטוט', author: 'מחבר' })).text).toBe('״ציטוט״ - מחבר');
  });
});

describe('content items', () => {
  test('splits quotes into text and author and attaches https sources only', () => {
    expect(parseQuote('Be yourself - everyone else is taken. – Oscar Wilde')).toEqual({
      text: 'Be yourself - everyone else is taken.',
      author: 'Oscar Wilde',
    });
    expect(parseQuote('No author here')).toEqual({ text: 'No author here', author: '' });
    const items = quoteItems(makeDay('2026-12-25', { sources: true }).languages.en, '2026-12-25', 'en');
    expect(items[0].id).toBe('2026-12-25:en:quote:0');
    expect(safeSourceUrl(items[0].source)).toBe('https://en.wikiquote.org/wiki/Ada_Lovelace');
    expect(safeSourceUrl(items[1].source)).toBeNull();
    // Days without quoteSources (older format) still work.
    expect(quoteItems(makeDay('2026-12-24').languages.en, '2026-12-24', 'en')[0].source).toBeUndefined();
  });

  test('quotes use typographic marks per language', () => {
    expect(quoted('Hi', 'en')).toBe('“Hi”');
    expect(quoted('שלום', 'he')).toBe('״שלום״');
  });

  test('a biography that starts with the name does not repeat it', () => {
    expect(splitBio('Leo Tolstoy', 'Leo Tolstoy lived from 1828.')).toEqual({ lead: 'Leo Tolstoy', rest: ' lived from 1828.' });
    expect(splitBio('Ada', 'Adam Smith was…')).toEqual({ lead: '', rest: 'Adam Smith was…' });
    expect(splitBio('Marie Curie', 'A pioneer in radioactivity.')).toEqual({ lead: '', rest: 'A pioneer in radioactivity.' });
  });

  test('favorites keep the date and language and sort newest day first', () => {
    toggleFavorite(item({ id: 'a', date: '2026-12-20' }), new Date('2026-12-25T10:00:00Z'));
    toggleFavorite(item({ id: 'b', date: '2026-12-24', language: 'he' }), new Date('2026-12-25T09:00:00Z'));
    const sorted = sortFavorites(favoritesStore.get());
    expect(sorted.map((favorite) => [favorite.id, favorite.date, favorite.language])).toEqual([
      ['b', '2026-12-24', 'he'],
      ['a', '2026-12-20', 'en'],
    ]);
    expect(sorted[1].savedAt).toBe('2026-12-25T10:00:00.000Z');
    expect(toggleFavorite(item({ id: 'a' }))).toBe(false);
    expect(favoritesStore.get().map((favorite) => favorite.id)).toEqual(['b']);
  });
});

describe('routes', () => {
  test('maps paths below the app root to views', () => {
    expect(viewFromPath('/', '/')).toBe('home');
    expect(viewFromPath('/saved', '/')).toBe('saved');
    expect(viewFromPath('/knowlio/history', '/knowlio/')).toBe('history');
    expect(viewFromPath('/privacy/', '/')).toBe('privacy');
    expect(viewFromPath('/about/index.html', '/')).toBe('about');
    expect(viewFromPath('/unknown', '/')).toBe('home');
    expect(viewHref('saved', '?date=2026-12-25', '/knowlio/')).toBe('/knowlio/saved?date=2026-12-25');
  });
});

describe('text size', () => {
  test('scales only the reading text', () => {
    const root = document.createElement('html');
    applyTextSize('xlarge', root);
    expect(root.style.getPropertyValue('--reading-scale')).toBe('1.3');
    expect(root.style.fontSize).toBe('');
    expect(root.dataset.textSize).toBe('xlarge');
    applyTextSize('normal', root);
    expect(root.style.getPropertyValue('--reading-scale')).toBe('');
  });
});

describe('theme', () => {
  test('the browser bar color follows the theme', () => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
    const root = document.createElement('html');
    try {
      applyTheme('dark', root);
      expect(meta.content).toBe('#0f172a');
      expect(root.classList.contains('dark')).toBe(true);
      applyTheme('light', root);
      expect(meta.content).toBe('#4f46e5');
    } finally {
      meta.remove();
    }
  });
});

describe('dates', () => {
  test('writes Hebrew-calendar dates with Hebrew numerals', () => {
    expect([1, 15, 16, 19, 30].map(hebrewNumeral)).toEqual(['א׳', 'ט״ו', 'ט״ז', 'י״ט', 'ל׳']);
    expect(hebrewNumeral(787)).toBe('תשפ״ז');
    expect(formatHebrewCalendarDate('2026-12-29')).toBe('י״ט בטבת תשפ״ז');
    expect(formatDayHeading('en', '2026-12-29')).toBe('Tuesday, December 29, 2026');
  });
});

describe('share card', () => {
  const labels = { appName: 'Knowlio', typeLabel: 'Quote', dateLabel: 'December 25, 2026', siteLabel: 'knowlio.test' };

  test('renders a PNG of the card size', async () => {
    const blob = await createShareCard({ item: item(), theme: 'light', dir: 'ltr', labels });
    expect(blob.type).toBe('image/png');
    const bitmap = await createImageBitmap(blob);
    expect([bitmap.width, bitmap.height]).toEqual([CARD_WIDTH, CARD_HEIGHT]);
  });

  test('uses the dark palette and handles long Hebrew text right to left', () => {
    const pixel = (theme: 'light' | 'dark') => {
      const canvas = document.createElement('canvas');
      canvas.width = CARD_WIDTH;
      canvas.height = CARD_HEIGHT;
      const ctx = canvas.getContext('2d')!;
      drawShareCard(ctx, {
        item: item({ language: 'he', type: 'person', heading: 'עדה לאבלייס', text: 'מתמטיקאית '.repeat(120), author: undefined }),
        theme,
        dir: 'rtl',
        labels: { ...labels, appName: 'Knowlio', typeLabel: 'אישיות', dateLabel: '25 בדצמבר 2026' },
      });
      return Array.from(ctx.getImageData(4, 4, 1, 1).data.slice(0, 3));
    };
    const [light, dark] = [pixel('light'), pixel('dark')];
    expect(light.reduce((a, b) => a + b)).toBeGreaterThan(600);
    expect(dark.reduce((a, b) => a + b)).toBeLessThan(200);
  });

  test('draws the app icon tile at the start of the header in both themes and directions', () => {
    for (const theme of ['light', 'dark'] as const) {
      for (const dir of ['ltr', 'rtl'] as const) {
        const canvas = document.createElement('canvas');
        canvas.width = CARD_WIDTH;
        canvas.height = CARD_HEIGHT;
        const ctx = canvas.getContext('2d')!;
        drawShareCard(ctx, { item: item(), theme, dir, labels });
        const logo = logoBox(dir);
        // Inside the tile but outside the lightbulb: the tile's indigo-600.
        const tile = Array.from(ctx.getImageData(logo.x + logo.size / 3, logo.y + 4, 1, 1).data.slice(0, 3));
        expect(tile, `${theme} ${dir}`).toEqual([79, 70, 229]);
      }
    }
  });
});
