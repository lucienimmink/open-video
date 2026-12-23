// Watching together: one window shares, another watches along.
import {
  banner,
  TYPES,
  defineTestFiles,
  dropFiles,
  expect,
  openApp,
  playerState,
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

test('leaving makes room for the next viewer', async ({ page }) => {
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page, 0);
  const first = await openViewer(page);
  await expectToReceive(first.viewer);
  const second = await openViewer(page);
  await expect(banner(second.viewer)).toHaveText(/Someone else/);
  await expect(second.viewer.locator('body')).toHaveClass(/idle/);

  await first.viewer.mouse.move(300, 300);
  await first.viewer.locator('.control-leave').click();
  await expect(first.viewer.locator('body')).toHaveClass(/idle/);
  await expect(banner(page)).toHaveText('Your viewer left');
  const third = await openViewer(page);
  await expectToReceive(third.viewer);
});

test('stopping, and opening a video while watching along', async ({ page }) => {
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page, 0);
  const { viewer } = await openViewer(page);
  await expectToReceive(viewer);
  await page.keyboard.press('t');
  await expect(page.locator('.together-status')).toHaveText(
    'Someone is watching along',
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
