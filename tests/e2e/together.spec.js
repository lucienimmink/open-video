// Watching together: one window shares, another watches along.
import {
  banner,
  TYPES,
  defineTestFiles,
  dropFiles,
  expect,
  openApp,
  openSettings,
  playerState,
  settings,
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

test('the next video, with the same player, keeps its sound', async ({
  page,
}) => {
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page, 0);
  const { viewer, errors } = await openViewer(page);
  await expectToReceive(viewer);
  for (const name of ['Episode 2.mp4', 'Episode 3.mp4']) {
    await dropFiles(page, video('native.mp4', name));
    await expect(viewer.locator('.control-watching')).toHaveText(name);
    // What is left of the previous video's sound still arrives.
    await viewer.waitForTimeout(1000);
    await expectToReceive(viewer);
  }
  // Also after sharing again.
  await page.keyboard.press('t');
  await page.getByRole('button', { name: 'Stop sharing' }).click();
  await page.evaluate(() => document.activeElement.blur());
  const again = await openViewer(page);
  await expectToReceive(again.viewer);
  expect(errors).toEqual([]);
});

test("says so when the next video can't be shared", async ({ page }) => {
  // A site that doesn't let other sites read its videos.
  await page.route('https://video.example/**', route =>
    route.fulfill({
      path: 'tests/fixtures/native.mp4',
      headers: { 'content-type': 'video/mp4' },
    }),
  );
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page, 0);
  await openViewer(page);
  await page.evaluate(() => {
    const element = document.querySelector('video');
    element.removeAttribute('crossorigin');
    element.src = 'https://video.example/other.mp4';
  });
  await expect(banner(page)).toContainText("can't be shared");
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
  await expect(viewer).toHaveTitle('native');
  await viewer.mouse.move(300, 300);
  await expect(viewer.locator('.control-mute')).toBeVisible();
  await expect(viewer.locator('.control-fullscreen')).toBeVisible();
  await expect(viewer.locator('.control-play')).toBeHidden();
  await expect(viewer.locator('.control-seek')).toBeHidden();
  await dropFiles(page, video('native.mp4', 'Episode 2.mp4'));
  await expect(viewer.locator('.control-watching')).toHaveText('Episode 2.mp4');
  await viewer.keyboard.press('?');
  const shortcuts = viewer.locator('.shortcuts-overlay');
  await expect(shortcuts.getByText('Picture-in-picture')).toBeVisible();
  await expect(shortcuts.getByText('Play / pause')).toBeHidden();
  await expect(shortcuts.getByText('Watch together')).toBeHidden();
  await viewer.keyboard.press('?');
  await openSettings(viewer);
  const group = name => settings(viewer).getByRole('group', { name });
  await expect(group('Fit')).toBeVisible();
  await expect(group('Speed')).toHaveCount(0);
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

test('the host passes the relay server on; the direct route goes first', async ({
  page,
}) => {
  const turn = {
    urls: ['turn:127.0.0.1:9'], // nothing there: the direct route still works
    username: 'user',
    credential: 'secret',
  };
  // Only the host gets one from the server, the viewer an error.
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
  expect(await servers(viewer)).toEqual(turn.urls); // passed on by the host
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

// A server with a relay server and an account.
async function mockAccount(page) {
  const server = { relay: 'signed-out' };
  await page.route('**/api/login', async route => {
    const request = route.request();
    if (request.method() === 'GET')
      return route.fulfill({ json: { relay: server.relay } });
    if (request.method() === 'DELETE') server.relay = 'signed-out';
    else if (request.postDataJSON().password === 'right')
      server.relay = 'signed-in';
    else return route.fulfill({ status: 401 });
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/ice', route =>
    route.fulfill({
      json:
        server.relay === 'signed-in'
          ? [{ urls: 'turn:127.0.0.1:9', username: 'a', credential: 'b' }]
          : [{ urls: 'stun:127.0.0.1:9' }],
    }),
  );
}
const iceUrls = viewer =>
  viewer.evaluate(() =>
    window.connection.getConfiguration().iceServers.flatMap(({ urls }) => urls),
  );

test('signing in shares the relay server with viewers', async ({ page }) => {
  await mockAccount(page);
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page, 0);
  await page.keyboard.press('t');
  await page.getByLabel('User name').fill('someone');
  await page.getByLabel('Password').fill('wrong');
  await page.keyboard.press('Enter');
  await expect(page.locator('.account-problem')).toHaveText(
    'Wrong user name or password',
  );
  await page.getByLabel('Password').fill('right');
  await page.keyboard.press('Enter');
  await expect(page.locator('.together-relay')).toContainText('Any network');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.evaluate(() => document.activeElement.blur());

  const { viewer, errors } = await openViewer(page);
  await expectToReceive(viewer);
  // From the host: the viewer has no account.
  expect(await iceUrls(viewer)).toEqual(['turn:127.0.0.1:9']);
  expect(errors).toEqual([]);

  await page.keyboard.press('t');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.locator('.together-relay')).toContainText(
    'Direct connections only',
  );
});

test('skipping the sign-in shares directly, and is remembered', async ({
  page,
}) => {
  await mockAccount(page);
  await openApp(page);
  await dropFiles(page, video('native.mp4'));
  await waitForPlayback(page, 0);
  await page.keyboard.press('t');
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.locator('.together-relay')).toContainText(
    'Direct connections only',
  );
  await page.getByRole('button', { name: 'Stop sharing' }).click();
  await page.evaluate(() => document.activeElement.blur());

  // Doesn't ask again: the link shows at once.
  const { viewer } = await openViewer(page);
  await expectToReceive(viewer);
  expect(await iceUrls(viewer)).toEqual(['stun:stun.cloudflare.com:3478']);

  // It can still be done later.
  await page.keyboard.press('t');
  await page.getByRole('button', { name: 'Sign in…' }).click();
  await page.getByLabel('User name').fill('someone');
  await page.getByLabel('Password').fill('right');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('.together-relay')).toContainText('Any network');
});
