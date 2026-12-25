// The context menu: right-click on the video, or the Menu key.
import {
  dropFiles,
  expect,
  openApp,
  osd,
  playerState,
  subtitles,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

const menu = page => page.locator('.context-menu');
const menuItem = (page, name) =>
  menu(page).getByRole('menuitem', { name, exact: true });
const openMenu = page =>
  page.mouse
    .click(400, 200, { button: 'right' })
    .then(() => expect(menu(page)).toBeVisible());

test.beforeEach(async ({ page }) => {
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
});

test('right-click opens the menu; an item acts and closes it', async ({
  page,
}) => {
  await openMenu(page);
  await expect(menuItem(page, 'Pause')).toBeVisible();
  // One video: no previous / next.
  await expect(menuItem(page, 'Next Video')).toHaveCount(0);
  await menuItem(page, 'Pause').click();
  await expect(menu(page)).toBeHidden();
  await expect.poll(async () => (await playerState(page)).playing).toBe(false);
  await openMenu(page);
  await expect(menuItem(page, 'Play')).toBeVisible();
});

test('the wheel over the menu leaves the volume alone', async ({ page }) => {
  await openMenu(page);
  await menuItem(page, 'Pause').hover();
  await page.mouse.wheel(0, 100);
  // Next to the menu it still works, and only that notch counts.
  await page.mouse.move(100, 100);
  await page.mouse.wheel(0, 100);
  await expect(osd(page)).toHaveText('95%');
  await expect.poll(async () => (await playerState(page)).volume).toBe(0.95);
});

test('Escape or a click elsewhere closes it, without playing or pausing', async ({
  page,
}) => {
  await openMenu(page);
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();

  await openMenu(page);
  await page.mouse.click(900, 500);
  await expect(menu(page)).toBeHidden();
  await expect.poll(async () => (await playerState(page)).playing).toBe(true);
  // Keyboard shortcuts work again.
  await page.keyboard.press(' ');
  await expect.poll(async () => (await playerState(page)).playing).toBe(false);
});

test('works from the keyboard', async ({ page }) => {
  await page.keyboard.press('Shift+F10');
  await expect(menu(page)).toBeVisible();
  await expect(menuItem(page, 'Pause')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menuItem(page, 'Show Playlist')).toBeFocused();
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowUp'); // wraps
  await expect(menuItem(page, 'Keyboard Shortcuts')).toBeFocused();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeHidden();
  await expect(page.locator('.playlist-panel')).toBeVisible();
});

test('shows only what can be done now', async ({ page }) => {
  const extended = value =>
    page.evaluate(isExtended => {
      Object.defineProperty(screen, 'isExtended', {
        value: isExtended,
        configurable: true,
      });
    }, value);
  await dropFiles(
    page,
    video('native.mp4', 'a.mp4'),
    video('native.mp4', 'b.mp4'),
  );
  await expect(page).toHaveTitle(/\ba$/);
  await extended(false);
  await openMenu(page);
  await expect(menuItem(page, 'Next Video')).toBeVisible();
  await expect(menuItem(page, 'Previous Video')).toHaveCount(0);
  await expect(menuItem(page, 'Fullscreen On…')).toHaveCount(0);
  await menuItem(page, 'Next Video').click();
  await expect(page).toHaveTitle(/\bb$/);
  await extended(true);
  await openMenu(page);
  await expect(menuItem(page, 'Next Video')).toHaveCount(0);
  await expect(menuItem(page, 'Previous Video')).toBeVisible();
  await expect(menuItem(page, 'Fullscreen On…')).toBeVisible();
});

test('shows subtitles only when there are some', async ({ page }) => {
  await openMenu(page);
  const item = menu(page).getByRole('menuitemcheckbox', { name: 'Subtitles' });
  await expect(item).toHaveCount(0);
  await page.keyboard.press('Escape');

  await dropFiles(page, subtitles('native.srt', 'Text'));
  await expect(page.locator('.subtitle-overlay')).toHaveText('Text');
  await openMenu(page);
  await expect(item).toHaveAttribute('aria-checked', 'true');
  await item.click();
  await expect(page.locator('.subtitle-overlay')).toBeHidden();
});

test('the list of shortcuts leaves out the same', async ({ page }) => {
  const overlay = page.locator('.shortcuts-overlay');
  const listed = text => overlay.getByText(text, { exact: true });
  await page.keyboard.press('?');
  await expect(listed('Play / pause')).toBeVisible();
  for (const text of [
    'Next / previous video in the playlist',
    'Subtitles on / off',
    'Window size 75% / 100% / 150% / 200%',
  ])
    await expect(listed(text)).toBeHidden();
  await page.keyboard.press('?');

  await dropFiles(page, subtitles('native.srt', 'Text'));
  await expect(page.locator('.subtitle-overlay')).toHaveText('Text');
  await page.keyboard.press('?');
  await expect(listed('Subtitles on / off')).toBeVisible();
});

test('the control bar and the start screen keep the browser menu', async ({
  page,
}) => {
  await page.locator('.control-seek').click({ button: 'right' });
  await expect(menu(page)).toBeHidden();

  await openApp(page);
  await page.mouse.click(640, 300, { button: 'right' });
  await expect(menu(page)).toBeHidden();
});
