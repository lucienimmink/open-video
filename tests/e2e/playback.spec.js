import {
  banner,
  dropFiles,
  expect,
  openApp,
  playerState,
  subtitles,
  test,
  textFile,
  video,
  waitForPlayback,
} from './helpers.js';

test.beforeEach(({ page }) => openApp(page));

test('plays an MP4 with the <video> element', async ({ page }) => {
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
  const state = await playerState(page);
  expect(state).toMatchObject({
    engine: 'native',
    playing: true,
    duration: 20,
    title: 'native',
  });
  await expect(page.locator('.control-duration')).toHaveText('0:20');
});

for (const [fixture, why] of [
  ['sample.ts', 'MPEG-TS, which the element cannot open'],
  ['ac3.mkv', 'AC-3 audio, decoded in WebAssembly'],
]) {
  test(`plays ${why} with WebCodecs`, async ({ page }) => {
    await dropFiles(page, video(fixture));
    await waitForPlayback(page);
    await expect
      .poll(() => playerState(page))
      .toMatchObject({
        engine: 'webcodecs',
        playing: true,
        title: fixture.replace(/\.\w+$/, ''),
      });
  });
}

test('plays HEVC, with hardware or software decoding', async ({ page }) => {
  await dropFiles(page, video('hevc.mp4'));
  await waitForPlayback(page);
  // A warning that it may not play smoothly is fine; an error is not.
  await expect(
    page.locator('.banner[data-tone=error]:not(.hidden)'),
  ).toHaveCount(0);
});

test('decodes HEVC in software when the browser decoder fails', async ({
  page,
}) => {
  // What Chromium on Linux can do: claim HEVC support, and even pass the
  // trial decode of one keyframe (where a hardware decoder exists), then fail
  // when playback sets up its decoder. Without a hardware decoder the trial
  // fails and software decoding is chosen up front; with one, the second
  // configure() fails and the player retries in software.
  await page.addInitScript(() => {
    const isHevc = config => /^(hvc1|hev1)/.test(config.codec);
    const { configure } = VideoDecoder.prototype;
    let configured = 0;
    VideoDecoder.isConfigSupported = async config => ({
      supported: true,
      config,
    });
    VideoDecoder.prototype.configure = function (config) {
      if (isHevc(config) && ++configured > 1)
        throw new DOMException(
          'Unsupported configuration',
          'NotSupportedError',
        );
      return configure.call(this, isHevc(config) ? { ...config } : config);
    };
  });
  await openApp(page, '/?debug');
  await dropFiles(page, video('hevc.mp4'));
  await waitForPlayback(page);
  await expect(page.locator('.stats')).toContainText('WebAssembly (FFmpeg)');
  await expect(
    page.locator('.banner[data-tone=error]:not(.hidden)'),
  ).toHaveCount(0);
});

test('shows an error for a file it cannot play', async ({ page }) => {
  await dropFiles(page, textFile('broken.mp4', 'not a video'));
  await expect(banner(page)).toContainText('broken.mp4');
  await expect(page.locator('body')).toHaveClass(/idle/);
  await expect(page).toHaveTitle(
    'Open Video – free video player in your browser',
  );
});

test('a new file replaces the playing one', async ({ page }) => {
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
  await dropFiles(page, video('sample.ts'));
  await expect(page).toHaveTitle('sample');
  await waitForPlayback(page);
  await expect
    .poll(async () => (await playerState(page)).engine)
    .toBe('webcodecs');
  // And back to the element.
  await dropFiles(page, video('native.mp4'));
  await expect
    .poll(async () => (await playerState(page)).engine)
    .toBe('native');
  await waitForPlayback(page);
});

test.describe('subtitles', () => {
  for (const fixture of ['native.mp4', 'sample.ts']) {
    test(`show with the video of the same name (${fixture})`, async ({
      page,
    }) => {
      const name = fixture.replace(/\.\w+$/, '.srt');
      await dropFiles(page, video(fixture), subtitles(name, 'Hello there'));
      await waitForPlayback(page);
      await expect(page.locator('.subtitle-overlay')).toHaveText('Hello there');
    });
  }

  test('can be added to the playing video', async ({ page }) => {
    await dropFiles(page, video('native.mp4'));
    await waitForPlayback(page);
    await expect(page.locator('.control-subtitles')).toBeHidden();
    await dropFiles(page, subtitles('other name.srt', 'Added later'));
    await expect(page.locator('.subtitle-overlay')).toHaveText('Added later');
    await expect(page.locator('.control-subtitles')).toBeVisible();
  });

  test('read WebVTT too', async ({ page }) => {
    await dropFiles(
      page,
      video('native.mp4'),
      textFile(
        'native.vtt',
        'WEBVTT\n\n00:00.000 --> 00:30.000\nFrom WebVTT\n',
      ),
    );
    await expect(page.locator('.subtitle-overlay')).toHaveText('From WebVTT');
  });

  test('are not paired with another video', async ({ page }) => {
    await dropFiles(page, video('native.mp4'), subtitles('other.srt', 'Nope'));
    await waitForPlayback(page);
    await expect(page.locator('.subtitle-overlay')).toBeHidden();
  });
});
