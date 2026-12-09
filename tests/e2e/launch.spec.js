// The installed app's shortcut menu: each shortcut launches the app at
// /?action=<name>, either starting it or, through the launch queue, in the
// running app. The pickers are mocked (see mockPickers in helpers.js).
import {
  banner,
  expect,
  mockPickers,
  openApp,
  pickerFiles,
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
  await expect(page).toHaveTitle(/Episode 1\.mp4/);

  await launch(page, 'next');
  await expect(page).toHaveTitle(/Episode 2\.mp4/);
  await launch(page, 'previous');
  await expect(page).toHaveTitle(/Episode 1\.mp4/);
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

test('the open file shortcut starts the app and opens on a click', async ({
  page,
}) => {
  await openApp(page);
  await pickerFiles(page, video('native.mp4'));
  await page.goto('/?action=open-file');
  await expect(page).toHaveURL(/\/$/);
  await expect(banner(page)).toHaveText('Click anywhere to choose videos');
  await page.mouse.click(10, 10);
  await waitForPlayback(page);
  await expect(page).toHaveTitle('native.mp4');
});

// A launch gives no user gesture, which the pickers need.
test('the open folder shortcut opens on a click', async ({ page }) => {
  await openApp(page);
  await pickerFolder(page, ...episodes(1, 2));
  await page.goto('/?action=open-folder');
  await expect(banner(page)).toHaveText('Click anywhere to choose a folder');
  await page.mouse.click(10, 10);
  await waitForPlayback(page, 0);
  await expect(page).toHaveTitle(/Episode 1\.mp4/);
});
