// The website about the player, at /site/.
import { expect, openApp, test } from './helpers.js';

const TITLE = /free video player in your browser \(MKV/;

test('the start screen links to the website, and back', async ({ page }) => {
  await openApp(page);
  await page.getByRole('link', { name: /How it works/ }).click();
  await expect(page).toHaveTitle(TITLE);
  await page.getByRole('link', { name: 'Open the player' }).first().click();
  await expect(page.locator('body')).toHaveClass(/idle/);
});

test('shows everything under the security policy', async ({ page }) => {
  const problems = [];
  page.on('console', message => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('response', response => {
    if (!response.ok()) problems.push(response.url());
  });
  await page.goto('/site/');
  // Also what only loads further down, or in the other theme.
  for (const theme of ['dark', 'light']) {
    await page.locator(`label[for=theme-${theme}]`).click();
    for (const view of ['Start', 'Playing', 'Playlist', 'Menu']) {
      await page.locator('.view-switcher').getByText(view).click();
      const image = page.locator('.tour-panel:visible img:visible');
      await expect(image).toHaveCount(1);
      await image.scrollIntoViewIfNeeded();
      await expect
        .poll(() => image.evaluate(({ naturalWidth }) => naturalWidth))
        .toBeGreaterThan(0);
    }
  }
  const missing = await page.evaluate(() =>
    [...document.querySelectorAll('a[href^="#"], use')]
      .map(element => element.getAttribute('href'))
      .filter(href => !document.querySelector(href)),
  );
  expect(missing).toEqual([]);
  expect(problems).toEqual([]);
});

test('follows the chosen theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/site/');
  const background = () =>
    page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await expect.poll(background).toBe('rgb(250, 250, 251)');
  await page.locator('label[for=theme-dark]').click();
  await expect.poll(background).toBe('rgb(34, 34, 38)');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.locator('label[for=theme-light]').click();
  await expect.poll(background).toBe('rgb(250, 250, 251)');
});

test('fits on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/site/');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});

test.describe('with the service worker', () => {
  test.use({ serviceWorkers: 'allow' });

  test('the website is not replaced by the player', async ({ page }) => {
    await page.goto('/site/');
    // Reading about the player doesn't download it.
    expect(
      await page.evaluate(
        async () => (await navigator.serviceWorker.getRegistrations()).length,
      ),
    ).toBe(0);
    await page.goto('/');
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await page.goto('/site/');
    await expect(page).toHaveTitle(TITLE);
    const cached = await page.evaluate(async () => {
      const urls = [];
      for (const name of await caches.keys())
        for (const { url } of await (await caches.open(name)).keys())
          urls.push(url);
      return urls;
    });
    expect(cached.length).toBeGreaterThan(5);
    expect(cached.filter(url => /site/.test(url))).toEqual([]);
  });
});
