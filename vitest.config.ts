import path from 'node:path';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Component and service tests run in a real browser (Chrome through Playwright).
// PLAYWRIGHT_CHANNEL=chromium uses Playwright's own browser instead (npx playwright install chromium).
const channel = process.env.PLAYWRIGHT_CHANNEL ?? 'chrome';

export default defineConfig({
  plugins: [react()],
  define: {
    __SITE_URL__: JSON.stringify('https://knowlio.test'),
  },
  // No .env files: tests always see the default configuration (no Firebase, form or analytics).
  envDir: path.resolve(__dirname, 'tests/unit'),
  resolve: {
    alias: {
      'virtual:pwa-register/react': path.resolve(__dirname, 'tests/unit/stubs/pwaRegister.ts'),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/unit/setup.ts'],
    restoreMocks: true,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({ launchOptions: { channel: channel === 'chromium' ? undefined : channel } }),
      instances: [{ browser: 'chromium' }],
    },
  },
});
