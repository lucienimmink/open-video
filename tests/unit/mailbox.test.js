import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { getStore } from '@netlify/blobs';
import { BlobsServer } from '@netlify/blobs/server';
import {
  cleanMailboxes,
  handleMailbox,
  memoryStore,
} from '../../netlify/mailbox.js';

const ROOM = 'r'.repeat(22);
const token = 'test';
let directory;
let server;
const stores = { memory: memoryStore() };

// Netlify's own local version of the storage, to be sure it behaves the same.
before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'open-video-blobs-'));
  server = new BlobsServer({ directory, token });
  const { port } = await server.start();
  stores.netlify = getStore({
    name: 'watch',
    siteID: 'site',
    token,
    edgeURL: `http://localhost:${port}`,
    uncachedEdgeURL: `http://localhost:${port}`,
    consistency: 'strong',
  });
});
after(async () => {
  await server.stop();
  await rm(directory, { recursive: true });
});

const request = (store, box, options) =>
  handleMailbox(
    new Request(`https://example.com/api/watch/${ROOM}/${box}`, options),
    store,
  );
const post = (store, box, body, headers) =>
  request(store, box, { method: 'POST', body, headers });

for (const name of ['memory', 'netlify']) {
  test(`messages come out once, in order, from their own box (${name})`, async () => {
    const store = stores[name];
    assert.equal((await post(store, 'host', 'one')).status, 204);
    await new Promise(resolve => setTimeout(resolve, 2));
    await post(store, 'host', 'two');
    await post(store, 'viewer', 'three');
    assert.deepEqual(await (await request(store, 'host')).json(), [
      'one',
      'two',
    ]);
    assert.deepEqual(await (await request(store, 'host')).json(), []);
    assert.deepEqual(await (await request(store, 'viewer')).json(), ['three']);
  });

  test(`old messages are cleaned up (${name})`, async () => {
    const store = stores[name];
    await store.set(`${ROOM}/gone/${Date.now() - 3_600_000}-a`, 'old');
    await post(store, 'gone', 'new');
    await cleanMailboxes(store);
    const { blobs } = await store.list({ prefix: `${ROOM}/gone/` });
    assert.equal(blobs.length, 1);
    assert.deepEqual(await (await request(store, 'gone')).json(), ['new']);
  });
}

test('refuses what it is not for', async () => {
  const store = memoryStore();
  assert.equal((await post(store, 'host', 'x'.repeat(40_000))).status, 413);
  assert.equal((await post(store, 'a/b', 'x')).status, 404);
  assert.equal(
    (await post(store, 'host', 'x', { 'sec-fetch-site': 'cross-site' })).status,
    403,
  );
  assert.equal((await request(store, 'host', { method: 'PUT' })).status, 405);
  for (let i = 0; i < 20; i++) await post(store, 'host', 'x');
  assert.equal((await post(store, 'host', 'x')).status, 429);
});
