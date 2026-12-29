// Making subtitles from speech. The speech model is far too big for a test,
// so the worker is a stand-in: the tests send its messages themselves.
import { readFile } from 'node:fs/promises';
import {
  banner,
  dropFiles,
  expect,
  mockPickers,
  openApp,
  openSettings,
  pickerFiles,
  playerState,
  settings,
  subtitles,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

const item = (page, name) => settings(page).getByText(name, { exact: true });
const dialog = page => page.locator('.speech-dialog');

// Stands in for the graphics card (null: there is none) and the worker.
// `packs` is what the browser says about its translation: 'available',
// 'downloadable' or 'unavailable'.
async function mockSpeech(page, { adapter = true, packs = 'available' } = {}) {
  await page.addInitScript(
    ({ adapter, packs }) => {
      Object.defineProperty(navigator, 'languages', {
        value: ['nl-NL', 'nl', 'en-US', 'en'],
      });
      window.Translator = {
        availability: async () => packs,
        create: async ({ sourceLanguage, targetLanguage }) => {
          if (packs === 'unavailable') throw new Error('Not supported');
          if (packs === 'downloadable' && !navigator.userActivation.isActive)
            throw new Error('Needs a click');
          return {
            translate: async text =>
              `${sourceLanguage}>${targetLanguage} ${text.toUpperCase()}`,
          };
        },
      };
      Object.defineProperty(navigator, 'gpu', {
        value: {
          requestAdapter: async () =>
            adapter ? { info: {}, features: new Set(['shader-f16']) } : null,
        },
      });
      const RealWorker = window.Worker;
      window.speech = { received: [], ended: false };
      window.Worker = function (url, options) {
        if (options?.name !== 'speech') return new RealWorker(url, options);
        window.speech = {
          received: [],
          ended: false,
          send: data => this.onmessage({ data }),
          fail: () => this.onerror({}),
        };
        const { speech } = window;
        this.postMessage = data => speech.received.push(data);
        this.terminate = () => (speech.ended = true);
      };
    },
    { adapter, packs },
  );
}

const send = (page, ...messages) =>
  page.evaluate(messages => messages.forEach(window.speech.send), messages);
const ended = page => page.evaluate(() => window.speech.ended);

async function playVideo(page, options) {
  await mockSpeech(page, options);
  await openApp(page);
  await dropFiles(page, video('native.mp4', 'Holiday.mp4'));
  await waitForPlayback(page);
}

async function startMaking(page, language, translateTo) {
  await openSettings(page);
  await item(page, 'Make Subtitles…').click();
  await expect(dialog(page)).toBeVisible();
  if (language)
    await dialog(page).getByLabel('Spoken language').selectOption(language);
  if (translateTo)
    await dialog(page).getByLabel('Translate to').selectOption(translateTo);
  await dialog(page).getByRole('button', { name: 'Make subtitles' }).click();
  await expect(dialog(page)).toBeHidden();
  await page.waitForFunction(() => window.speech.received.length > 0);
}

const HELLO = {
  type: 'cues',
  cues: [{ start: 0, end: 600, text: 'Hello <there> & welcome' }],
};
const shown = async page => (await playerState(page)).subtitle;

test('makes subtitles in the chosen language, shows and saves them', async ({
  page,
}) => {
  await playVideo(page);
  await openSettings(page);
  await item(page, 'Make Subtitles…').click();
  await expect(dialog(page)).toContainText('about 600 MB');
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  await startMaking(page, { label: 'German' });

  const start = await page.evaluate(() => {
    const { file, ...rest } = window.speech.received[0];
    return { name: file.name, ...rest };
  });
  expect(start).toMatchObject({
    type: 'start',
    name: 'Holiday.mp4',
    language: 'de',
    variant: { device: 'webgpu', dtype: 'q4f16' },
    origin: 0,
  });
  await send(page, { type: 'download', progress: 41.7 });
  await expect(banner(page)).toHaveText('Loading the speech model: 41%');
  await send(
    page,
    { type: 'ready' },
    { type: 'language', language: 'de' },
    HELLO,
  );
  await expect(banner(page)).toContainText('Making subtitles from German');
  await expect.poll(() => shown(page)).toBe('Hello <there> & welcome');
  await send(page, { type: 'done' });
  expect(await ended(page)).toBe(true);

  await openSettings(page);
  const download = page.waitForEvent('download');
  await item(page, 'Save Subtitles').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Holiday.srt');
  expect(await readFile(await file.path(), 'utf8')).toBe(
    '1\n00:00:00,000 --> 00:10:00,000\nHello <there> & welcome\n',
  );
});

test('offers to save them next to the video when they are ready', async ({
  page,
}) => {
  await mockPickers(page);
  await mockSpeech(page);
  await openApp(page);
  await pickerFiles(page, video('native.mp4', 'Holiday.mp4'));
  await page.getByRole('button', { name: 'Open video' }).click();
  await waitForPlayback(page);
  await page.evaluate(() => {
    window.showSaveFilePicker = async options => {
      window.saveOptions = options;
      if (window.cancelSave) throw new DOMException('', 'AbortError');
      const root = await navigator.storage.getDirectory();
      const folder = await root.getDirectoryHandle('picked');
      return folder.getFileHandle(options.suggestedName, { create: true });
    };
    window.cancelSave = true;
  });
  await startMaking(page, null, 'en');
  await send(page, { type: 'language', language: 'de' }, GERMAN, {
    type: 'done',
  });
  const save = page.locator('.banner-action');
  await expect(banner(page)).toHaveText('The subtitles are ready');
  // Cancelling keeps the offer.
  await save.click();
  await expect(banner(page)).toHaveText('The subtitles are ready');
  await page.evaluate(() => (window.cancelSave = false));
  await save.click();
  await expect(banner(page)).toHaveText('Saved Holiday.en.srt');
  await expect(save).toBeHidden();
  const saved = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle('picked');
    const handle = await folder.getFileHandle('Holiday.en.srt');
    return {
      startIn: window.saveOptions.startIn.name,
      text: await (await handle.getFile()).text(),
    };
  });
  expect(saved.startIn).toBe('Holiday.mp4');
  expect(saved.text).toContain('SATZ.');
});

test('detects the language by default, and follows where you watch', async ({
  page,
}) => {
  await playVideo(page);
  await startMaking(page);
  const received = () => page.evaluate(() => window.speech.received);
  expect((await received())[0].language).toBe(null);
  await expect
    .poll(async () => (await received()).at(-1).type)
    .toBe('position');
});

test('stopping keeps the subtitles that are there', async ({ page }) => {
  await playVideo(page);
  await startMaking(page);
  await send(page, { type: 'language', language: 'en' }, HELLO);
  await openSettings(page);
  await expect(item(page, 'Make Subtitles…')).toHaveCount(0);
  await item(page, 'Stop Making Subtitles').click();
  expect(await ended(page)).toBe(true);
  await expect.poll(() => shown(page)).toContain('Hello');
});

test('another video, or a subtitle file, ends it', async ({ page }) => {
  await playVideo(page);
  await startMaking(page);
  await send(page, { type: 'language', language: 'en' }, HELLO);
  await expect.poll(() => shown(page)).toContain('Hello');
  await dropFiles(page, subtitles('Other.srt', 'From a file'));
  await expect.poll(() => shown(page)).toBe('From a file');
  expect(await ended(page)).toBe(true);

  await startMaking(page);
  await dropFiles(page, video('native.mp4', 'Next.mp4'));
  await expect.poll(() => ended(page)).toBe(true);
  await waitForPlayback(page);
  expect(await shown(page)).toBe(null);
});

test('says what went wrong', async ({ page }) => {
  await playVideo(page);
  await startMaking(page);
  await send(page, {
    type: 'error',
    message: 'failed to call OrtRun(). ERROR_CODE: 1',
  });
  await expect(banner(page)).toContainText('may not have enough free memory');
  expect(await ended(page)).toBe(true);
  // It can be tried again.
  await openSettings(page);
  await expect(item(page, 'Make Subtitles…')).toBeVisible();
});

test('says so when the worker is gone after an update', async ({ page }) => {
  await playVideo(page);
  await startMaking(page);
  await page.evaluate(() => window.speech.fail());
  await expect(banner(page)).toContainText('Reload the page');
});

test('uses the processor without a graphics card', async ({ page }) => {
  await playVideo(page, { adapter: false });
  await openSettings(page);
  await item(page, 'Make Subtitles…').click();
  await expect(dialog(page)).toContainText('your processor does it');
  await expect(dialog(page)).toContainText('about 280 MB');
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  await startMaking(page);
  const { variant } = await page.evaluate(() => window.speech.received[0]);
  expect(variant.device).toBe('wasm');
});

const GERMAN = {
  type: 'cues',
  cues: [
    { start: 0, end: 300, text: 'Das ist ein langer' },
    { start: 300, end: 600, text: 'deutscher Satz.' },
  ],
};
const translateDialog = page => page.locator('.translate-dialog');

test("translates to one of the browser's languages, and remembers it", async ({
  page,
}) => {
  await playVideo(page);
  await openSettings(page);
  await item(page, 'Make Subtitles…').click();
  await expect(
    dialog(page).getByLabel('Translate to').locator('option'),
  ).toHaveText(["Don't translate", 'Dutch', 'English']);
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();

  await startMaking(page, null, 'en');
  await send(page, { type: 'language', language: 'de' }, GERMAN);
  // The sentence is translated as a whole, then divided again.
  await expect.poll(() => shown(page)).toMatch(/^de>en DAS IST/);
  expect(await shown(page)).not.toContain('SATZ');
  await send(page, { type: 'done' });

  await openSettings(page);
  const download = page.waitForEvent('download');
  await item(page, 'Save Subtitles').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Holiday.en.srt');
  expect(await readFile(await file.path(), 'utf8')).toContain('SATZ.');

  await openSettings(page);
  await item(page, 'Make Subtitles…').click();
  await expect(dialog(page).getByLabel('Translate to')).toHaveValue('en');
});

test('remembers the languages after a reload, but not when cancelled', async ({
  page,
}) => {
  const spoken = dialog(page).getByLabel('Spoken language');
  const translateTo = dialog(page).getByLabel('Translate to');
  const cancel = dialog(page).getByRole('button', { name: 'Cancel' });
  await playVideo(page);
  await startMaking(page, 'de', 'en');

  await page.reload();
  await dropFiles(page, video('native.mp4', 'Next.mp4'));
  await waitForPlayback(page);
  for (let time = 0; time < 2; time++) {
    await openSettings(page);
    await item(page, 'Make Subtitles…').click();
    await expect(spoken).toHaveValue('de');
    await expect(translateTo).toHaveValue('en');
    await spoken.selectOption('fr');
    await translateTo.selectOption('nl');
    await cancel.click();
    await expect(dialog(page)).toBeHidden();
  }
});

test("doesn't translate what is in that language already", async ({ page }) => {
  await playVideo(page);
  await startMaking(page, null, 'en');
  await send(page, { type: 'language', language: 'en' }, HELLO);
  await expect.poll(() => shown(page)).toBe('Hello <there> & welcome');
});

test('asks before it downloads a language pack', async ({ page }) => {
  await playVideo(page, { packs: 'downloadable' });
  // Chosen beforehand: the click on Make subtitles is enough.
  await startMaking(page, 'de', 'en');
  await send(page, { type: 'language', language: 'de' }, GERMAN);
  await expect.poll(() => shown(page)).toMatch(/^de>en/);
  await expect(translateDialog(page)).toBeHidden();
  await send(page, { type: 'done' });

  // Detected: that click is too long ago.
  await startMaking(page, { value: '' }, 'en');
  await page.waitForFunction(() => !navigator.userActivation.isActive);
  await send(page, { type: 'language', language: 'fr' }, GERMAN);
  await expect(translateDialog(page)).toContainText('The video is in French');
  await translateDialog(page).getByRole('button', { name: 'Download' }).click();
  await expect.poll(() => shown(page)).toMatch(/^fr>en/);
});

test('without a translation, subtitles stay as spoken', async ({ page }) => {
  await playVideo(page, { packs: 'unavailable' });
  await startMaking(page, null, 'en');
  await send(page, { type: 'language', language: 'de' }, GERMAN);
  await expect(banner(page)).toContainText("can't translate German to English");
  await expect.poll(() => shown(page)).toBe('Das ist ein langer');
});
