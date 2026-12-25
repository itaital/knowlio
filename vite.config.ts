import path from 'path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { resolvePagesBasePath, resolveSiteUrl } from './scripts/site.mjs';
import { LOCALES, formatDateKey, translate } from './i18n/translate';
import { LEGAL_PAGES } from './i18n/pages';
import { escapeHtml, renderLegalArticle } from './i18n/pages/render';
import { LEGAL_UPDATED, type LegalPageKind } from './i18n/pages/types';

// Used for Open Graph/Twitter tags, the canonical link, share images and the legal pages.
const siteUrl = resolveSiteUrl();
// Used by the <base> script in index.html.
const pagesBasePath = resolvePagesBasePath();

const APP_TITLE = 'Knowlio - Daily Knowledge';
const APP_DESCRIPTION =
  'Three short cards every day: quotes, interesting knowledge and notable people from history. In English and Hebrew, and it works offline.';
const THEME_COLOR = '#4f46e5';
const BACKGROUND_COLOR = '#f8fafc';
const GITHUB_ISSUES_URL = 'https://github.com/itaital/knowlio/issues';

function siteMetadata(analyticsToken: string): Plugin {
  // Cloudflare Web Analytics (cookieless). Only added when VITE_CF_ANALYTICS_TOKEN is set.
  const beacon = /^[A-Za-z0-9]{16,64}$/.test(analyticsToken)
    ? `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${analyticsToken}", "spa": true}'></script>`
    : '';
  if (analyticsToken && !beacon) console.warn('VITE_CF_ANALYTICS_TOKEN is not a valid token; analytics are off.');
  return {
    name: 'knowlio-site-metadata',
    transformIndexHtml(html) {
      return html
        .replaceAll('%SITE_URL%', siteUrl)
        .replaceAll('%APP_DESCRIPTION%', APP_DESCRIPTION)
        .replaceAll('%PAGES_BASE_PATH%', pagesBasePath)
        .replace('</body>', `${beacon ? `  ${beacon}\n  ` : ''}</body>`);
    },
  };
}

// Writes about/index.html and privacy/index.html: the app's index.html with the page already
// rendered (English and Hebrew) inside #root, its own title, description and canonical URL.
// Crawlers and store reviewers see the text without running JavaScript; in a browser the app
// starts and shows the same page.
function legalPages(contactEmail: string): Plugin {
  return {
    name: 'knowlio-legal-pages',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const index = bundle['index.html'];
      if (!index || index.type !== 'asset') return;
      const html = String(index.source);
      for (const kind of ['about', 'privacy'] as LegalPageKind[]) {
        const articles = LOCALES.map((locale) =>
          renderLegalArticle(
            LEGAL_PAGES[locale.code][kind],
            {
              lang: locale.code,
              dir: locale.dir,
              updatedLabel: translate(locale.code, 'legal.lastUpdated', {
                date: formatDateKey(locale.code, LEGAL_UPDATED),
              }),
              siteUrl,
              privacyUrl: 'privacy/',
              contactEmail,
              contactFallback: LEGAL_PAGES[locale.code].contactFallback,
              githubIssuesUrl: GITHUB_ISSUES_URL,
            },
            1,
          ),
        ).join('');
        const page = LEGAL_PAGES.en[kind];
        const body = `<div class="min-h-screen bg-slate-50 dark:bg-slate-900 font-sans"><main class="max-w-3xl mx-auto p-4 sm:p-6 md:p-8 space-y-8">${articles}</main></div>`;
        // Point the page's own canonical and og:url at this page (before the article is inserted,
        // so the article's link to the app home page stays as it is).
        const template = html.replaceAll(`"${siteUrl}/"`, `"${siteUrl}/${kind}/"`);
        const source = template
          // A static <base> (the first one wins) so the preload scanner already fetches assets from the
          // app root: "../" is "/" on Firebase Hosting and "/knowlio/" on GitHub Pages.
          .replace('<meta charset="UTF-8" />', '<meta charset="UTF-8" />\n    <base href="../" />')
          .replaceAll(APP_TITLE, `${escapeHtml(page.title)} - Knowlio`)
          .replaceAll(APP_DESCRIPTION, escapeHtml(page.description))
          .replace('<div id="root"></div>', () => `<div id="root">${body}</div>`);
        if (!source.includes('<div id="root"><div') || !source.includes('<base href="../" />')) {
          this.error('index.html must contain <meta charset="UTF-8" /> and an empty <div id="root"></div>');
        }
        this.emitFile({ type: 'asset', fileName: `${kind}/index.html`, source });
      }

      const pages = ['', 'about/', 'privacy/'];
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages
          .map((page) => `  <url><loc>${escapeHtml(`${siteUrl}/${page}`)}</loc></url>`)
          .join('\n')}\n</urlset>\n`,
      });
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`,
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');

  return {
    // Relative base: the same build works at / (Firebase Hosting) and /knowlio/ (GitHub Pages);
    // the <base> script in index.html keeps it working at deeper paths.
    base: './',
    define: {
      __SITE_URL__: JSON.stringify(siteUrl),
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
    },
    build: {
      rollupOptions: {
        output: {
          // The Firebase SDK is only needed to turn push notifications on or off; it is loaded on
          // demand and not precached by the service worker.
          manualChunks(id) {
            if (/[\\/]node_modules[\\/](@firebase|firebase)[\\/]/.test(id)) return 'firebase';
            return undefined;
          },
        },
      },
    },
    plugins: [
      react(),
      siteMetadata((env.VITE_CF_ANALYTICS_TOKEN ?? '').trim()),
      legalPages((env.VITE_CONTACT_EMAIL ?? '').trim()),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: '.',
        // Same URL as the hand-written worker it replaces, so existing installs update in place.
        filename: 'service-worker.ts',
        registerType: 'prompt',
        injectRegister: false,
        manifestFilename: 'manifest.json',
        // The glob below already precaches the icons.
        includeManifestIcons: false,
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
          // Daily content is cached at runtime (network first); large marketing images and the
          // on-demand Firebase SDK are not needed offline.
          globIgnores: ['content/**', 'screenshots/**', 'og-image.png', '.well-known/**', 'assets/firebase-*.js'],
        },
        manifest: {
          id: './',
          start_url: './',
          scope: './',
          name: APP_TITLE,
          short_name: 'Knowlio',
          description: APP_DESCRIPTION,
          lang: 'en',
          dir: 'ltr',
          categories: ['education', 'books', 'lifestyle'],
          display: 'standalone',
          theme_color: THEME_COLOR,
          background_color: BACKGROUND_COLOR,
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          ],
          screenshots: [
            {
              src: 'screenshots/narrow-en.png',
              sizes: '1080x1920',
              type: 'image/png',
              form_factor: 'narrow',
              label: 'Today in English: quotes, interesting knowledge and notable people',
            },
            {
              src: 'screenshots/narrow-he.png',
              sizes: '1080x1920',
              type: 'image/png',
              form_factor: 'narrow',
              label: 'היום בעברית: ציטוטים, פינת הידע ומי הם היו',
            },
          ],
        },
        devOptions: { enabled: false },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
  };
});
