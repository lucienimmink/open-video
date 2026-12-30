// The playlist: opening a folder, adding videos, the playlist panel
// (playing, removing, reordering, shuffling) and continuing it after a
// restart. The pickers are mocked (see mockPickers in helpers.js).
import {
  banner,
  dropFiles,
  expect,
  mockPickers,
  openApp,
  osd,
  pickerFiles,
  pickerFolder,
  subtitles,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

const episodes = (...numbers) =>
  numbers.map(n => video('native.mp4', `Episode ${n}.mp4`));

const panel = page => page.locator('.playlist-panel');
const rows = page => page.locator('.playlist-list li');
const titles = page =>
  page.locator('.playlist-list .row-title').allTextContents();
const playingTitle = page =>
  page.locator('.playlist-open[aria-current] .row-title');

async function openFolderOf(page, ...numbers) {
  await pickerFolder(page, ...episodes(...numbers));
  await page.keyboard.press('Shift+O');
  await waitForPlayback(page, 0);
  await expect(page).toHaveTitle(/Episode 1/);
}

test.beforeEach(async ({ page }) => {
  await mockPickers(page);
  await openApp(page);
});

test('Shift+O opens a folder and L shows its playlist', async ({ page }) => {
  await openFolderOf(page, 1, 2, 3);
  await expect(panel(page)).toBeHidden();
  await page.keyboard.press('l');
  await expect(panel(page)).toBeVisible();
  await expect(page.locator('.playlist-count')).toHaveText('3 videos');
  expect(await titles(page)).toEqual([
    'Episode 1.mp4',
    'Episode 2.mp4',
    'Episode 3.mp4',
  ]);
  await expect(playingTitle(page)).toHaveText('Episode 1.mp4');

  await rows(page).nth(2).locator('.playlist-open').click();
  await expect(page).toHaveTitle(/Episode 3/);
  await expect(playingTitle(page)).toHaveText('Episode 3.mp4');

  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await page.locator('.control-playlist').click();
  await expect(panel(page)).toBeVisible();
});

test('+ adds videos to the end of the playlist', async ({ page }) => {
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page, 0);
  await pickerFiles(page, ...episodes(1, 2));
  await page.keyboard.press('+');
  await expect(osd(page)).toHaveText('Added 2 videos');
  await expect(page).toHaveTitle(/native/); // keeps playing
  await page.keyboard.press('l');
  expect(await titles(page)).toEqual([
    'native.mp4',
    'Episode 1.mp4',
    'Episode 2.mp4',
  ]);
  await expect(page.locator('.control-next')).toBeEnabled();
});

test('entries can be removed', async ({ page }) => {
  await openFolderOf(page, 1, 2, 3);
  await page.keyboard.press('l');
  await rows(page).nth(1).hover();
  await rows(page)
    .nth(1)
    .getByRole('button', { name: /Remove/ })
    .click();
  expect(await titles(page)).toEqual(['Episode 1.mp4', 'Episode 3.mp4']);

  // Removing the video that plays goes on with the next one.
  await rows(page).nth(0).hover();
  await rows(page)
    .nth(0)
    .getByRole('button', { name: /Remove/ })
    .click();
  await expect(page).toHaveTitle(/Episode 3/);
  expect(await titles(page)).toEqual(['Episode 3.mp4']);
  await expect(page.locator('.playlist-shuffle')).toBeHidden();

  // Removing the last one goes back to the start screen.
  await rows(page).nth(0).hover();
  await rows(page)
    .nth(0)
    .getByRole('button', { name: /Remove/ })
    .click();
  await expect(page.locator('body')).toHaveClass(/idle/);
});

test('entries can be reordered by dragging', async ({ page }) => {
  await openFolderOf(page, 1, 2, 3);
  await page.keyboard.press('l');
  // Episode 3 onto the top half of Episode 1: before it.
  await rows(page)
    .nth(2)
    .dragTo(rows(page).nth(0), { targetPosition: { x: 40, y: 4 } });
  expect(await titles(page)).toEqual([
    'Episode 3.mp4',
    'Episode 1.mp4',
    'Episode 2.mp4',
  ]);
  // The playing video keeps playing; what's next follows the new order.
  await expect(playingTitle(page)).toHaveText('Episode 1.mp4');
  await page.keyboard.press('Shift+N');
  await expect(page).toHaveTitle(/Episode 2/);
});

test('Alt+arrows move the focused entry', async ({ page }) => {
  await openFolderOf(page, 1, 2, 3);
  await page.keyboard.press('l');
  await rows(page).nth(0).locator('.playlist-open').focus();
  await page.keyboard.press('Alt+ArrowDown');
  await page.keyboard.press('Alt+ArrowDown');
  expect(await titles(page)).toEqual([
    'Episode 2.mp4',
    'Episode 3.mp4',
    'Episode 1.mp4',
  ]);
  await page.keyboard.press('Alt+ArrowUp');
  expect(await titles(page)).toEqual([
    'Episode 2.mp4',
    'Episode 1.mp4',
    'Episode 3.mp4',
  ]);
});

test('shuffle keeps the playing video first', async ({ page }) => {
  await openFolderOf(page, 1, 2, 3, 4, 5);
  await page.keyboard.press('l');
  await rows(page).nth(2).locator('.playlist-open').click();
  await expect(page).toHaveTitle(/Episode 3/);
  await page.locator('.playlist-shuffle').click();
  await expect(osd(page)).toHaveText('Shuffled');
  const shuffled = await titles(page);
  expect(shuffled[0]).toBe('Episode 3.mp4');
  expect([...shuffled].sort()).toEqual(
    [1, 2, 3, 4, 5].map(n => `Episode ${n}.mp4`),
  );
  await expect(page.locator('.control-previous')).toBeDisabled();
});

test('the playlist can be continued after a restart', async ({ page }) => {
  await openFolderOf(page, 1, 2, 3);
  await page.keyboard.press('Shift+N');
  await expect(page).toHaveTitle(/Episode 2/);

  await page.reload();
  const saved = page.locator('.saved-playlist');
  await expect(saved).toBeVisible();
  await expect(saved).toContainText('Episode 2.mp4 · 2 of 3');
  await saved.getByRole('button', { name: /Continue playlist/ }).click();
  await expect(page).toHaveTitle(/Episode 2/);
  await page.keyboard.press('l');
  expect(await titles(page)).toHaveLength(3);
  await expect(playingTitle(page)).toHaveText('Episode 2.mp4');

  // It can be forgotten.
  await page.reload();
  await saved.getByRole('button', { name: 'Forget the playlist' }).click();
  await expect(saved).toBeHidden();
  await page.reload();
  await expect(page.locator('.recent')).toBeVisible();
  await expect(saved).toBeHidden();
});

test('finds subtitles saved after the folder was opened', async ({ page }) => {
  const overlay = page.locator('.subtitle-overlay');
  await openFolderOf(page, 1, 2);
  await expect(overlay).toBeHidden();
  await pickerFolder(page, subtitles('Episode 1.nl.srt', 'Saved later'));

  // When it's played again from the playlist.
  await page.keyboard.press('Shift+N');
  await expect(page).toHaveTitle(/Episode 2/);
  await page.keyboard.press('Shift+P');
  await expect(page).toHaveTitle(/Episode 1/);
  await expect(overlay).toHaveText('Saved later');

  // And after a restart.
  await page.reload();
  await page.getByRole('button', { name: /Continue playlist/ }).click();
  await expect(page).toHaveTitle(/Episode 1/);
  await expect(overlay).toHaveText('Saved later');
});

test('a single video is not offered as a playlist', async ({ page }) => {
  await pickerFiles(page, video('native.mp4'));
  await page.getByRole('button', { name: 'Open video' }).click();
  await waitForPlayback(page, 0);
  await page.reload();
  await expect(page.locator('.recent')).toBeVisible();
  await expect(page.locator('.saved-playlist')).toBeHidden();
});

test('the wheel scrolls the playlist, not the volume', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 400 });
  await openFolderOf(page, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10);
  await page.keyboard.press('l');
  const list = page.locator('.playlist-list');
  await list.hover();
  await page.mouse.wheel(0, 200);
  await expect
    .poll(() => list.evaluate(element => element.scrollTop))
    .toBeGreaterThan(0);
  await expect(page.locator('.control-volume-slider')).toHaveValue('1');
  await expect(page.locator('.key-feedback')).toBeEmpty();
});

test('a toast names each video as it starts', async ({ page }) => {
  await openFolderOf(page, 1, 2);
  await expect(banner(page)).toHaveText('Episode 1.mp4');
  await expect(banner(page)).toBeHidden({ timeout: 5000 });
  await page.keyboard.press('Shift+N');
  await expect(banner(page)).toHaveText('Episode 2.mp4');
});
