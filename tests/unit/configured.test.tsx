import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test } from 'vitest';
import { REPORT_FORM_URL } from '../../config';
import { makeDay, mockContent, renderApp } from './fixtures';

// The "configured" Vitest project (vitest.config.ts): the app as deployed with the optional
// features set, using made-up values with the shape of the real ones (docs/setup.md).
describe('Report a mistake with the Google Form configured', () => {
  test('each item opens the form pre-filled with its date, language, type and text', async () => {
    expect(REPORT_FORM_URL).toContain('&entry.1000001=DATE&');
    mockContent([makeDay('2026-12-25')]);
    renderApp('/?date=2026-12-25&lang=he');

    const [fact] = await screen.findAllByTestId('fact');
    await userEvent.click(within(fact).getByRole('button', { name: 'פעולות נוספות' }));
    const link = within(fact).getByRole('menuitem', { name: /דיווח על טעות/ });
    const url = new URL(link.getAttribute('href')!);
    expect(`${url.origin}${url.pathname}`).toBe('https://docs.google.com/forms/d/e/1FAIpQLSdTEST-ONLY-not-a-real-form/viewform');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      usp: 'pp_url',
      'entry.1000001': '2026-12-25',
      'entry.1000002': 'he',
      'entry.1000003': 'fact',
      'entry.1000004': 'עובדה 2026-12-25: טקסט העובדה 2026-12-25.',
    });
    expect(link.getAttribute('target')).toBe('_blank');
  });
});
