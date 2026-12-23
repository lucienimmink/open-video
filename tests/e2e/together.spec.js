// Watching together (prototype): one window shares, another watches along.
import {
  dropFiles,
  expect,
  openApp,
  playerState,
  test,
  video,
  waitForPlayback,
} from './helpers.js';

async function openViewer(page) {
  const text = page.locator('.banner-text');
  await expect(text).toHaveText(/watch=/);
  const address = (await text.textContent()).match(/http\S+/)[0];
  const viewer = await page.context().newPage();
  const errors = [];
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
  await viewer.getByRole('button', { name: 'Watch' }).click();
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
    await openApp(page, '/?together');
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
  await openApp(page, '/?together');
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
  await openApp(page, '/?together');
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page);
  await page.keyboard.press(' ');
  const { viewer } = await openViewer(page);
  await expect
    .poll(async () => (await received(viewer)).colors, { timeout: 5000 })
    .toBeGreaterThan(20);
});
