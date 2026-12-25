import {
  banner,
  dropFiles,
  expect,
  openApp,
  test,
  textFile,
} from './helpers.js';

test.beforeEach(({ page }) => openApp(page));

test('shows the start screen', async ({ page }) => {
  await expect(page).toHaveTitle(
    'Open Video – free video player in your browser',
  );
  await expect(page.getByRole('heading', { name: 'Open Video' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open video' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open folder' })).toBeVisible();
  // Nothing played yet.
  await expect(page.locator('.recent')).toBeHidden();
  await expect(page.locator('.controls')).toBeHidden();
});

test('lists the keyboard shortcuts', async ({ page }) => {
  await page
    .locator('.start summary', { hasText: 'Keyboard shortcuts' })
    .click();
  const list = page.locator('.start .shortcuts dl');
  await expect(list).toBeVisible();
  await expect(list).toContainText('Play / pause');
  await expect(list).toContainText('Mouse wheel');
});

test('? shows the shortcut overlay, Escape hides it', async ({ page }) => {
  const overlay = page.locator('.shortcuts-overlay');
  await page.keyboard.press('?');
  await expect(overlay).toBeVisible();
  await expect(overlay.locator('dt')).toHaveCount(
    await page.locator('.start .shortcuts dt').count(),
  );
  await page.keyboard.press('?');
  await expect(overlay).toBeHidden();
  await page.keyboard.press('?');
  await page.keyboard.press('Escape');
  await expect(overlay).toBeHidden();
});

test('player shortcuts do nothing without a video', async ({ page }) => {
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('z');
  await expect(page.locator('.key-feedback')).toBeEmpty();
  await expect(page.locator('body')).toHaveClass(/idle/);
});

test('subtitles without a video are ignored', async ({ page }) => {
  await dropFiles(
    page,
    textFile('movie.srt', '1\n00:00:00,000 --> 00:00:01,000\nHi\n'),
  );
  await expect(page.locator('body')).toHaveClass(/idle/);
  await expect(banner(page)).toHaveCount(0);
});

test('the banner can be closed', async ({ page }) => {
  await dropFiles(page, textFile('broken.mp4', 'not a video'));
  await expect(banner(page)).toBeVisible();
  await page.locator('.banner-close').click();
  await expect(banner(page)).toHaveCount(0);
});

test('shows when the app was built', async ({ page }) => {
  await openApp(page);
  const time = page.locator('.build time');
  await expect(time).toBeVisible();
  await expect(time).toHaveText(/\d{2}:\d{2}/);
  const age = Date.now() - Date.parse(await time.getAttribute('datetime'));
  expect(age).toBeGreaterThan(0);
  expect(age).toBeLessThan(60 * 60_000);
});

test("writes that the way of the user's preferred language", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'languages', { value: ['de-DE', 'en'] }),
  );
  await openApp(page);
  const time = page.locator('.build time');
  const expected = await time.evaluate(element =>
    new Intl.DateTimeFormat('de-DE', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).formatToParts(new Date(element.dateTime)),
  );
  const part = type => expected.find(p => p.type === type).value;
  // Day first, with a dot, and a 24-hour clock.
  await expect(time).toHaveText(
    new RegExp(
      `^${Number(part('day'))}\\. .*${part('hour')}:${part('minute')}`,
    ),
  );
});
