import type { MessageKey } from '../types';
import { type LanguageCode, getLocale, translate } from '../translate';
import { escapeHtml } from './render';

// Shared parts of the static pages that vite.config.ts writes next to the app: the day pages and the
// footer of the About and Privacy pages. Pure strings, no browser APIs.

// What a standalone page (without the app's script) needs from the built index.html: its hashed
// stylesheet, the manifest link and, when configured, the analytics script.
export interface PageTemplate {
  stylesheets: string[];
  manifest: string;
  beacon: string;
}

export function readTemplate(indexHtml: string): PageTemplate {
  const stylesheets = indexHtml.match(/<link\b[^>]*\brel=["']stylesheet["'][^>]*>/g) ?? [];
  if (stylesheets.length === 0) throw new Error('index.html has no stylesheet link: the static pages would be unstyled');
  return {
    stylesheets,
    manifest: indexHtml.match(/<link\b[^>]*\brel=["']manifest["'][^>]*>/)?.[0] ?? '',
    beacon: indexHtml.match(/<script\b[^>]*static\.cloudflareinsights\.com[^>]*><\/script>/)?.[0] ?? '',
  };
}

// Browser bar color of the light theme (services/theme.ts THEME_COLORS.light).
export const LIGHT_THEME_COLOR = '#4f46e5';

// The saved theme and text size, applied before the first paint like the script in index.html.
// The keys and values are the ones in services/theme.ts and services/textSize.ts (a unit test
// compares them).
export const THEME_SCRIPT = `(function () {
  try {
    var root = document.documentElement;
    if (JSON.parse(localStorage.getItem('knowlio-theme')) === 'dark') {
      root.classList.add('dark');
      var bar = document.querySelector('meta[name="theme-color"]');
      if (bar) bar.setAttribute('content', '#0f172a');
    }
    var scales = { large: '1.15', xlarge: '1.3' };
    var size = JSON.parse(localStorage.getItem('knowlio-text-size'));
    if (scales[size]) root.style.setProperty('--reading-scale', scales[size]);
  } catch (e) {}
})();`;

const FOOTER_LINK = 'inline-flex items-center justify-center min-h-11 min-w-11 underline-offset-2 hover:underline';
const CREDIT_LINK = 'underline underline-offset-2';

// Same content as the footer of the app (App.tsx): About and Privacy, the Wikiquote CC BY-SA 4.0
// credit, the copyright line. The links to our own pages are relative to the app root (the pages
// have a <base>) and carry the language, so the app opens in the language of the page.
function footerBlock(lang: LanguageCode, year: number): string {
  const text = (key: MessageKey, params?: Record<string, string | number>) => escapeHtml(translate(lang, key, params));
  return (
    `<div lang="${lang}" dir="${getLocale(lang).dir}" class="space-y-2">` +
    `<nav aria-label="${text('settings.links')}" class="flex justify-center gap-4">` +
    `<a href="about/?lang=${lang}" class="${FOOTER_LINK}">${text('footer.about')}</a>` +
    `<a href="privacy/?lang=${lang}" class="${FOOTER_LINK}">${text('footer.privacy')}</a>` +
    `</nav>` +
    `<p>${text('footer.quotes')} ` +
    `<a href="https://en.wikiquote.org" target="_blank" rel="noopener noreferrer" class="${CREDIT_LINK}">${text('footer.wikiquote')}</a>, ` +
    `<a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer" dir="ltr" class="${CREDIT_LINK}">CC BY-SA 4.0</a>` +
    `</p>` +
    `<p>${text('footer.rights', { year })}</p>` +
    `</div>`
  );
}

// One block per language: a day page shows its own language, the About and Privacy pages both.
export function renderFooter({ languages, year }: { languages: readonly LanguageCode[]; year: number }): string {
  return `<footer class="text-center p-4 text-slate-600 dark:text-slate-400 text-sm space-y-4">${languages
    .map((lang) => footerBlock(lang, year))
    .join('')}</footer>`;
}
