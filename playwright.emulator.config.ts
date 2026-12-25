import { defineConfig, devices } from '@playwright/test';

// The push notification flow against the Firebase emulators (npm run test:emulators starts them).
// The app is built in "emulator" mode (.env.emulator) into dist-emulator/.
const channel = process.env.PLAYWRIGHT_CHANNEL ?? 'chrome';
const PORT = 4175;

export default defineConfig({
  testDir: 'tests/emulator-e2e',
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  outputDir: 'test-results/emulator',
  use: {
    ...devices['Desktop Chrome'],
    channel: channel === 'chromium' ? undefined : channel,
    baseURL: `http://localhost:${PORT}`,
    locale: 'he-IL',
    timezoneId: 'Asia/Jerusalem',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npx vite build --mode emulator --outDir dist-emulator && npx vite preview --outDir dist-emulator --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
