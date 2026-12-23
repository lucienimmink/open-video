// Watching together: one window shares, another watches along.
import {
  banner,
  TYPES,
  defineTestFiles,
  dropFiles,
  expect,
  openApp,
  playerState,
  subtitles,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

async function openViewer(page) {
  await page.keyboard.press('t');
  const link = page.getByLabel('Link');
  await expect(link).toHaveValue(/#watch=/);
  const address = await link.inputValue();
  await page.getByRole('button', { name: 'Done' }).click();
  const viewer = await page.context().newPage();
  const errors = [];
  await viewer.addInitScript(defineTestFiles, TYPES);
  viewer.on('pageerror', error => errors.push(error.message));
  await viewer.addInitScript(() => {
    const Original = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Original {
      constructor(...options) {
        super(...options);
        window.connection = this;
      }
    };
  });
  await viewer.goto(address);
  await viewer.getByRole('button', { name: 'Watch', exact: true }).click();
  await viewer.waitForFunction(() => window.connection);
  return { viewer, errors };
}

// What arrives: decoded frames, sound (energy adds up) and the picture.
const received = viewer =>
  viewer.evaluate(async () => {
    const stats = [...(await window.connection.getStats()).values()];
    const of = kind =>
      stats.find(s => s.type === 'inbound-rtp' && s.kind === kind);
    const element = document.querySelector('video');
    const canvas = new OffscreenCanvas(32, 18);
    const context = canvas.getContext('2d');
    context.drawImage(element, 0, 0, 32, 18);
    const { data } = context.getImageData(0, 0, 32, 18);
    return {
      frames: of('video')?.framesDecoded ?? 0,
      energy: of('audio')?.totalAudioEnergy ?? 0,
      width: element.videoWidth,
      colors: new Set(new Uint32Array(data.buffer)).size,
    };
  });

async function expectToReceive(viewer) {
  const before = await received(viewer);
  await expect
    .poll(async () => (await received(viewer)).frames, { timeout: 10_000 })
    .toBeGreaterThan(before.frames + 20);
  await expect
    .poll(async () => (await received(viewer)).energy)
    .toBeGreaterThan(before.energy);
  const now = await received(viewer);
  expect(now.width).toBeGreaterThan(0);
  expect(now.colors).toBeGreaterThan(20); // a picture, not an empty frame
}

for (const [engine, file] of [
  ['native', 'native.mp4'],
  ['webcodecs', 'sample.ts'],
]) {
  test(`shares a video: ${engine}`, async ({ page }) => {
    await openApp(page);
    await dropFiles(page, video(file));
    await waitForPlayback(page, 0);
    expect((await playerState(page)).engine).toBe(engine);
    const { viewer, errors } = await openViewer(page);
    await expectToReceive(viewer);
    expect(errors).toEqual([]);
  });
}

test('the next video, with another player, keeps the connection', async ({
  page,
}) => {
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page, 0);
  const { viewer, errors } = await openViewer(page);
  await expectToReceive(viewer);
  await dropFiles(page, video('sample.ts'));
  await expect
    .poll(async () => (await playerState(page)).engine)
    .toBe('webcodecs');
  await expectToReceive(viewer);
  await dropFiles(page, video('native.mp4', 'again.mp4'));
  await expect
    .poll(async () => (await playerState(page)).engine)
    .toBe('native');
  await expectToReceive(viewer);
  expect(errors).toEqual([]);
});

test('someone who joins while the video is paused sees the picture', async ({
  page,
}) => {
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
  await page.keyboard.press(' ');
  const { viewer } = await openViewer(page);
  await expect
    .poll(async () => (await received(viewer)).colors, { timeout: 10_000 })
    .toBeGreaterThan(20);
});

test('the viewer sees what plays, and only their own controls', async ({
  page,
}) => {
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page, 0);
  const { viewer } = await openViewer(page);
  await expect(viewer.locator('.control-watching')).toHaveText('native.mp4');
  await expect(viewer).toHaveTitle('native.mp4');
  await viewer.mouse.move(300, 300);
  await expect(viewer.locator('.control-mute')).toBeVisible();
  await expect(viewer.locator('.control-fullscreen')).toBeVisible();
  await expect(viewer.locator('.control-play')).toBeHidden();
  await expect(viewer.locator('.control-seek')).toBeHidden();
  await dropFiles(page, video('native.mp4', 'Episode 2.mp4'));
  await expect(viewer.locator('.control-watching')).toHaveText('Episode 2.mp4');
});

test('the viewer sees when it is paused, and how far it is', async ({
  page,
}) => {
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page, 0);
  const { viewer, errors } = await openViewer(page);
  const time = viewer.locator('.control-watching-time');
  await expect(time).toHaveText(/^0:0\d \/ 0:20$/);
  await page.keyboard.press(' ');
  await expect(time).toHaveText(/^Paused · 0:\d\d \/ 0:20$/);
  await page.keyboard.press(' ');
  await expect(time).toHaveText(/^0:\d\d \/ 0:20$/);
  expect(errors).toEqual([]);
});

test('subtitles come along, and the viewer can hide them', async ({ page }) => {
  await openApp(page);
  await dropFiles(page, video('native.mp4'), subtitles('native.srt', 'Hello'));
  await waitForPlayback(page, 0);
  const { viewer } = await openViewer(page);
  const overlay = viewer.locator('.subtitle-overlay');
  await expect(overlay).toHaveText('Hello');
  await viewer.keyboard.press('c');
  await expect(overlay).toBeHidden();
  await viewer.keyboard.press('c');
  await expect(overlay).toBeVisible();
  // Hidden here, they still show there.
  await page.keyboard.press('c');
  await expect(page.locator('.subtitle-overlay')).toBeHidden();
  await expect(overlay).toHaveText('Hello');
  await dropFiles(page, video('native.mp4', 'next.mp4'));
  await expect(overlay).toBeHidden();
});

test('four can watch along; leaving makes room', async ({ page }) => {
  test.setTimeout(60_000);
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page, 0);
  const viewers = [];
  for (let i = 1; i <= 4; i++) {
    viewers.push((await openViewer(page)).viewer);
    await expect(page.locator('.together-status')).toHaveText(
      i === 1 ? '1 person is watching along' : `${i} people are watching along`,
      { timeout: 10_000 },
    );
  }
  const fifth = await openViewer(page);
  await expect(banner(fifth.viewer)).toHaveText(/no room/);
  await expect(fifth.viewer.locator('body')).toHaveClass(/idle/);

  await viewers[0].mouse.move(300, 300);
  await viewers[0].locator('.control-leave').click();
  await expect(viewers[0].locator('body')).toHaveClass(/idle/);
  await expect(banner(page)).toHaveText('A viewer left');
  const again = await openViewer(page);
  await again.viewer.waitForFunction(
    () => window.connection.connectionState === 'connected',
  );
  await expect(page.locator('.together-status')).toHaveText(
    '4 people are watching along',
  );
});

test('a lost connection is made again', async ({ page }) => {
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page, 0);
  const { viewer, errors } = await openViewer(page);
  await expectToReceive(viewer);
  // As if the network went away.
  await viewer.evaluate(() => {
    window.lost = window.connection;
    Object.defineProperty(window.lost, 'connectionState', { value: 'failed' });
    window.lost.dispatchEvent(new Event('connectionstatechange'));
  });
  await expect(banner(viewer)).toHaveText(/Connection lost/);
  await viewer.waitForFunction(() => window.connection !== window.lost);
  await expectToReceive(viewer);
  await expect(banner(viewer)).toHaveCount(0);
  await expect(viewer.locator('.control-watching')).toHaveText('native.mp4');
  expect(errors).toEqual([]);
});

test('stopping, and opening a video while watching along', async ({ page }) => {
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page, 0);
  const { viewer } = await openViewer(page);
  await expectToReceive(viewer);
  await page.keyboard.press('t');
  await expect(page.locator('.together-status')).toHaveText(
    '1 person is watching along',
  );
  await page.getByRole('button', { name: 'Stop sharing' }).click();
  await expect(banner(viewer)).toHaveText('The other side stopped sharing');
  await expect(viewer.locator('body')).toHaveClass(/idle/);

  const again = await openViewer(page);
  await expectToReceive(again.viewer);
  await again.viewer.route('**/__fixtures__/*', route =>
    route.fulfill({ path: 'tests/fixtures/native.mp4' }),
  );
  await dropFiles(again.viewer, video('native.mp4', 'mine.mp4'));
  await waitForPlayback(again.viewer);
  await expect(again.viewer.locator('.control-play')).toBeVisible();
  expect(again.errors).toEqual([]);
});

test('an invitation can be turned down', async ({ page }) => {
  await openApp(page, `/#watch=${'A'.repeat(22)}`);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.watch-dialog')).toBeHidden();
  await expect(page).toHaveURL('/');
});

test('uses the relay server from the server, or goes without', async ({
  page,
}) => {
  const turn = {
    urls: ['turn:127.0.0.1:9'], // nothing there: the direct route still works
    username: 'user',
    credential: 'secret',
  };
  // The host gets one, the viewer an error.
  await page.route('**/api/ice', route => route.fulfill({ json: [turn] }));
  await page.addInitScript(() => {
    const Original = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Original {
      constructor(...options) {
        super(...options);
        window.connection = this;
      }
    };
  });
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page, 0);
  await page
    .context()
    .route('**/api/ice', route => route.fulfill({ status: 500 }));
  const { viewer, errors } = await openViewer(page);
  await expectToReceive(viewer);
  const servers = target =>
    target.evaluate(() =>
      window.connection
        .getConfiguration()
        .iceServers.flatMap(({ urls }) => urls),
    );
  expect(await servers(page)).toEqual(turn.urls);
  expect(await servers(viewer)).toEqual(['stun:stun.cloudflare.com:3478']);
  await page.keyboard.press('t');
  await expect(page.locator('.together-status')).toHaveText(
    '1 person is watching along',
  );
  expect(errors).toEqual([]);
});

test('?relay tells when the relay server does not work', async ({ page }) => {
  await page.context().route('**/api/ice', route =>
    route.fulfill({
      json: [{ urls: 'turn:127.0.0.1:9', username: 'a', credential: 'b' }],
    }),
  );
  await openApp(page, '/?relay');
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page, 0);
  await openViewer(page);
  await expect(banner(page)).toContainText("The relay server doesn't work", {
    timeout: 10_000,
  });
});
