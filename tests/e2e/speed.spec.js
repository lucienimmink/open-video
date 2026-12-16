// Playback speed ([ and ], the context menu) and the subtitle style.
import {
  currentTime,
  dropFiles,
  expect,
  openApp,
  osd,
  playerState,
  stored,
  subtitles,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

const menu = page => page.locator('.context-menu');
const openMenu = page =>
  page.mouse
    .click(400, 200, { button: 'right' })
    .then(() => expect(menu(page)).toBeVisible());

// How many seconds of video play in `wall` seconds.
async function progressIn(page, wall) {
  const before = await currentTime(page);
  await page.waitForTimeout(wall * 1000);
  return (await currentTime(page)) - before;
}

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test('[ and ] change the speed between 0.25× and 3×, = resets it', async ({
  page,
}) => {
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
  const element = () =>
    page.evaluate(() => {
      const { playbackRate, preservesPitch } = document.querySelector('video');
      return { playbackRate, preservesPitch };
    });

  await page.keyboard.press(']');
  await page.keyboard.press(']');
  await expect(osd(page)).toHaveText('Speed 1.5×');
  expect(await element()).toEqual({ playbackRate: 1.5, preservesPitch: true });

  for (let i = 0; i < 12; i++) await page.keyboard.press(']');
  await expect(osd(page)).toHaveText('Speed 3×');
  for (let i = 0; i < 12; i++) await page.keyboard.press('[');
  await expect(osd(page)).toHaveText('Speed 0.25×');
  expect((await element()).playbackRate).toBe(0.25);

  await page.keyboard.press('=');
  await expect(osd(page)).toHaveText('Speed 1×');
  expect((await element()).playbackRate).toBe(1);
  await page.keyboard.press('>');
  await expect(osd(page)).toHaveText('Speed 1.25×');
});

test('WebCodecs playback follows the speed, and the next video keeps it', async ({
  page,
}) => {
  await dropFiles(page, video('sample.ts'));
  await waitForPlayback(page);
  expect((await playerState(page)).engine).toBe('webcodecs');
  for (let i = 0; i < 4; i++) await page.keyboard.press(']');
  await expect(osd(page)).toHaveText('Speed 2×');
  const progress = await progressIn(page, 1.5);
  expect(progress).toBeGreaterThan(2.2);
  expect(progress).toBeLessThan(3.8);

  // AC-3 audio, decoded in WebAssembly, stretched too.
  await dropFiles(page, video('ac3.mkv'));
  await waitForPlayback(page, 0.2);
  expect(await progressIn(page, 1)).toBeGreaterThan(1.4);
  expect((await playerState(page)).playing).toBe(true);

  await page.keyboard.press('[');
  await page.keyboard.press('[');
  await page.keyboard.press('[');
  await page.keyboard.press('[');
  await page.keyboard.press('[');
  await expect(osd(page)).toHaveText('Speed 0.75×');
  const slow = await progressIn(page, 1.5);
  expect(slow).toBeGreaterThan(0.8);
  expect(slow).toBeLessThan(1.4);
});

test('the speed can be stepped in the context menu, which stays open', async ({
  page,
}) => {
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
  await openMenu(page);
  const speed = menu(page).getByRole('group', { name: 'Speed' });
  await speed.getByRole('menuitem', { name: 'Faster' }).click();
  await speed.getByRole('menuitem', { name: 'Faster' }).click();
  await expect(menu(page)).toBeVisible();
  await expect(speed.locator('.menu-value')).toHaveText('1.5×');
  await expect(osd(page)).toHaveText('Speed 1.5×');

  await speed.locator('.menu-value').click();
  await expect(speed.locator('.menu-value')).toHaveText('1×');
  for (let i = 0; i < 3; i++)
    await speed.getByRole('menuitem', { name: 'Slower' }).click();
  await expect(speed.locator('.menu-value')).toHaveText('0.25×');
  await expect(speed.getByRole('menuitem', { name: 'Slower' })).toBeDisabled();
});

test('subtitle size and background, remembered', async ({ page }) => {
  await dropFiles(page, video('native.mp4'), subtitles('native.srt', 'Text'));
  await waitForPlayback(page);
  const overlay = page.locator('.subtitle-overlay');
  await expect(overlay).toHaveText('Text');
  const fontSize = () =>
    overlay.evaluate(element => parseFloat(getComputedStyle(element).fontSize));
  const normal = await fontSize();

  await openMenu(page);
  const size = menu(page).getByRole('group', { name: 'Subtitle Size' });
  await size.getByRole('menuitem', { name: 'Larger subtitles' }).click();
  await size.getByRole('menuitem', { name: 'Larger subtitles' }).click();
  await expect(size.locator('.menu-value')).toHaveText('150%');
  await expect(osd(page)).toHaveText('Subtitle size 150%');
  expect(await fontSize()).toBeCloseTo(normal * 1.5, 0);

  await menu(page)
    .getByRole('menuitemcheckbox', { name: 'Subtitle Background' })
    .click();
  await expect(menu(page)).toBeHidden();
  await expect(overlay).toHaveClass(/boxed/);
  await expect(overlay.locator('.subtitle-text')).toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0.75)',
  );
  expect(await stored(page, 'subtitle-size')).toBe('1.5');
  expect(await stored(page, 'subtitle-background')).toBe('1');

  await page.reload();
  await dropFiles(page, video('native.mp4'), subtitles('native.srt', 'Text'));
  await waitForPlayback(page);
  await expect(overlay).toHaveClass(/boxed/);
  expect(await fontSize()).toBeCloseTo(normal * 1.5, 0);
  await openMenu(page);
  await expect(
    menu(page).getByRole('menuitemcheckbox', { name: 'Subtitle Background' }),
  ).toHaveAttribute('aria-checked', 'true');
});
