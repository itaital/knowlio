import type { DailyQuoteBundle, LanguageContent } from '../../types';
import { LOCALES, type LanguageCode } from '../translate';
import { dayPagePath, renderDayPage } from './dayPage';
import { escapeHtml } from './render';
import type { PageTemplate } from './staticPage';
import { LEGAL_UPDATED } from './types';

// Plans everything the build adds next to the app for search engines: a page per published day and
// language, the sitemap and robots.txt. Pure (no file access): vite.config.ts reads the content and
// writes the result.

// One sitemap file may list at most this many addresses (https://www.sitemaps.org/protocol.html).
// A page per day and language adds two a day, so this lasts decades; beyond it the sitemap needs to
// become a sitemap index.
export const MAX_SITEMAP_URLS = 50_000;

export interface SitemapEntry {
  loc: string;
  // YYYY-MM-DD
  lastmod?: string;
}

export function buildSitemap(entries: readonly SitemapEntry[]): string {
  if (entries.length > MAX_SITEMAP_URLS) {
    throw new Error(
      `A sitemap file holds at most ${MAX_SITEMAP_URLS.toLocaleString('en-US')} URLs, got ${entries.length}: split it into a sitemap index`,
    );
  }
  const urls = entries
    .map(({ loc, lastmod }) => `  <url><loc>${escapeHtml(loc)}</loc>${lastmod ? `<lastmod>${escapeHtml(lastmod)}</lastmod>` : ''}</url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

// Everything may be crawled: the app needs /content/ to show a day, and the day pages are the point.
export function buildRobots(siteUrl: string): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`;
}

export interface StaticSiteInput {
  // Canonical origin without a trailing slash.
  siteUrl: string;
  // Days up to and including this date (YYYY-MM-DD) are published, later days are not.
  buildDate: string;
  // Day files in any order, as read from public/content: the date is the file name's.
  days: readonly { date: string; bundle: DailyQuoteBundle | null }[];
  template: PageTemplate;
}

export interface StaticSitePlan {
  // Output files relative to the build folder, e.g. en/day/2026-12-25/index.html.
  pages: { path: string; html: string }[];
  sitemap: string;
  robots: string;
  // The published days, newest first.
  dates: string[];
}

function hasContent(content: LanguageContent | undefined): content is LanguageContent {
  return (
    !!content &&
    (content.quoteOfTheDay?.length ?? 0) + (content.interestingKnowledge?.length ?? 0) + (content.whoWereThey?.length ?? 0) > 0
  );
}

export function planStaticSite({ siteUrl, buildDate, days, template }: StaticSiteInput): StaticSitePlan {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(buildDate)) throw new Error(`The build date must be YYYY-MM-DD, got "${buildDate}"`);

  // Newest first. A file that does not hold its own date, a day after the build date and a day
  // without content in any language get no page.
  const published = days
    .filter(({ date, bundle }) => date <= buildDate && bundle?.date === date)
    .map(({ date, bundle }) => ({
      date,
      bundle: bundle as DailyQuoteBundle,
      languages: LOCALES.map((locale) => locale.code).filter((code) => hasContent(bundle?.languages?.[code])),
    }))
    .filter((day) => day.languages.length > 0)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  // The days with a page in each language, oldest first: a page links to its neighbours in that list.
  const chains = new Map<LanguageCode, string[]>(
    LOCALES.map((locale) => [
      locale.code,
      published
        .filter((day) => day.languages.includes(locale.code))
        .map((day) => day.date)
        .reverse(),
    ]),
  );

  const pages: StaticSitePlan['pages'] = [];
  const entries: SitemapEntry[] = [
    { loc: `${siteUrl}/`, lastmod: published[0]?.date },
    { loc: `${siteUrl}/about/`, lastmod: LEGAL_UPDATED },
    { loc: `${siteUrl}/privacy/`, lastmod: LEGAL_UPDATED },
  ];
  for (const day of published) {
    for (const lang of day.languages) {
      const chain = chains.get(lang) ?? [];
      const at = chain.indexOf(day.date);
      pages.push({
        path: `${dayPagePath(lang, day.date)}index.html`,
        html: renderDayPage({
          siteUrl,
          date: day.date,
          lang,
          content: day.bundle.languages[lang],
          alternates: day.languages,
          previousDate: chain[at - 1] ?? null,
          nextDate: chain[at + 1] ?? null,
          template,
        }),
      });
      entries.push({ loc: `${siteUrl}/${dayPagePath(lang, day.date)}`, lastmod: day.date });
    }
  }

  return { pages, sitemap: buildSitemap(entries), robots: buildRobots(siteUrl), dates: published.map((day) => day.date) };
}
