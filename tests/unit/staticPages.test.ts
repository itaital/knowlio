import { describe, expect, test } from 'vitest';
import { dayPagePath, renderDayPage, type DayPageInput } from '../../i18n/pages/dayPage';
import { THEME_SCRIPT, readTemplate, renderFooter } from '../../i18n/pages/staticPage';
import { MAX_SITEMAP_URLS, buildRobots, buildSitemap, planStaticSite } from '../../i18n/pages/staticSite';
import { LEGAL_UPDATED } from '../../i18n/pages/types';
import { type LanguageCode, formatHebrewCalendarDate } from '../../i18n/translate';
import { TEXT_SIZE_SCALE, TEXT_SIZE_STORAGE_KEY } from '../../services/textSize';
import { THEME_COLORS, THEME_STORAGE_KEY } from '../../services/theme';
import type { DailyQuoteBundle, LanguageContent } from '../../types';

const SITE = 'https://knowlio.example';
const LOVELACE_URL = 'https://en.wikiquote.org/wiki/Ada_Lovelace';
const DARWIN_URL = 'https://en.wikiquote.org/wiki/Charles_Darwin';

// What `vite build` writes to dist/index.html, reduced to the parts the static pages read.
const BUILT_INDEX = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <script>(function () { var base = document.createElement('base'); })();</script>
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Knowlio - Daily Knowledge</title>
    <script type="module" crossorigin src="./assets/index-DPgJ5STb.js"></script>
    <link rel="stylesheet" crossorigin href="./assets/index-e-G5lNk2.css">
    <script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "0123456789abcdef", "spa": true}'></script>
  <link rel="manifest" href="./manifest.json"></head>
  <body class="bg-slate-50 dark:bg-slate-900">
    <div id="root"></div>
  </body>
</html>`;
const template = readTemplate(BUILT_INDEX);

function makeBundle(date: string): DailyQuoteBundle {
  const sources = [
    { id: 'a', author: 'Ada Lovelace', source: 'Notes (1843)', url: LOVELACE_URL },
    { id: 'b', author: 'Marie Curie', source: 'Letter "to" her brother', url: 'javascript:alert(1)' },
    { id: 'c', author: 'Charles Darwin', source: 'The Origin of Species (1859)', url: DARWIN_URL },
  ];
  return {
    date,
    contentVersion: 2,
    languages: {
      en: {
        quoteOfTheDay: [
          `Imagination is the discovering faculty (${date}). - Ada Lovelace`,
          'A <b>bold</b> claim & "more". - Marie Curie',
          'Nothing is more certain. - Charles Darwin',
        ],
        quoteSources: sources,
        interestingKnowledge: [
          { title: `Fact A ${date}`, text: `Text of fact A for ${date}.`, category: 'science' },
          { title: `Fact B ${date}`, text: `Text of fact B for ${date}.`, category: 'space' },
        ],
        whoWereThey: [
          { name: 'Ada Lovelace', bio: 'Ada Lovelace (1815-1852) was an English mathematician.' },
          { name: 'Marie Curie', bio: 'Marie Curie (1867-1934) was a physicist and chemist.' },
          { name: 'Charles Darwin', bio: 'An English naturalist, best known for the theory of evolution.' },
        ],
      },
      he: {
        quoteOfTheDay: [
          `הדמיון הוא כושר הגילוי (${date}). - עדה לאבלייס`,
          'טענה <b>נועזת</b> & "עוד". - מארי קירי',
          'אין דבר ודאי יותר. - צ׳ארלס דרווין',
        ],
        quoteSources: sources,
        interestingKnowledge: [
          { title: `עובדה א ${date}`, text: `טקסט עובדה א ${date}.` },
          { title: `עובדה ב ${date}`, text: `טקסט עובדה ב ${date}.` },
        ],
        whoWereThey: [
          { name: 'עדה לאבלייס', bio: 'עדה לאבלייס (1815-1852) הייתה מתמטיקאית אנגלייה.' },
          { name: 'מארי קירי', bio: 'מארי קירי (1867-1934) הייתה פיזיקאית וכימאית.' },
          { name: 'צ׳ארלס דרווין', bio: 'חוקר טבע אנגלי, ידוע בעיקר בזכות תורת האבולוציה.' },
        ],
      },
    },
  };
}

function shift(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

function page(lang: LanguageCode, overrides: Partial<DayPageInput> = {}, date = '2026-12-25'): string {
  return renderDayPage({
    siteUrl: SITE,
    date,
    lang,
    content: makeBundle(date).languages[lang],
    alternates: ['en', 'he'],
    previousDate: shift(date, -1),
    nextDate: shift(date, 1),
    template,
    ...overrides,
  });
}

const parse = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');
const parseXml = (xml: string): Document => new DOMParser().parseFromString(xml, 'application/xml');
const meta = (doc: Document, selector: string) => doc.querySelector(selector)?.getAttribute('content') ?? null;
const links = (root: ParentNode) => [...root.querySelectorAll('a')].map((a) => [a.textContent?.trim(), a.getAttribute('href')]);

describe('day page (English)', () => {
  test('is a complete document in English that names the day', () => {
    const html = page('en');
    expect(html.trimStart().toLowerCase().startsWith('<!doctype html>')).toBe(true);
    const doc = parse(html);
    expect(doc.documentElement.getAttribute('lang')).toBe('en');
    expect(doc.documentElement.getAttribute('dir')).toBe('ltr');
    expect(doc.title).toBe('Quotes and facts for Friday, December 25, 2026 - Knowlio');
    expect(doc.querySelectorAll('h1')).toHaveLength(1);
    expect(doc.querySelector('h1')?.textContent).toBe('Friday, December 25, 2026');
    expect(doc.querySelector('h1 time')?.getAttribute('datetime')).toBe('2026-12-25');
    const main = doc.querySelector('main#day-page');
    expect(main?.getAttribute('data-date')).toBe('2026-12-25');
    expect(main?.getAttribute('data-lang')).toBe('en');
  });

  test('resolves every relative address against the app root, before anything is loaded', () => {
    const doc = parse(page('en'));
    const base = doc.head.querySelector('base');
    expect(base?.getAttribute('href')).toBe('../../../');
    const loading = [...doc.head.querySelectorAll('[href], [src]')].filter((element) => element !== base);
    expect(loading.length).toBeGreaterThan(0);
    for (const element of loading) {
      expect(base!.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  test('has a title and description of its own for every day and language', () => {
    const pages = [
      parse(page('en')),
      parse(page('he')),
      parse(page('en', {}, '2026-12-26')),
      parse(page('he', {}, '2026-12-26')),
    ];
    const descriptions = pages.map((doc) => meta(doc, 'meta[name="description"]') ?? '');
    expect(new Set(pages.map((doc) => doc.title)).size).toBe(4);
    expect(new Set(descriptions).size).toBe(4);
    for (const description of descriptions) {
      expect(description.length).toBeGreaterThan(60);
      expect(description.length).toBeLessThanOrEqual(160);
    }
    expect(descriptions[0]).toContain('Ada Lovelace');
    expect(descriptions[1]).toContain('עדה לאבלייס');
  });

  test('keeps the description within the search result limit when the authors have long names', () => {
    const long = (name: string) => `${name} ${'Longname '.repeat(7)}`.trim();
    const content = makeBundle('2026-12-25').languages.en;
    content.quoteOfTheDay = ['One. - ' + long('Alpha'), 'Two. - ' + long('Beta'), 'Three. - ' + long('Gamma')];
    const description = meta(parse(page('en', { content })), 'meta[name="description"]') ?? '';
    expect(description.length).toBeLessThanOrEqual(160);
    expect(description.endsWith('…')).toBe(true);
    expect(description).toContain('Alpha');
  });

  test('declares its own canonical address and every language version on the canonical host', () => {
    for (const lang of ['en', 'he'] as const) {
      const doc = parse(page(lang));
      expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`${SITE}/${lang}/day/2026-12-25/`);
      const versions = Object.fromEntries(
        [...doc.querySelectorAll('link[rel="alternate"][hreflang]')].map((link) => [link.getAttribute('hreflang'), link.getAttribute('href')]),
      );
      expect(versions).toEqual({
        en: `${SITE}/en/day/2026-12-25/`,
        he: `${SITE}/he/day/2026-12-25/`,
        'x-default': `${SITE}/en/day/2026-12-25/`,
      });
    }
  });

  test('has Open Graph and Twitter tags that match the page', () => {
    const doc = parse(page('en'));
    expect(meta(doc, 'meta[property="og:type"]')).toBe('article');
    expect(meta(doc, 'meta[property="og:site_name"]')).toBe('Knowlio');
    expect(meta(doc, 'meta[property="og:url"]')).toBe(`${SITE}/en/day/2026-12-25/`);
    expect(meta(doc, 'meta[property="og:title"]')).toBe(doc.title);
    expect(meta(doc, 'meta[property="og:description"]')).toBe(meta(doc, 'meta[name="description"]'));
    expect(meta(doc, 'meta[property="og:locale"]')).toBe('en_US');
    expect(meta(doc, 'meta[property="og:locale:alternate"]')).toBe('he_IL');
    expect(meta(doc, 'meta[property="og:image"]')).toBe(`${SITE}/og-image.png`);
    expect(meta(doc, 'meta[property="og:image:alt"]')).toBeTruthy();
    expect(meta(doc, 'meta[property="article:published_time"]')).toBe('2026-12-25');
    expect(meta(doc, 'meta[name="twitter:card"]')).toBe('summary_large_image');
    expect(meta(doc, 'meta[name="twitter:title"]')).toBe(doc.title);
    expect(meta(doc, 'meta[name="twitter:image"]')).toBe(`${SITE}/og-image.png`);
  });

  test('describes the day with structured data that mirrors the visible content', () => {
    const doc = parse(page('en'));
    const blocks = [...doc.querySelectorAll('script[type="application/ld+json"]')];
    expect(blocks).toHaveLength(1);
    const data = JSON.parse(blocks[0].textContent ?? '');
    expect(data['@context']).toBe('https://schema.org');
    expect(data['@type']).toBe('Article');
    expect(data.headline).toBe('Quotes and facts for Friday, December 25, 2026');
    expect(data.inLanguage).toBe('en');
    expect(data.datePublished).toBe('2026-12-25');
    expect(data.mainEntityOfPage).toEqual({ '@type': 'WebPage', '@id': `${SITE}/en/day/2026-12-25/` });
    expect(data.image).toBe(`${SITE}/og-image.png`);
    expect(data.publisher.name).toBe('Knowlio');
    expect(data.hasPart.map((quote: { '@type': string; creator: { name: string } }) => [quote['@type'], quote.creator.name])).toEqual([
      ['Quotation', 'Ada Lovelace'],
      ['Quotation', 'Marie Curie'],
      ['Quotation', 'Charles Darwin'],
    ]);
    expect(data.hasPart[0]).toMatchObject({
      text: 'Imagination is the discovering faculty (2026-12-25).',
      inLanguage: 'en',
      isBasedOn: LOVELACE_URL,
      citation: 'Notes (1843)',
    });
    // A source that is not an https link never reaches the markup.
    expect(data.hasPart[1].isBasedOn).toBeUndefined();
    expect(data.about[0]).toEqual({ '@type': 'Person', name: 'Ada Lovelace', sameAs: LOVELACE_URL });
    expect(data.about).toHaveLength(3);
  });

  test('shows the quotes with their authors and Wikiquote source links', () => {
    const doc = parse(page('en'));
    expect(doc.querySelector('section[data-section="quotes"] h2')?.textContent).toBe('Quotes of the Day');
    const quotes = [...doc.querySelectorAll('section[data-section="quotes"] figure')];
    expect(quotes).toHaveLength(3);
    expect(quotes[0].querySelector('blockquote')?.textContent?.trim()).toBe('“Imagination is the discovering faculty (2026-12-25).”');
    expect(quotes[0].querySelector('figcaption')?.textContent).toContain('Ada Lovelace');
    const source = quotes[0].querySelector('a');
    expect(source?.getAttribute('href')).toBe(LOVELACE_URL);
    expect(source?.getAttribute('target')).toBe('_blank');
    expect(source?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(source?.textContent).toContain('Source');
    expect(source?.getAttribute('title')).toBe('Source on Wikiquote: Notes (1843)');
    expect(quotes[0].querySelector('cite')?.textContent).toBe('Notes (1843)');
    expect(quotes[0].querySelector('cite')?.getAttribute('lang')).toBeNull();
    // A source link that is not https is left out, like in the app.
    expect(quotes[1].querySelector('a')).toBeNull();
    expect(quotes[1].querySelector('cite')).toBeNull();
    expect(quotes[2].querySelector('a')?.getAttribute('href')).toBe(DARWIN_URL);
  });

  test('shows the facts and the people of the day', () => {
    const doc = parse(page('en'));
    expect(doc.querySelector('section[data-section="facts"] h2')?.textContent).toBe('Interesting Knowledge');
    expect([...doc.querySelectorAll('section[data-section="facts"] h3')].map((h) => h.textContent)).toEqual([
      'Fact A 2026-12-25',
      'Fact B 2026-12-25',
    ]);
    expect(doc.querySelector('section[data-section="facts"]')?.textContent).toContain('Text of fact B for 2026-12-25.');
    expect(doc.querySelector('section[data-section="people"] h2')?.textContent).toBe('Who Were They');
    const people = [...doc.querySelectorAll('section[data-section="people"] p')];
    expect(people).toHaveLength(3);
    expect(people[0].querySelector('strong')?.textContent).toBe('Ada Lovelace');
    expect(people[0].textContent).toContain('was an English mathematician');
    // A biography that does not start with the name gets a "Name:" label.
    expect(people[2].querySelector('strong')?.textContent).toBe('Charles Darwin: ');
  });

  test('leaves out a section the day has no content for', () => {
    const content: LanguageContent = { ...makeBundle('2026-12-25').languages.en, interestingKnowledge: [], whoWereThey: [] };
    const doc = parse(page('en', { content }));
    expect(doc.querySelector('section[data-section="quotes"]')).not.toBeNull();
    expect(doc.querySelector('section[data-section="facts"]')).toBeNull();
    expect(doc.querySelector('section[data-section="people"]')).toBeNull();
  });

  test('opens the day in the app with a clear link at the top and at the end', () => {
    const doc = parse(page('en'));
    const open = [...doc.querySelectorAll('main a[href="./?date=2026-12-25&lang=en"]')];
    expect(open).toHaveLength(2);
    for (const link of open) expect(link.textContent).toContain('Open this day in the app');
    const quotes = doc.querySelector('section[data-section="quotes"]')!;
    expect(quotes.compareDocumentPosition(open[0]) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(quotes.compareDocumentPosition(open[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('links to the neighbouring days, the other language and the app', () => {
    const doc = parse(page('en'));
    expect(doc.querySelector('a[rel="prev"]')?.getAttribute('href')).toBe('en/day/2026-12-24/');
    expect(doc.querySelector('a[rel="next"]')?.getAttribute('href')).toBe('en/day/2026-12-26/');
    expect(doc.querySelector('a[rel="prev"]')?.textContent).toContain('December 24, 2026');
    const other = doc.querySelector('header a[hreflang="he"]');
    expect(other?.getAttribute('href')).toBe('he/day/2026-12-25/');
    expect(other?.getAttribute('lang')).toBe('he');
    expect(other?.textContent?.trim()).toBe('עברית');
    expect(doc.querySelector('header a[href="./?lang=en"]')?.textContent).toContain('Knowlio');

    const edge = parse(page('en', { previousDate: null, nextDate: null }));
    expect(edge.querySelector('a[rel="prev"]')).toBeNull();
    expect(edge.querySelector('a[rel="next"]')).toBeNull();
  });

  test('offers no other language, and no hreflang for it, when the day exists in one language only', () => {
    const doc = parse(page('en', { alternates: ['en'] }));
    expect(doc.querySelector('header a[hreflang]')).toBeNull();
    expect([...doc.querySelectorAll('link[rel="alternate"][hreflang]')].map((link) => link.getAttribute('hreflang'))).toEqual([
      'en',
      'x-default',
    ]);
    expect(meta(doc, 'meta[property="og:locale:alternate"]')).toBeNull();
  });

  test('needs no JavaScript: it has no app script and no empty root', () => {
    const doc = parse(page('en'));
    expect(doc.querySelector('script[type="module"]')).toBeNull();
    expect(doc.querySelector('#root')).toBeNull();
    expect(doc.querySelector('link[rel="stylesheet"]')?.getAttribute('href')).toBe('./assets/index-e-G5lNk2.css');
    expect(doc.querySelector('link[rel="manifest"]')?.getAttribute('href')).toBe('./manifest.json');
    const kinds = [...doc.querySelectorAll('script')].map((script) =>
      script.hasAttribute('src') ? 'external' : (script.getAttribute('type') ?? 'inline'),
    );
    expect(kinds.sort()).toEqual(['application/ld+json', 'external', 'inline']);
  });

  test('escapes everything that comes from the content', () => {
    const content = makeBundle('2026-12-25').languages.en;
    content.quoteOfTheDay[0] = '</script><img src=x onerror=alert(1)> - Eve "<b>"';
    content.interestingKnowledge[0].title = '<script>alert(1)</script>';
    const html = page('en', { content });
    const doc = parse(html);
    expect(doc.querySelector('main script')).toBeNull();
    expect(doc.querySelector('main img')).toBeNull();
    expect(doc.querySelector('section[data-section="facts"] h3')?.textContent).toBe('<script>alert(1)</script>');
    expect(doc.querySelector('figcaption')?.textContent).toContain('Eve "<b>"');
    // Only the theme script, the structured data and the analytics script exist.
    expect(doc.querySelectorAll('script')).toHaveLength(3);
    expect(html.match(/<\/script>/g)).toHaveLength(3);
    const data = JSON.parse(doc.querySelector('script[type="application/ld+json"]')?.textContent ?? '');
    expect(data.hasPart[0].text).toBe('</script><img src=x onerror=alert(1)>');
  });
});

describe('day page (Hebrew)', () => {
  test('is right to left and written in Hebrew', () => {
    const doc = parse(page('he'));
    expect(doc.documentElement.getAttribute('lang')).toBe('he');
    expect(doc.documentElement.getAttribute('dir')).toBe('rtl');
    expect(doc.title).toBe('ציטוטים ועובדות ליום שישי, 25 בדצמבר 2026 - Knowlio');
    expect(doc.querySelector('h1')?.textContent).toBe('יום שישי, 25 בדצמבר 2026');
    expect(doc.querySelector('h2')?.textContent).toBe('ציטוטים יומיים');
    expect(meta(doc, 'meta[property="og:locale"]')).toBe('he_IL');
    expect(meta(doc, 'meta[property="og:locale:alternate"]')).toBe('en_US');
    expect(meta(doc, 'meta[name="description"]')).toContain('הידע היומי של Knowlio ל-25 בדצמבר 2026');
    const data = JSON.parse(doc.querySelector('script[type="application/ld+json"]')?.textContent ?? '');
    expect(data.inLanguage).toBe('he');
    expect(data.hasPart[0].creator.name).toBe('עדה לאבלייס');
  });

  test('shows the Hebrew-calendar date under the day heading', () => {
    const hebrewDate = formatHebrewCalendarDate('2026-12-25');
    expect(hebrewDate).not.toBe('');
    expect(parse(page('he')).querySelector('main')?.textContent).toContain(hebrewDate);
    expect(parse(page('en')).querySelector('main')?.textContent).not.toContain(hebrewDate);
  });

  test('keeps the quote marks, the English citation and the links in the right direction', () => {
    const doc = parse(page('he'));
    const quote = doc.querySelector('section[data-section="quotes"] blockquote');
    expect(quote?.textContent?.trim()).toBe('״הדמיון הוא כושר הגילוי (2026-12-25).״');
    const cite = doc.querySelector('section[data-section="quotes"] cite');
    expect(cite?.textContent).toBe('Notes (1843)');
    expect(cite?.getAttribute('lang')).toBe('en');
    expect(cite?.getAttribute('dir')).toBe('ltr');
    expect(doc.querySelector('section[data-section="quotes"] a')?.getAttribute('title')).toBe('המקור בוויקיציטוט האנגלי: Notes (1843)');
    expect(doc.querySelector('section[data-section="quotes"] a')?.textContent).toContain('מקור (באנגלית)');
  });

  test('opens the day in the app in Hebrew and links to the English page', () => {
    const doc = parse(page('he'));
    const open = [...doc.querySelectorAll('main a[href="./?date=2026-12-25&lang=he"]')];
    expect(open).toHaveLength(2);
    expect(open[0].textContent).toContain('פתיחת היום באפליקציה');
    expect(doc.querySelector('a[rel="prev"]')?.getAttribute('href')).toBe('he/day/2026-12-24/');
    const other = doc.querySelector('header a[hreflang="en"]');
    expect(other?.getAttribute('href')).toBe('en/day/2026-12-25/');
    expect(other?.textContent?.trim()).toBe('English');
  });
});

describe('Wikiquote credit', () => {
  test('is in the HTML of every day page, with links and the licence', () => {
    const expected = {
      en: ['Quotes:', 'Wikiquote'],
      he: ['ציטוטים:', 'ויקיציטוט'],
    } as const;
    for (const lang of ['en', 'he'] as const) {
      const footer = parse(page(lang)).querySelector('footer')!;
      expect(footer.textContent).toContain(expected[lang][0]);
      expect(links(footer)).toContainEqual([expected[lang][1], 'https://en.wikiquote.org']);
      expect(links(footer)).toContainEqual(['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/']);
      for (const link of footer.querySelectorAll('a[href^="https://"]')) {
        expect(link.getAttribute('rel')).toBe('noopener noreferrer');
        expect(link.getAttribute('target')).toBe('_blank');
      }
      expect(footer.querySelector('a[href^="https://creativecommons.org"]')?.getAttribute('dir')).toBe('ltr');
      expect(footer.textContent).toContain('© 2026 Knowlio');
      expect(links(footer).filter(([, href]) => !href?.startsWith('https://'))).toEqual(
        lang === 'en'
          ? [['About', 'about/?lang=en'], ['Privacy policy', 'privacy/?lang=en']]
          : [['אודות', 'about/?lang=he'], ['מדיניות פרטיות', 'privacy/?lang=he']],
      );
    }
  });

  test('is in both languages in the footer of the stacked About and Privacy pages', () => {
    const doc = parse(`<body>${renderFooter({ languages: ['en', 'he'], year: 2026 })}</body>`);
    const blocks = [...doc.querySelectorAll('footer > [lang]')];
    expect(blocks.map((block) => [block.getAttribute('lang'), block.getAttribute('dir')])).toEqual([
      ['en', 'ltr'],
      ['he', 'rtl'],
    ]);
    expect(links(blocks[0])).toContainEqual(['Wikiquote', 'https://en.wikiquote.org']);
    expect(links(blocks[0])).toContainEqual(['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/']);
    expect(links(blocks[1])).toContainEqual(['ויקיציטוט', 'https://en.wikiquote.org']);
    expect(links(blocks[1])).toContainEqual(['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/']);
    // Internal links stay relative to the app root, so the markup carries no host of its own.
    expect(links(doc.body).filter(([, href]) => !href?.startsWith('https://')).map(([, href]) => href)).toEqual([
      'about/?lang=en',
      'privacy/?lang=en',
      'about/?lang=he',
      'privacy/?lang=he',
    ]);
  });
});

describe('page template', () => {
  test('takes the stylesheet, the manifest and the analytics script from the built index.html', () => {
    expect(template.stylesheets).toEqual(['<link rel="stylesheet" crossorigin href="./assets/index-e-G5lNk2.css">']);
    expect(template.manifest).toBe('<link rel="manifest" href="./manifest.json">');
    expect(template.beacon).toContain('https://static.cloudflareinsights.com/beacon.min.js');
    expect(template.beacon).toContain('"token": "0123456789abcdef"');
  });

  test('works without a manifest or analytics, but not without a stylesheet', () => {
    const bare = readTemplate('<html><head><link rel="stylesheet" href="./a.css"></head></html>');
    expect(bare).toEqual({ stylesheets: ['<link rel="stylesheet" href="./a.css">'], manifest: '', beacon: '' });
    expect(() => readTemplate('<html><head><title>x</title></head></html>')).toThrow(/stylesheet/);
  });

  test('applies the saved theme and text size like index.html does', () => {
    const bar = document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'theme-color', content: THEME_COLORS.light }));
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify('dark'));
      localStorage.setItem(TEXT_SIZE_STORAGE_KEY, JSON.stringify('large'));
      new Function(THEME_SCRIPT)();
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(document.documentElement.style.getPropertyValue('--reading-scale')).toBe(TEXT_SIZE_SCALE.large);
      expect(bar.getAttribute('content')).toBe(THEME_COLORS.dark);

      document.documentElement.classList.remove('dark');
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify('light'));
      localStorage.setItem(TEXT_SIZE_STORAGE_KEY, JSON.stringify('xlarge'));
      new Function(THEME_SCRIPT)();
      expect(document.documentElement.classList.contains('dark')).toBe(false);
      expect(document.documentElement.style.getPropertyValue('--reading-scale')).toBe(TEXT_SIZE_SCALE.xlarge);
    } finally {
      bar.remove();
    }
  });

  test('survives a broken saved value', () => {
    localStorage.setItem(THEME_STORAGE_KEY, '{broken');
    expect(() => new Function(THEME_SCRIPT)()).not.toThrow();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });
});

describe('sitemap and robots.txt', () => {
  test('lists absolute addresses with their last modification dates, escaped for XML', () => {
    const xml = buildSitemap([{ loc: `${SITE}/`, lastmod: '2026-12-26' }, { loc: `${SITE}/search?a=1&b=2` }]);
    const doc = parseXml(xml);
    expect(doc.querySelector('parsererror')).toBeNull();
    expect(doc.documentElement.localName).toBe('urlset');
    expect(doc.documentElement.namespaceURI).toBe('http://www.sitemaps.org/schemas/sitemap/0.9');
    const urls = [...doc.getElementsByTagName('url')];
    expect(urls[0].getElementsByTagName('loc')[0].textContent).toBe(`${SITE}/`);
    expect(urls[0].getElementsByTagName('lastmod')[0].textContent).toBe('2026-12-26');
    expect(urls[1].getElementsByTagName('loc')[0].textContent).toBe(`${SITE}/search?a=1&b=2`);
    expect(urls[1].getElementsByTagName('lastmod')).toHaveLength(0);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('a=1&amp;b=2');
  });

  test('refuses more addresses than one sitemap file may hold', () => {
    const entries = Array.from({ length: MAX_SITEMAP_URLS + 1 }, (_, i) => ({ loc: `${SITE}/${i}/` }));
    expect(() => buildSitemap(entries)).toThrow(/50,000/);
    expect(() => buildSitemap(entries.slice(0, MAX_SITEMAP_URLS))).not.toThrow();
  });

  test('robots.txt lets every crawler in and names the sitemap on the canonical host', () => {
    expect(buildRobots(SITE)).toBe(`User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
  });
});

describe('static site plan', () => {
  const DAYS = Array.from({ length: 14 }, (_, i) => shift('2026-12-24', i)).map((date) => ({ date, bundle: makeBundle(date) }));
  const plan = (buildDate: string, days = DAYS) => planStaticSite({ siteUrl: SITE, buildDate, days, template });
  const sitemapEntries = (xml: string) =>
    [...parseXml(xml).getElementsByTagName('url')].map((url) => ({
      loc: url.getElementsByTagName('loc')[0].textContent,
      lastmod: url.getElementsByTagName('lastmod')[0]?.textContent ?? null,
    }));

  test('writes a page per language for every day up to the build date, and none after it', () => {
    const result = plan('2026-12-26');
    expect(result.pages.map((p) => p.path).sort()).toEqual([
      'en/day/2026-12-24/index.html',
      'en/day/2026-12-25/index.html',
      'en/day/2026-12-26/index.html',
      'he/day/2026-12-24/index.html',
      'he/day/2026-12-25/index.html',
      'he/day/2026-12-26/index.html',
    ]);
    expect(result.dates).toEqual(['2026-12-26', '2026-12-25', '2026-12-24']);
    expect(dayPagePath('he', '2026-12-26')).toBe('he/day/2026-12-26/');
  });

  test('publishes a day on its own date and never before it', () => {
    expect(plan('2026-12-23').pages).toEqual([]);
    expect(plan('2026-12-24').dates).toEqual(['2026-12-24']);
    expect(plan('2026-12-31').dates).toHaveLength(8);
    expect(plan('2027-01-06').dates).toHaveLength(14);
    expect(plan('2030-01-01').dates).toHaveLength(14);
  });

  test('links each page to the neighbouring published days only', () => {
    const pages = new Map(plan('2026-12-26').pages.map((p) => [p.path, parse(p.html)]));
    const newest = pages.get('en/day/2026-12-26/index.html')!;
    expect(newest.querySelector('a[rel="prev"]')?.getAttribute('href')).toBe('en/day/2026-12-25/');
    expect(newest.querySelector('a[rel="next"]')).toBeNull();
    const oldest = pages.get('he/day/2026-12-24/index.html')!;
    expect(oldest.querySelector('a[rel="prev"]')).toBeNull();
    expect(oldest.querySelector('a[rel="next"]')?.getAttribute('href')).toBe('he/day/2026-12-25/');
  });

  test('lists the home page, About, Privacy and every published day in both languages', () => {
    expect(sitemapEntries(plan('2026-12-25').sitemap)).toEqual([
      { loc: `${SITE}/`, lastmod: '2026-12-25' },
      { loc: `${SITE}/about/`, lastmod: LEGAL_UPDATED },
      { loc: `${SITE}/privacy/`, lastmod: LEGAL_UPDATED },
      { loc: `${SITE}/en/day/2026-12-25/`, lastmod: '2026-12-25' },
      { loc: `${SITE}/he/day/2026-12-25/`, lastmod: '2026-12-25' },
      { loc: `${SITE}/en/day/2026-12-24/`, lastmod: '2026-12-24' },
      { loc: `${SITE}/he/day/2026-12-24/`, lastmod: '2026-12-24' },
    ]);
  });

  test('lists only the fixed pages before the first day is published', () => {
    expect(sitemapEntries(plan('2026-12-23').sitemap)).toEqual([
      { loc: `${SITE}/`, lastmod: null },
      { loc: `${SITE}/about/`, lastmod: LEGAL_UPDATED },
      { loc: `${SITE}/privacy/`, lastmod: LEGAL_UPDATED },
    ]);
  });

  test('never lists a future day, and has a page for everything it lists', () => {
    for (const buildDate of ['2026-12-24', '2026-12-29', '2027-01-06']) {
      const result = plan(buildDate);
      const dayLocs = sitemapEntries(result.sitemap)
        .map((entry) => entry.loc ?? '')
        .filter((loc) => loc.includes('/day/'));
      expect(dayLocs).toHaveLength(result.pages.length);
      for (const loc of dayLocs) {
        const [, lang, date] = /\/(en|he)\/day\/(\d{4}-\d{2}-\d{2})\/$/.exec(loc) ?? [];
        expect(date <= buildDate).toBe(true);
        expect(result.pages.map((p) => p.path)).toContain(`${lang}/day/${date}/index.html`);
      }
    }
  });

  test('uses one canonical host everywhere: every canonical address is in the sitemap and no other host appears', () => {
    const result = plan('2026-12-27');
    const locs = new Set(sitemapEntries(result.sitemap).map((entry) => entry.loc));
    const allowed = new Set([
      'knowlio.example',
      'en.wikiquote.org',
      'creativecommons.org',
      'static.cloudflareinsights.com',
      'schema.org',
    ]);
    for (const { html } of result.pages) {
      expect(locs.has(parse(html).querySelector('link[rel="canonical"]')?.getAttribute('href') ?? '')).toBe(true);
      for (const [url] of html.matchAll(/https?:\/\/[^\s"'<>\\]+/g)) {
        expect(allowed.has(new URL(url).host), url).toBe(true);
      }
      expect(html).not.toContain('github.io');
    }
    expect(result.sitemap).not.toContain('github.io');
  });

  test('skips the language a day has no content for, without breaking the other language', () => {
    const days = DAYS.map((day) => {
      if (day.date !== '2026-12-25') return day;
      const bundle = makeBundle(day.date);
      delete bundle.languages.he;
      return { date: day.date, bundle };
    });
    const result = plan('2026-12-26', days);
    const paths = result.pages.map((p) => p.path);
    expect(paths).toContain('en/day/2026-12-25/index.html');
    expect(paths).not.toContain('he/day/2026-12-25/index.html');
    expect(sitemapEntries(result.sitemap).map((entry) => entry.loc)).not.toContain(`${SITE}/he/day/2026-12-25/`);
    const en = parse(result.pages.find((p) => p.path === 'en/day/2026-12-25/index.html')!.html);
    expect(en.querySelector('header a[hreflang]')).toBeNull();
    // The Hebrew chain jumps over the missing day.
    const he = parse(result.pages.find((p) => p.path === 'he/day/2026-12-26/index.html')!.html);
    expect(he.querySelector('a[rel="prev"]')?.getAttribute('href')).toBe('he/day/2026-12-24/');
  });

  test('skips a day whose file does not belong to its date and a day without any content', () => {
    const days = [
      { date: '2026-12-24', bundle: makeBundle('2026-12-31') },
      { date: '2026-12-25', bundle: { date: '2026-12-25', languages: {} } },
      { date: '2026-12-26', bundle: makeBundle('2026-12-26') },
    ];
    const result = plan('2026-12-31', days);
    expect(result.dates).toEqual(['2026-12-26']);
  });
});
