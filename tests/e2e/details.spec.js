// The Video Details dialog, from the context menu.
import {
  dropFiles,
  expect,
  mockPickers,
  openApp,
  pickerFolder,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

const dialog = page => page.locator('.details-dialog');
const detail = (page, term) =>
  dialog(page).locator(`dt:text-is("${term}") + dd`);

async function openDetails(page) {
  await page.mouse.click(400, 200, { button: 'right' });
  await page
    .getByRole('menuitem', { name: 'Video Details…', exact: true })
    .click();
  await expect(dialog(page)).toBeVisible();
}

test('shows what is in the video', async ({ page }) => {
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
  await openDetails(page);
  await expect(detail(page, 'Name')).toHaveText('native.mp4');
  await expect(detail(page, 'Size')).toHaveText(/^\d+\.\d MB$/);
  await expect(detail(page, 'Duration')).toHaveText(/^\d+:\d\d$/);
  await expect(detail(page, 'Container')).toHaveText('MP4');
  await expect(detail(page, 'Resolution')).toHaveText('320×180');
  await expect(detail(page, 'Video codec')).toHaveText(/^H\.264 \(avc1\./);
  await expect(detail(page, 'Audio codec')).toHaveText(/^AAC/);
  // The browser doesn't say where the file is.
  await expect(detail(page, 'Path')).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
});

test('works for files played with WebCodecs', async ({ page }) => {
  await openApp(page);
  await dropFiles(page, video('ac3.mkv'));
  await waitForPlayback(page);
  await openDetails(page);
  await expect(detail(page, 'Container')).toHaveText('Matroska');
  await expect(detail(page, 'Audio codec')).toHaveText('Dolby Digital (ac-3)');
});

test('shows the path in an opened folder, and follows to the next video', async ({
  page,
}) => {
  await mockPickers(page);
  await openApp(page);
  await pickerFolder(
    page,
    video('native.mp4', 'Season 1/Episode 1.mp4'),
    video('native.mp4', 'Season 1/Episode 2.mp4'),
  );
  await page.locator('[data-action=open-folder]').click();
  await waitForPlayback(page);
  await openDetails(page);
  await expect(detail(page, 'Path')).toHaveText(
    'folder/Season 1/Episode 1.mp4',
  );

  // As when the first one ends.
  await page.locator('video').evaluate(element => {
    element.currentTime = element.duration - 0.2;
  });
  await expect(detail(page, 'Name')).toHaveText('Episode 2.mp4');
  await expect(detail(page, 'Path')).toHaveText(
    'folder/Season 1/Episode 2.mp4',
  );
  await expect(detail(page, 'Video codec')).toHaveText(/^H\.264/);
});
