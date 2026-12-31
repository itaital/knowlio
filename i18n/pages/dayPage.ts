import { APP_ICON, ICON_PATHS } from '../../components/iconPaths';
import {
  type ContentItem,
  factItems,
  personItems,
  quoteItems,
  quoted,
  safeSourceUrl,
  splitBio,
} from '../../services/contentItems';
import type { LanguageContent } from '../../types';
import {
  DEFAULT_LANGUAGE,
  type LanguageCode,
  formatDateKey,
  formatDayHeading,
  formatHebrewCalendarDate,
  getLocale,
  translate,
} from '../translate';
import type { MessageKey } from '../types';
import { LEGAL_PAGES } from './index';
import { escapeHtml } from './render';
import { LIGHT_THEME_COLOR, type PageTemplate, THEME_SCRIPT, renderFooter } from './staticPage';

// The static page of one day in one language: the day's quotes, people and facts as plain HTML with
// its own title, description, canonical address, language versions, Open Graph tags and structured
// data. It has no app script, so it reads the same without JavaScript. Pure strings (no browser
// APIs): vite.config.ts writes the pages at build time, see staticSite.ts.

export interface DayPageInput {
  // Canonical origin without a trailing slash, e.g. https://knowlio-app-97a42.web.app
  siteUrl: string;
  date: string;
  lang: LanguageCode;
  content: LanguageContent;
  // Languages that have a page for this day, `lang` included.
  alternates: readonly LanguageCode[];
  // The closest published days that have a page in this language.
  previousDate: string | null;
  nextDate: string | null;
  template: PageTemplate;
}

// Path of the page relative to the site root: en/day/2026-12-25/ (served from .../index.html).
export function dayPagePath(lang: LanguageCode, date: string): string {
  return `${lang}/day/${date}/`;
}

const DESCRIPTION_LIMIT = 160;

const CARD = 'bg-white dark:bg-slate-800 rounded-3xl shadow-lg break-words p-6 md:p-8';
const CARD_TITLE = 'text-xl font-bold text-slate-800 dark:text-slate-100';
const DISC = 'w-12 h-12 shrink-0 rounded-full flex items-center justify-center';
const BUTTON =
  'inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-md bg-indigo-600 hover:bg-indigo-700 text-sm font-medium text-white transition-colors';
const SOURCE_LINK =
  'inline-flex items-center gap-1 min-h-11 rounded-md pe-2 text-xs font-medium whitespace-nowrap text-indigo-700 dark:text-indigo-300 underline underline-offset-2';
const NEIGHBOUR_LINK =
  'inline-flex items-center gap-2 min-h-11 px-2 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors';
const LANGUAGE_LINK =
  'inline-flex items-center min-h-11 px-3 rounded-md bg-slate-100 dark:bg-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors';

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (Object.hasOwn(values, name) ? values[name] : match));
}

function icon(name: string, className: string): string {
  return `<svg class="${className}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${ICON_PATHS[name]}"/></svg>`;
}

// The app icon (components/Icon.tsx AppLogo).
function logo(): string {
  return (
    `<svg class="h-9 w-9 shrink-0" viewBox="0 0 ${APP_ICON.size} ${APP_ICON.size}" aria-hidden="true">` +
    `<rect width="${APP_ICON.size}" height="${APP_ICON.size}" rx="${APP_ICON.radius}" fill="${APP_ICON.tile}"/>` +
    `<path fill="${APP_ICON.bulb}" d="${APP_ICON.bulbPath}"/><path fill="${APP_ICON.glint}" d="${APP_ICON.glintPath}"/></svg>`
  );
}

// "Quotes by A, B and C, ..." fits the 160 characters search results show; the site line after it is
// dropped, then the sentence itself is cut at a word, when it does not.
function fitDescription(summary: string, tail: string): string {
  const full = `${summary} ${tail}`;
  if (full.length <= DESCRIPTION_LIMIT) return full;
  if (summary.length <= DESCRIPTION_LIMIT) return summary;
  const cut = summary.slice(0, DESCRIPTION_LIMIT - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > DESCRIPTION_LIMIT / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function uniqueAuthors(quotes: ContentItem[]): string[] {
  return [...new Set(quotes.map((quote) => quote.author).filter((author): author is string => Boolean(author)))];
}

// The link and citation of a quote's Wikiquote source; like in the app, a source without an https
// link counts as no source.
function sourceOf(item: ContentItem): { url: string; citation: string } | null {
  const url = safeSourceUrl(item.source);
  return url ? { url, citation: item.source?.source ?? '' } : null;
}

function structuredData(input: DayPageInput, quotes: ContentItem[], headline: string, description: string): string {
  const { siteUrl, date, lang } = input;
  const url = `${siteUrl}/${dayPagePath(lang, date)}`;
  const site = { '@type': 'Organization', name: translate(lang, 'app.name'), url: `${siteUrl}/` };
  const authors = uniqueAuthors(quotes).map((name) => {
    const first = quotes.find((quote) => quote.author === name);
    const source = first ? sourceOf(first) : null;
    return { '@type': 'Person', name, ...(source ? { sameAs: source.url } : {}) };
  });
  const parts = quotes.map((quote) => {
    const source = sourceOf(quote);
    return {
      '@type': 'Quotation',
      text: quote.text,
      inLanguage: lang,
      ...(quote.author ? { creator: { '@type': 'Person', name: quote.author } } : {}),
      ...(source ? { isBasedOn: source.url, ...(source.citation ? { citation: source.citation } : {}) } : {}),
    };
  });
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline,
    description,
    inLanguage: lang,
    datePublished: date,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    image: `${siteUrl}/og-image.png`,
    isAccessibleForFree: true,
    author: site,
    publisher: site,
    ...(authors.length ? { about: authors } : {}),
    ...(parts.length ? { hasPart: parts } : {}),
  };
  // "<" cannot end the script element or open a comment inside the JSON.
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function head(input: DayPageInput, meta: { title: string; headline: string; description: string }, quotes: ContentItem[]): string {
  const { siteUrl, date, lang, alternates, template } = input;
  const text = LEGAL_PAGES[lang].day;
  const url = `${siteUrl}/${dayPagePath(lang, date)}`;
  const image = `${siteUrl}/og-image.png`;
  const attr = escapeHtml;
  const defaultLang = alternates.includes(DEFAULT_LANGUAGE) ? DEFAULT_LANGUAGE : (alternates[0] ?? lang);
  const versions = [
    ...alternates.map((code) => `<link rel="alternate" hreflang="${code}" href="${attr(`${siteUrl}/${dayPagePath(code, date)}`)}" />`),
    `<link rel="alternate" hreflang="x-default" href="${attr(`${siteUrl}/${dayPagePath(defaultLang, date)}`)}" />`,
  ];
  const otherLocales = alternates
    .filter((code) => code !== lang)
    .map((code) => `<meta property="og:locale:alternate" content="${attr(LEGAL_PAGES[code].day.ogLocale)}" />`);
  return [
    '<meta charset="UTF-8" />',
    // The first <base> wins and the preload scanner reads it: "../../../" is the app root, "/" on
    // Firebase Hosting and "/knowlio/" on GitHub Pages.
    '<base href="../../../" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `<title>${attr(meta.title)}</title>`,
    `<meta name="description" content="${attr(meta.description)}" />`,
    `<meta name="theme-color" content="${LIGHT_THEME_COLOR}" />`,
    `<script>${THEME_SCRIPT}</script>`,
    `<link rel="canonical" href="${attr(url)}" />`,
    ...versions,
    '<link rel="icon" href="./favicon.ico" sizes="48x48" />',
    '<link rel="icon" href="./icon.svg" type="image/svg+xml" />',
    '<link rel="apple-touch-icon" href="./icons/apple-touch-icon.png" />',
    '<meta property="og:type" content="article" />',
    `<meta property="og:site_name" content="${attr(translate(lang, 'app.name'))}" />`,
    `<meta property="og:title" content="${attr(meta.title)}" />`,
    `<meta property="og:description" content="${attr(meta.description)}" />`,
    `<meta property="og:url" content="${attr(url)}" />`,
    `<meta property="og:image" content="${attr(image)}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${attr(text.imageAlt)}" />`,
    `<meta property="og:locale" content="${attr(text.ogLocale)}" />`,
    ...otherLocales,
    `<meta property="article:published_time" content="${attr(date)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${attr(meta.title)}" />`,
    `<meta name="twitter:description" content="${attr(meta.description)}" />`,
    `<meta name="twitter:image" content="${attr(image)}" />`,
    `<script type="application/ld+json">${structuredData(input, quotes, meta.headline, meta.description)}</script>`,
    ...template.stylesheets,
    template.manifest,
    template.beacon,
  ]
    .filter(Boolean)
    .join('\n    ');
}

function quoteHtml(item: ContentItem, lang: LanguageCode): string {
  const t = (key: MessageKey, params?: Record<string, string | number>) => escapeHtml(translate(lang, key, params));
  const source = sourceOf(item);
  // The citation comes from the English Wikiquote, whatever the language of the page.
  const citationLanguage = lang === 'en' ? '' : ' lang="en" dir="ltr"';
  const sourceRow = source
    ? `<p class="flex flex-wrap items-center gap-x-3 text-read-sm text-slate-600 dark:text-slate-400">` +
      `<a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer" title="${t('quotes.sourceTitle', {
        source: source.citation || item.source?.author || 'Wikiquote',
      })}" class="${SOURCE_LINK}">${t('quotes.source')}${icon('open-in-new', 'w-3.5 h-3.5')}<span class="sr-only">${t('common.opensInNewTab')}</span></a>` +
      (source.citation ? `<cite${citationLanguage}>${escapeHtml(source.citation)}</cite>` : '') +
      `</p>`
    : '';
  const author = item.author
    ? `<p class="text-end text-read-sm font-medium text-slate-600 dark:text-slate-400 mt-2">– ${escapeHtml(item.author)}</p>`
    : '';
  return (
    `<figure class="border-s-4 border-indigo-200 dark:border-indigo-800 ps-4">` +
    `<blockquote class="text-read-lg md:text-read-xl text-slate-600 dark:text-slate-300 italic rtl:not-italic"><p>${escapeHtml(
      quoted(item.text, lang),
    )}</p></blockquote>` +
    (author || sourceRow ? `<figcaption>${author}${sourceRow}</figcaption>` : '') +
    `</figure>`
  );
}

function factHtml(item: ContentItem): string {
  return (
    `<div class="border-b border-slate-200 dark:border-slate-700 pb-4 last:border-b-0">` +
    `<h3 class="text-read-lg font-semibold text-slate-700 dark:text-slate-200">${escapeHtml(item.heading ?? '')}</h3>` +
    `<p class="text-read-base text-slate-600 dark:text-slate-300 mt-1">${escapeHtml(item.text)}</p></div>`
  );
}

// The name is bold at the start of the biography, or a "Name:" label when it does not start with it
// (components/PersonBio.tsx).
function personHtml(item: ContentItem): string {
  const name = item.heading ?? '';
  const { lead, rest } = splitBio(name, item.text);
  const label = lead
    ? `<strong class="font-semibold text-slate-800 dark:text-slate-100">${escapeHtml(lead)}</strong>`
    : name
      ? `<strong class="font-bold text-read-lg text-slate-700 dark:text-slate-200">${escapeHtml(name)}: </strong>`
      : '';
  return (
    `<div class="border-b border-slate-200 dark:border-slate-700 pb-4 last:border-b-0">` +
    `<p class="text-read-base text-slate-600 dark:text-slate-300">${label}${escapeHtml(rest)}</p></div>`
  );
}

function card(id: string, disc: string, iconName: string, iconClass: string, title: string, body: string): string {
  return (
    `<section data-section="${id}" aria-labelledby="${id}-heading" class="${CARD}">` +
    `<div class="flex items-center gap-3 mb-4"><div class="${DISC} ${disc}">${icon(iconName, iconClass)}</div>` +
    `<h2 id="${id}-heading" class="${CARD_TITLE}">${escapeHtml(title)}</h2></div>${body}</section>`
  );
}

function neighbourLink(rel: 'prev' | 'next', lang: LanguageCode, date: string): string {
  const label = escapeHtml(translate(lang, rel === 'prev' ? 'history.previousDay' : 'history.nextDay'));
  const text =
    `<span><span class="block text-sm font-medium">${label}</span>` +
    `<span class="block text-xs text-slate-600 dark:text-slate-400">${escapeHtml(formatDateKey(lang, date))}</span></span>`;
  const chevron = icon(rel === 'prev' ? 'chevron-left' : 'chevron-right', 'w-6 h-6 shrink-0 rtl:-scale-x-100');
  return `<a rel="${rel}" href="${dayPagePath(lang, date)}" class="${NEIGHBOUR_LINK}${rel === 'next' ? ' ms-auto' : ''}">${
    rel === 'prev' ? chevron + text : text + chevron
  }</a>`;
}

export function renderDayPage(input: DayPageInput): string {
  const { date, lang, content, alternates, previousDate, nextDate } = input;
  const locale = getLocale(lang);
  const text = LEGAL_PAGES[lang].day;
  const appName = translate(lang, 'app.name');
  const quotes = quoteItems(content, date, lang);
  const facts = factItems(content, date, lang);
  const people = personItems(content, date, lang);

  const authors = uniqueAuthors(quotes);
  const summary = authors.length
    ? fill(text.summary, { authors: new Intl.ListFormat(lang, { style: 'long', type: 'conjunction' }).format(authors) })
    : text.summaryWithoutAuthors;
  const headline = fill(text.title, { day: formatDayHeading(lang, date) });
  const description = fitDescription(summary, fill(text.descriptionTail, { date: formatDateKey(lang, date) }));
  const title = `${headline} - ${appName}`;

  const open = `<a href="./?date=${date}&amp;lang=${lang}" class="${BUTTON}">${escapeHtml(text.openInApp)}${icon(
    'chevron-right',
    'w-5 h-5 shrink-0 rtl:-scale-x-100',
  )}</a>`;
  const hebrewDate = lang === 'he' ? formatHebrewCalendarDate(date) : '';
  const otherLanguages = alternates.filter((code) => code !== lang);

  const sections = [
    quotes.length
      ? card('quotes', 'bg-indigo-100 dark:bg-indigo-900/50', 'quote', 'w-6 h-6 text-indigo-500 dark:text-indigo-400', translate(lang, 'quotes.title'), `<div class="space-y-6">${quotes.map((item) => quoteHtml(item, lang)).join('')}</div>`)
      : '',
    facts.length
      ? card('facts', 'bg-amber-100 dark:bg-amber-900/50', 'lightbulb', 'w-6 h-6 text-amber-500 dark:text-amber-400', translate(lang, 'knowledge.title'), `<div class="space-y-4">${facts.map(factHtml).join('')}</div>`)
      : '',
    people.length
      ? card('people', 'bg-teal-100 dark:bg-teal-900/50', 'person', 'w-6 h-6 text-teal-500 dark:text-teal-400', translate(lang, 'people.title'), `<div class="space-y-4">${people.map(personHtml).join('')}</div>`)
      : '',
  ].join('');

  const neighbours =
    previousDate || nextDate
      ? `<nav aria-label="${escapeHtml(text.moreDays)}" class="flex items-center justify-between gap-3">${
          previousDate ? neighbourLink('prev', lang, previousDate) : ''
        }${nextDate ? neighbourLink('next', lang, nextDate) : ''}</nav>`
      : '';

  const languageNav = otherLanguages.length
    ? `<nav aria-label="${escapeHtml(translate(lang, 'header.selectLanguage'))}" class="flex items-center gap-2">${otherLanguages
        .map(
          (code) =>
            `<a href="${dayPagePath(code, date)}" hreflang="${code}" lang="${code}" class="${LANGUAGE_LINK}">${escapeHtml(
              getLocale(code).nativeName,
            )}</a>`,
        )
        .join('')}</nav>`
    : '';

  const body =
    `<div class="min-h-screen bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-sans">` +
    `<header class="bg-white/80 dark:bg-slate-800/80 shadow-sm"><div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"><div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 min-h-16 py-2">` +
    `<a href="./?lang=${lang}" class="flex items-center gap-2 rtl:gap-3 min-h-11">${logo()}<span class="text-2xl font-bold text-slate-800 dark:text-slate-100">${escapeHtml(appName)}</span></a>` +
    `${languageNav}</div></div></header>` +
    `<main id="day-page" data-date="${date}" data-lang="${lang}" class="p-4 sm:p-6 md:p-8"><div class="max-w-3xl mx-auto space-y-6">` +
    `<div class="space-y-3">` +
    `<p class="text-xs font-semibold uppercase tracking-wide rtl:tracking-normal text-indigo-700 dark:text-indigo-300">${escapeHtml(text.eyebrow)}</p>` +
    `<h1 class="text-read-2xl font-bold text-slate-800 dark:text-slate-100"><time datetime="${date}">${escapeHtml(formatDayHeading(lang, date))}</time></h1>` +
    (hebrewDate ? `<p class="text-read-sm text-slate-600 dark:text-slate-400">${escapeHtml(hebrewDate)}</p>` : '') +
    `<p class="text-read-base text-slate-600 dark:text-slate-300">${escapeHtml(summary)}</p>` +
    `<p>${open}</p></div>` +
    sections +
    neighbours +
    `<section class="rounded-xl bg-indigo-50 dark:bg-indigo-900/30 p-4 sm:p-6 space-y-3"><p class="text-read-base text-indigo-900 dark:text-indigo-100">${escapeHtml(
      text.appNote,
    )}</p><p>${open}</p></section>` +
    `</div></main>` +
    renderFooter({ languages: [lang], year: Number(date.slice(0, 4)) }) +
    `</div>`;

  return (
    `<!doctype html>\n<html lang="${lang}" dir="${locale.dir}">\n  <head>\n    ${head(input, { title, headline, description }, quotes)}\n  </head>\n` +
    `  <body class="bg-slate-50 dark:bg-slate-900">\n    ${body}\n  </body>\n</html>\n`
  );
}
