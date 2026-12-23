import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleLogin, hashPassword } from '../../netlify/account.js';
import { handleIce } from '../../netlify/ice.js';
import { hasRelay } from '../../src/lib/ice.js';

const PASSWORD = 'correct horse battery';
const ENV = {
  USER_NAME: 'someone',
  USER_PASSWORD: await hashPassword(PASSWORD),
  TURN_URLS: 'turn:turn.example.com:3478',
  TURN_USERNAME: 'user',
  TURN_CREDENTIAL: 'secret',
};
const right = { username: 'someone', password: PASSWORD };

const login = (method, { body, cookie, env = ENV, headers } = {}) =>
  handleLogin(
    new Request('https://example.com/api/login', {
      method,
      headers: { ...(cookie && { cookie }), ...headers },
      body: typeof body === 'object' ? JSON.stringify(body) : body,
    }),
    env,
  );
const relayFor = async (cookie, env = ENV) => {
  const { relay } = await (await login('GET', { cookie, env })).json();
  const reply = await handleIce(
    new Request('https://example.com/api/ice', {
      headers: cookie ? { cookie } : {},
    }),
    env,
  );
  return [relay, hasRelay({ iceServers: await reply.json() })];
};
const signIn = async () => {
  const reply = await login('POST', { body: right });
  assert.equal(reply.status, 204);
  return reply.headers.get('set-cookie');
};

test('only who signed in gets the relay server', async () => {
  assert.deepEqual(await relayFor(), ['signed-out', false]);
  const header = await signIn();
  assert.match(header, /; HttpOnly; Secure; SameSite=Strict$/);
  const [cookie] = header.split(';');
  assert.deepEqual(await relayFor(cookie), ['signed-in', true]);
  assert.deepEqual(await relayFor(`a=b; ${cookie}; c=d`), ['signed-in', true]);
});

test('refuses a wrong name or password, and nonsense', async () => {
  for (const body of [
    { ...right, password: 'wrong' },
    { ...right, username: 'other' },
    { ...right, password: ENV.USER_PASSWORD },
    { username: ['someone'], password: { length: 1 } },
    {},
    'null',
  ]) {
    const reply = await login('POST', { body });
    assert.equal(reply.status, 401);
    assert.equal(reply.headers.get('set-cookie'), null);
  }
  assert.equal((await login('POST', { body: 'x' })).status, 400);
  assert.equal((await login('POST', { body: 'x'.repeat(2000) })).status, 413);
  const headers = { 'sec-fetch-site': 'cross-site' };
  assert.equal((await login('POST', { body: right, headers })).status, 403);
});

test('a changed, old or signed-out cookie is worth nothing', async t => {
  const [cookie] = (await signIn()).split(';');
  const [, expires, signature] = cookie.match(/^relay=(\d+)\.(.+)$/);
  for (const changed of [
    `relay=${Number(expires) + 1}.${signature}`,
    `relay=${expires}.${'A'.repeat(43)}`,
    'relay=',
  ])
    assert.deepEqual(await relayFor(changed), ['signed-out', false]);
  const newPassword = {
    ...ENV,
    USER_PASSWORD: await hashPassword('another password'),
  };
  assert.deepEqual(await relayFor(cookie, newPassword), ['signed-out', false]);
  const out = await login('DELETE', { cookie });
  assert.match(out.headers.get('set-cookie'), /^relay=; .*Max-Age=0;/);
  t.mock.timers.enable({ apis: ['Date'], now: (Number(expires) + 1) * 1000 });
  assert.deepEqual(await relayFor(cookie), ['signed-out', false]);
});

test('without a valid account nobody gets the relay server', async t => {
  const log = t.mock.method(console, 'error', () => {});
  const [cookie] = (await signIn()).split(';');
  for (const change of [
    { USER_NAME: '' },
    { USER_PASSWORD: '' },
    { USER_PASSWORD: PASSWORD }, // not a hash
  ]) {
    const env = { ...ENV, ...change };
    assert.deepEqual(await relayFor(cookie, env), ['none', false]);
    assert.equal((await login('POST', { body: right, env })).status, 401);
  }
  assert.ok(!JSON.stringify(log.mock.calls).includes(PASSWORD));
  // Nothing to sign in for.
  assert.deepEqual(await relayFor(cookie, { ...ENV, TURN_URLS: '' }), [
    'none',
    false,
  ]);
});
