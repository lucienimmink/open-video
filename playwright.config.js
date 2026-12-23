// End-to-end tests: the built app in Chromium. See "Tests" in README.md.
import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

// Playwright's own Chromium can't play H.264 or AAC, so the tests run in an
// installed Chrome or Chromium. CHROMIUM_PATH picks a specific one.
const BROWSERS = [
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
];
const executablePath =
  process.env.CHROMIUM_PATH ?? BROWSERS.find(path => existsSync(path));

// PLAYWRIGHT_PORT picks another port, for when Windows reserves this one
// (netsh interface ipv4 show excludedportrange protocol=tcp).
const PORT = Number(process.env.PLAYWRIGHT_PORT ?? 4174);

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 720 },
    // Tests serve their videos through page.route(), which doesn't see
    // requests a service worker handles. The PWA tests turn it back on.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    launchOptions: {
      executablePath,
      args: [
        // No sound while testing; the app still sees its own volume and
        // mute state, so those can be tested.
        '--mute-audio',
        '--autoplay-policy=no-user-gesture-required',
      ],
    },
  },
  webServer: {
    command: `pnpm build && pnpm preview --port ${PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${PORT}`,
    // Not through the TURN server in a .env file: its traffic is limited.
    env: { TURN_KEY_ID: '', TURN_URLS: '', USER_NAME: '' },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
