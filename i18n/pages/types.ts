// The About and Privacy pages. Text may contain [label](url) links and the placeholders
// {contact}, {siteUrl} and {privacyUrl}. Keep this module free of browser APIs: vite.config.ts
// also uses it to write the static about/index.html and privacy/index.html.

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

export interface LegalPages {
  about: LegalDocument;
  privacy: LegalDocument;
  // Link text used for {contact} when no contact email is configured.
  contactFallback: string;
}

export type LegalPageKind = 'about' | 'privacy';

// Change when the text of either page changes; shown as "Last updated".
export const LEGAL_UPDATED = '2026-12-25';
