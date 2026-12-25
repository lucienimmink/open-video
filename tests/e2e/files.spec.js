// Opening files with the pickers, recently played files, resuming, and
// folders as playlists. The pickers are mocked to return real handles (see
// mockPickers in helpers.js).
import {
  dropFiles,
  expect,
  mockPickers,
  openApp,
  osd,
  pickerFiles,
  pickerFolder,
  playerState,
  seekTo,
  subtitles,
  test,
  textFile,
  video,
  waitForPlayback,
} from './helpers.js';

test.beforeEach(async ({ page }) => {
  await mockPickers(page);
  await openApp(page);
});

const recentItems = page => page.locator('.recent-list li');

test('opens a video with the file picker', async ({ page }) => {
  await pickerFiles(page, video('native.mp4'));
  await page.getByRole('button', { name: 'Open video' }).click();
  await waitForPlayback(page);
  await expect(page).toHaveTitle('native.mp4');
});

test('O opens the file picker while playing', async ({ page }) => {
  await dropFiles(page, video('sample.ts'));
  await waitForPlayback(page);
  await pickerFiles(page, video('native.mp4'));
  await page.keyboard.press('o');
  await expect(page).toHaveTitle('native.mp4');
});

test('remembers recently played files and where they were left', async ({
  page,
}) => {
  await pickerFiles(page, video('native.mp4'));
  await page.getByRole('button', { name: 'Open video' }).click();
  await waitForPlayback(page);
  await seekTo(page, 8);
  await page.keyboard.press(' '); // pausing saves the position
  await expect(page).toHaveTitle('Paused: native.mp4');

  await page.reload();
  await expect(recentItems(page)).toHaveCount(1);
  await expect(recentItems(page)).toContainText('native.mp4');
  await expect(recentItems(page)).toContainText('0:08 / 0:20');

  await recentItems(page).locator('.recent-open').click();
  await expect(osd(page)).toHaveText('Resumed at 0:08');
  await expect
    .poll(async () => (await playerState(page)).time)
    .toBeGreaterThanOrEqual(8);
});

test('does not resume near the start or the end', async ({ page }) => {
  await pickerFiles(page, video('native.mp4'));
  await page.getByRole('button', { name: 'Open video' }).click();
  await waitForPlayback(page);
  await seekTo(page, 15);
  await page.keyboard.press(' ');
  await page.reload();
  await recentItems(page).locator('.recent-open').click();
  await waitForPlayback(page, 0);
  await expect.poll(async () => (await playerState(page)).time).toBeLessThan(5);
});

test('files can be removed from the list', async ({ page }) => {
  await pickerFiles(page, video('native.mp4'));
  await page.getByRole('button', { name: 'Open video' }).click();
  await waitForPlayback(page);
  await page.reload();
  await page
    .getByRole('button', { name: 'Remove native.mp4 from recently played' })
    .click();
  await expect(page.locator('.recent')).toBeHidden();
  await page.reload();
  await expect(page.locator('.recent')).toBeHidden();
});

test('lists at most 10 files, and clearing also forgets older ones', async ({
  page,
}) => {
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle('old.mp4', { create: true });
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('open-video');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite');
      for (let i = 1; i <= 12; i++)
        tx.objectStore('files').put({
          key: `video ${i}`,
          name: `Video ${i}.mp4`,
          position: 0,
          duration: 0,
          lastPlayed: i,
          handle,
        });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await expect(recentItems(page)).toHaveCount(10);
  await expect(recentItems(page).first()).toContainText('Video 12.mp4');
  await page.getByRole('button', { name: 'Clear recently played' }).click();
  await expect(page.locator('.recent')).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Open video' })).toBeVisible();
  await expect(recentItems(page)).toHaveCount(0);
});

test('dropped files without a handle are not listed', async ({ page }) => {
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
  await page.reload();
  await expect(page.locator('.recent')).toBeHidden();
});

test.describe('a folder', () => {
  test.beforeEach(async ({ page }) => {
    await pickerFolder(
      page,
      video('native.mp4', 'Episode 10.mp4'),
      video('native.mp4', 'Episode 2.mp4'),
      subtitles('Episode 2.srt', 'Subtitles for 2'),
      textFile('notes.txt', 'not a video'),
    );
    await page.getByRole('button', { name: 'Open folder' }).click();
    await waitForPlayback(page);
  });

  test('plays its videos in name order, with subtitles', async ({ page }) => {
    // Numbers sort as numbers: 2 before 10.
    await expect(page).toHaveTitle('Episode 2.mp4');
    await expect(page.locator('.subtitle-overlay')).toHaveText(
      'Subtitles for 2',
    );
    await expect(page.locator('.control-previous')).toBeDisabled();
    await expect(page.locator('.control-next')).toBeEnabled();
  });

  test('Shift+N and Shift+P go to the next and previous video', async ({
    page,
  }) => {
    await page.keyboard.press('Shift+N');
    await expect(page).toHaveTitle('Episode 10.mp4');
    await expect(page.locator('.subtitle-overlay')).toBeHidden();
    await expect(page.locator('.control-next')).toBeDisabled();
    await page.keyboard.press('Shift+N'); // no further
    await expect(page).toHaveTitle('Episode 10.mp4');
    await page.keyboard.press('Shift+P');
    await expect(page).toHaveTitle('Episode 2.mp4');
  });

  test('the buttons go to the next and previous video', async ({ page }) => {
    await page.locator('.control-next').click();
    await expect(page).toHaveTitle('Episode 10.mp4');
    await page.locator('.control-previous').click();
    await expect(page).toHaveTitle('Episode 2.mp4');
  });

  test('the next video starts when one ends', async ({ page }) => {
    await seekTo(page, 19.5);
    await expect(page).toHaveTitle('Episode 10.mp4', { timeout: 10_000 });
  });

  test('is not opened when it has no videos', async ({ page }) => {
    await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      await root.removeEntry('folder', { recursive: true });
      const folder = await root.getDirectoryHandle('folder', { create: true });
      await folder.getFileHandle('notes.txt', { create: true });
    });
    await page.keyboard.press(' ');
    await page.reload();
    await page.getByRole('button', { name: 'Open folder' }).click();
    await expect(page.locator('.banner-text')).toHaveText(
      'No videos found in folder',
    );
  });
});

test('a folder plays the videos in its subfolders too', async ({ page }) => {
  await pickerFolder(
    page,
    video('native.mp4', 'Season 10/Episode 1.mp4'),
    video('native.mp4', 'Season 2/Extras/Bloopers.mp4'),
    video('native.mp4', 'Season 2/Episode 1.mp4'),
    subtitles('Season 2/Episode 1.srt', 'Season 2 subtitles'),
    video('native.mp4', 'Trailer.mp4'),
    textFile('Artwork/notes.txt', 'not a video'),
  );
  await page.getByRole('button', { name: 'Open folder' }).click();
  await waitForPlayback(page, 0);
  await page.keyboard.press('l');
  // A folder's own videos come first, then its subfolders in name order.
  await expect(page.locator('.playlist-list .row-title')).toHaveText([
    'Trailer.mp4',
    'Episode 1.mp4',
    'Bloopers.mp4',
    'Episode 1.mp4',
  ]);
  const open = page.locator('.playlist-open');
  const overlay = page.locator('.subtitle-overlay');
  await open.nth(1).click();
  await expect(overlay).toHaveText('Season 2 subtitles');
  // The same name in another folder doesn't get those subtitles.
  await open.nth(3).click();
  await expect(open.nth(3)).toHaveAttribute('aria-current', 'true');
  await waitForPlayback(page, 0);
  await expect(overlay).toBeHidden();
});

test('plays files the OS opens with the installed app', async ({ page }) => {
  await page.addInitScript(() => {
    // Chromium has a launchQueue of its own; replace it.
    Object.defineProperty(window, 'launchQueue', {
      value: { setConsumer: consumer => (window.launch = consumer) },
    });
  });
  await page.reload();
  await pickerFiles(page, video('native.mp4'));
  await page.evaluate(async () => {
    const files = await window.showOpenFilePicker();
    window.launch({ files });
  });
  await waitForPlayback(page);
  await expect(page).toHaveTitle('native.mp4');
});
