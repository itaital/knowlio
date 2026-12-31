import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import ListenButton from '../../components/ListenButton';
import { I18nProvider } from '../../i18n/I18nProvider';
import { stop } from '../../services/speech';
import { type FakeSpeechSynthesis, installFakeSpeech, makeVoice } from './fakeSpeech';
import { makeDay, mockContent, renderApp } from './fixtures';

const EN_VOICE = makeVoice({ lang: 'en-US' });
const HE_VOICE = makeVoice({ lang: 'he-IL' });
const LISTEN_EN = { name: 'Listen to this day' };
const LISTEN_HE = { name: 'האזנה ליום הזה' };

beforeEach(() => {
  mockContent([makeDay('2026-12-23'), makeDay('2026-12-24'), makeDay('2026-12-25')]);
});

afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  delete (navigator as { onLine?: unknown }).onLine;
});

// The device finishes everything it was asked to say.
const finishAll = (synth: FakeSpeechSynthesis) =>
  act(() => {
    for (let guard = 0; synth.current && guard < 200; guard++) synth.finishCurrent();
  });

describe('Listen button', () => {
  test('starts and stops reading the day, above the cards', async () => {
    const synth = installFakeSpeech([EN_VOICE]);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25');

    const button = await screen.findByRole('button', LISTEN_EN);
    expect(button.textContent).toBe('Listen');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.getAttribute('title')).toBe('Listen to this day');
    const [firstQuote] = await screen.findAllByTestId('quote');
    expect(button.compareDocumentPosition(firstQuote) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.getAttribute('title')).toBe('Stop listening');
    expect(synth.current?.text).toBe('Friday, December 25, 2026.');

    await user.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.getAttribute('title')).toBe('Listen to this day');
    expect(synth.current).toBeUndefined();
  });

  test('reads the quotes, the facts and the people of the day, and then is idle again', async () => {
    const synth = installFakeSpeech([EN_VOICE]);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25');
    const button = await screen.findByRole('button', LISTEN_EN);

    await user.click(button);
    finishAll(synth);

    const spoken = synth.spoken.map((utterance) => utterance.text);
    expect(spoken.filter((text) => ['Quotes of the Day.', 'Interesting Knowledge.', 'Who Were They.'].includes(text))).toEqual([
      'Quotes of the Day.',
      'Interesting Knowledge.',
      'Who Were They.',
    ]);
    expect(spoken).toContain('Ada Lovelace.');
    expect(spoken).toContain('Fact text for 2026-12-25.');
    expect(spoken.at(-1)).toBe('Biography for 2026-12-25.');
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  test('Hebrew: a Hebrew label, the Hebrew voice, and a right-to-left page', async () => {
    const synth = installFakeSpeech([EN_VOICE, HE_VOICE]);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25&lang=he');

    const button = await screen.findByRole('button', LISTEN_HE);
    expect(button.textContent).toBe('האזנה');
    expect(button.closest('[dir]')?.getAttribute('dir')).toBe('rtl');

    await user.click(button);
    expect(button.getAttribute('title')).toBe('עצירת ההאזנה');
    expect(synth.spoken[0].text).toBe('יום שישי, 25 בדצמבר 2026.');
    expect(synth.spoken[0].voice).toBe(HE_VOICE);
    expect(synth.spoken[0].lang).toBe('he-IL');
  });

  test('is not shown when the device has no voice for the language', async () => {
    installFakeSpeech([EN_VOICE]);
    renderApp('/?date=2026-12-25&lang=he');
    await screen.findByTestId('day-heading');
    expect(screen.queryByRole('button', LISTEN_HE)).toBeNull();
  });

  test('is not shown when the browser cannot speak at all', async () => {
    vi.stubGlobal('speechSynthesis', undefined);
    renderApp('/?date=2026-12-25');
    await screen.findByTestId('day-heading');
    expect(screen.queryByRole('button', LISTEN_EN)).toBeNull();
  });

  test('appears when the voices finish loading after the page', async () => {
    const synth = installFakeSpeech([]);
    renderApp('/?date=2026-12-25');
    await screen.findByTestId('day-heading');
    expect(screen.queryByRole('button', LISTEN_EN)).toBeNull();

    act(() => synth.setVoices([EN_VOICE]));
    expect(await screen.findByRole('button', LISTEN_EN)).toBeTruthy();
  });

  test('changing the language stops the reading and offers the new language', async () => {
    const synth = installFakeSpeech([EN_VOICE, HE_VOICE]);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25');
    await user.click(await screen.findByRole('button', LISTEN_EN));
    expect(synth.current).toBeDefined();

    await user.selectOptions(screen.getByLabelText('Select language'), 'he');

    expect(synth.current).toBeUndefined();
    expect(synth.cancelCalls).toBe(1);
    const hebrew = await screen.findByRole('button', LISTEN_HE);
    expect(hebrew.getAttribute('aria-pressed')).toBe('false');
  });

  test('changing to a language without a voice stops the reading and hides the button', async () => {
    const synth = installFakeSpeech([EN_VOICE]);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25');
    await user.click(await screen.findByRole('button', LISTEN_EN));

    await user.selectOptions(screen.getByLabelText('Select language'), 'he');

    expect(synth.current).toBeUndefined();
    await screen.findByTestId('day-heading');
    expect(screen.queryByRole('button', { name: /האזנה/ })).toBeNull();
  });

  test('going to another page stops the reading', async () => {
    const synth = installFakeSpeech([EN_VOICE]);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25');
    await user.click(await screen.findByRole('button', LISTEN_EN));

    await user.click(screen.getByRole('link', { name: 'History' }));

    expect(synth.current).toBeUndefined();
    const again = await screen.findByRole('button', LISTEN_EN);
    expect(again.getAttribute('aria-pressed')).toBe('false');
  });

  test('History: choosing another day stops the reading, and the button then reads that day', async () => {
    const synth = installFakeSpeech([EN_VOICE]);
    const user = userEvent.setup();
    renderApp('/history?date=2026-12-25');
    await user.click(await screen.findByRole('button', LISTEN_EN));
    expect(synth.current?.text).toBe('Friday, December 25, 2026.');

    await user.click(screen.getByRole('button', { name: 'Previous day' }));
    await waitFor(() => expect(synth.current).toBeUndefined());

    const again = await screen.findByRole('button', LISTEN_EN);
    expect(again.getAttribute('aria-pressed')).toBe('false');
    await user.click(again);
    expect(synth.current?.text).toBe('Thursday, December 24, 2026.');
  });

  test('a fresh copy of the same day (a refetch) keeps the reading going, a different text ends it', async () => {
    const synth = installFakeSpeech([EN_VOICE]);
    const user = userEvent.setup();
    const day = makeDay('2026-12-25').languages.en;
    const view = (content: typeof day) => (
      <I18nProvider>
        <ListenButton content={content} date="2026-12-25" language="en" />
      </I18nProvider>
    );
    const { rerender } = render(view(day));
    const button = await screen.findByRole('button', LISTEN_EN);
    await user.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');

    rerender(view(structuredClone(day)));
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(synth.current?.text).toBe('Friday, December 25, 2026.');

    rerender(view({ ...day, quoteOfTheDay: ['A new quote - Someone'] }));
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(synth.current).toBeUndefined();
  });

  test('works from the keyboard: Tab reaches it, Enter and Space toggle it, Escape stops it', async () => {
    installFakeSpeech([EN_VOICE]);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25');
    const button = await screen.findByRole('button', LISTEN_EN);

    for (let presses = 0; presses < 30 && document.activeElement !== button; presses++) await user.tab();
    expect(document.activeElement).toBe(button);

    await user.keyboard('{Enter}');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    await user.keyboard(' ');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    await user.keyboard('{Enter}');
    await user.keyboard('{Escape}');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(document.activeElement).toBe(button);
  });

  test('a network voice that loses its connection hides the button and stops the reading', async () => {
    const synth = installFakeSpeech([makeVoice({ lang: 'en-US', localService: false })]);
    const user = userEvent.setup();
    renderApp('/?date=2026-12-25');
    await user.click(await screen.findByRole('button', LISTEN_EN));
    expect(synth.current).toBeDefined();

    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    await waitFor(() => expect(screen.queryByRole('button', LISTEN_EN)).toBeNull());
    expect(synth.current).toBeUndefined();
  });
});
