// Choosing tracks: audio and video tracks of files that have several
// (tracks.mkv: 320×180 and "Small" 160×90 video, English and Dutch audio),
// and subtitle files.
import {
  dropFiles,
  expect,
  mockPickers,
  openApp,
  osd,
  pickerFolder,
  subtitles,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

// The first choice of subtitles follows the browser's language.
test.use({ locale: 'en-US' });

const menu = page => page.locator('.context-menu');
const openMenu = async page => {
  await page.mouse.click(400, 200, { button: 'right' });
  await expect(menu(page)).toBeVisible();
};
const choice = (page, group, name) =>
  menu(page)
    .getByRole('group', { name: group })
    .getByRole('menuitemradio', { name });
const overlay = page => page.locator('.subtitle-overlay');

test.describe('a file with several tracks', () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
    await dropFiles(page, video('tracks.mkv'));
    await waitForPlayback(page);
  });

  test('plays with WebCodecs and lists its audio tracks', async ({ page }) => {
    await expect(page.locator('body')).toHaveClass(/webcodecs/);
    await openMenu(page);
    await expect(
      choice(page, 'Audio Track', 'English · AAC Mono'),
    ).toHaveAttribute('aria-checked', 'true');
    await choice(page, 'Audio Track', 'Dutch · AAC Mono').click();
    await expect(osd(page)).toHaveText('Dutch · AAC Mono');
    await openMenu(page);
    await expect(
      choice(page, 'Audio Track', 'Dutch · AAC Mono'),
    ).toHaveAttribute('aria-checked', 'true');
    // Playback goes on.
    const time = await page.locator('.control-seek').inputValue();
    await page.keyboard.press('Escape');
    await expect
      .poll(() => page.locator('.control-seek').inputValue())
      .not.toBe(time);
  });

  test('Shift+A goes to the next audio track', async ({ page }) => {
    await page.keyboard.press('Shift+A');
    await expect(osd(page)).toHaveText('Dutch · AAC Mono');
    await page.keyboard.press('Shift+A');
    await expect(osd(page)).toHaveText('English · AAC Mono');
  });

  test('switches the video track', async ({ page }) => {
    const width = () =>
      page.evaluate(() => document.querySelector('video').videoWidth);
    await expect.poll(width).toBe(320);
    await openMenu(page);
    await choice(page, 'Video Track', 'Small · H.264 · 160×90').click();
    await expect(osd(page)).toHaveText('Small · H.264 · 160×90');
    await expect.poll(width).toBe(160);
  });
});

test('a file with one audio track has no track choice', async ({ page }) => {
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
  await openMenu(page);
  await expect(
    menu(page).getByRole('group', { name: 'Audio Track' }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+A');
  await expect(page.locator('.banner-text')).toHaveText(
    'This video has one audio track',
  );
});

test.describe('several subtitle files', () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
    await dropFiles(
      page,
      video('native.mp4'),
      subtitles('native.nl.srt', 'Hallo'),
      subtitles('native.en.srt', 'Hello'),
    );
    await waitForPlayback(page, 0);
  });

  test("shows the browser's language first; others can be chosen", async ({
    page,
  }) => {
    await expect(overlay(page)).toHaveText('Hello');
    await openMenu(page);
    await expect(choice(page, 'Subtitles', 'English')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await choice(page, 'Subtitles', 'Dutch').click();
    await expect(overlay(page)).toHaveText('Hallo');
    await openMenu(page);
    await choice(page, 'Subtitles', 'Off').click();
    await expect(overlay(page)).toBeHidden();
    await expect(osd(page)).toHaveText('Subtitles off');
  });

  test('Shift+C goes through them, then off; C turns them on and off', async ({
    page,
  }) => {
    // English shows (the browser's language); Dutch comes first in the
    // file order, so the cycle goes English, off, Dutch, English.
    await expect(overlay(page)).toHaveText('Hello');
    await page.keyboard.press('Shift+C');
    await expect(overlay(page)).toBeHidden();
    await page.keyboard.press('Shift+C');
    await expect(overlay(page)).toHaveText('Hallo');
    await page.keyboard.press('c');
    await expect(overlay(page)).toBeHidden();
    await page.keyboard.press('c');
    await expect(overlay(page)).toHaveText('Hallo');
  });

  test('a dropped subtitle file is added and shown', async ({ page }) => {
    await dropFiles(page, subtitles('extra.srt', 'Extra'));
    await expect(overlay(page)).toHaveText('Extra');
    await openMenu(page);
    await expect(choice(page, 'Subtitles', 'extra')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(
      menu(page)
        .getByRole('group', { name: 'Subtitles' })
        .getByRole('menuitemradio'),
    ).toHaveCount(4);
  });
});

test('the chosen language carries over to the next video', async ({ page }) => {
  await mockPickers(page);
  await openApp(page);
  await pickerFolder(
    page,
    video('native.mp4', 'Episode 1.mp4'),
    subtitles('Episode 1.en.srt', 'One'),
    subtitles('Episode 1.nl.srt', 'Een'),
    video('native.mp4', 'Episode 2.mp4'),
    subtitles('Episode 2.en.srt', 'Two'),
    subtitles('Episode 2.nl.srt', 'Twee'),
  );
  await page.keyboard.press('Shift+O');
  await expect(overlay(page)).toHaveText('One');
  await openMenu(page);
  await choice(page, 'Subtitles', 'Dutch').click();
  await expect(overlay(page)).toHaveText('Een');
  await page.keyboard.press('Shift+N');
  await expect(page).toHaveTitle(/Episode 2/);
  await expect(overlay(page)).toHaveText('Twee');

  // Off stays off.
  await page.keyboard.press('c');
  await expect(overlay(page)).toBeHidden();
  await page.keyboard.press('Shift+P');
  await expect(page).toHaveTitle(/Episode 1/);
  await page.waitForTimeout(500);
  await expect(overlay(page)).toBeHidden();
});
