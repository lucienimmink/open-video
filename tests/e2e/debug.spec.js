import {
  banner,
  dropFiles,
  expect,
  openApp,
  stored,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

const panel = page => page.locator('.stats');

test('is off by default', async ({ page }) => {
  await openApp(page);
  await dropFiles(page, video('sample.ts'));
  await waitForPlayback(page);
  await expect(panel(page)).toBeHidden();
  await expect(banner(page)).toHaveCount(0);
});

test('?debug shows details about the video', async ({ page }) => {
  await openApp(page, '/?debug');
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
  await expect(panel(page)).toBeVisible();
  await expect(panel(page)).toContainText('native.mp4');
  await expect(panel(page)).toContainText('Browser <video>');
  await expect(panel(page)).toContainText('MP4');
  await expect(panel(page)).toContainText('320×180');
  await expect(panel(page)).toContainText('decoded');
});

test('?debug says when WebCodecs plays a file', async ({ page }) => {
  await openApp(page, '/?debug');
  await dropFiles(page, video('ac3.mkv'));
  await expect(banner(page)).toHaveText('Playing with WebCodecs');
  await waitForPlayback(page);
  await expect(panel(page)).toContainText('WebCodecs player');
  await expect(panel(page)).toContainText('Matroska');
  await expect(panel(page)).toContainText('ac-3');
  await expect(panel(page)).toContainText('drawn');
});

test('is remembered, and Shift+D turns it off', async ({ page }) => {
  await openApp(page, '/?debug');
  await openApp(page, '/');
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
  await expect(panel(page)).toBeVisible();

  await page.keyboard.press('Shift+D');
  await expect(banner(page)).toHaveText('Debug info off');
  await expect(panel(page)).toBeHidden();
  await expect.poll(() => stored(page, 'debug')).toBe('0');

  await page.keyboard.press('Shift+D');
  await expect(panel(page)).toBeVisible();
});

test('?debug=0 turns it off', async ({ page }) => {
  await openApp(page, '/?debug');
  await openApp(page, '/?debug=0');
  await expect.poll(() => stored(page, 'debug')).toBe('0');
});
