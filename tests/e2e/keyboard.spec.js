import {
  banner,
  dropFiles,
  expect,
  openApp,
  osd,
  playerState,
  seekTo,
  stored,
  subtitles,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

test.beforeEach(async ({ page }) => {
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
});

test('Space plays and pauses', async ({ page }) => {
  await page.keyboard.press(' ');
  await expect.poll(async () => (await playerState(page)).playing).toBe(false);
  await page.keyboard.press(' ');
  await expect.poll(async () => (await playerState(page)).playing).toBe(true);
});

test('arrows seek and show the position', async ({ page }) => {
  await page.keyboard.press(' ');
  await seekTo(page, 10);
  await page.keyboard.press('ArrowRight');
  await expect(osd(page)).toHaveText('0:15 / 0:20');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(osd(page)).toHaveText('0:05 / 0:20');
  await expect.poll(async () => (await playerState(page)).time).toBe(5);
  // Not past the start.
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(osd(page)).toHaveText('0:00 / 0:20');
});

test('arrows change the volume and show it', async ({ page }) => {
  await page.keyboard.press('ArrowDown');
  await expect(osd(page)).toHaveText('95%');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(osd(page)).toHaveText('85%');
  await page.keyboard.press('ArrowUp');
  await expect(osd(page)).toHaveText('90%');
  await expect.poll(async () => (await playerState(page)).volume).toBe(0.9);
  // Not above 100%.
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp');
  await expect(osd(page)).toHaveText('100%');
});

test('Z cycles the fit modes', async ({ page }) => {
  await expect.poll(async () => (await playerState(page)).fit).toBe('cover');
  await page.keyboard.press('z');
  await expect(osd(page)).toHaveText('Fit (black bars)');
  await page.keyboard.press('z');
  await expect(osd(page)).toHaveText('Stretch');
  await expect.poll(async () => (await playerState(page)).fit).toBe('fill');
  await page.keyboard.press('z');
  await expect(osd(page)).toHaveText('Fill window (crop)');
  await expect.poll(() => stored(page, 'object-fit')).toBe('cover');
});

test('C toggles subtitles, and does nothing without them', async ({ page }) => {
  await page.keyboard.press('c');
  await page.waitForTimeout(300);
  await expect(banner(page)).toBeHidden();
  await expect(osd(page)).toBeHidden();

  await dropFiles(page, subtitles('native.srt', 'Text'));
  await expect(page.locator('.subtitle-overlay')).toHaveText('Text');
  await page.keyboard.press('c');
  await expect(page.locator('.subtitle-overlay')).toBeHidden();
  await page.keyboard.press('c');
  await expect(page.locator('.subtitle-overlay')).toHaveText('Text');
});

test('F toggles fullscreen', async ({ page }) => {
  await page.keyboard.press('f');
  await expect
    .poll(() => page.evaluate(() => Boolean(document.fullscreenElement)))
    .toBe(true);
  await page.keyboard.press('f');
  await expect
    .poll(() => page.evaluate(() => Boolean(document.fullscreenElement)))
    .toBe(false);
});

test('shortcuts are left alone with modifier keys', async ({ page }) => {
  await page.keyboard.press('Control+ArrowDown');
  await page.keyboard.press('Alt+z');
  await expect
    .poll(() => playerState(page))
    .toMatchObject({ volume: 1, fit: 'cover' });
});

test('the shortcut overlay opens over the video', async ({ page }) => {
  await page.keyboard.press('?');
  await expect(page.locator('.shortcuts-overlay')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.shortcuts-overlay')).toBeHidden();
});

test('A lists the audio outputs', async ({ page }) => {
  // The browser only names outputs after a microphone grant; fake two.
  await page.evaluate(() => {
    const outputs = [
      { kind: 'audiooutput', deviceId: 'default', label: 'Speakers' },
      { kind: 'audiooutput', deviceId: 'usb', label: 'USB headset' },
    ];
    navigator.mediaDevices.enumerateDevices = async () => outputs;
  });
  await page.keyboard.press('a');
  const dialog = page.locator('.audio-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.output-list button')).toHaveText([
    /Speakers/,
    /USB headset/,
  ]);
  // Keys belong to the dialog while it is open.
  await page.keyboard.press('z');
  await expect.poll(async () => (await playerState(page)).fit).toBe('cover');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('1 to 4 size the window to the video', async ({ page }) => {
  await page.evaluate(() => {
    window.resizeCalls = [];
    window.resizeTo = (width, height) =>
      window.resizeCalls.push([width, height]);
  });
  // A browser tab can't be resized, so the key does nothing.
  await page.keyboard.press('1');
  await page.waitForTimeout(300);
  await expect(osd(page)).toBeHidden();
  expect(await page.evaluate(() => window.resizeCalls)).toEqual([]);
  // As the installed app.
  await page.evaluate(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = query =>
      query.includes('display-mode') ? { matches: true } : original(query);
  });
  const lastSize = () =>
    page.evaluate(() => {
      const [width, height] = window.resizeCalls.at(-1);
      return [width, height - (window.outerHeight - window.innerHeight)];
    });
  const { videoWidth, videoHeight } = await page.evaluate(() => {
    const { videoWidth, videoHeight } = document.querySelector('video');
    return { videoWidth, videoHeight };
  });
  for (const [key, scale, label] of [
    ['1', 0.75, 'Size 75%'],
    ['2', 1, 'Size 100%'],
    ['3', 1.5, 'Size 150%'],
  ]) {
    await page.keyboard.press(key);
    await expect(osd(page)).toHaveText(label);
    expect(await lastSize()).toEqual([
      Math.round(videoWidth * scale),
      Math.round(videoHeight * scale),
    ]);
  }
  await page.keyboard.press('4');
  await expect(osd(page)).toHaveText('Size 200%');
});
