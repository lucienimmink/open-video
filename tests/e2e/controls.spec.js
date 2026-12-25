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
import { formatTime } from '../../src/lib/format.js';

// The same control bar serves both engines.
for (const fixture of ['native.mp4', 'sample.ts']) {
  const title = fixture.replace(/\.\w+$/, '');
  test.describe(`control bar (${fixture})`, () => {
    test.beforeEach(async ({ page }) => {
      await openApp(page);
      await dropFiles(
        page,
        video(fixture),
        subtitles(`${title}.srt`, 'Subtitle'),
      );
      await waitForPlayback(page);
    });

    test('play and pause', async ({ page }) => {
      const play = page.locator('.control-play');
      await expect(play).toHaveAttribute('aria-label', 'Pause (Space)');
      await play.click();
      await expect(play).toHaveAttribute('aria-label', 'Play (Space)');
      await expect(page).toHaveTitle(`Paused: ${title}`);
      const time = (await playerState(page)).time;
      await page.waitForTimeout(500);
      await expect.poll(async () => (await playerState(page)).time).toBe(time);
      await play.click();
      await expect(page).toHaveTitle(title);
      await expect(page.locator('.titlebar-title')).toHaveText(title);
      await waitForPlayback(page, time);
    });

    test('seek bar', async ({ page }) => {
      await seekTo(page, 4);
      await expect
        .poll(async () => (await playerState(page)).time)
        .toBeGreaterThanOrEqual(4);
      await expect(page.locator('.control-elapsed')).toHaveText(/^0:0[4-6]$/);
    });

    test('the time shows above the seek bar while dragging', async ({
      page,
    }) => {
      const time = page.locator('.control-seek-time');
      await expect(time).toBeHidden();
      const bar = await page.locator('.control-seek').boundingBox();
      const y = bar.y + bar.height / 2;
      const start = bar.x + bar.width / 4;
      await page.mouse.move(start, y);
      await page.mouse.down();
      for (const fraction of [0, 0.5, 1]) {
        const x = bar.x + bar.width * fraction;
        await page.mouse.move(x, y);
        await expect(time).toBeVisible();
        await expect(time).toHaveText(
          await page.locator('.control-elapsed').textContent(),
        );
        // Centred on the thumb, which stays within the bar.
        const thumb = Math.min(Math.max(x, bar.x + 10), bar.x + bar.width - 10);
        const box = await time.boundingBox();
        expect(Math.abs(box.x + box.width / 2 - thumb)).toBeLessThan(8);
        expect(box.y + box.height).toBeLessThan(bar.y);
      }
      // Also when let go where the drag started.
      await page.mouse.move(start, y);
      await page.mouse.up();
      await page.mouse.move(start, bar.y - 200);
      await expect(time).toBeHidden();
    });

    test('dragging the seek bar back to where it was ends the drag', async ({
      page,
    }) => {
      await page.keyboard.press(' ');
      const bar = await page.locator('.control-seek').boundingBox();
      const x = bar.x + bar.width / 2;
      const y = bar.y + bar.height / 2;
      await page.mouse.click(x, y);
      const { time } = await playerState(page);
      await page.mouse.down();
      await page.mouse.move(x + 100, y);
      await page.mouse.move(x, y);
      await page.mouse.up();
      await page.mouse.move(x, y - 200);
      await expect(page.locator('.control-seek-time')).toBeHidden();
      await expect
        .poll(async () => (await playerState(page)).time)
        .toBeCloseTo(time, 0);
    });

    test('the time under the mouse shows above the seek bar', async ({
      page,
    }) => {
      const time = page.locator('.control-seek-time');
      const seek = page.locator('.control-seek');
      const bar = await seek.boundingBox();
      const x = bar.x + bar.width * 0.75;
      const y = bar.y + bar.height / 2;
      await page.mouse.move(x, y);
      await expect(time).toBeVisible();
      const max = Number(await seek.getAttribute('max'));
      const seconds = ((x - bar.x - 10) / (bar.width - 20)) * max;
      await expect(time).toHaveText(formatTime(seconds));
      const box = await time.boundingBox();
      expect(Math.abs(box.x + box.width / 2 - x)).toBeLessThan(2);
      // Only a look: the video plays on from where it was.
      expect((await playerState(page)).time).toBeLessThan(seconds);
      await page.mouse.move(x, bar.y - 200);
      await expect(time).toBeHidden();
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
