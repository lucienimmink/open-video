// Shared setup for the end-to-end tests.
import { fileURLToPath } from 'node:url';
import { test as base, expect } from '@playwright/test';

const FIXTURES = new URL('../fixtures/', import.meta.url);

// MIME types the test files get, as a file manager would give them.
export const TYPES = {
  mp4: 'video/mp4',
  mkv: 'video/x-matroska',
  ts: 'video/mp2t',
  srt: 'application/x-subrip',
};

// Runs in the page: window.testFiles(specs) makes Files from the specs
// below, fetching test videos from /__fixtures__/.
export function defineTestFiles(types) {
  window.testFiles = specs =>
    Promise.all(
      specs.map(async ({ name, fixture, text }) => {
        const type = types[name.split('.').pop()] ?? '';
        const body = fixture
          ? await (await fetch(`/__fixtures__/${fixture}`)).blob()
          : text;
        return new File([body], name, { type });
      }),
    );
}

const fixturePath = url =>
  fileURLToPath(new URL(new URL(url).pathname.split('/').pop(), FIXTURES));

// Every test gets a page that serves the test videos under /__fixtures__/
// and fails on uncaught errors in the app, and on anything the content
// security policy (public/_headers, served by vite preview) blocks.
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (/Content Security Policy/i.test(message.text()))
        errors.push(message.text());
    });
    await page.addInitScript(defineTestFiles, TYPES);
    await page.route('**/__fixtures__/*', route =>
      route.fulfill({ path: fixturePath(route.request().url()) }),
    );
    await use(page);
    expect(errors, 'uncaught errors or blocked content in the page').toEqual(
      [],
    );
  },
});
export { expect };

// A file to hand to the app: a test video under its own or another name, a
// subtitle file, or any text.
//   video('native.mp4')                    native.mp4
//   video('native.mp4', 'Episode 2.mp4')   native.mp4 named Episode 2.mp4
//   subtitles('Episode 2.srt', 'Hello')    one cue from 0 to 30 s
//   textFile('broken.mp4', 'not a video')
export const video = (fixture, name = fixture) => ({ name, fixture });
export const subtitles = (name, text) => ({
  name,
  text: `1\n00:00:00,000 --> 00:00:30,000\n${text}\n`,
});
export const textFile = (name, text) => ({ name, text });

export async function openApp(page, path = '/') {
  await page.goto(path);
  await expect(page.locator('body')).toHaveClass(/idle/);
}

// Drops files on the window, as dragging them from a file manager would.
export async function dropFiles(page, ...specs) {
  await page.evaluate(async specs => {
    const dataTransfer = new DataTransfer();
    for (const file of await window.testFiles(specs))
      dataTransfer.items.add(file);
    window.dispatchEvent(
      new DragEvent('drop', { dataTransfer, cancelable: true }),
    );
  }, specs);
}

// File System Access without dialogs: the file and folder pickers return
// real handles to files in the origin private file system. Call before
// openApp(); then put files where the pickers look with pickerFiles() and
// pickerFolder(). Names may have a path: 'Season 1/Episode 1.mp4'.
export async function mockPickers(page) {
  await page.addInitScript(() => {
    const directory = name =>
      navigator.storage
        .getDirectory()
        .then(root => root.getDirectoryHandle(name, { create: true }));
    window.showOpenFilePicker = async () => {
      const handles = [];
      for await (const handle of (await directory('picked')).values())
        handles.push(handle);
      return handles.sort((a, b) => a.name.localeCompare(b.name));
    };
    window.showDirectoryPicker = () => directory('folder');
  });
}

async function writeToOpfs(page, directoryName, specs) {
  await page.evaluate(
    async ({ directoryName, specs }) => {
      const files = await window.testFiles(specs);
      const root = await navigator.storage.getDirectory();
      const directory = await root.getDirectoryHandle(directoryName, {
        create: true,
      });
      for (const [index, file] of files.entries()) {
        const path = specs[index].name.split('/');
        const name = path.pop();
        let parent = directory;
        for (const part of path)
          parent = await parent.getDirectoryHandle(part, { create: true });
        const handle = await parent.getFileHandle(name, { create: true });
        const writable = await handle.createWritable();
        await writable.write(file);
        await writable.close();
      }
    },
    { directoryName, specs },
  );
}

export const pickerFiles = (page, ...specs) =>
  writeToOpfs(page, 'picked', specs);
export const pickerFolder = (page, ...specs) =>
  writeToOpfs(page, 'folder', specs);

// What the user sees of the player.
export const playerState = page =>
  page.evaluate(() => {
    const $ = selector => document.querySelector(selector);
    const subtitle = $('.subtitle-overlay');
    return {
      engine: document.body.classList.contains('webcodecs')
        ? 'webcodecs'
        : 'native',
      playing: $('.control-play').dataset.icon === 'pause',
      time: $('.control-seek').valueAsNumber,
      duration: Number($('.control-seek').max),
      volume: $('.control-volume-slider').valueAsNumber,
      muteIcon: $('.control-mute').dataset.icon,
      fit: $('video').style.objectFit,
      subtitle: subtitle.hidden ? null : subtitle.textContent,
      title: document.title,
    };
  });

export const currentTime = async page => (await playerState(page)).time;

// Waits until the video plays and its time has moved past `seconds`.
export async function waitForPlayback(page, seconds = 0.5) {
  await expect(page.locator('body')).not.toHaveClass(/idle/);
  await expect
    .poll(() => currentTime(page), { timeout: 15_000 })
    .toBeGreaterThan(seconds);
}

// The on-screen display's label (time, volume, fit mode).
export const osd = page => page.locator('.key-feedback .osd-label');
export const banner = page => page.locator('.banner:not(.hidden) .banner-text');

// Seeks with the seek bar, as dragging it would.
export async function seekTo(page, seconds) {
  await page.locator('.control-seek').evaluate((input, value) => {
    input.value = String(value);
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
  }, seconds);
}

// Settings in localStorage, as the app stores them.
export const stored = (page, key) =>
  page.evaluate(key => localStorage.getItem(key), key);

export const settings = page => page.locator('.settings-panel');

// Opens the settings from the control bar, which a moving mouse shows.
export async function openSettings(page) {
  const button = page.locator('.control-settings');
  // Not by whether the panel is visible: it fades out.
  if ((await button.getAttribute('aria-expanded')) === 'true') return;
  await page.mouse.move(300, 100);
  await page.mouse.move(310, 110);
  await button.click();
  await expect(settings(page)).toBeVisible();
}
