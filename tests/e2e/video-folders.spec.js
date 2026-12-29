// Finding the subtitles next to a video that was opened by itself, in the
// folders chosen for it in the settings.
import {
  banner,
  dropFiles,
  expect,
  mockPickers,
  openApp,
  openSettings,
  pickerFolder,
  settings,
  subtitles,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

const overlay = page => page.locator('.subtitle-overlay');
const row = (page, name) => settings(page).getByRole('button', { name });
const CHOOSE = 'Find Subtitles in a Folder…';

// The file picker gives only the video, from a subfolder of that folder.
const openFilm = async page => {
  await page.evaluate(() => {
    window.showOpenFilePicker = async () => {
      const root = await navigator.storage.getDirectory();
      const folder = await root.getDirectoryHandle('folder');
      const films = await folder.getDirectoryHandle('Films');
      return [await films.getFileHandle('Film.mp4')];
    };
  });
  await page.getByRole('button', { name: 'Open video' }).click();
  await waitForPlayback(page, 0);
};

test.beforeEach(async ({ page }) => {
  await mockPickers(page);
  await openApp(page);
  await pickerFolder(
    page,
    video('native.mp4', 'Films/Film.mp4'),
    subtitles('Films/film.en.srt', 'Next to it'),
    subtitles('Film.srt', 'Elsewhere'),
  );
});

test('finds them right away, and after a restart', async ({ page }) => {
  await openFilm(page);
  await expect(overlay(page)).toBeHidden();
  await openSettings(page);
  await row(page, CHOOSE).click();
  await expect(overlay(page)).toHaveText('Next to it');

  await page.reload();
  await openFilm(page);
  await expect(overlay(page)).toHaveText('Next to it');

  await openSettings(page);
  await row(page, 'Stop Finding Subtitles in folder').click();
  await expect(row(page, CHOOSE)).toBeVisible();
  await page.reload();
  await openFilm(page);
  await waitForPlayback(page);
  await expect(overlay(page)).toBeHidden();
});

test('says so when access is needed again', async ({ page }) => {
  await openFilm(page);
  await openSettings(page);
  await row(page, CHOOSE).click();
  await expect(overlay(page)).toHaveText('Next to it');

  await page.addInitScript(() => {
    let state = 'prompt';
    window.allowAccess = false;
    const { prototype } = FileSystemDirectoryHandle;
    prototype.queryPermission = async () => state;
    prototype.requestPermission = async () => {
      if (!window.allowAccess) throw new DOMException('', 'SecurityError');
      return (state = 'granted');
    };
  });
  await page.reload();
  await openFilm(page);
  await expect(banner(page)).toContainText('allow access to folder');
  await page.evaluate(() => (window.allowAccess = true));
  await openSettings(page);
  await row(page, 'Allow Access to folder…').click();
  await expect(overlay(page)).toHaveText('Next to it');
  await openSettings(page);
  await expect(row(page, 'Allow Access to folder…')).toHaveCount(0);
});

test('leaves videos without a handle alone', async ({ page }) => {
  await openFilm(page);
  await openSettings(page);
  await row(page, CHOOSE).click();
  await expect(overlay(page)).toHaveText('Next to it');
  await dropFiles(page, video('native.mp4', 'Film.mp4'));
  await expect(overlay(page)).toBeHidden();
});

test('looks in more than one folder', async ({ page }) => {
  await openFilm(page);
  const choose = async name => {
    await page.evaluate(name => {
      window.showDirectoryPicker = async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle(name, {
          create: true,
        });
    }, name);
    await openSettings(page);
    await row(page, CHOOSE).click();
  };
  const rows = row(page, /^Stop Finding Subtitles in/);
  await choose('other share');
  await openSettings(page);
  await expect(rows).toHaveCount(1);
  await expect(overlay(page)).toBeHidden();
  await choose('folder');
  await expect(overlay(page)).toHaveText('Next to it');
  // Choosing one again doesn't list it twice.
  await choose('other share');
  await openSettings(page);
  await expect(rows).toHaveCount(2);

  await page.reload();
  await openFilm(page);
  await expect(overlay(page)).toHaveText('Next to it');
  await openSettings(page);
  await row(page, 'Stop Finding Subtitles in other share').click();
  await expect(rows).toHaveCount(1);
  await expect(row(page, 'Stop Finding Subtitles in folder')).toBeVisible();
});
