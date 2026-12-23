// GET /api/ice: the servers that help browsers connect to each other for
// watching together, as the `iceServers` of an RTCPeerConnection.
//
// STUN tells a browser its own address on the internet. TURN passes the
// (encrypted) video on where a direct connection isn't possible. It's
// optional, and set with environment variables:
//   TURN_URLS        one or more turn: or turns: addresses, with commas between
//   TURN_USERNAME
//   TURN_CREDENTIAL
// The browser needs these to connect, so whoever uses the app can read them.
const STUN = { urls: 'stun:stun.cloudflare.com:3478' };

export function iceServers(env) {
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
  return reply(200, JSON.stringify(iceServers(env)));
}
