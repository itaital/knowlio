import { defineConfig, devices } from '@playwright/test';

// End-to-end tests of the production build (npm run build first), served by `vite preview` at /.
// Uses the installed Google Chrome; PLAYWRIGHT_CHANNEL=chromium uses Playwright's own browser
// instead (npx playwright install chromium).
const channel = process.env.PLAYWRIGHT_CHANNEL ?? 'chrome';
const PORT = 4173;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  outputDir: 'test-results',
  use: {
    ...devices['Desktop Chrome'],
    channel: channel === 'chromium' ? undefined : channel,
    baseURL: `http://localhost:${PORT}`,
    locale: 'en-US',
    timezoneId: 'UTC',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
