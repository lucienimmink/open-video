import {
  dropFiles,
  expect,
  openApp,
  osd,
  playerState,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

const volume = async page => (await playerState(page)).volume;

test.describe('with a video', () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
    await dropFiles(page, video('native.mp4'));
    await waitForPlayback(page);
    await page.mouse.move(640, 300);
  });

  test('the wheel changes the volume, a step per notch', async ({ page }) => {
    await page.mouse.wheel(0, 100);
    await expect(osd(page)).toHaveText('95%');
    await page.mouse.wheel(0, 100);
    await page.mouse.wheel(0, 100);
    await expect.poll(() => volume(page)).toBe(0.85);
    // Scrolling up turns it up.
    await page.mouse.wheel(0, -100);
    await expect(osd(page)).toHaveText('90%');
    await expect.poll(() => volume(page)).toBe(0.9);
  });

  test('small touchpad scrolls add up to a step', async ({ page }) => {
    await page.mouse.wheel(0, 40);
    await page.mouse.wheel(0, 40);
    await expect.poll(() => volume(page)).toBe(1);
    await page.mouse.wheel(0, 40);
    await expect.poll(() => volume(page)).toBe(0.95);
  });

  test('the wheel unmutes', async ({ page }) => {
    await page.locator('.control-mute').click();
    await page.mouse.move(640, 300);
    await page.mouse.wheel(0, -100);
    await expect.poll(() => volume(page)).toBe(1);
    await expect
      .poll(async () => (await playerState(page)).muteIcon)
      .toBe('volume-high');
  });

  test('Ctrl+wheel is left to the browser', async ({ page }) => {
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, 100);
    await page.keyboard.up('Control');
    await expect.poll(() => volume(page)).toBe(1);
  });

  test('click plays and pauses', async ({ page }) => {
    await page.locator('video').click();
    await expect
      .poll(async () => (await playerState(page)).playing)
      .toBe(false);
    await page.locator('video').click();
    await expect.poll(async () => (await playerState(page)).playing).toBe(true);
  });

  test('double-click toggles fullscreen', async ({ page }) => {
    await page.locator('video').dblclick();
    await expect
      .poll(() => page.evaluate(() => Boolean(document.fullscreenElement)))
      .toBe(true);
  });
});

test('the wheel scrolls the start screen as usual', async ({ page }) => {
  await openApp(page);
  await page.mouse.move(640, 300);
  await page.mouse.wheel(0, 100);
  await expect.poll(() => volume(page)).toBe(1);
  await expect(page.locator('.key-feedback')).toBeEmpty();
});
