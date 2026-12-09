// Draws the app shortcut icons (public/shortcuts/*.png): each shortcut's app
// icon, white on a circle in the logo's blue, so it reads in light and dark
// menus. Run after changing an icon or a shortcut: pnpm shortcut-icons
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { iconSVG } from '../src/lib/icons.js';
import {
  APP_SHORTCUTS,
  SHORTCUT_ICON_SIZE as SIZE,
  shortcutIconPath,
} from '../src/shared/app-shortcuts.js';
import config from '../playwright.config.js';

const page = `<!DOCTYPE html>
<style>
  html, body { margin: 0; background: transparent; }
  div {
    width: ${SIZE}px;
    height: ${SIZE}px;
    border-radius: 50%;
    background: linear-gradient(#62a0ea, #3584e4);
    color: #fff;
    display: grid;
    place-items: center;
  }
  svg { width: 50%; height: 50%; }
</style>
<div></div>`;

const browser = await chromium.launch(config.use.launchOptions);
const tab = await browser.newPage({
  viewport: { width: SIZE, height: SIZE },
});
await tab.setContent(page);
await mkdir(new URL('../public/shortcuts/', import.meta.url), {
  recursive: true,
});
for (const { action, icon } of APP_SHORTCUTS) {
  await tab
    .locator('div')
    .evaluate((div, svg) => (div.innerHTML = svg), iconSVG(icon));
  const path = new URL(
    `../public/${shortcutIconPath(action)}`,
    import.meta.url,
  );
  await tab
    .locator('div')
    .screenshot({ path: path.pathname, omitBackground: true });
  console.log(shortcutIconPath(action));
}
await browser.close();
