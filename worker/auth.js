// Google Sign-In + signed session cookie, for Cloudflare Workers (Web Crypto only).
const enc = new TextEncoder();
const b64urlToBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const bytesToB64url = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jsonPart = s => { try { return JSON.parse(new TextDecoder().decode(b64urlToBytes(s))); } catch { throw new Error('malformed token'); } };

// ---- Google ID token verification ----
let jwksCache = { keys: null, until: 0 };
async function googleKeys(force = false) {
  if (!force && jwksCache.keys && Date.now() < jwksCache.until) return jwksCache.keys;
  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!res.ok) throw new Error('could not fetch Google keys');
  const maxAge = Number((res.headers.get('cache-control') || '').match(/max-age=(\d+)/)?.[1] || 3600);
  jwksCache = { keys: (await res.json()).keys, until: Date.now() + maxAge * 1000 };
  return jwksCache.keys;
}

export async function verifyGoogleToken(token, clientId) {
  if (!clientId) throw new Error('GOOGLE_CLIENT_ID not configured');
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('malformed token');
  const [h, p, sig] = parts;
  const header = jsonPart(h), payload = jsonPart(p);
  if (header.alg !== 'RS256') throw new Error('bad alg');
  let jwk = (await googleKeys()).find(k => k.kid === header.kid);
  if (!jwk) jwk = (await googleKeys(true)).find(k => k.kid === header.kid); // keys rotated
  if (!jwk) throw new Error('unknown key');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(sig), enc.encode(`${h}.${p}`));
  if (!ok) throw new Error('bad signature');
  const now = Math.floor(Date.now() / 1000);
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(payload.iss)) throw new Error('bad issuer');
  if (payload.aud !== clientId) throw new Error('token not for this app');
  if (!(payload.exp > now - 60)) throw new Error('token expired');
  if (payload.email_verified !== true && payload.email_verified !== 'true') throw new Error('email not verified');
  return { email: String(payload.email).toLowerCase(), name: payload.name || '', picture: payload.picture || '' };
}

// ---- Session cookie: base64url(json).base64url(hmac) ----
const COOKIE = 'trip_session';
const MAX_AGE = 30 * 24 * 3600;
async function hmacKey(secret) {
  if (!secret || secret.length < 16) throw new Error('SESSION_SECRET missing or too short');
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
export async function makeSession(email, secret) {
  const body = bytesToB64url(enc.encode(JSON.stringify({ email, exp: Math.floor(Date.now() / 1000) + MAX_AGE })));
  const sig = bytesToB64url(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body)));
  return `${body}.${sig}`;
}
export async function readSession(req, secret) {
  const raw = (req.headers.get('Cookie') || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  if (!raw) return null;
  const [body, sig] = raw.slice(COOKIE.length + 1).split('.');
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), b64urlToBytes(sig), enc.encode(body));
    if (!ok) return null;
    const s = jsonPart(body);
    return s.exp > Math.floor(Date.now() / 1000) ? s : null;
  } catch { return null; }
}
export const setCookie = v => `${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE}`;
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
