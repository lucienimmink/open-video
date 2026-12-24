// Making subtitles from speech. The speech model is far too big for a test,
// so the worker is a stand-in: the tests send its messages themselves.
import { readFile } from 'node:fs/promises';
import {
  banner,
  dropFiles,
  expect,
  openApp,
  playerState,
  subtitles,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

const menu = page => page.locator('.context-menu');
const menuItem = (page, name) => menu(page).getByText(name, { exact: true });
const dialog = page => page.locator('.speech-dialog');

async function openMenu(page) {
  await page.mouse.click(400, 200, { button: 'right' });
  await expect(menu(page)).toBeVisible();
}

// Stands in for the graphics card (null: there is none) and the worker.
async function mockSpeech(page, { adapter = true } = {}) {
  await page.addInitScript(adapter => {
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
      };
      const { speech } = window;
      this.postMessage = data => speech.received.push(data);
      this.terminate = () => (speech.ended = true);
    };
  }, adapter);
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

async function startMaking(page, language) {
  await openMenu(page);
  await menuItem(page, 'Make Subtitles…').click();
  await expect(dialog(page)).toBeVisible();
  if (language)
    await dialog(page).getByLabel('Spoken language').selectOption(language);
  await dialog(page).getByRole('button', { name: 'Make subtitles' }).click();
  await expect(dialog(page)).toBeHidden();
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
  await openMenu(page);
  await menuItem(page, 'Make Subtitles…').click();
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
    dtype: 'q4f16',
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
  await expect(banner(page)).toContainText('Making subtitles in German');
  await expect.poll(() => shown(page)).toBe('Hello <there> & welcome');
  await send(page, { type: 'done' });
  expect(await ended(page)).toBe(true);

  await openMenu(page);
  const download = page.waitForEvent('download');
  await menuItem(page, 'Save Subtitles').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Holiday.srt');
  expect(await readFile(await file.path(), 'utf8')).toBe(
    '1\n00:00:00,000 --> 00:10:00,000\nHello <there> & welcome\n',
  );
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
  await openMenu(page);
  await expect(menuItem(page, 'Make Subtitles…')).toHaveCount(0);
  await menuItem(page, 'Stop Making Subtitles').click();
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
  await openMenu(page);
  await expect(menuItem(page, 'Make Subtitles…')).toBeVisible();
});

test('needs a graphics card', async ({ page }) => {
  await playVideo(page, { adapter: false });
  await openMenu(page);
  await menuItem(page, 'Make Subtitles…').click();
  await expect(banner(page)).toContainText('needs a graphics card');
  await expect(dialog(page)).toBeHidden();
});
