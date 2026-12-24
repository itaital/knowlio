import path from 'path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { resolvePagesBasePath, resolveSiteUrl } from './scripts/site.mjs';

// Used for Open Graph/Twitter tags and the canonical link.
const siteUrl = resolveSiteUrl();
// Used by the <base> script in index.html.
const pagesBasePath = resolvePagesBasePath();

const APP_NAME = 'Knowlio - Daily Knowledge';
const APP_DESCRIPTION =
  'Three short cards every day: quotes, interesting knowledge and notable people from history. In English and Hebrew, and it works offline.';
const THEME_COLOR = '#4f46e5';
const BACKGROUND_COLOR = '#f8fafc';

function siteMetadata(): Plugin {
  return {
    name: 'knowlio-site-metadata',
    transformIndexHtml(html) {
      return html
        .replaceAll('%SITE_URL%', siteUrl)
        .replaceAll('%APP_DESCRIPTION%', APP_DESCRIPTION)
        .replaceAll('%PAGES_BASE_PATH%', pagesBasePath);
    },
  };
}

export default defineConfig({
  // Relative base: the same build works at / (Firebase Hosting) and /knowlio/ (GitHub Pages);
  // the <base> script in index.html keeps it working at deeper paths.
  base: './',
  server: {
    port: 3000,
    host: '0.0.0.0',
  },
  plugins: [
    react(),
    siteMetadata(),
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
        // Daily content is cached at runtime (network first); large marketing images are not needed offline.
        globIgnores: ['content/**', 'screenshots/**', 'og-image.png', '.well-known/**'],
      },
      manifest: {
        id: './',
        start_url: './',
        scope: './',
        name: APP_NAME,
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
});
