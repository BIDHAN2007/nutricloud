import { defineConfig } from '@playwright/test';

// Reuse the cached Chromium (v1200) instead of requiring the matching build.
const CHROMIUM = `${process.env.HOME}/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome`;

export default defineConfig({
  testDir: './tests/e2e',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    viewport: { width: 1280, height: 800 },
    screenshot: 'only-on-failure',
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: 'npx next start -p 3000', url: 'http://localhost:3000', reuseExistingServer: true, timeout: 120_000 },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', launchOptions: { executablePath: CHROMIUM } } },
  ],
});
