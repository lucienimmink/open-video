// GET /api/ice: the servers that help browsers connect to each other for
// watching together, as the `iceServers` of an RTCPeerConnection.
//
// Only who signed in (./account.js) gets TURN, which costs money per GB. The
// app passes it on to the viewers they invite.
//
// STUN tells a browser its own address on the internet. TURN passes the
// (encrypted) video on where a direct connection isn't possible. It's
// optional, and set with environment variables. For Cloudflare's:
//   TURN_KEY_ID
//   TURN_KEY_API_TOKEN  the key's secret, which stays on the server: browsers
//                       get a user name and password that expire
// Or, when those aren't set, for any other:
//   TURN_URLS           turn: or turns: addresses, with commas between them
//   TURN_USERNAME
//   TURN_CREDENTIAL     the browser needs it to connect, so who signed in
//                       and their viewers can read it
import { isSignedIn } from './account.js';

const STUN = { urls: 'stun:stun.cloudflare.com:3478' };
const CLOUDFLARE = 'https://rtc.live.cloudflare.com/v1/turn/keys';
// In seconds. A connection through the relay server ends with its password;
// the app then connects again with a new one.
const LIFETIME = 6 * 60 * 60;
// In milliseconds, less than the app waits (src/lib/ice.js).
const TIMEOUT = 3000;

export async function iceServers(env) {
  const id = env.TURN_KEY_ID?.trim();
  const token = env.TURN_KEY_API_TOKEN?.trim();
  if (!id || !token) return fixedServers(env);
  try {
    return await cloudflareServers(id, token);
  } catch (error) {
    // Direct connections still work. This ends up in the function's log.
    console.error(`No TURN server from Cloudflare: ${error.message}`);
    return [STUN];
  }
}

export const hasTurn = env =>
  Boolean(env.TURN_KEY_ID?.trim() && env.TURN_KEY_API_TOKEN?.trim()) ||
  fixedServers(env).length > 1;

async function cloudflareServers(id, token) {
  const response = await fetch(
    `${CLOUDFLARE}/${encodeURIComponent(id)}/credentials/generate-ice-servers`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ ttl: LIFETIME }),
      signal: AbortSignal.timeout(TIMEOUT),
    },
  );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { iceServers: servers } = await response.json();
  if (!Array.isArray(servers)) throw new Error('unexpected answer');
  return servers;
}

function fixedServers(env) {
  // One address that isn't valid would make the browser refuse them all.
  const urls = (env.TURN_URLS ?? '')
    .split(/[\s,'"[\]]+/)
    .filter(url => /^turns?:[\w.-]+(:\d+)?(\?transport=(udp|tcp))?$/.test(url));
  const username = env.TURN_USERNAME?.trim();
  const credential = env.TURN_CREDENTIAL?.trim();
  return urls.length && username && credential
    ? [STUN, { urls, username, credential }]
    : [STUN];
}

const reply = (status, body = null) =>
  new Response(body, {
    status,
    headers: {
      'cache-control': 'no-store',
      'content-type': 'application/json',
      'x-content-type-options': 'nosniff',
    },
  });

export async function handleIce(request, env) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return reply(403);
  if (request.method !== 'GET') return reply(405);
  const servers = isSignedIn(request, env) ? await iceServers(env) : [STUN];
  return reply(200, JSON.stringify(servers));
}
