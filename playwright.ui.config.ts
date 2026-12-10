import { defineConfig, devices } from '@playwright/test';

/**
 * Isolated UI verification config.
 *
 * Separate from `playwright.config.ts` on purpose: that one starts the API and a
 * database and seeds a demo dataset. This one starts only the web dev server and
 * intercepts every `/api/**` call in the browser, so the verification needs no
 * database, no session and no backend — and cannot touch a real pilot dataset.
 */

const PORT = process.env.UI_WEB_PORT ?? '5199';
const WEB_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './e2e-ui',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: WEB_URL,
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // The container ships a system chromium; downloading Playwright's own
        // build would need network access this verification should not require.
        launchOptions: process.env.UI_CHROMIUM ? { executablePath: process.env.UI_CHROMIUM } : {},
      },
    },
  ],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    cwd: 'packages/web',
    url: WEB_URL,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
