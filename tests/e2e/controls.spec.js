import {
  dropFiles,
  expect,
  openApp,
  playerState,
  seekTo,
  subtitles,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

// The same control bar serves both engines.
for (const fixture of ['native.mp4', 'sample.ts']) {
  test.describe(`control bar (${fixture})`, () => {
    test.beforeEach(async ({ page }) => {
      await openApp(page);
      const name = fixture.replace(/\.\w+$/, '.srt');
      await dropFiles(page, video(fixture), subtitles(name, 'Subtitle'));
      await waitForPlayback(page);
    });

    test('play and pause', async ({ page }) => {
      const play = page.locator('.control-play');
      await expect(play).toHaveAttribute('aria-label', 'Pause (Space)');
      await play.click();
      await expect(play).toHaveAttribute('aria-label', 'Play (Space)');
      await expect(page).toHaveTitle(`Paused: ${fixture}`);
      const time = (await playerState(page)).time;
      await page.waitForTimeout(500);
      await expect.poll(async () => (await playerState(page)).time).toBe(time);
      await play.click();
      await expect(page).toHaveTitle(fixture);
      await waitForPlayback(page, time);
    });

    test('seek bar', async ({ page }) => {
      await seekTo(page, 4);
      await expect
        .poll(async () => (await playerState(page)).time)
        .toBeGreaterThanOrEqual(4);
      await expect(page.locator('.control-elapsed')).toHaveText(/^0:0[4-6]$/);
    });

    test('mute and volume', async ({ page }) => {
      const mute = page.locator('.control-mute');
      await mute.click();
      await expect(mute).toHaveAttribute('aria-label', 'Unmute');
      await expect
        .poll(() => playerState(page))
        .toMatchObject({
          volume: 0,
          muteIcon: 'volume-muted',
        });
      await mute.click();
      await expect.poll(async () => (await playerState(page)).volume).toBe(1);

      await page.locator('.control-volume-slider').evaluate(input => {
        input.value = '0.3';
        input.dispatchEvent(new Event('input'));
      });
      await expect
        .poll(() => playerState(page))
        .toMatchObject({
          volume: 0.3,
          muteIcon: 'volume-low',
        });
    });

    test('subtitles on and off', async ({ page }) => {
      const button = page.locator('.control-subtitles');
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('.subtitle-overlay')).toBeHidden();
      await button.click();
      await expect(page.locator('.subtitle-overlay')).toHaveText('Subtitle');
    });

    test('fullscreen', async ({ page }) => {
      const button = page.locator('.control-fullscreen');
      await button.click();
      await expect(button).toHaveAttribute(
        'aria-label',
        'Leave fullscreen (F)',
      );
      await button.click();
      await expect(button).toHaveAttribute('aria-label', 'Fullscreen (F)');
    });

    test('buttons give the keyboard back after a click', async ({ page }) => {
      await page.locator('.control-play').click();
      await expect(page.locator('.control-play')).not.toBeFocused();
      await page.keyboard.press(' ');
      await expect(page.locator('.control-play')).toHaveAttribute(
        'aria-label',
        'Pause (Space)',
      );
    });
  });
}

test.describe('control bar visibility', () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
    await dropFiles(page, video('native.mp4'));
    await waitForPlayback(page);
  });

  test('shows on pointer movement and hides after a while', async ({
    page,
  }) => {
    const controls = page.locator('.controls');
    await page.mouse.move(600, 300);
    await page.mouse.move(640, 320);
    await expect(controls).toHaveClass(/revealed/);
    await expect(page.locator('body')).toHaveClass(/pointer-active/);
    await expect(controls).not.toHaveClass(/revealed/, { timeout: 5000 });
    await expect(page.locator('body')).not.toHaveClass(/pointer-active/);
  });

  test('stays while paused', async ({ page }) => {
    await page.keyboard.press(' ');
    await expect(page.locator('.controls')).toHaveClass(/paused/);
    await expect(page.locator('.controls')).toBeVisible();
  });

  test('previous and next show only for a playlist', async ({ page }) => {
    await expect(page.locator('.control-previous')).toBeHidden();
    await expect(page.locator('.control-next')).toBeHidden();
  });
});
