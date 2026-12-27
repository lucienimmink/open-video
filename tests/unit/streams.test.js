import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  describeProgress,
  isHls,
  isStream,
  linkedStream,
  parseStream,
} from '../../src/lib/streams.js';

const ORIGIN = 'https://player.example';
const ID = '0123456789abcdef0123456789abcdef01234567';
const parse = text => parseStream(text, ORIGIN);

test('web addresses are named after their file, playlists after their site', () => {
  assert.deepEqual(parse(' https://example.com/a/My%20film.mp4?x=1 '), {
    url: 'https://example.com/a/My%20film.mp4?x=1',
    name: 'My film.mp4',
  });
  assert.equal(
    parse('https://example.com/live/index.m3u8').name,
    'example.com',
  );
  assert.equal(parse('https://example.com/').name, 'example.com');
  assert.equal(parse('https://example.com/100%.mp4').name, '100%.mp4');
});

test('https:// may be left out', () => {
  assert.equal(parse('example.com/a.mp4').url, 'https://example.com/a.mp4');
});

test('AceStream links and bare IDs', () => {
  const stream = { url: `acestream://${ID}`, name: 'AceStream 01234567' };
  assert.deepEqual(parse(`acestream://${ID}`), stream);
  assert.deepEqual(parse(ID.toUpperCase()), stream);
  assert.throws(() => parse('acestream://123'), /40 letters and digits/);
});

test('only addresses the security policy allows', () => {
  for (const address of [
    'http://example.com/a.mp4',
    'rtsp://example.com/a',
    'magnet:?xt=urn:btih:123',
    'javascript:alert(1)',
  ])
    assert.throws(() => parse(address), /Only https/, address);
  assert.throws(() => parse('https://'), /not a web address/);
  assert.ok(parse('http://127.0.0.1:6878/ace/manifest.m3u8?id=1'));
  assert.ok(parse(`${ORIGIN}/a.mp4`));
  assert.throws(() => parse('http://127.0.0.1:8080/a.mp4'), /Only https/);
});

test("streams from Stremio's local server", () => {
  const url = `http://127.0.0.1:11470/${ID}/0`;
  assert.deepEqual(parse(url), { url, name: 'Stremio 01234567' });
  assert.equal(parse('http://127.0.0.1:11470/a/film.mp4').name, 'film.mp4');
});

test('links to the app that open a video', () => {
  const open = hash => linkedStream(`${ORIGIN}/${hash}`, ORIGIN);
  const url = 'https://example.com/My%20film.mp4?a=1&b=2#t';
  assert.deepEqual(open(`#url=${encodeURIComponent(url)}`), {
    url,
    name: 'My film.mp4',
  });
  assert.equal(open(''), null);
  assert.equal(open('#watch=abc'), null);
  assert.throws(() => open('#url=%'), /no valid web address/);
  assert.throws(() => open('#url=javascript%3Aalert(1)'), /Only https/);
});

test('streams are told apart from files, and HLS from other videos', () => {
  assert.ok(isStream(parse(ID)));
  assert.ok(!isStream(new File([], 'a.mp4')));
  assert.ok(!isStream(null));
  assert.ok(isHls({ playUrl: 'https://example.com/a.m3u8?token=1' }));
  assert.ok(!isHls({ playUrl: 'https://example.com/a.mp4?from=b.m3u8' }));
});

test('describes the download of the AceStream engine', () => {
  const prebuffering = { status: 'prebuf', progress: 40, peers: 1 };
  assert.equal(
    describeProgress({ ...prebuffering, speed_down: 935 }),
    '40% · 1 peer · 935 kB/s',
  );
  assert.equal(
    describeProgress({ status: 'dl', peers: 2, speed_down: 1216 }),
    '2 peers · 1.2 MB/s',
  );
  assert.equal(describeProgress(undefined), '');
  assert.equal(describeProgress({ status: 'idle' }), '');
});
