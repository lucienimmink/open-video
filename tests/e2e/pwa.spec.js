// The installable app: manifest, offline support and the share target.
import { readFile } from 'node:fs/promises';
import { expect, test, waitForPlayback } from './helpers.js';

test('has a complete manifest', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const manifest = await (await request.get(href)).json();
  expect(manifest).toMatchObject({
    name: 'Open Video',
    display: 'fullscreen',
    orientation: 'any',
    start_url: expect.any(String),
  });
  expect(manifest.icons.some(icon => icon.purpose?.includes('maskable'))).toBe(
    true,
  );
  expect(manifest.file_handlers[0].accept).toHaveProperty('video/mp4');
  expect(manifest.share_target).toMatchObject({ method: 'POST' });
  expect(manifest.shortcuts.map(shortcut => shortcut.url)).toEqual([
    '/?action=previous',
    '/?action=play-pause',
    '/?action=next',
    '/?action=mute',
  ]);
  const shortcutIcons = manifest.shortcuts.flatMap(shortcut => shortcut.icons);
  expect(shortcutIcons).toHaveLength(manifest.shortcuts.length);
  for (const { src } of [
    ...manifest.icons,
    ...manifest.screenshots,
    ...shortcutIcons,
  ]) {
    expect((await request.get(src)).ok(), src).toBe(true);
  }
});

test.describe('with the service worker', () => {
  test.use({ serviceWorkers: 'allow' });

  const ready = page =>
    page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      // clientsClaim() takes over the page shortly after activation.
      while (!navigator.serviceWorker.controller)
        await new Promise(resolve => setTimeout(resolve, 50));
    });

  test('works offline', async ({ page, context }) => {
    await page.goto('/');
    await ready(page);
    await context.setOffline(true);
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Open Video' }),
    ).toBeVisible();
    await expect(page.locator('body')).toHaveClass(/idle/);
  });

  test('the build line gets the newest version and reloads', async ({
    page,
  }) => {
    await page.goto('/');
    await ready(page);
    const build = page.getByRole('button', { name: /^Built/ });
    await Promise.all([page.waitForEvent('load'), build.click()]);
    await expect(build).toBeEnabled();

    // Playwright's offline mode doesn't stop the check for a new worker.
    await page.evaluate(() => {
      ServiceWorkerRegistration.prototype.update = () =>
        Promise.reject(new TypeError('Failed to fetch'));
    });
    await build.click();
    await expect(page.locator('.banner-text')).toContainText('Are you online?');
    await expect(build).toBeEnabled();
  });

  test('plays a video shared from another app', async ({ page }) => {
    await page.goto('/');
    await ready(page);
    const bytes = [
      ...(await readFile(new URL('../fixtures/native.mp4', import.meta.url))),
    ];
    // What the OS share sheet does: POST the file to the share target.
    const target = await page.evaluate(async bytes => {
      const form = new FormData();
      const file = new File([new Uint8Array(bytes)], 'shared clip.mp4', {
        type: 'video/mp4',
      });
      form.append('video', file);
      const response = await fetch('/share-target', {
        method: 'POST',
        body: form,
      });
      return response.url;
    }, bytes);
    expect(target).toMatch(/\?shared$/);
    await page.goto(target);
    await waitForPlayback(page);
    await expect(page).toHaveTitle('shared clip.mp4');
    await expect(page).toHaveURL(/\/$/);
  });
});
