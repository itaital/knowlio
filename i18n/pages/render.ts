import type { LegalBlock, LegalDocument } from './types';

// Turns a legal page into HTML. Used by the in-app page and by the static pages written at build time.

export interface LegalRenderContext {
  lang: string;
  dir: 'ltr' | 'rtl';
  // e.g. "Last updated: December 25, 2026"
  updatedLabel: string;
  siteUrl: string;
  privacyUrl: string;
  contactEmail: string;
  contactFallback: string;
  githubIssuesUrl: string;
}

export interface InlinePart {
  text: string;
  href?: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function fillPlaceholders(text: string, context: LegalRenderContext): string {
  const contact = context.contactEmail
    ? `[${context.contactEmail}](mailto:${context.contactEmail})`
    : `[${context.contactFallback}](${context.githubIssuesUrl})`;
  const siteHost = context.siteUrl.replace(/^https?:\/\//, '');
  return text
    .replaceAll('{contact}', contact)
    .replaceAll('{siteUrl}', `[${siteHost}](${context.siteUrl}/)`)
    .replaceAll('{privacyUrl}', context.privacyUrl);
}

// Splits "text [label](url) text" into parts. Only https:, mailto:, absolute paths and simple
// relative paths such as "privacy/" (resolved against the app root) become links.
export function parseInline(text: string): InlinePart[] {
  const parts: InlinePart[] = [];
  const pattern = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) parts.push({ text: text.slice(last, index) });
    const href = match[2];
    const safe = /^(https:\/\/|mailto:|\/|[a-z][a-z0-9-]*\/$)/.test(href);
    parts.push(safe ? { text: match[1], href } : { text: match[0] });
    last = index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

const LINK_CLASS = 'text-indigo-700 dark:text-indigo-300 underline underline-offset-2';
const HEBREW = /[\u0590-\u05FF]/;

function inlineHtml(text: string, context: LegalRenderContext): string {
  return parseInline(fillPlaceholders(text, context))
    .map(({ text: part, href }) => {
      if (!href) return escapeHtml(part);
      const external = href.startsWith('https://');
      const target = external ? ' target="_blank" rel="noopener noreferrer"' : '';
      // Latin link text (addresses, product names) inside Hebrew text is isolated left-to-right,
      // so the bidi algorithm does not reorder or split it.
      const isolate = context.dir === 'rtl' && !HEBREW.test(part) ? ' dir="ltr"' : '';
      return `<a href="${escapeHtml(href)}" class="${LINK_CLASS}"${target}${isolate}>${escapeHtml(part)}</a>`;
    })
    .join('');
}

function blockHtml(block: LegalBlock, context: LegalRenderContext): string {
  if (Array.isArray(block)) {
    const items = block.map((item) => `<li>${inlineHtml(item, context)}</li>`).join('');
    return `<ul class="list-disc ps-6 space-y-1">${items}</ul>`;
  }
  return `<p>${inlineHtml(block, context)}</p>`;
}

// One language version of a page as an <article>. `headingLevel` 1 for the static page,
// 2 inside the app (where the header already has the <h1>).
export function renderLegalArticle(document: LegalDocument, context: LegalRenderContext, headingLevel: 1 | 2 = 2): string {
  const h = `h${headingLevel}`;
  const sub = `h${headingLevel + 1}`;
  const intro = document.intro.map((block) => blockHtml(block, context)).join('');
  const sections = document.sections
    .map(
      (section) =>
        `<section class="space-y-3"><${sub} class="text-xl font-bold text-slate-800 dark:text-slate-100">${escapeHtml(
          section.heading,
        )}</${sub}>${section.blocks.map((block) => blockHtml(block, context)).join('')}</section>`,
    )
    .join('');
  return (
    `<article lang="${escapeHtml(context.lang)}" dir="${context.dir}" class="bg-white dark:bg-slate-800 rounded-3xl shadow-lg p-6 md:p-8 space-y-6 text-slate-700 dark:text-slate-300 leading-relaxed">` +
    `<header class="space-y-2"><${h} class="text-3xl font-bold text-slate-800 dark:text-slate-100">${escapeHtml(
      document.title,
    )}</${h}><p class="text-sm text-slate-600 dark:text-slate-300">${escapeHtml(context.updatedLabel)}</p></header>` +
    `<div class="space-y-3">${intro}</div>${sections}</article>`
  );
}
