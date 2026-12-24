// Enhanced upscaling: a canvas over the video, drawn with WebGL.
import {
  banner,
  currentTime,
  dropFiles,
  expect,
  openApp,
  osd,
  playerState,
  stored,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

const canvas = page => page.locator('.upscale-canvas');
const mode = (page, name) =>
  page
    .locator('.context-menu')
    .getByRole('group', { name: 'Upscaling' })
    .getByRole('menuitemradio', { name });

async function openMenu(page) {
  await page.mouse.click(300, 100, { button: 'right' });
  await expect(page.locator('.context-menu')).toBeVisible();
}

async function choose(page, name) {
  await openMenu(page);
  await mode(page, name).click();
}

// The app refuses to upscale without a GPU, and the test browser may not
// have one: make WebGL report the given graphics card.
const reportGpu = (page, name) =>
  page.addInitScript(name => {
    const { getParameter } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.getParameter = function (parameter) {
      const UNMASKED_RENDERER_WEBGL = 0x9246;
      return parameter === UNMASKED_RENDERER_WEBGL
        ? name
        : getParameter.call(this, parameter);
    };
  }, name);

// How much of the picture differs visibly from a screenshot taken before.
// Both are decoded in the page, so no image library is needed.
const difference = (page, before, after) =>
  page.evaluate(
    async images => {
      const [a, b] = await Promise.all(
        images.map(async base64 => {
          const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes]));
          const context = new OffscreenCanvas(
            bitmap.width,
            bitmap.height,
          ).getContext('2d');
          context.drawImage(bitmap, 0, 0);
          return context.getImageData(0, 0, bitmap.width, bitmap.height).data;
        }),
      );
      let changed = 0;
      let large = 0;
      for (let i = 0; i < a.length; i += 4) {
        const delta = Math.max(
          ...[0, 1, 2].map(c => Math.abs(a[i + c] - b[i + c])),
        );
        if (delta > 8) changed++;
        if (delta > 96) large++;
      }
      return {
        changed: changed / (a.length / 4),
        large: large / (a.length / 4),
      };
    },
    [before.toString('base64'), after.toString('base64')],
  );

// The test video is 320×180. Small, as the test browser may draw without a GPU.
test.use({ viewport: { width: 640, height: 480 } });

test.describe('with a graphics card', () => {
  test.beforeEach(async ({ page }) => {
    await reportGpu(page, 'Test GPU');
    await openApp(page);
    await dropFiles(page, video('native.mp4'));
    await waitForPlayback(page);
    // Paused, so the frame rate of the test machine doesn't matter.
    await page.keyboard.press(' ');
    await expect
      .poll(async () => (await playerState(page)).playing)
      .toBe(false);
  });

  test('is off by default; can be turned on and off, and is remembered', async ({
    page,
  }) => {
    await expect(canvas(page)).toBeHidden();
    await openMenu(page);
    await expect(mode(page, /^Standard/)).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await mode(page, /^Enhanced/).click();
    await expect(osd(page)).toHaveText('Enhanced upscaling (sharper)');
    await expect(canvas(page)).toBeVisible();
    expect(await stored(page, 'upscaling')).toBe('enhanced');

    await page.reload();
    await dropFiles(page, video('native.mp4'));
    await expect(canvas(page)).toBeVisible();
    await waitForPlayback(page);

    await choose(page, /^Standard/);
    await expect(canvas(page)).toBeHidden();
    expect(await stored(page, 'upscaling')).toBe('standard');
  });

  for (const [fit, name, fixture = 'native.mp4'] of [
    ['cover', 'Enhanced'],
    ['contain', 'Enhanced'],
    ['fill', 'Enhanced'],
    ['cover', 'Neural'],
    ['contain', 'Neural'],
    ['cover', 'Enhanced', 'anamorphic.mp4'],
    ['cover', 'Neural', 'anamorphic.mp4'],
  ]) {
    test(`${name} shows the same picture in the same place: ${fit}, ${fixture}`, async ({
      page,
    }) => {
      if (fixture !== 'native.mp4') {
        await dropFiles(page, video(fixture));
        await expect.poll(() => currentTime(page)).toBeGreaterThan(0.5);
        await page.keyboard.press(' ');
        await expect
          .poll(async () => (await playerState(page)).playing)
          .toBe(false);
      }
      const presses = ['cover', 'contain', 'fill'].indexOf(fit);
      for (let i = 0; i < presses; i++) await page.keyboard.press('z');
      expect((await playerState(page)).fit).toBe(fit);
      // Only the video and the canvas, at once rather than fading.
      await page.evaluate(() => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(
          'body > :not(video, .upscale-canvas) { opacity: 0 !important; transition: none !important }',
        );
        document.adoptedStyleSheets.push(sheet);
      });
      const before = await page.screenshot();
      await page.keyboard.press('Shift+F10');
      await mode(page, new RegExp(`^${name}`)).dispatchEvent('click');
      await expect(canvas(page)).not.toHaveAttribute('hidden');
      await expect(osd(page)).toHaveText(new RegExp(`^${name}`));
      const after = await page.screenshot();
      const { changed, large } = await difference(page, before, after);
      expect(changed, 'sharper').toBeGreaterThan(0.005);
      expect(large, 'but the same picture').toBeLessThan(0.02);
    });
  }

  test('U goes through the modes', async ({ page }) => {
    for (const name of ['Enhanced', 'Neural', 'Standard']) {
      await page.keyboard.press('u');
      await expect(osd(page)).toHaveText(new RegExp(`^${name} upscaling`));
      expect(await stored(page, 'upscaling')).toBe(name.toLowerCase());
    }
    await expect(canvas(page)).toBeHidden();
  });

  test('U passes a mode that does not work', async ({ page }) => {
    await page.route('**/*.bin', route => route.abort());
    await page.keyboard.press('u');
    await expect(osd(page)).toHaveText(/^Enhanced/);
    await page.keyboard.press('u');
    await expect(banner(page)).toContainText('using Enhanced');
    await page.keyboard.press('u');
    await expect(osd(page)).toHaveText(/^Standard/);
    await expect(canvas(page)).toBeHidden();
  });

  test('neural: remembered, and shown in the debug info', async ({ page }) => {
    await page.keyboard.press('Shift+D');
    await choose(page, /^Neural/);
    await expect(osd(page)).toHaveText(/^Neural upscaling/);
    await expect(page.locator('.stats')).toContainText('Neural (WebSR');
    expect(await stored(page, 'upscaling')).toBe('neural');
    await choose(page, /^Enhanced/);
    await expect(page.locator('.stats')).toContainText('Enhanced (FSR 1)');
  });

  test('neural: uses Enhanced when the network cannot be loaded', async ({
    page,
  }) => {
    await page.route('**/*.bin', route => route.abort());
    await choose(page, /^Neural/);
    await expect(banner(page)).toContainText('using Enhanced');
    await expect(canvas(page)).toBeVisible();
    await openMenu(page);
    await expect(mode(page, /^Enhanced/)).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  test('follows the window; off when the video is not enlarged', async ({
    page,
  }) => {
    await choose(page, /^Enhanced/);
    await expect(canvas(page)).toBeVisible();
    const size = () => canvas(page).evaluate(c => [c.width, c.height]);
    expect(await size()).toEqual([640, 480]);
    await page.setViewportSize({ width: 800, height: 500 });
    await expect.poll(size).toEqual([800, 500]);
    await page.setViewportSize({ width: 320, height: 180 });
    await expect(canvas(page)).toBeHidden();
  });

  test('works with the WebCodecs player, and clicks reach the video', async ({
    page,
  }) => {
    await choose(page, /^Enhanced/);
    await dropFiles(page, video('sample.ts'));
    await waitForPlayback(page);
    expect((await playerState(page)).engine).toBe('webcodecs');
    await expect(canvas(page)).toBeVisible();
    await page.mouse.click(300, 100);
    await expect
      .poll(async () => (await playerState(page)).playing)
      .toBe(false);
  });

  test('moves to the picture-in-picture window and back', async ({ page }) => {
    await choose(page, /^Enhanced/);
    // Requests from the floating window hang while routes are intercepted.
    await page.unroute('**/__fixtures__/*');
    await page.keyboard.press('p');
    const inPip = () =>
      page.evaluate(() => {
        const pip = window.documentPictureInPicture?.window;
        const element = pip?.document.querySelector('.upscale-canvas');
        return element
          ? !element.hidden && element.width === pip.innerWidth
          : null;
      });
    await expect.poll(inPip).toBe(true);
    await page.evaluate(() => window.documentPictureInPicture.window.close());
    await expect(canvas(page)).toBeVisible();
    await expect
      .poll(() => canvas(page).evaluate(c => [c.width, c.height]))
      .toEqual([640, 480]);
  });
});

test('steps down when the graphics card is too slow', async ({ page }) => {
  await reportGpu(page, 'Test GPU');
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    gl.getSyncParameter = () => gl.UNSIGNALED;
  });
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
  await choose(page, /^Neural/);
  await expect(canvas(page)).toBeVisible();
  await expect(banner(page)).toContainText('using Enhanced', {
    timeout: 15_000,
  });
  await expect(canvas(page)).toBeVisible();
  await expect(banner(page)).toContainText('turned off', { timeout: 15_000 });
  await expect(canvas(page)).toBeHidden();
  expect((await playerState(page)).playing).toBe(true);
});

test('explains that it needs a graphics card', async ({ page }) => {
  await reportGpu(page, 'Google SwiftShader');
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
  await choose(page, /^Enhanced/);
  await expect(banner(page)).toContainText('needs a graphics card');
  await expect(canvas(page)).toBeHidden();
  await openMenu(page);
  await expect(mode(page, /^Standard/)).toHaveAttribute('aria-checked', 'true');
  expect(await stored(page, 'upscaling')).toBeNull();
});
