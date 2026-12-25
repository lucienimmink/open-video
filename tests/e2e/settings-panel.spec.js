// The settings panel, above its button in the control bar.
import {
  dropFiles,
  expect,
  openApp,
  openSettings,
  osd,
  playerState,
  settings,
  stored,
  subtitles,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

const button = (page, name) =>
  settings(page).getByRole('button', { name, exact: true });
const gear = page => page.locator('.control-settings');

test.beforeEach(async ({ page }) => {
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
});

test('the button opens and closes it', async ({ page }) => {
  await openSettings(page);
  await expect(gear(page)).toHaveAttribute('aria-expanded', 'true');
  await gear(page).click();
  await expect(settings(page)).toBeHidden();
  await expect(gear(page)).toHaveAttribute('aria-expanded', 'false');
});

test('Escape or a click on the video closes it, without pausing', async ({
  page,
}) => {
  await openSettings(page);
  await page.keyboard.press('Escape');
  await expect(settings(page)).toBeHidden();
  await openSettings(page);
  await page.mouse.click(300, 200);
  await expect(settings(page)).toBeHidden();
  await expect.poll(async () => (await playerState(page)).playing).toBe(true);
  // The control bar still acts right away.
  await openSettings(page);
  await page.locator('.control-play').click();
  await expect(settings(page)).toBeHidden();
  await expect.poll(async () => (await playerState(page)).playing).toBe(false);
});

test('keyboard shortcuts work while it is open, and it follows them', async ({
  page,
}) => {
  await openSettings(page);
  const speed = settings(page).getByRole('group', { name: 'Speed' });
  await button(page, 'Faster').click();
  await expect(speed.locator('.menu-value')).toHaveText('1.25×');
  await page.keyboard.press(']');
  await expect(speed.locator('.menu-value')).toHaveText('1.5×');
  await page.keyboard.press('z');
  await expect(button(page, 'Fill window (crop)')).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await page.keyboard.press(' ');
  await expect.poll(async () => (await playerState(page)).playing).toBe(false);
});

test('works from the keyboard, by way of the menu', async ({ page }) => {
  await page.keyboard.press('Shift+F10');
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(settings(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Slower')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(osd(page)).toHaveText('Speed 0.75×');
  await expect(button(page, 'Slower')).toBeFocused();
  // As low as it goes: the button is disabled, the panel takes the focus.
  for (let i = 0; i < 2; i++) await page.keyboard.press('Enter');
  await expect(settings(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await expect(settings(page)).toBeHidden();
  await expect(gear(page)).toBeFocused();
});

test('the control bar stays while it is open', async ({ page }) => {
  await openSettings(page);
  await page.waitForTimeout(3000);
  await expect(page.locator('.controls')).toHaveClass(/revealed/);
  await page.keyboard.press('Escape');
  await expect(page.locator('.controls')).not.toHaveClass(/revealed/, {
    timeout: 5000,
  });
});

test('the wheel over it leaves the volume alone', async ({ page }) => {
  await openSettings(page);
  await button(page, 'Faster').hover();
  await page.mouse.wheel(0, 100);
  await page.mouse.move(100, 100);
  await page.mouse.wheel(0, 100);
  await expect(osd(page)).toHaveText('95%');
});

test('shows subtitle settings only when there are some', async ({ page }) => {
  await openSettings(page);
  await expect(button(page, 'Subtitles')).toHaveCount(0);
  await dropFiles(page, subtitles('native.srt', 'Text'));
  // Also when it's open already.
  await expect(button(page, 'Subtitles')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await button(page, 'Subtitles').click();
  await expect(page.locator('.subtitle-overlay')).toBeHidden();
  await expect(button(page, 'Subtitles')).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

test('on a phone it fits, and has Watch Together', async ({ page }) => {
  const together = button(page, 'Watch Together…');
  await openSettings(page);
  await expect(together).toBeHidden();
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.locator('.control-together')).toBeHidden();
  await expect(gear(page)).toBeInViewport({ ratio: 1 });
  await expect(settings(page)).toBeInViewport({ ratio: 1 });
  const overflow = await settings(page).evaluate(
    panel => panel.scrollWidth - panel.clientWidth,
  );
  expect(overflow).toBe(0);
  await together.click();
  await expect(settings(page)).toBeHidden();
  await expect(page.locator('.together-dialog')).toBeVisible();
});

test('the button is not in the picture-in-picture window', async ({ page }) => {
  await openSettings(page);
  // Requests from the floating window hang while routes are intercepted.
  await page.unroute('**/__fixtures__/*');
  await page.keyboard.press('p');
  const hidden = () =>
    page.evaluate(
      () =>
        window.documentPictureInPicture?.window?.document.querySelector(
          '.control-settings',
        )?.hidden,
    );
  await expect.poll(hidden).toBe(true);
  await expect(settings(page)).toBeHidden();
  await page.evaluate(() => window.documentPictureInPicture.window.close());
  await openSettings(page);
});

test('fit and window size can be chosen', async ({ page }) => {
  await page.evaluate(() => {
    window.resizeTo = () => {}; // a browser tab can't be resized
  });
  await openSettings(page);
  const size = settings(page).getByRole('group', { name: 'Size' });
  await expect(size).toHaveCount(0);
  await page.keyboard.press('Escape');
  // As the installed app.
  await page.evaluate(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = query =>
      query.includes('display-mode') ? { matches: true } : original(query);
  });
  await openSettings(page);
  await expect(size).toBeVisible();
  const fit = settings(page).getByRole('group', { name: 'Fit' });
  await expect(
    fit.getByRole('button', { name: 'Fill window (crop)' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await fit.getByRole('button', { name: 'Stretch' }).click();
  await expect(osd(page)).toHaveText('Stretch');
  await expect.poll(async () => (await playerState(page)).fit).toBe('fill');
  await expect.poll(() => stored(page, 'object-fit')).toBe('fill');

  await openSettings(page);
  await settings(page)
    .getByRole('button', { name: 'Window size 150%' })
    .click();
  await expect(osd(page)).toHaveText('Size 150%');
  await openSettings(page);
  await expect(
    settings(page).getByRole('button', { name: 'Window size 150%' }),
  ).toHaveAttribute('aria-pressed', 'true');
});
