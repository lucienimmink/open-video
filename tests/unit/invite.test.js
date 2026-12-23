import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import {
  createSecret,
  inviteLink,
  openChannel,
  secretOf,
} from '../../src/lib/invite.js';
import { handleMailbox, memoryStore } from '../../netlify/mailbox.js';

const realFetch = globalThis.fetch;
const channels = [];
afterEach(() => {
  for (const channel of channels.splice(0)) channel.close();
  globalThis.fetch = realFetch;
});

// The mailbox without a server. Returns what was sent to it.
function serveMailbox() {
  const store = memoryStore();
  const sent = [];
  globalThis.fetch = (path, options) => {
    if (options.body) sent.push(`${path} ${options.body}`);
    return handleMailbox(
      new Request(`https://example.com${path}`, options),
      store,
    );
  };
  return sent;
}

async function open(secret, box) {
  const channel = await openChannel(secret, box);
  channels.push(channel);
  channel.received = new Promise(resolve => (channel.onmessage = resolve));
  return channel;
}

test('links hold a secret, and other addresses do not', () => {
  const secret = createSecret();
  assert.equal(secretOf(inviteLink(secret, 'https://example.com')), secret);
  assert.notEqual(createSecret(), secret);
  assert.equal(secretOf('https://example.com/'), null);
  assert.equal(secretOf('https://example.com/#watch=short'), null);
});

test('messages arrive, and the server cannot read them', async () => {
  const sent = serveMailbox();
  const secret = createSecret();
  const host = await open(secret, 'host');
  const viewer = await open(secret, 'viewer');
  await viewer.send('host', { type: 'join' });
  assert.deepEqual(await host.received, { type: 'join' });
  assert.equal(sent.length, 1);
  assert.ok(!sent[0].includes('join') && !sent[0].includes(secret));
});

test('messages made without the link are ignored', async () => {
  serveMailbox();
  const secret = createSecret();
  const host = await open(secret, 'host');
  // In the right mailbox, but not encrypted with its key.
  const path = await new Promise(resolve => {
    const { fetch } = globalThis;
    globalThis.fetch = (path, options) => {
      if (!options.body) resolve(path);
      return fetch(path, options);
    };
  });
  await fetch(path, { method: 'POST', body: 'AAAAAAAAAAAAAAAA.AAAA' });
  const viewer = await open(secret, 'viewer');
  await viewer.send('host', { type: 'real' });
  assert.deepEqual(await host.received, { type: 'real' });
});
