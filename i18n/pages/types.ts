// The About and Privacy pages, and the texts around the static day pages. Text may contain
// [label](url) links and the placeholders {contact} and {privacyUrl}. Keep this module free of
// browser APIs: vite.config.ts also uses it to write the static about/index.html, privacy/index.html
// and the day pages.

// A string is a paragraph; an array of strings is a bulleted list.
export type LegalBlock = string | string[];

export interface LegalSection {
  heading: string;
  blocks: LegalBlock[];
}

export interface LegalDocument {
  title: string;
  // Shown in search results and link previews.
  description: string;
  intro: LegalBlock[];
  sections: LegalSection[];
}

// What the static page of one day (/en/day/2026-12-25/) says around the day's quotes, facts and
// people. The headings of the three cards come from the app's own texts (quotes.title, ...).
// {day} is the date with the weekday ("Friday, December 25, 2026"; in Hebrew it starts with "יום",
// so a leading "ל" fits), {date} the date without it, {authors} the quote authors as a list.
export interface DayPageText {
  // Small label above the date.
  eyebrow: string;
  // The <title> without the site name.
  title: string;
  // Opening sentence of the page and the start of the search result description.
  summary: string;
  summaryWithoutAuthors: string;
  // Follows the summary in the description when both fit in 160 characters.
  descriptionTail: string;
  openInApp: string;
  // Short note about the app, above the second "open in the app" link.
  appNote: string;
  // Name of the previous/next day navigation.
  moreDays: string;
  // Text alternative of the share image in link previews.
  imageAlt: string;
  // Open Graph locale, e.g. "en_US".
  ogLocale: string;
}

export interface LegalPages {
  about: LegalDocument;
  privacy: LegalDocument;
  day: DayPageText;
  // Link text used for {contact} when no contact email is configured.
  contactFallback: string;
}

export type LegalPageKind = 'about' | 'privacy';

// Change when the text of either page changes; shown as "Last updated".
export const LEGAL_UPDATED = '2026-12-27';
