import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { translate } from '../../i18n/translate';
import { QUOTE_URL, makeDay, mockContent, renderApp } from './fixtures';

const DAYS = [makeDay('2026-12-23'), makeDay('2026-12-24'), makeDay('2026-12-25', { sources: true }), makeDay('2026-12-26')];

const firstQuote = () => screen.findAllByTestId('quote').then((quotes) => quotes[0]);

describe('Today', () => {
  test("shows today's quotes, knowledge and people", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 24, 9, 0));
    mockContent(DAYS);
    renderApp('/');

    expect(await screen.findByText('“Imagination is the discovering faculty (2026-12-24).”')).toBeTruthy();
    expect(screen.getByTestId('day-heading').textContent).toBe('Thursday, December 24, 2026');
    expect(screen.getByText('Fact title 2026-12-24')).toBeTruthy();
    expect(screen.getByText('Person 2026-12-24:')).toBeTruthy();
    expect(screen.getByTestId('day-closing').textContent).toContain("That's all for today. See you tomorrow!");
    expect(screen.queryByTestId('latest-available-note')).toBeNull();
    expect(document.title).toBe('Knowlio - Daily Knowledge');
  });

  test('falls back to the latest published day when today is missing', async () => {
    mockContent(DAYS.slice(0, 3), ['2026-12-23', '2026-12-24', '2026-12-25']);
    renderApp('/?date=2026-12-27');

    const note = await screen.findByTestId('latest-available-note');
    expect(note.textContent).toContain('December 25, 2026');
    expect(screen.getByText('Fact title 2026-12-25')).toBeTruthy();
    // An earlier day is not "today": its sign-off is neutral.
    const closing = screen.getByTestId('day-closing').textContent;
    expect(closing).toContain("That's all for this day.");
    expect(closing).not.toContain('today');
  });

  test('shows an error with a retry button when nothing is published', async () => {
    mockContent([], []);
    renderApp('/?date=2026-12-25');
    expect(await screen.findByRole('button', { name: 'Refresh' })).toBeTruthy();
  });

  test('offline without a saved copy points to History and Saved', async () => {
    const content = mockContent(DAYS);
    content.mockRejectedValue(new TypeError('Failed to fetch'));
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    try {
      renderApp('/?date=2026-12-25');
      const notice = await screen.findByTestId('offline-notice');
      expect(notice.textContent).toContain("You're offline");
      expect(within(notice).getByRole('link', { name: 'History' }).getAttribute('href')).toMatch(/^\/history/);
      expect(within(notice).getByRole('link', { name: 'Saved' }).getAttribute('href')).toMatch(/^\/saved/);
      expect(screen.queryByRole('alert')).toBeNull();
    } finally {
      delete (navigator as { onLine?: unknown }).onLine;
    }
  });

  test('Hebrew shows the date with the Hebrew-calendar date', async () => {
    mockContent(DAYS);
    renderApp('/?date=2026-12-25&lang=he');
    expect((await screen.findByTestId('day-heading')).textContent).toBe('יום שישי, 25 בדצמבר 2026');
    expect(screen.getByText('ט״ו בטבת תשפ״ז')).toBeTruthy();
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

    expect(screen.getByRole('heading', { level: 2, name: 'History' })).toBeTruthy();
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

  test('previous and next day buttons step through the days', async () => {
    mockContent(DAYS);
    const user = userEvent.setup();
    renderApp('/history?date=2026-12-25');

    expect(await screen.findByText('Fact title 2026-12-25')).toBeTruthy();
    const next = screen.getByRole('button', { name: 'Next day' });
    expect(next).toHaveProperty('disabled', true);

    await user.click(screen.getByRole('button', { name: 'Previous day' }));
    expect(await screen.findByText('Fact title 2026-12-24')).toBeTruthy();
    expect(screen.getByLabelText('Select a date')).toHaveProperty('value', '2026-12-24');

    await user.click(screen.getByRole('button', { name: 'Previous day' }));
    expect(await screen.findByText('Fact title 2026-12-23')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Previous day' })).toHaveProperty('disabled', true);

    await user.click(next);
    expect(await screen.findByText('Fact title 2026-12-24')).toBeTruthy();
  });

  test('reports a day that fails to load and loads it again on retry', async () => {
    const content = mockContent(DAYS);
    const serve = content.getMockImplementation()!;
    let offline = true;
    content.mockImplementation(async (input, init) => {
      if (offline && String(input).endsWith('2026-12-25.json')) throw new TypeError('Failed to fetch');
      return serve(input, init);
    });
    renderApp('/history?date=2026-12-25');

    expect((await screen.findByRole('alert')).textContent).toContain('Failed to load data.');
    expect(screen.queryByText(/No content available/)).toBeNull();

    offline = false;
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByText('Fact title 2026-12-25')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('a list of days that fails to load offers a retry instead of "No history yet"', async () => {
    const content = mockContent(DAYS);
    const serve = content.getMockImplementation()!;
    let failing = true;
    content.mockImplementation(async (input, init) => {
      if (failing && String(input).endsWith('index.json')) throw new TypeError('Failed to fetch');
      return serve(input, init);
    });
    renderApp('/history?date=2026-12-25');

    expect((await screen.findByRole('alert')).textContent).toContain('Failed to load data.');
    expect(screen.queryByText('No history yet.')).toBeNull();

    failing = false;
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByText('Fact title 2026-12-25')).toBeTruthy();
  });
});

describe('Offline', () => {
  const openHistory = () =>
    userEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'History' }));
  const listedDays = async () => {
    const select = await screen.findByLabelText('Select a date');
    return within(select)
      .getAllByRole('option')
      .map((option) => (option as HTMLOptionElement).value);
  };

  test('Today saves the next days and the list of days, so the next morning works offline', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 24, 21, 0));
    const content = mockContent(DAYS);
    const { unmount } = renderApp('/');
    expect((await screen.findByTestId('day-heading')).textContent).toBe('Thursday, December 24, 2026');
    await waitFor(() => expect(localStorage.getItem('knowlio-content:2026-12-26')).not.toBeNull());
    expect(localStorage.getItem('knowlio-content:2026-12-25')).not.toBeNull();
    unmount();

    content.mockRejectedValue(new TypeError('Failed to fetch'));
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    try {
      vi.setSystemTime(new Date(2026, 11, 25, 7, 30));
      renderApp('/');
      expect((await screen.findByTestId('day-heading')).textContent).toBe('Friday, December 25, 2026');
      expect(screen.getByText('Fact title 2026-12-25')).toBeTruthy();
      expect(screen.queryByTestId('latest-available-note')).toBeNull();

      // Every published day so far, including one never opened here; the saved 26th stays hidden.
      await openHistory();
      await waitFor(async () => expect(await listedDays()).toEqual(['2026-12-25', '2026-12-24', '2026-12-23']));
    } finally {
      delete (navigator as { onLine?: unknown }).onLine;
    }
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
    expect(screen.getByText(/יש עוד פריט שמור אחד בשפה English/)).toBeTruthy();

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

  test('the first save says where to find it and removing offers Undo', async () => {
    mockContent(DAYS);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25');

    const [first, second] = await screen.findAllByTestId('quote');
    const heart = within(first).getByRole('button', { name: 'Save' });
    await user.click(heart);
    expect((await screen.findByTestId('toast')).textContent).toContain('Saved. You can find it any time under Saved.');

    await user.click(heart);
    expect(heart.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('toast').textContent).toContain('Removed from Saved.');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(heart.getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('toast')).toBeNull();

    // The hint is shown only once.
    await user.click(within(second).getByRole('button', { name: 'Save' }));
    expect(screen.queryByTestId('toast')).toBeNull();
    expect(JSON.parse(localStorage.getItem('knowlio-favorites') ?? '[]')).toHaveLength(2);
  });

  test('an open toast switches language with the app', async () => {
    mockContent(DAYS);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25');
    const heart = within(await firstQuote()).getByRole('button', { name: 'Save' });
    await user.click(heart);
    await user.click(heart);
    expect(screen.getByTestId('toast').textContent).toContain('Removed from Saved.');

    await user.selectOptions(screen.getByLabelText('Select language'), 'he');
    expect(screen.getByTestId('toast').textContent).toContain(translate('he', 'saved.removed'));
    expect(within(screen.getByTestId('toast')).getByRole('button', { name: translate('he', 'saved.undo') })).toBeTruthy();
  });

  test('removing in Saved moves focus to Undo, which stays while focused and gives focus back', async () => {
    mockContent(DAYS);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25');
    await user.click(within(await firstQuote()).getByRole('button', { name: 'Save' }));
    await user.click(screen.getByRole('link', { name: 'Saved' }));
    const [item] = await screen.findAllByTestId('saved-item');

    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
    within(item).getByRole('button', { name: 'Save' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.queryAllByTestId('saved-item')).toHaveLength(0);
    const undo = await screen.findByRole('button', { name: 'Undo' });
    await waitFor(() => expect(document.activeElement).toBe(undo));

    act(() => vi.advanceTimersByTime(20_000));
    expect(screen.getByTestId('toast')).toBeTruthy();
    act(() => undo.blur());
    act(() => vi.advanceTimersByTime(7_000));
    act(() => undo.focus());
    act(() => vi.advanceTimersByTime(20_000));
    expect(screen.getByTestId('toast')).toBeTruthy();

    await user.keyboard('{Enter}');
    expect(screen.queryByTestId('toast')).toBeNull();
    const [restored] = await screen.findAllByTestId('saved-item');
    await waitFor(() => expect(document.activeElement).toBe(within(restored).getByRole('button', { name: 'Save' })));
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
  test('text size scales the reading text and is remembered', async () => {
    mockContent(DAYS);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25');

    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const dialog = await screen.findByRole('dialog');
    const large = within(dialog).getByRole('button', { name: 'Large' });
    await user.click(large);

    const root = document.documentElement;
    expect(large.getAttribute('aria-pressed')).toBe('true');
    expect(root.style.getPropertyValue('--reading-scale')).toBe('1.15');
    expect(root.style.fontSize).toBe('');
    expect(localStorage.getItem('knowlio-text-size')).toBe('"large"');

    await user.click(within(dialog).getByRole('button', { name: 'Extra large' }));
    expect(root.style.getPropertyValue('--reading-scale')).toBe('1.3');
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
    await userEvent.click(within(quote).getByRole('button', { name: 'More actions' }));
    const link = within(quote).getByRole('menuitem', { name: /Report a mistake/ });
    const url = new URL(link.getAttribute('href')!);
    expect(`${url.origin}${url.pathname}`).toBe('https://github.com/itaital/knowlio/issues/new');
    expect(url.searchParams.get('title')).toBe('Mistake report: Quote, 2026-12-25 (English)');
    const body = url.searchParams.get('body')!;
    expect(body).toContain('“Imagination is the discovering faculty (2026-12-25).” - Ada Lovelace');
    expect(body).toContain('https://knowlio.test/?date=2026-12-25&lang=en');
    expect(link.getAttribute('target')).toBe('_blank');
  });
});

describe('Item menu', () => {
  test('opens from the keyboard, moves with the arrow keys and closes with Esc back on its button', async () => {
    mockContent(DAYS);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25');

    const quote = await firstQuote();
    const button = within(quote).getByRole('button', { name: 'More actions' });
    expect(button.getAttribute('aria-haspopup')).toBe('menu');
    expect(button.getAttribute('aria-expanded')).toBe('false');

    button.focus();
    await user.keyboard('{Enter}');
    const menu = within(quote).getByRole('menu', { name: 'More actions' });
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-controls')).toBe(menu.id);
    const [shareItem, reportItem] = within(menu).getAllByRole('menuitem');
    expect(document.activeElement).toBe(shareItem);
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(reportItem);
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(shareItem);

    await user.keyboard('{Escape}');
    expect(within(quote).queryByRole('menu')).toBeNull();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);

    // ArrowUp opens on the last item; a click outside closes the menu.
    await user.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(within(quote).getByRole('menuitem', { name: /Report a mistake/ }));
    await user.click(document.body);
    expect(within(quote).queryByRole('menu')).toBeNull();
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
      await userEvent.click(within(quote).getByRole('button', { name: 'More actions' }));
      await userEvent.click(within(quote).getByRole('menuitem', { name: 'Share as image' }));

      await waitFor(() => expect(share).toHaveBeenCalledOnce());
      const data = share.mock.calls[0][0];
      const file = data.files![0];
      expect(file.name).toBe('knowlio-2026-12-25-quote-1.png');
      expect(file.type).toBe('image/png');
      expect(file.size).toBeGreaterThan(10_000);
      expect(data.text).toBe('“Imagination is the discovering faculty (2026-12-25).” - Ada Lovelace\n\nhttps://knowlio.test/');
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
      await userEvent.click(within(fact).getAllByRole('button', { name: 'More actions' })[0]);
      await userEvent.click(within(fact).getByRole('menuitem', { name: 'Share as image' }));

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
      await userEvent.click(screen.getByRole('button', { name: 'Share all quotes' }));
      await waitFor(() => expect(share).toHaveBeenCalledOnce());
      expect(share.mock.calls[0][0].text).toBe(
        '“Imagination is the discovering faculty (2026-12-25).”\n– Ada Lovelace\n\n“Second quote of 2026-12-25.”\n– Marie Curie',
      );
    } finally {
      delete (navigator as { share?: unknown }).share;
    }
  });

  test('says so when the quotes can be neither shared nor copied', async () => {
    mockContent(DAYS);
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
    try {
      renderApp('/?date=2026-12-25');
      await firstQuote();
      await userEvent.click(screen.getByRole('button', { name: 'Share all quotes' }));
      expect(await screen.findByText('Could not share the quotes.')).toBeTruthy();
    } finally {
      delete (navigator as { share?: unknown }).share;
    }
  });
});
