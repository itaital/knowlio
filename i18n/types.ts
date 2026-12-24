import type { WhoPerson } from '../types';
import type { messages as englishMessages } from './locales/en';

export type MessageKey = keyof typeof englishMessages;
export type Messages = Record<MessageKey, string>;

export interface Locale<Code extends string = string> {
  // Also the key of this language in the daily content JSON (`languages[code]`).
  code: Code;
  nativeName: string;
  dir: 'ltr' | 'rtl';
  // BCP 47 tag used for dates.
  dateLocale: string;
  messages: Messages;
  // Shown when a day has no "Who were they" entries.
  fallbackPeople: WhoPerson[];
}

export function defineLocale<Code extends string>(locale: Locale<Code>): Locale<Code> {
  return locale;
}
