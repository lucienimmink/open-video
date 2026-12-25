// The screenshots in public/ (web app manifest and README) and
// docs/screenshots/ (README only), those of the website in site/images/, and
// the social card. Run with pnpm screenshots; needs FFmpeg to render the video
// once, into .tmp/, and to make WebP images.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  expect,
  mockPickers,
  openApp,
  openSettings,
  pickerFolder,
  seekTo,
  test,
  video,
  waitForPlayback,
} from '../e2e/helpers.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const clip = `${root}.tmp/screenshots/mandelbrot.mp4`;
const output = name =>
  name.startsWith('screenshot-')
    ? `${root}public/${name}`
    : `${root}docs/screenshots/${name}`;

const WIDE = { width: 1280, height: 720 };
const NARROW = { width: 720, height: 1280 };
// A frame with plenty of detail, once the zoom has gone in a while.
const FRAME_TIME = 14;
const EPISODES = [
  'Seahorse Valley.mp4',
  'Elephant Valley.mp4',
  'Triple Spiral.mp4',
  'Mini Mandelbrot.mp4',
  'Feigenbaum Point.mp4',
];

test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  if (existsSync(clip)) return;
  mkdirSync(`${root}.tmp/screenshots`, { recursive: true });
  execFileSync('ffmpeg', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'mandelbrot=size=1280x720:rate=10',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=220:sample_rate=48000',
    '-t',
    '30',
    '-c:v',
    'libx264',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '32k',
    '-ac',
    '1',
    '-movflags',
    '+faststart',
    clip,
  ]);
});

test.beforeEach(async ({ page }) => {
  // The test files' "fixture" for the clip comes from .tmp/.
  await page.route('**/__fixtures__/mandelbrot.mp4', route =>
    route.fulfill({ path: clip }),
  );
  await mockPickers(page);
});

// Plays the folder of episodes (in name order) and stops on a good frame of
// the second one: paused, which saves the position, with the controls
// showing and the pause icon faded out.
async function playFolder(page) {
  await openApp(page);
  await pickerFolder(
    page,
    ...EPISODES.map(name => video('mandelbrot.mp4', name)),
  );
  await page.keyboard.press('Shift+O');
  await waitForPlayback(page, 0);
  await page.keyboard.press('Shift+N');
  await expect(page).toHaveTitle(/Feigenbaum Point/);
  await waitForPlayback(page, 0);
  await seekTo(page, FRAME_TIME);
  await page.waitForTimeout(300);
  await page.keyboard.press(' ');
  await expect(page).toHaveTitle(/Paused/);
  // Without the toast with the file name.
  await page.locator('.banner-close').click();
  // Let the on-screen display fade out, and the pointer rest.
  await page.mouse.move(0, 0);
  await page.waitForTimeout(1200);
}

// The start screen with the playlist to continue and recently played files.
async function startScreen(page) {
  await playFolder(page);
  await page.reload();
  await expect(page.locator('.saved-playlist')).toBeVisible();
  await expect(page.locator('.recent-list li')).not.toHaveCount(0);
}

for (const [form, viewport] of [
  ['wide', WIDE],
  ['narrow', NARROW],
]) {
  test(`${form}: start screen`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await startScreen(page);
    await page.screenshot({ path: output(`screenshot-${form}-start.png`) });
  });

  test(`${form}: playing, with the volume display`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await playFolder(page);
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
    await page.screenshot({ path: output(`screenshot-${form}.png`) });
  });
}

test('playlist panel', async ({ page }) => {
  await page.setViewportSize(WIDE);
  await playFolder(page);
  await page.keyboard.press('l');
  await page.locator('.playlist-list li').nth(3).hover();
  await page.screenshot({ path: output('playlist.png') });
});

test('context menu', async ({ page }) => {
  await page.setViewportSize(WIDE);
  await playFolder(page);
  await page.mouse.click(420, 120, { button: 'right' });
  await expect(page.locator('.context-menu')).toBeVisible();
  await page.getByRole('menuitem', { name: 'Show Playlist' }).hover();
  await page.screenshot({ path: output('context-menu.png') });
});

test('settings panel', async ({ page }) => {
  await page.setViewportSize(WIDE);
  await playFolder(page);
  await openSettings(page);
  await page.screenshot({ path: output('settings.png') });
});

// With a graphics card, and the languages of someone who'd want a translation.
async function openSubtitlesDialog(page) {
  await openSettings(page);
  await page.getByText('Make Subtitles…', { exact: true }).click();
  await expect(page.locator('.speech-dialog')).toBeVisible();
  await page.getByLabel('Translate to').selectOption('en');
  await page.evaluate(() => document.activeElement.blur());
}
const mockSpeechSupport = page =>
  page.addInitScript(() => {
    const adapter = { info: {}, features: new Set(['shader-f16']) };
    Object.defineProperty(navigator, 'gpu', {
      value: { requestAdapter: async () => adapter },
    });
    window.Translator ??= {};
  });

test('make subtitles', async ({ page }) => {
  await mockSpeechSupport(page);
  await page.setViewportSize(WIDE);
  await playFolder(page);
  await openSubtitlesDialog(page);
  await page.screenshot({ path: output('make-subtitles.png') });
});

test('keyboard shortcuts', async ({ page }) => {
  await page.setViewportSize(WIDE);
  await playFolder(page);
  await page.keyboard.press('?');
  await page.screenshot({ path: output('shortcuts.png') });
});

test('start screen, dark', async ({ page }) => {
  await page.setViewportSize(WIDE);
  await page.emulateMedia({ colorScheme: 'dark' });
  await startScreen(page);
  await page.screenshot({ path: output('start-dark.png') });
});

test('debug info', async ({ page }) => {
  await page.setViewportSize(WIDE);
  await playFolder(page);
  await page.keyboard.press('Shift+D');
  await expect(page.locator('.stats')).toBeVisible();
  await page.locator('.banner-close').click();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(500);
  await page.screenshot({ path: output('debug.png') });
});

// The image that link previews show (og:image in index.html).
test('social card', async ({ page }) => {
  await page.setViewportSize(WIDE);
  await playFolder(page);
  const dataUrl = (type, bytes) =>
    `data:${type};base64,${bytes.toString('base64')}`;
  const screenshot = dataUrl('image/png', await page.screenshot());
  const logo = dataUrl('image/svg+xml', readFileSync(`${root}public/logo.svg`));
  // Away from the app, whose security policy blocks inline styles.
  await page.goto('about:blank');
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.setContent(
    readFileSync(new URL('social-card.html', import.meta.url), 'utf8'),
  );
  await page.evaluate(
    async images => {
      for (const [selector, src] of Object.entries(images)) {
        const image = document.querySelector(selector);
        image.src = src;
        await image.decode();
      }
    },
    { '.logo': logo, '.screenshot': screenshot },
  );
  await page.screenshot({
    path: `${root}public/social-card.jpg`,
    type: 'jpeg',
    quality: 85,
  });
});

// The website's, in light and dark, and at half the size for small screens.
test.describe('website', () => {
  test.use({ deviceScaleFactor: 1.25 });

  async function save(page, name, small = true) {
    const input = await page.screenshot();
    for (const [suffix, width] of [
      ['', 'iw'],
      ...(small ? [['-small', 'iw/2']] : []),
    ])
      execFileSync(
        'ffmpeg',
        // prettier-ignore
        ['-v', 'error', '-y', '-i', '-', '-vf', `scale=${width}:-2`,
          '-c:v', 'libwebp', '-quality', '80', `${root}site/images/${name}${suffix}.webp`],
        { input },
      );
  }

  for (const colorScheme of ['light', 'dark']) {
    test(`website: make subtitles, ${colorScheme}`, async ({ page }) => {
      await mockSpeechSupport(page);
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize(WIDE);
      await playFolder(page);
      await openSubtitlesDialog(page);
      await save(page, `subtitles-${colorScheme}`);
    });

    test(`website: ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize(WIDE);
      await playFolder(page);
      await save(page, `playing-${colorScheme}`);

      await page.mouse.click(420, 120, { button: 'right' });
      await expect(page.locator('.context-menu')).toBeVisible();
      await save(page, `menu-${colorScheme}`);
      await page.keyboard.press('Escape');

      await page.keyboard.press('t');
      const link = page.getByLabel('Link');
      await expect(link).toHaveValue(/#watch=/);
      await link.evaluate(input => {
        input.value = 'https://play-video-app.netlify.app/#watch=k3Jx…';
        input.blur();
      });
      await save(page, `together-${colorScheme}`);
      await page.getByRole('button', { name: 'Stop sharing' }).click();
      await page.locator('.banner-close').click();
      // A focused button would take the shortcut.
      await page.evaluate(() => document.activeElement.blur());

      await page.keyboard.press('l');
      await expect(page.locator('.playlist-panel')).toBeVisible();
      await page.waitForTimeout(500);
      await save(page, `playlist-${colorScheme}`);

      await page.reload();
      await expect(page.locator('.saved-playlist')).toBeVisible();
      await save(page, `start-${colorScheme}`);
      await page.setViewportSize({ width: 390, height: 780 });
      await save(page, `phone-${colorScheme}`, false);
    });
  }
});
