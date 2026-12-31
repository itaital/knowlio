import { formatDayHeading, translate, type LanguageCode } from '../i18n/languages';
import type { MessageKey } from '../i18n/types';
import type { LanguageContent } from '../types';
import { factItems, personItems, quoteItems, splitBio } from './contentItems';

// Ends a piece of text like a sentence, so the voice pauses after it.
function sentence(text: string): string {
  const trimmed = text.trim();
  return /[.!?…]["'”’)\]״]*$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

// What "Listen" reads, in the language of the page: the date, then the quotes (each with its author),
// the facts and the people of the day, every section announced by the title it has on screen.
// Each entry is one piece of speech with a pause after it. Quotation marks are not spoken.
export function daySpeechSegments(content: LanguageContent, date: string, language: LanguageCode): string[] {
  const quotes = quoteItems(content, date, language);
  const facts = factItems(content, date, language);
  const people = personItems(content, date, language);
  if (quotes.length + facts.length + people.length === 0) return [];

  const segments = [sentence(formatDayHeading(language, date))];
  const section = (title: MessageKey, count: number) => {
    if (count > 0) segments.push(sentence(translate(language, title)));
  };

  section('quotes.title', quotes.length);
  for (const quote of quotes) {
    segments.push(sentence(quote.text));
    if (quote.author) segments.push(sentence(quote.author));
  }

  section('knowledge.title', facts.length);
  for (const fact of facts) {
    if (fact.heading) segments.push(sentence(fact.heading));
    segments.push(sentence(fact.text));
  }

  section('people.title', people.length);
  for (const person of people) {
    // A biography that starts with the name already says who it is about.
    if (person.heading && !splitBio(person.heading, person.text).lead) segments.push(sentence(person.heading));
    segments.push(sentence(person.text));
  }
  return segments;
}
