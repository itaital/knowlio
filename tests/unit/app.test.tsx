import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { QUOTE_URL, makeDay, mockContent, renderApp } from './fixtures';

const DAYS = [makeDay('2026-12-23'), makeDay('2026-12-24'), makeDay('2026-12-25', { sources: true }), makeDay('2026-12-26')];

const firstQuote = () => screen.findAllByTestId('quote').then((quotes) => quotes[0]);

describe('Today', () => {
  test("shows today's quotes, knowledge and people", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 24, 9, 0));
    mockContent(DAYS);
    renderApp('/');

    expect(await screen.findByText('"Imagination is the discovering faculty (2026-12-24)."')).toBeTruthy();
    expect(screen.getByText('Fact title 2026-12-24')).toBeTruthy();
    expect(screen.getByText('Person 2026-12-24:')).toBeTruthy();
    expect(screen.queryByTestId('latest-available-note')).toBeNull();
    expect(document.title).toBe('Knowlio - Daily Knowledge');
  });

  test('falls back to the latest published day when today is missing', async () => {
    mockContent(DAYS.slice(0, 3), ['2026-12-23', '2026-12-24', '2026-12-25']);
    renderApp('/?date=2026-12-27');

    const note = await screen.findByTestId('latest-available-note');
    expect(note.textContent).toContain('December 25, 2026');
    expect(screen.getByText('Fact title 2026-12-25')).toBeTruthy();
  });

  test('shows an error with a retry button when nothing is published', async () => {
    mockContent([], []);
    renderApp('/?date=2026-12-25');
    expect(await screen.findByRole('button', { name: 'Refresh' })).toBeTruthy();
  });

  test('links each quote with a known https source to Wikiquote', async () => {
    mockContent(DAYS);
    renderApp('/?date=2026-12-25');

    const [first, second] = await screen.findAllByTestId('quote');
    const link = within(first).getByRole('link', { name: /Source/ });
    expect(link.getAttribute('href')).toBe(QUOTE_URL);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    // The second source is not an https link and is not shown.
    expect(within(second).queryByRole('link', { name: /Source/ })).toBeNull();
  });
});

describe('History', () => {
  test('lists published days up to today, newest first, and opens the chosen day', async () => {
    mockContent(DAYS);
    renderApp('/history?date=2026-12-25');

    const select = await screen.findByLabelText('Select a date');
    await waitFor(() => expect(within(select).getAllByRole('option')).toHaveLength(3));
    expect(within(select).getAllByRole('option').map((option) => (option as HTMLOptionElement).value)).toEqual([
      '2026-12-25',
      '2026-12-24',
      '2026-12-23',
    ]);
    expect(await screen.findByText('Fact title 2026-12-25')).toBeTruthy();

    await userEvent.selectOptions(select, '2026-12-23');
    expect(await screen.findByText('Fact title 2026-12-23')).toBeTruthy();
    expect(window.location.pathname).toBe('/history');
  });
});

describe('Language', () => {
  test('switching to Hebrew translates the app, shows Hebrew content and turns the page RTL', async () => {
    mockContent(DAYS);
    renderApp('/?date=2026-12-25');
    await screen.findByText('Fact title 2026-12-25');
    expect(document.documentElement.dir).toBe('ltr');

    await userEvent.selectOptions(screen.getByLabelText('Select language'), 'he');

    expect(await screen.findByText('עובדה 2026-12-25')).toBeTruthy();
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('he');
    expect(screen.getByRole('link', { name: 'היום' }).getAttribute('aria-current')).toBe('page');
    expect(localStorage.getItem('knowlio-lang')).toBe('"he"');
  });

  test('?lang= opens a page in that language without saving it', async () => {
    mockContent(DAYS);
    renderApp('/?date=2026-12-25&lang=he');
    expect(await screen.findByText('עובדה 2026-12-25')).toBeTruthy();
    expect(document.documentElement.dir).toBe('rtl');
    expect(localStorage.getItem('knowlio-lang')).toBeNull();
  });
});

describe('Favorites', () => {
  test('saving items shows them in Saved, per language, until they are removed', async () => {
    mockContent(DAYS);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25');

    const quote = await firstQuote();
    const heart = within(quote).getByRole('button', { name: 'Save' });
    expect(heart.getAttribute('aria-pressed')).toBe('false');
    await user.click(heart);
    expect(heart.getAttribute('aria-pressed')).toBe('true');

    await user.selectOptions(screen.getByLabelText('Select language'), 'he');
    await screen.findByText('עובדה 2026-12-25');
    // Two quotes, then the fact.
    await user.click(screen.getAllByRole('button', { name: 'שמירה' })[2]);

    await user.click(screen.getByRole('link', { name: 'שמורים' }));
    expect(window.location.pathname).toBe('/saved');
    let items = await screen.findAllByTestId('saved-item');
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain('עובדה 2026-12-25');
    expect(screen.getByText(/יש לך עוד 1 פריטים שמורים/)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /English/ }));
    items = await screen.findAllByTestId('saved-item');
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain('Imagination is the discovering faculty (2026-12-25).');
    expect(items[0].textContent).toContain('Ada Lovelace');

    await user.click(within(items[0]).getByRole('button', { name: 'Save' }));
    expect(screen.queryAllByTestId('saved-item')).toHaveLength(0);
    expect(screen.getByText(/Nothing saved yet/)).toBeTruthy();

    const stored = JSON.parse(localStorage.getItem('knowlio-favorites') ?? '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ date: '2026-12-25', language: 'he', type: 'fact' });
  });
});

describe('Streak', () => {
  test('counts consecutive days the app was opened', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    mockContent(DAYS);

    vi.setSystemTime(new Date(2026, 11, 23, 20, 0));
    const first = renderApp('/?date=2026-12-25');
    expect((await screen.findByTestId('streak')).textContent).toContain('Daily streak: 1 day');
    first.unmount();

    vi.setSystemTime(new Date(2026, 11, 24, 7, 0));
    const second = renderApp('/?date=2026-12-25');
    expect((await screen.findByTestId('streak')).textContent).toContain('Daily streak: 2 days in a row');
    second.unmount();

    // A missed day starts again from 1.
    vi.setSystemTime(new Date(2026, 11, 26, 7, 0));
    renderApp('/?date=2026-12-25');
    expect((await screen.findByTestId('streak')).textContent).toContain('Daily streak: 1 day');
    expect(JSON.parse(localStorage.getItem('knowlio-streak') ?? '{}')).toEqual({ count: 1, lastDate: '2026-12-26', best: 2 });
  });
});

describe('Settings', () => {
  test('text size applies to the whole app and is remembered', async () => {
    mockContent(DAYS);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25');

    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const dialog = await screen.findByRole('dialog');
    const large = within(dialog).getByRole('button', { name: 'Large' });
    await user.click(large);

    expect(large.getAttribute('aria-pressed')).toBe('true');
    expect(document.documentElement.style.fontSize).toBe('115%');
    expect(localStorage.getItem('knowlio-text-size')).toBe('"large"');

    await user.click(within(dialog).getByRole('button', { name: 'Extra large' }));
    expect(document.documentElement.style.fontSize).toBe('130%');
  });

  test('without Firebase configuration there is no push banner and settings explain why', async () => {
    mockContent(DAYS);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25');
    await screen.findByText('Fact title 2026-12-25');

    expect(screen.queryByRole('button', { name: 'Enable' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByTestId('push-toggle')).toBeNull();
    expect(within(dialog).getByTestId('push-note')).toBeTruthy();
  });
});

describe('About and privacy', () => {
  test('the footer opens the privacy policy in the current language', async () => {
    mockContent(DAYS);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25&lang=he');
    await screen.findByText('עובדה 2026-12-25');

    await user.click(screen.getByRole('link', { name: 'מדיניות פרטיות' }));
    expect(window.location.pathname).toBe('/privacy/');
    expect(await screen.findByRole('heading', { level: 2, name: 'מדיניות פרטיות' })).toBeTruthy();
    expect(document.title).toBe('מדיניות פרטיות - Knowlio');
  });

  test('the footer credits Wikiquote and its license', async () => {
    mockContent(DAYS);
    renderApp('/?date=2026-12-25&lang=he');
    await screen.findByText('עובדה 2026-12-25');

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'ויקיציטוט' }).getAttribute('href')).toBe('https://en.wikiquote.org');
    expect(within(footer).getByRole('link', { name: 'CC BY-SA 4.0' }).getAttribute('href')).toBe(
      'https://creativecommons.org/licenses/by-sa/4.0/',
    );
  });
});

describe('Report a mistake', () => {
  test('each item links to a pre-filled GitHub issue in its language', async () => {
    mockContent(DAYS);
    renderApp('/?date=2026-12-25');

    const quote = await firstQuote();
    const link = within(quote).getByRole('link', { name: /Report a mistake/ });
    const url = new URL(link.getAttribute('href')!);
    expect(`${url.origin}${url.pathname}`).toBe('https://github.com/itaital/knowlio/issues/new');
    expect(url.searchParams.get('title')).toBe('Mistake report: Quote, 2026-12-25 (English)');
    const body = url.searchParams.get('body')!;
    expect(body).toContain('"Imagination is the discovering faculty (2026-12-25)." - Ada Lovelace');
    expect(body).toContain('https://knowlio.test/?date=2026-12-25&lang=en');
    expect(link.getAttribute('target')).toBe('_blank');
  });
});

describe('Share as image', () => {
  test('shares a PNG card of one item with the Web Share API', async () => {
    mockContent(DAYS);
    const share = vi.fn<(data: ShareData) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    try {
      renderApp('/?date=2026-12-25');
      const quote = await firstQuote();
      await userEvent.click(within(quote).getByRole('button', { name: 'Share as image' }));

      await waitFor(() => expect(share).toHaveBeenCalledOnce());
      const data = share.mock.calls[0][0];
      const file = data.files![0];
      expect(file.name).toBe('knowlio-2026-12-25-quote-1.png');
      expect(file.type).toBe('image/png');
      expect(file.size).toBeGreaterThan(10_000);
      expect(data.text).toBe('"Imagination is the discovering faculty (2026-12-25)." - Ada Lovelace\n\nhttps://knowlio.test/');
    } finally {
      delete (navigator as { share?: unknown }).share;
      delete (navigator as { canShare?: unknown }).canShare;
    }
  });

  test('downloads the card when files cannot be shared', async () => {
    mockContent(DAYS);
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
    try {
      renderApp('/?date=2026-12-25');
      const fact = (await screen.findByText('Fact title 2026-12-25')).closest('section')!;
      await userEvent.click(within(fact).getByRole('button', { name: 'Share as image' }));

      expect(await screen.findByText('Image downloaded. The text and link were copied.')).toBeTruthy();
      expect(downloads).toEqual(['knowlio-2026-12-25-fact-1.png']);
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Fact title 2026-12-25\n\nhttps://knowlio.test/');
    } finally {
      delete (navigator as { canShare?: unknown }).canShare;
    }
  });

  test('the share-all-quotes button still shares every quote as text', async () => {
    mockContent(DAYS);
    const share = vi.fn<(data: ShareData) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    try {
      renderApp('/?date=2026-12-25');
      await firstQuote();
      await userEvent.click(screen.getByRole('button', { name: 'Share quotes' }));
      await waitFor(() => expect(share).toHaveBeenCalledOnce());
      expect(share.mock.calls[0][0].text).toBe(
        '"Imagination is the discovering faculty (2026-12-25)."\n– Ada Lovelace\n\n"Second quote of 2026-12-25."\n– Marie Curie',
      );
    } finally {
      delete (navigator as { share?: unknown }).share;
    }
  });
});
