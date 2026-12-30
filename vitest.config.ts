import path from 'node:path';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Component and service tests run in a real browser (Chrome through Playwright).
// PLAYWRIGHT_CHANNEL=chromium uses Playwright's own browser instead (npx playwright install chromium).
const channel = process.env.PLAYWRIGHT_CHANNEL ?? 'chrome';

// Runs with the optional features configured, like the deployed app (made-up values).
const CONFIGURED_TESTS = 'tests/unit/configured.test.tsx';
const CONFIGURED_ENV = {
  VITE_REPORT_FORM_URL:
    'https://docs.google.com/forms/d/e/1FAIpQLSdTEST-ONLY-not-a-real-form/viewform?usp=pp_url&entry.1000001=DATE&entry.1000002=LANGUAGE&entry.1000003=TYPE&entry.1000004=TEXT',
};

// Push notifications turned on with made-up Firebase values; the Firebase client is mocked.
const PUSH_TESTS = 'tests/unit/push.test.ts';
const PUSH_ENV = {
  VITE_FIREBASE_API_KEY: 'unit-test-key',
  VITE_FIREBASE_APP_ID: '1:123:web:unit-test',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123',
  VITE_FIREBASE_VAPID_KEY: 'unit-test-vapid-key',
};

export default defineConfig({
  plugins: [react()],
  define: {
    __SITE_URL__: JSON.stringify('https://knowlio.test'),
  },
  // Tests never see the real configuration, also in the deploy job, which passes the production
  // VITE_* variables to `npm test`: no .env files, and a prefix no variable uses, so Vite exposes
  // none from the environment. The "default" project runs without any (no Firebase, form, contact
  // or analytics); the "configured" project sets CONFIGURED_ENV and the "push" project PUSH_ENV.
  envDir: path.resolve(__dirname, 'tests/unit'),
  envPrefix: 'KNOWLIO_UNIT_TESTS_NO_ENV_',
  resolve: {
    alias: {
      'virtual:pwa-register/react': path.resolve(__dirname, 'tests/unit/stubs/pwaRegister.ts'),
    },
  },
  test: {
    setupFiles: ['tests/unit/setup.ts'],
    restoreMocks: true,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({ launchOptions: { channel: channel === 'chromium' ? undefined : channel } }),
      instances: [{ browser: 'chromium' }],
    },
    projects: [
      { extends: true, test: { name: 'default', include: ['tests/unit/**/*.test.{ts,tsx}'], exclude: [CONFIGURED_TESTS, PUSH_TESTS] } },
      { extends: true, test: { name: 'configured', include: [CONFIGURED_TESTS], env: CONFIGURED_ENV } },
      { extends: true, test: { name: 'push', include: [PUSH_TESTS], env: PUSH_ENV } },
    ],
  },
});
