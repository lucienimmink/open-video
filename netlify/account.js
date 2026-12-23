// The account that may use the relay server (TURN), which costs money per GB.
// There is one, set with environment variables:
//   USER_NAME
//   USER_PASSWORD   the hash of the password, made by `pnpm hash-password`
//
// GET    /api/login  { relay: 'none' | 'signed-out' | 'signed-in' }
// POST   /api/login  signs in with { username, password }
// DELETE /api/login  signs out
// Signing in gives a cookie that page scripts can't read. It's signed, so
// nothing is stored here; another name or password makes it invalid.
import {
  createHmac,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';
import { hasTurn } from './ice.js';

const scrypt = promisify(scryptCallback);
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 2 ** 26 };
const KEY_LENGTH = 32;
const HASH = /^scrypt:([\w-]{22}):([\w-]{43})$/;
const COOKIE = 'relay';
const LIFETIME = 30 * 24 * 60 * 60; // in seconds
const MAX_LENGTH = 1000;

const derive = (password, salt) => scrypt(password, salt, KEY_LENGTH, COST);

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt:${salt.toString('base64url')}:${key.toString('base64url')}`;
}

// The account from the environment, or null without a valid one: then nobody
// can use the relay server.
function accountOf(env) {
  const name = env.USER_NAME?.trim();
  const hash = env.USER_PASSWORD?.trim();
  if (!name || !hash) return null;
  const [, salt, key] = hash.match(HASH) ?? [];
  if (!key) {
    console.error('USER_PASSWORD is not a hash made by `pnpm hash-password`');
    return null;
  }
  return {
    name,
    hash,
    salt: Buffer.from(salt, 'base64url'),
    key: Buffer.from(key, 'base64url'),
  };
}

const sign = ({ name, hash }, expires) =>
  createHmac('sha256', hash).update(`${expires}:${name}`).digest();

const cookie = (value, age) =>
  `${COOKIE}=${value}; Path=/api; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;

export function isSignedIn(request, env) {
  const account = accountOf(env);
  const [, expires, signature] =
    request.headers
      .get('cookie')
      ?.match(/(?:^|;\s*)relay=(\d{1,12})\.([\w-]{43})(?:;|$)/) ?? [];
  if (!account || !signature || Number(expires) * 1000 < Date.now())
    return false;
  return timingSafeEqual(
    Buffer.from(signature, 'base64url'),
    sign(account, expires),
  );
}

async function isRight({ username, password }, account) {
  if (typeof username !== 'string' || typeof password !== 'string')
    return false;
  // Also for another name, so the time it takes doesn't tell which was wrong.
  const key = await derive(password, account.salt);
  return timingSafeEqual(key, account.key) && username === account.name;
}

const reply = (status, body = null, headers = {}) =>
  new Response(body && JSON.stringify(body), {
    status,
    headers: {
      'cache-control': 'no-store',
      'content-type': 'application/json',
      'x-content-type-options': 'nosniff',
      ...headers,
    },
  });

export async function handleLogin(request, env) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return reply(403);
  const account = accountOf(env);

  if (request.method === 'GET') {
    if (!account || !hasTurn(env)) return reply(200, { relay: 'none' });
    const signedIn = isSignedIn(request, env);
    return reply(200, { relay: signedIn ? 'signed-in' : 'signed-out' });
  }
  if (request.method === 'DELETE')
    return reply(204, null, { 'set-cookie': cookie('', 0) });
  if (request.method !== 'POST') return reply(405);

  const text = await request.text();
  if (text.length > MAX_LENGTH) return reply(413);
  let entered;
  try {
    entered = JSON.parse(text) ?? {};
  } catch {
    return reply(400);
  }
  if (!account || !(await isRight(entered, account))) return reply(401);
  const expires = Math.floor(Date.now() / 1000) + LIFETIME;
  const signature = sign(account, expires).toString('base64url');
  return reply(204, null, {
    'set-cookie': cookie(`${expires}.${signature}`, LIFETIME),
  });
}
