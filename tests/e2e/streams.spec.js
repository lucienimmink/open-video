// Open URL: videos, HLS and AceStream links, from made-up sites.
import { readFileSync } from 'node:fs';
import {
  banner,
  osd,
  expect,
  openApp,
  openSettings,
  settings,
  playerState,
  test,
  waitForPlayback,
} from './helpers.js';

const SITE = 'https://videos.example';
const ACE = 'http://127.0.0.1:6878';
const STREMIO = 'http://127.0.0.1:11470';
const ACE_ID = '0123456789abcdef0123456789abcdef01234567';
const CORS = { 'access-control-allow-origin': '*' };

const fixture = name =>
  readFileSync(new URL(`../fixtures/${name}`, import.meta.url));

// A playlist of segments `first` up to (not including) `end`.
function playlist({ first = 0, end = 10, ended = false } = {}) {
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-TARGETDURATION:1',
    `#EXT-X-MEDIA-SEQUENCE:${first}`,
  ];
  for (let i = first; i < end; i++) lines.push('#EXTINF:1.0,', `live${i}.ts`);
  if (ended) lines.push('#EXT-X-ENDLIST');
  return `${lines.join('\n')}\n`;
}

// Serves /live.m3u8 (what `getPlaylist` returns), its segments and
// /native.mp4, which supports range requests like most servers.
async function serve(
  page,
  base,
  { getPlaylist = playlist, headers = CORS } = {},
) {
  await page.route(`${base}/**`, async route => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    if (name === 'live.m3u8')
      return route.fulfill({
        body: getPlaylist(),
        headers,
        contentType: 'application/vnd.apple.mpegurl',
      });
    if (!/^(live\d\.ts|native\.mp4|mpeg2\.mkv)$/.test(name))
      return route.fulfill({ status: 404, headers });
    const body = fixture(name);
    const contentType = {
      ts: 'video/mp2t',
      mp4: 'video/mp4',
      mkv: 'video/x-matroska',
    }[name.split('.').pop()];
    const range = route
      .request()
      .headers()
      .range?.match(/bytes=(\d+)-(\d*)/);
    if (!range) return route.fulfill({ body, headers, contentType });
    const start = Number(range[1]);
    const end = Math.min(Number(range[2] || Infinity), body.length - 1);
    return route.fulfill({
      status: 206,
      body: body.subarray(start, end + 1),
      contentType,
      headers: {
        ...headers,
        'accept-ranges': 'bytes',
        'access-control-expose-headers': 'content-range',
        'content-range': `bytes ${start}-${end}/${body.length}`,
      },
    });
  });
}

// A live playlist: `ready` segments at first, one more every second, up to
// 10. Only the last 5 are listed, as live servers do.
function livePlaylist({ ready = 5, limit = 10, ends = false } = {}) {
  let started = null;
  return () => {
    started ??= Date.now();
    const end = Math.min(
      limit,
      ready + Math.floor((Date.now() - started) / 1000),
    );
    return playlist({
      first: Math.max(0, end - 5),
      end,
      ended: ends && end === limit,
    });
  };
}

async function openUrl(page, url) {
  await page.getByRole('button', { name: 'Open URL' }).click();
  await page.getByLabel('Address').fill(url);
  await page.keyboard.press('Enter');
}

const elapsed = page =>
  page
    .locator('.control-elapsed')
    .textContent()
    .then(text => Number(text.split(':').pop()));
const waitForElapsed = (page, seconds) =>
  expect
    .poll(() => elapsed(page), { timeout: 15_000 })
    .toBeGreaterThanOrEqual(seconds);

test('plays a video from another site in the <video> element', async ({
  page,
}) => {
  await serve(page, SITE);
  await openApp(page);
  await openUrl(page, `${SITE}/native.mp4`);
  await waitForPlayback(page);
  const state = await playerState(page);
  expect(state.engine).toBe('native');
  expect(state.title).toBe('native');
  expect(state.duration).toBeCloseTo(20, 0);
});

test('plays a video from a site without CORS, also when upscaling', async ({
  page,
}) => {
  await serve(page, SITE, { headers: {} });
  await page.addInitScript(() => localStorage.setItem('upscaling', 'enhanced'));
  await openApp(page);
  await openUrl(page, `${SITE}/native.mp4`);
  await waitForPlayback(page);
  await expect(page.locator('.upscale-canvas')).toBeHidden();
});

test('plays HLS video on demand, and seeks in it', async ({ page }) => {
  await serve(page, SITE, { getPlaylist: () => playlist({ ended: true }) });
  await openApp(page);
  await openUrl(page, `${SITE}/live.m3u8`);
  await waitForPlayback(page);
  const state = await playerState(page);
  expect(state.engine).toBe('webcodecs');
  expect(state.duration).toBeCloseTo(10, 0);
  await page.keyboard.press('ArrowRight');
  await waitForPlayback(page, 5);
});

test('plays a live stream: no position, seeking or speed', async ({ page }) => {
  await serve(page, SITE, { getPlaylist: livePlaylist() });
  await openApp(page);
  await openUrl(page, `${SITE}/live.m3u8`);
  await waitForElapsed(page, 2);
  await expect(page.locator('.control-duration')).toHaveText('Live');
  await expect(page.locator('.control-seek')).toBeHidden();
  await expect(page.locator('.control-buffer-label')).toHaveText(
    /^[1-3] s buffered$/,
  );
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press(']');
  await page.waitForTimeout(300);
  await expect(banner(page)).toBeHidden();
  await expect(osd(page)).toBeHidden();
  await openSettings(page);
  const rows = settings(page);
  await expect(rows.getByRole('group', { name: 'Fit' })).toBeVisible();
  await expect(rows.getByRole('group', { name: 'Speed' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('?');
  const shortcuts = page.locator('.shortcuts-overlay');
  await expect(shortcuts.getByText('Play / pause')).toBeVisible();
  await expect(shortcuts.getByText('Seek 5 seconds')).toBeHidden();
  await expect(shortcuts.getByText('Normal speed')).toBeHidden();
});

test('a live stream waits when it runs out, and plays on', async ({ page }) => {
  let limit = 5;
  await serve(page, SITE, {
    getPlaylist: () => playlist({ first: 0, end: limit }),
  });
  await openApp(page);
  await openUrl(page, `${SITE}/live.m3u8`);
  await expect(banner(page)).toHaveText('Buffering…', { timeout: 15_000 });
  await expect(page.locator('.control-buffer')).toHaveClass(/low/);
  await expect(page.locator('.control-buffer-label')).toHaveText(
    '0 s buffered',
  );
  const stuckAt = await elapsed(page);
  limit = 10;
  await expect(banner(page)).toHaveCount(0);
  await expect(page.locator('.control-buffer')).not.toHaveClass(/low/);
  await waitForElapsed(page, stuckAt + 2);
});

test('a live stream survives server errors', async ({ page }) => {
  const getPlaylist = livePlaylist();
  let failures = 0;
  await serve(page, SITE, { getPlaylist });
  await openApp(page);
  await openUrl(page, `${SITE}/live.m3u8`);
  await waitForElapsed(page, 1);
  await page.route(`${SITE}/live.m3u8`, route =>
    failures++ < 2
      ? route.fulfill({ status: 500, headers: CORS })
      : route.fallback(),
  );
  await waitForElapsed(page, 5);
  expect(failures).toBeGreaterThan(2);
});

test('a live stream continues at the newest video after a pause', async ({
  page,
}) => {
  await serve(page, SITE, { getPlaylist: livePlaylist({ ready: 4 }) });
  await openApp(page);
  await openUrl(page, `${SITE}/live.m3u8`);
  await waitForElapsed(page, 1);
  await page.keyboard.press(' ');
  const pausedAt = await elapsed(page);
  await page.waitForTimeout(4000);
  expect(await elapsed(page)).toBe(pausedAt);
  await page.keyboard.press(' ');
  await expect
    .poll(() => elapsed(page), { timeout: 2000 })
    .toBeGreaterThanOrEqual(pausedAt + 2);
});

test('a live stream that ends stops playing', async ({ page }) => {
  await serve(page, SITE, {
    getPlaylist: livePlaylist({ ready: 5, limit: 7, ends: true }),
  });
  await openApp(page);
  await openUrl(page, `${SITE}/live.m3u8`);
  await waitForElapsed(page, 1);
  await expect
    .poll(async () => (await playerState(page)).playing, { timeout: 15_000 })
    .toBe(false);
  await expect(banner(page)).toHaveCount(0);
});

test('streams are listed as recently played and open again', async ({
  page,
}) => {
  await serve(page, SITE);
  await openApp(page);
  await openUrl(page, `${SITE}/native.mp4`);
  await waitForPlayback(page);
  await openApp(page);
  await page.locator('.recent-open', { hasText: 'native.mp4' }).click();
  await waitForPlayback(page);
});

test('says so when a stream cannot be played', async ({ page }) => {
  await serve(page, SITE);
  await openApp(page);
  await openUrl(page, `${SITE}/gone.m3u8`);
  await expect(banner(page)).toHaveText(/Couldn't play videos\.example/, {
    timeout: 15_000,
  });
  await expect(page.locator('body')).toHaveClass(/idle/);
});

test('says so when the browser cannot decode a stream', async ({ page }) => {
  await serve(page, SITE);
  await openApp(page);
  await openUrl(page, `${SITE}/mpeg2.mkv`);
  await expect(banner(page)).toHaveText(
    "This browser can't decode MPEG-2 video (mpeg2.mkv)",
    { timeout: 15_000 },
  );
  await expect(page.locator('body')).toHaveClass(/idle/);
});

test('does not guess why a stream from a site without CORS fails', async ({
  page,
}) => {
  // Playwright allows every site when this header is missing.
  await serve(page, SITE, {
    headers: { 'access-control-allow-origin': 'https://other.example' },
  });
  await openApp(page);
  await openUrl(page, `${SITE}/mpeg2.mkv`);
  await expect(banner(page)).toHaveText(/may not let other sites play it/, {
    timeout: 15_000,
  });
});

test('the dialog only accepts addresses that can be opened', async ({
  page,
}) => {
  await openApp(page);
  await openUrl(page, 'rtsp://videos.example/a');
  const dialog = page.locator('.url-dialog');
  await expect(dialog).toBeVisible();
  expect(
    await page.getByLabel('Address').evaluate(input => input.validationMessage),
  ).toMatch(/Only https/);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('body')).toHaveClass(/idle/);
});

test("plays a stream from Stremio's local server", async ({ page }) => {
  await serve(page, STREMIO);
  await openApp(page);
  await openUrl(page, `${STREMIO}/${ACE_ID}/native.mp4`);
  await waitForPlayback(page);
  expect((await playerState(page)).engine).toBe('native');
});

const linkTo = url => `/#url=${encodeURIComponent(url)}`;

test('a link opens a video, after asking', async ({ page }) => {
  await serve(page, SITE);
  let requests = 0;
  page.on('request', request => {
    if (request.url().startsWith(SITE)) requests++;
  });
  await page.goto(linkTo(`${SITE}/native.mp4`));
  const dialog = page.locator('.link-dialog');
  await expect(dialog).toContainText('videos.example');
  await expect(dialog).toContainText(`${SITE}/native.mp4`);
  await expect(page).toHaveURL(/\/$/);
  expect(requests).toBe(0);
  await dialog.getByRole('button', { name: 'Open' }).click();
  await waitForPlayback(page);
});

test('a link in the running app can be declined or replaced', async ({
  page,
}) => {
  await serve(page, SITE);
  await openApp(page);
  const follow = url =>
    page.evaluate(hash => (location.hash = hash), linkTo(url).slice(1));
  const dialog = page.locator('.link-dialog');
  await follow(`${SITE}/native.mp4`);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('body')).toHaveClass(/idle/);

  await follow(`${SITE}/gone.mp4`);
  await expect(dialog).toContainText('gone.mp4');
  await follow(`${SITE}/native.mp4`);
  await expect(dialog).toContainText('native.mp4');
  await dialog.getByRole('button', { name: 'Open' }).click();
  await waitForPlayback(page);
});

test('a link with an address that cannot be opened says so', async ({
  page,
}) => {
  await page.goto(linkTo('rtsp://videos.example/a'));
  await expect(banner(page)).toHaveText(/Only https/);
  await expect(page.locator('.link-dialog')).toBeHidden();
});

// The AceStream engine: a session per opened ID, with its HLS address.
async function serveAce(page, stopped = []) {
  await serve(page, `${ACE}/ace/m`, { getPlaylist: livePlaylist() });
  await page.route(`${ACE}/ace/manifest.m3u8*`, route => {
    const { searchParams } = new URL(route.request().url());
    const found = searchParams.get('id') === ACE_ID;
    return route.fulfill({
      headers: CORS,
      json: found
        ? {
            response: {
              playback_url: `${ACE}/ace/m/1/live.m3u8`,
              command_url: `${ACE}/ace/cmd/1`,
              stat_url: `${ACE}/ace/stat/1`,
            },
            error: null,
          }
        : { response: null, error: 'failed to load content' },
    });
  });
  await page.route(`${ACE}/ace/stat/**`, route =>
    route.fulfill({ headers: CORS, json: { response: null } }),
  );
  await page.route(`${ACE}/ace/cmd/**`, route => {
    stopped.push(route.request().url());
    return route.fulfill({ headers: CORS, json: { response: 'ok' } });
  });
}

test('plays an AceStream link, and stops it for the next video', async ({
  page,
}) => {
  const stopped = [];
  await serveAce(page, stopped);
  await serve(page, SITE);
  await openApp(page);
  await openUrl(page, `acestream://${ACE_ID}`);
  await waitForElapsed(page, 1);
  await expect(page.locator('.control-duration')).toHaveText('Live');
  await page.keyboard.press('w');
  await page.getByLabel('Address').fill(`${SITE}/native.mp4`);
  await page.keyboard.press('Enter');
  await waitForPlayback(page);
  expect(stopped).toEqual([`${ACE}/ace/cmd/1?method=stop`]);
});

test('shows how AceStream prebuffers', async ({ page }) => {
  await serveAce(page);
  let ready = false;
  await page.route(`${ACE}/ace/m/1/live.m3u8`, async route => {
    while (!ready) await new Promise(resolve => setTimeout(resolve, 100));
    await route.fallback();
  });
  let progress = 20;
  await page.route(`${ACE}/ace/stat/1`, route =>
    route.fulfill({
      headers: CORS,
      json: {
        response: { status: 'prebuf', progress, peers: 2, speed_down: 1200 },
      },
    }),
  );
  await openApp(page);
  await openUrl(page, ACE_ID);
  await expect(banner(page)).toHaveText(
    'Opening AceStream 01234567… 20% · 2 peers · 1.2 MB/s',
  );
  progress = 80;
  await expect(banner(page)).toHaveText(/80% · 2 peers/);
  ready = true;
  await waitForElapsed(page, 1);
  await expect(banner(page)).not.toHaveText(/peers/);
});

test('explains AceStream errors', async ({ page }) => {
  await serveAce(page);
  await openApp(page);
  await openUrl(page, `acestream://${ACE_ID.replace('0', 'f')}`);
  await expect(banner(page)).toHaveText(/failed to load content/);
  await page.unroute(`${ACE}/ace/manifest.m3u8*`);
  await page.route(`${ACE}/**`, route => route.abort('connectionrefused'));
  await openUrl(page, `acestream://${ACE_ID}`);
  await expect(banner(page)).toHaveText(/start the AceStream engine/);
});
