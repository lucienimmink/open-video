// Signing in to use the site's relay server (netlify/account.js). The browser
// keeps the sign-in in a cookie that this page can't read.
const ADDRESS = '/api/login';
const TIMEOUT = 4000;

// 'none' (there is no relay server), 'signed-out' or 'signed-in'.
export async function relayState() {
  try {
    const response = await fetch(ADDRESS, {
      signal: AbortSignal.timeout(TIMEOUT),
    });
    return response.ok ? (await response.json()).relay : 'none';
  } catch {
    return 'none';
  }
}

// Whether the name and password are right.
export async function signIn(username, password) {
  const response = await fetch(ADDRESS, {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  if (response.status === 401) return false;
  if (response.status === 429)
    throw new Error('Too many attempts. Try again in a minute.');
  if (!response.ok) throw new Error("Can't sign in right now");
  return true;
}

export async function signOut() {
  const response = await fetch(ADDRESS, { method: 'DELETE' });
  if (!response.ok) throw new Error("Can't sign out right now");
}
