// Cloudflare Workers supports at most 100,000 PBKDF2 iterations.
export const PASSWORD_ITERATIONS = 100000;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_COOKIE = '__Host-box-session';

const enc = new TextEncoder();

export function bytesToBase64Url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(s) {
  s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}

export function normalizeUsername(v) {
  return String(v ?? '').trim().toLowerCase();
}

export function isValidUsername(v) {
  const s = normalizeUsername(v);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) || /^[a-z0-9][a-z0-9._-]{2,63}$/.test(s);
}

export function validatePassword(v) {
  const s = String(v ?? '');
  if (s.length < 10) throw Object.assign(new Error('رمز باید دست‌کم ۱۰ نویسه باشد'), {status: 400});
  if (s.length > 128) throw Object.assign(new Error('رمز خیلی طولانی است'), {status: 400});
  return s;
}

async function derive(password, saltBytes, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    {name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations},
    key,
    256,
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password, iterations = PASSWORD_ITERATIONS) {
  validatePassword(password);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, iterations);
  return {
    password_hash: bytesToBase64Url(hash),
    password_salt: bytesToBase64Url(salt),
    password_iterations: iterations,
  };
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function verifyPassword(password, user) {
  if (!user?.password_hash || !user?.password_salt || !user?.password_iterations) {
    // Spend comparable time for unknown / passwordless accounts.
    await derive(String(password ?? ''), new Uint8Array(16), PASSWORD_ITERATIONS).catch(() => {});
    return false;
  }
  try {
    const actual = await derive(String(password ?? ''), base64UrlToBytes(user.password_salt), user.password_iterations);
    return timingSafeEqual(actual, base64UrlToBytes(user.password_hash));
  } catch {
    return false;
  }
}

export function newSessionToken() {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function sha256Base64Url(value) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(String(value)));
  return bytesToBase64Url(new Uint8Array(digest));
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function sessionCookie(token, maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000)) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Lax`;
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

export function redactSecrets(value) {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [
      k,
      /password|token|secret/i.test(k) ? '[حذف شد]' : redactSecrets(v),
    ]));
  }
  return value;
}
