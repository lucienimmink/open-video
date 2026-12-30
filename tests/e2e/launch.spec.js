// The installed app's shortcut menu: each shortcut launches the app at
// /?action=<name>, either starting it or, through the launch queue, in the
// running app. The pickers are mocked (see mockPickers in helpers.js).
import {
  banner,
  expect,
  mockPickers,
  openApp,
  pickerFolder,
  playerState,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

const episodes = (...numbers) =>
  numbers.map(n => video('native.mp4', `Episode ${n}.mp4`));

// Launches the running app from a shortcut, as the OS would.
const launch = (page, action) =>
  page.evaluate(
    action =>
      window.launch({
        files: [],
        targetURL: `${location.origin}/?action=${action}`,
      }),
    action,
  );

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // Chromium has a launchQueue of its own; replace it.
    Object.defineProperty(window, 'launchQueue', {
      value: { setConsumer: consumer => (window.launch = consumer) },
    });
  });
  await mockPickers(page);
});

test('shortcuts control the running app', async ({ page }) => {
  await openApp(page);
  await pickerFolder(page, ...episodes(1, 2, 3));
  await page.keyboard.press('Shift+O');
  await waitForPlayback(page, 0);
  await expect(page).toHaveTitle(/Episode 1/);

  await launch(page, 'next');
  await expect(page).toHaveTitle(/Episode 2/);
  await launch(page, 'previous');
  await expect(page).toHaveTitle(/Episode 1/);
  await waitForPlayback(page, 0);

  await launch(page, 'play-pause');
  await expect.poll(async () => (await playerState(page)).playing).toBe(false);
  await launch(page, 'play-pause');
  await expect.poll(async () => (await playerState(page)).playing).toBe(true);

  await launch(page, 'mute');
  await expect
    .poll(async () => (await playerState(page)).muteIcon)
    .toBe('volume-muted');
  await launch(page, 'mute');
  await expect
    .poll(async () => (await playerState(page)).muteIcon)
    .not.toBe('volume-muted');
});

test('playback shortcuts need a video', async ({ page }) => {
  await openApp(page);
  await launch(page, 'play-pause');
  await expect(banner(page)).toHaveText('Nothing is playing');
});

test('a shortcut can start the app', async ({ page }) => {
  await openApp(page);
  await page.goto('/?action=mute');
  await expect(page).toHaveURL(/\/$/);
  await expect
    .poll(async () => (await playerState(page)).muteIcon)
    .toBe('volume-muted');
});

test('an unknown action is ignored', async ({ page }) => {
  // Also names that every object has, such as valueOf.
  for (const action of ['unknown', 'valueOf', 'toString', '__proto__']) {
    await page.goto(`/?action=${action}`);
    await expect(page).toHaveURL(/\/$/);
    // The rest of the launch still happened, and the app still responds.
    await expect
      .poll(() => page.evaluate(() => typeof window.launch))
      .toBe('function');
    await launch(page, action);
    await expect(banner(page)).toBeHidden();
  }
});
