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

test('gives the TURN server from the environment', () => {
  const servers = iceServers(TURN);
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

test('takes addresses as copied from a snippet, and skips invalid ones', () => {
  const [, { urls }] = iceServers({
    ...TURN,
    TURN_URLS: `["turn:a.example.com:80", 'turns:b.example.com', "stun:c.example.com", "https://d.example.com"]`,
  });
  assert.deepEqual(urls, ['turn:a.example.com:80', 'turns:b.example.com']);
});

test('leaves TURN out when a setting is missing', () => {
  for (const name of Object.keys(TURN)) {
    const servers = iceServers({ ...TURN, [name]: '' });
    assert.equal(servers.length, 1, name);
    assert.equal(hasRelay({ iceServers: servers }), false);
  }
  assert.equal(iceServers({}).length, 1);
});

test('only answers the app itself, and is never stored', async () => {
  const ask = options =>
    handleIce(new Request('https://example.com/api/ice', options), TURN);
  const reply = await ask();
  assert.equal(reply.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await reply.json(), iceServers(TURN));
  const other = await ask({ headers: { 'sec-fetch-site': 'cross-site' } });
  assert.equal(other.status, 403);
  assert.equal(await other.text(), '');
  assert.equal((await ask({ method: 'POST' })).status, 405);
});
