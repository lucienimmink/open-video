// Takes the screenshots for the README and the web app manifest: pnpm
// screenshots. Same browser and server as the end-to-end tests.
import { defineConfig } from '@playwright/test';
import config from './playwright.config.js';

export default defineConfig({
  ...config,
  testDir: 'tests/screenshots',
  fullyParallel: false,
  retries: 0,
  // Nothing caught halfway through a fade.
  use: { ...config.use, contextOptions: { reducedMotion: 'reduce' } },
});
