// Authentication primitives for Rasin Sazeh (PBKDF2 password/PIN hashing,
// the strengthened password policy actually shipped in the Worker, and
// session-cookie helpers). This module is the canonical text source: the
// deployable bundle src/worker.generated.js is produced from it by
// scripts/build-worker.mjs — edit here, then run `npm run build:worker`.
// Keep values in sync with what the Worker ships (tests import this file
// directly, and test/build-reproducible.test.js pins the parity).
export const PASSWORD_ITERATIONS = 100000;
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_IDLE_MS = 24 * 60 * 60 * 1000;
export const SESSION_TOUCH_MS = 5 * 60 * 1000;
export const SESSION_COOKIE = "__Host-box-session";
// Preview channel: a server-side, per-session beta shell for the admin only.
// The stable shell stays at version "79"; the preview overlay has its own version.
export const PREVIEW_VERSION = "82-preview.1";
export const PREVIEW_ASSET_PREFIX = "/__preview/";
const enc = new TextEncoder();
export function bytesToBase64Url(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
export function base64UrlToBytes(s) {
  s = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
export function normalizeUsername(v) {
  return String(v ?? "").trim().toLowerCase();
}
export function isValidUsername(v) {
  const s = normalizeUsername(v);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) || /^[a-z0-9][a-z0-9._-]{2,63}$/.test(s);
}
// v36: weak-password rejection. Applied ONLY when a password is created, changed or
// reset (never on /api/auth/login), so existing accounts are never locked out.
// Checks run on a copy with Persian/Arabic digits normalized to ASCII; the password
// itself is returned unchanged so hashing behaves exactly as before.
const WEAK_PASSWORDS = new Set([
  "12345678", "123456789", "1234567890", "123123123", "11223344", "12121212", "12341234", "12344321",
  "87654321", "987654321", "11111111", "00000000", "22222222", "aaaaaaaa", "abcd1234", "abcd12345",
  "abc12345", "a1234567", "1234abcd", "1234qwer", "qwerty12", "qwerty123", "qwertyui", "qwerty1234",
  "qwertyuiop", "1q2w3e4r", "1qaz2wsx", "zaq12wsx", "asdfghjk", "asdf1234", "zxcvbnm1", "password",
  "password1", "password123", "passw0rd", "p@ssw0rd", "admin123", "admin1234", "administrator", "letmein1",
  "welcome1", "iloveyou", "sunshine1", "football1", "princess1", "dragon123", "monkey123", "master123",
  "rasinsaze", "rasin123", "rasinsaze123", "hasan123", "iran1234", "tehran123", "changeme", "trustno1"
]);
export function normalizePasswordDigits(v) {
  return String(v ?? "").replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}
export function isDigitRun(s) {
  if (!/^[0-9]+$/.test(s) || s.length < 3) return false;
  let asc = true, desc = true;
  for (let i = 1; i < s.length; i++) {
    const d = s.charCodeAt(i) - s.charCodeAt(i - 1);
    if (d !== 1) asc = false;
    if (d !== -1) desc = false;
  }
  return asc || desc;
}
export function validatePassword(v, ctx = {}) {
  const s = String(v ?? "");
  const bad = (msg) => Object.assign(new Error(msg), { status: 400, code: "WEAK_PASSWORD" });
  const isAdmin = ctx && ctx.role === "admin";
  const minLen = isAdmin ? 10 : 8;
  if (s.length < minLen) throw bad(isAdmin && s.length >= 8 ? "رمز مدیر باید دست‌کم ۱۰ نویسه باشد" : "رمز باید دست‌کم ۸ نویسه باشد");
  if (s.length > 128) throw bad("رمز خیلی طولانی است");
  const n = normalizePasswordDigits(s);
  const lower = n.toLowerCase();
  if (WEAK_PASSWORDS.has(lower)) throw bad("این رمز خیلی ساده و قابل حدس است؛ رمز دیگری انتخاب کنید");
  if (/^(.)\1+$/u.test(n)) throw bad("رمز نباید از تکرار یک نویسه ساخته شود");
  if (isDigitRun(n)) throw bad("رمز نباید یک دنباله ساده عددی مثل ۱۲۳۴۵۶۷۸ باشد");
  const ids = [ctx && ctx.username, ctx && ctx.email].map((x) => normalizePasswordDigits(String(x ?? "")).trim().toLowerCase()).flatMap((x) => x.includes("@") ? [x, x.split("@")[0]] : [x]);
  if (ids.some((id) => id.length >= 3 && lower.includes(id))) throw bad("رمز نباید شامل نام کاربری یا ایمیل شما باشد");
  if (n.length < 12) {
    const hasLetter = /\p{L}/u.test(n);
    const hasOther = /[0-9]/.test(n) || /[^\p{L}0-9\s]/u.test(n);
    if (!hasLetter || !hasOther) throw bad("رمز کوتاه‌تر از ۱۲ نویسه باید ترکیبی از حروف و عدد یا نماد باشد");
  }
  return s;
}
async function derive(password, saltBytes, iterations) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations },
    key,
    256
  );
  return new Uint8Array(bits);
}
export async function hashPassword(password, iterations = PASSWORD_ITERATIONS, ctx = {}) {
  validatePassword(password, ctx);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, iterations);
  return {
    password_hash: bytesToBase64Url(hash),
    password_salt: bytesToBase64Url(salt),
    password_iterations: iterations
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
    await derive(String(password ?? ""), new Uint8Array(16), PASSWORD_ITERATIONS).catch(() => {
    });
    return false;
  }
  try {
    const actual = await derive(String(password ?? ""), base64UrlToBytes(user.password_salt), user.password_iterations);
    return timingSafeEqual(actual, base64UrlToBytes(user.password_hash));
  } catch {
    return false;
  }
}
// Username + 5-digit PIN login (stage 1: legacy username/password login
// stays available until every user has set a PIN).
export function validatePin(v) {
  const pin = normalizePasswordDigits(String(v ?? "")).trim();
  const bad = (msg) => Object.assign(new Error(msg), { status: 400, code: "WEAK_PIN" });
  if (!/^\d{5}$/.test(pin)) throw bad("پین باید دقیقاً پنج رقم باشد");
  if (/^(\d)\1{4}$/.test(pin)) throw bad("پین نباید از تکرار یک رقم ساخته شود");
  if (isDigitRun(pin)) throw bad("پین نباید دنباله ساده‌ای مثل ۱۲۳۴۵ باشد");
  if (["12121","21212","11211","12221","10001","20002","12321","11222","11122","12340"].includes(pin)) throw bad("این پین خیلی ساده و قابل حدس است؛ پین دیگری انتخاب کنید");
  return pin;
}
export async function hashPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive("pin:" + pin, salt, PASSWORD_ITERATIONS);
  return { pin_hash: bytesToBase64Url(hash), pin_salt: bytesToBase64Url(salt), pin_iterations: PASSWORD_ITERATIONS };
}
export async function verifyPin(pin, user) {
  if (!user?.pin_hash || !user?.pin_salt || !user?.pin_iterations) {
    await derive("pin:" + String(pin ?? ""), new Uint8Array(16), PASSWORD_ITERATIONS).catch(() => {});
    return false;
  }
  try {
    const actual = await derive("pin:" + String(pin ?? ""), base64UrlToBytes(user.pin_salt), user.pin_iterations);
    return timingSafeEqual(actual, base64UrlToBytes(user.pin_hash));
  } catch { return false; }
}

export function newSessionToken() {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}
export async function sha256Base64Url(value) {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(String(value)));
  return bytesToBase64Url(new Uint8Array(digest));
}
export function parseCookies(header) {
  const out = {};
  for (const part of String(header || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
export function sessionCookie(token, maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1e3)) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Lax`;
}
export function clearSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}
export function redactSecrets(value) {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [
      k,
      /password|passwd|pin|token|secret|hash|salt|credential|cookie|authorization/i.test(k) ? "[حذف شد]" : redactSecrets(v)
    ]));
  }
  return value;
}
