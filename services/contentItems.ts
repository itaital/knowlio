import type { LanguageCode } from '../i18n/languages';
import type { LanguageContent, QuoteSource } from '../types';

export type ItemType = 'quote' | 'fact' | 'person';

// Dictionary key of each item type's name ("Quote", "Interesting fact", "Notable person").
export const ITEM_TYPE_LABEL_KEYS = {
  quote: 'item.type.quote',
  fact: 'item.type.fact',
  person: 'item.type.person',
} as const satisfies Record<ItemType, string>;

// One quote, fact or person of a day, in one language: what can be saved, shared and reported.
export interface ContentItem {
  id: string;
  type: ItemType;
  date: string;
  language: LanguageCode;
  index: number;
  // Quote text, fact text or biography.
  text: string;
  // Fact title or person name.
  heading?: string;
  // Quote author.
  author?: string;
  source?: QuoteSource;
}

export function itemId(date: string, language: string, type: ItemType, index: number): string {
  return `${date}:${language}:${type}:${index}`;
}

// Typographic quotation marks: “…” in English, gershayim ״…״ in Hebrew (a right-to-left
// character, so it needs no mirroring).
const QUOTE_MARKS: Record<LanguageCode, [string, string]> = { en: ['“', '”'], he: ['״', '״'] };

export function quoted(text: string, language: LanguageCode): string {
  const [open, close] = QUOTE_MARKS[language] ?? QUOTE_MARKS.en;
  return `${open}${text}${close}`;
}

// A biography usually starts with the person's name ("Leo Tolstoy lived…"). The name is then
// shown in bold inside the sentence instead of being repeated as a label before it.
export function splitBio(name: string, bio: string): { lead: string; rest: string } {
  const trimmed = bio.trimStart();
  const rest = trimmed.slice(name.length);
  return name && trimmed.startsWith(name) && !/^[\p{L}\p{N}]/u.test(rest) ? { lead: name, rest } : { lead: '', rest: bio };
}

// "Quote text - Author" (also with an en dash or em dash) into its parts.
export function parseQuote(quote: string): { text: string; author: string } {
  const parts = quote.split(/\s[-–—]\s/);
  if (parts.length < 2) return { text: quote.trim(), author: '' };
  return {
    text: parts.slice(0, -1).join(' - ').trim(),
    author: parts.at(-1)?.trim() ?? '',
  };
}

export function quoteItems(content: LanguageContent, date: string, language: LanguageCode): ContentItem[] {
  return (content.quoteOfTheDay ?? []).map((quote, index) => {
    const { text, author } = parseQuote(quote);
    const source = content.quoteSources?.[index];
    return {
      id: itemId(date, language, 'quote', index),
      type: 'quote',
      date,
      language,
      index,
      text,
      author: author || undefined,
      source: source?.url ? source : undefined,
    };
  });
}

export function factItems(content: LanguageContent, date: string, language: LanguageCode): ContentItem[] {
  return (content.interestingKnowledge ?? []).map((fact, index) => ({
    id: itemId(date, language, 'fact', index),
    type: 'fact',
    date,
    language,
    index,
    heading: fact.title,
    text: fact.text,
  }));
}

export function personItems(content: LanguageContent, date: string, language: LanguageCode): ContentItem[] {
  return (content.whoWereThey ?? []).map((person, index) => ({
    id: itemId(date, language, 'person', index),
    type: 'person',
    date,
    language,
    index,
    heading: person.name,
    text: person.bio,
  }));
}

// Only https links are shown, so a bad value in the data can never become a script link.
export function safeSourceUrl(source: QuoteSource | undefined): string | null {
  if (!source?.url) return null;
  try {
    const url = new URL(source.url);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}
