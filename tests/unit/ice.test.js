import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleIce, iceServers } from '../../netlify/ice.js';
import { hasRelay } from '../../src/lib/ice.js';

const TURN = {
  TURN_URLS:
    'turn:turn.example.com:3478, turns:turn.example.com:443?transport=tcp',
  TURN_USERNAME: 'user',
  TURN_CREDENTIAL: ' secret\n',
};

test('gives the TURN server from the environment', async () => {
  const servers = await iceServers(TURN);
  assert.equal(servers.length, 2);
  assert.deepEqual(servers[1], {
    urls: [
      'turn:turn.example.com:3478',
      'turns:turn.example.com:443?transport=tcp',
    ],
    username: 'user',
    credential: 'secret',
  });
  assert.equal(hasRelay({ iceServers: servers }), true);
});

test('takes addresses as copied from a snippet, and skips invalid ones', async () => {
  const [, { urls }] = await iceServers({
    ...TURN,
    TURN_URLS: `["turn:a.example.com:80", 'turns:b.example.com', "stun:c.example.com", "https://d.example.com"]`,
  });
  assert.deepEqual(urls, ['turn:a.example.com:80', 'turns:b.example.com']);
});

test('leaves TURN out when a setting is missing', async () => {
  for (const name of Object.keys(TURN)) {
    const servers = await iceServers({ ...TURN, [name]: '' });
    assert.equal(servers.length, 1, name);
    assert.equal(hasRelay({ iceServers: servers }), false);
  }
  assert.equal((await iceServers({})).length, 1);
});

test('only answers the app itself, and is never stored', async () => {
  const ask = options =>
    handleIce(new Request('https://example.com/api/ice', options), TURN);
  const reply = await ask();
  assert.equal(reply.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await reply.json(), await iceServers(TURN));
  const other = await ask({ headers: { 'sec-fetch-site': 'cross-site' } });
  assert.equal(other.status, 403);
  assert.equal(await other.text(), '');
  assert.equal((await ask({ method: 'POST' })).status, 405);
});

const CLOUDFLARE = {
  ...TURN,
  TURN_KEY_ID: 'key',
  TURN_KEY_API_TOKEN: 'k1-token\n',
};

test('asks Cloudflare for a password that expires', async t => {
  const servers = [
    { urls: ['stun:stun.cloudflare.com:3478'] },
    {
      urls: ['turn:turn.cloudflare.com:3478?transport=udp'],
      username: 'temporary',
      credential: 'password',
    },
  ];
  const { mock } = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ iceServers: servers }, { status: 201 }),
  );
  const reply = await handleIce(
    new Request('https://example.com/api/ice'),
    CLOUDFLARE,
  );
  const text = await reply.text();
  assert.deepEqual(JSON.parse(text), servers);
  assert.ok(!text.includes('k1-token'));
  assert.equal(mock.callCount(), 1);
  const [url, { method, headers, body }] = mock.calls[0].arguments;
  assert.equal(
    url,
    'https://rtc.live.cloudflare.com/v1/turn/keys/key/credentials/generate-ice-servers',
  );
  assert.equal(method, 'POST');
  assert.equal(headers.authorization, 'Bearer k1-token');
  assert.deepEqual(JSON.parse(body), { ttl: 21_600 });
});

test('goes without TURN when Cloudflare gives an error', async t => {
  const log = t.mock.method(console, 'error', () => {});
  const answers = [
    async () => new Response('no', { status: 401 }),
    async () => Response.json({}),
    async () => {
      throw new Error('network');
    },
  ];
  for (const answer of answers) {
    t.mock.method(globalThis, 'fetch', answer);
    const servers = await iceServers(CLOUDFLARE);
    assert.equal(servers.length, 1);
    assert.equal(hasRelay({ iceServers: servers }), false);
  }
  assert.equal(log.mock.callCount(), answers.length);
  assert.ok(!JSON.stringify(log.mock.calls).includes('k1-token'));
});
