// How browsers can reach each other for watching together: the configuration
// of an RTCPeerConnection, from the site's server (netlify/ice.js).
const TIMEOUT = 4000;
// Enough for most networks, when the server doesn't answer.
const FALLBACK = [{ urls: 'stun:stun.cloudflare.com:3478' }];

// With `relayOnly` nothing goes directly, to check that the TURN server works.
export async function loadConfiguration({ relayOnly = false } = {}) {
  let iceServers = FALLBACK;
  try {
    const response = await fetch('/api/ice', {
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (response.ok) iceServers = await response.json();
  } catch {
    // Without a relay server, then.
  }
  return { iceServers, iceTransportPolicy: relayOnly ? 'relay' : 'all' };
}

export const hasRelay = ({ iceServers = [] }) =>
  iceServers.some(({ urls }) =>
    [urls].flat().some(url => /^turns?:/.test(url)),
  );
