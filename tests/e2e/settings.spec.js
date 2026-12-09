// Settings that are remembered between videos and visits.
import {
  dropFiles,
  expect,
  openApp,
  playerState,
  stored,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

test.beforeEach(async ({ page }) => {
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
});

test('volume and mute', async ({ page }) => {
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.locator('.control-mute').click();
  await expect.poll(() => stored(page, 'volume')).toBe('0.9');
  await expect.poll(() => stored(page, 'muted')).toBe('true');

  // The next video keeps them.
  await dropFiles(page, video('sample.ts'));
  await waitForPlayback(page);
  await expect
    .poll(async () => (await playerState(page)).muteIcon)
    .toBe('volume-muted');

  // So does the next visit.
  await page.reload();
  await expect
    .poll(async () => (await playerState(page)).muteIcon)
    .toBe('volume-muted');
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
  await page.locator('.control-mute').click();
  await expect.poll(async () => (await playerState(page)).volume).toBe(0.9);
});

test('fit mode', async ({ page }) => {
  await page.keyboard.press('z');
  await page.reload();
  await expect.poll(async () => (await playerState(page)).fit).toBe('contain');
  await dropFiles(page, video('sample.ts'));
  await waitForPlayback(page);
  await expect.poll(async () => (await playerState(page)).fit).toBe('contain');
});
