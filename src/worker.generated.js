var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/lib.js
function splitShares(total) {
  if (!Number.isInteger(total)) throw new Error("total must be integer tomans");
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const base = Math.floor(abs / 3);
  const rem = abs % 3;
  return [0, 1, 2].map((i) => sign * (base + (i < rem ? 1 : 0)));
}
__name(splitShares, "splitShares");
function normalizeCode(code) {
  return String(code ?? "").replace(/[۰-۹]/g, (d) => "\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9".indexOf(d)).replace(/[٠-٩]/g, (d) => "\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669".indexOf(d)).replace(/ي/g, "\u06CC").replace(/ك/g, "\u06A9").trim().replace(/\s+/g, " ").toUpperCase();
}
__name(normalizeCode, "normalizeCode");
function amountFor(weightKg, pricePerKg) {
  const grams = Math.round(Number(weightKg) * 1e3);
  if (!Number.isFinite(grams) || grams <= 0) throw Object.assign(new Error("\u0648\u0632\u0646 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A"), { status: 400 });
  if (!Number.isInteger(pricePerKg) || pricePerKg <= 0) throw Object.assign(new Error("\u0642\u06CC\u0645\u062A \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A"), { status: 400 });
  return { grams, amount: Math.round(grams * pricePerKg / 1e3) };
}
__name(amountFor, "amountFor");
function isValidJalaliDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (y < 1300 || y > 1500 || mo < 1 || mo > 12 || d < 1) return false;
  const max = mo <= 6 ? 31 : mo <= 11 ? 30 : isLeapJalali(y) ? 30 : 29;
  return d <= max;
}
__name(isValidJalaliDate, "isValidJalaliDate");
function isLeapJalali(y) {
  const breaks = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
  let jp = breaks[0], jump = 0;
  for (let i = 1; i < breaks.length; i++) {
    const jm = breaks[i];
    jump = jm - jp;
    if (y < jm) break;
    jp = jm;
  }
  let n = y - jp;
  if (jump - n < 6) n = n - jump + Math.floor((jump + 4) / 33) * 33;
  let leap = ((n + 1) % 33 - 1) % 4;
  if (leap === -1) leap = 4;
  return leap === 0;
}
__name(isLeapJalali, "isLeapJalali");
function monthOf(date2) {
  return String(date2).slice(0, 7);
}
__name(monthOf, "monthOf");
function requireRole(user, roles) {
  if (!user || !user.is_active) {
    const e = new Error("\u062F\u0633\u062A\u0631\u0633\u06CC \u0634\u0645\u0627 \u0641\u0639\u0627\u0644 \u0646\u06CC\u0633\u062A");
    e.status = 403;
    throw e;
  }
  if (!roles.includes(user.role)) {
    const e = new Error("\u0628\u0631\u0627\u06CC \u0627\u06CC\u0646 \u06A9\u0627\u0631 \u062F\u0633\u062A\u0631\u0633\u06CC \u0646\u062F\u0627\u0631\u06CC\u062F");
    e.status = 403;
    throw e;
  }
}
__name(requireRole, "requireRole");

// src/auth.js
var PASSWORD_ITERATIONS = 1e5;
var SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1e3;
var SESSION_IDLE_MS = 24 * 60 * 60 * 1e3;
var SESSION_TOUCH_MS = 5 * 60 * 1e3;
var SESSION_COOKIE = "__Host-box-session";
var enc = new TextEncoder();
function bytesToBase64Url(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
__name(bytesToBase64Url, "bytesToBase64Url");
function base64UrlToBytes(s) {
  s = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
__name(base64UrlToBytes, "base64UrlToBytes");
function normalizeUsername(v) {
  return String(v ?? "").trim().toLowerCase();
}
__name(normalizeUsername, "normalizeUsername");
function isValidUsername(v) {
  const s = normalizeUsername(v);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) || /^[a-z0-9][a-z0-9._-]{2,63}$/.test(s);
}
__name(isValidUsername, "isValidUsername");
// v36: weak-password rejection. Applied ONLY when a password is created, changed or
// reset (never on /api/auth/login), so existing accounts are never locked out.
// Checks run on a copy with Persian/Arabic digits normalized to ASCII; the password
// itself is returned unchanged so hashing behaves exactly as before.
var WEAK_PASSWORDS = /* @__PURE__ */ new Set([
  "12345678", "123456789", "1234567890", "123123123", "11223344", "12121212", "12341234", "12344321",
  "87654321", "987654321", "11111111", "00000000", "22222222", "aaaaaaaa", "abcd1234", "abcd12345",
  "abc12345", "a1234567", "1234abcd", "1234qwer", "qwerty12", "qwerty123", "qwertyui", "qwerty1234",
  "qwertyuiop", "1q2w3e4r", "1qaz2wsx", "zaq12wsx", "asdfghjk", "asdf1234", "zxcvbnm1", "password",
  "password1", "password123", "passw0rd", "p@ssw0rd", "admin123", "admin1234", "administrator", "letmein1",
  "welcome1", "iloveyou", "sunshine1", "football1", "princess1", "dragon123", "monkey123", "master123",
  "rasinsaze", "rasin123", "rasinsaze123", "hasan123", "iran1234", "tehran123", "changeme", "trustno1"
]);
function normalizePasswordDigits(v) {
  return String(v ?? "").replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}
__name(normalizePasswordDigits, "normalizePasswordDigits");
function isDigitRun(s) {
  if (!/^[0-9]+$/.test(s) || s.length < 3) return false;
  let asc = true, desc = true;
  for (let i = 1; i < s.length; i++) {
    const d = s.charCodeAt(i) - s.charCodeAt(i - 1);
    if (d !== 1) asc = false;
    if (d !== -1) desc = false;
  }
  return asc || desc;
}
__name(isDigitRun, "isDigitRun");
function validatePassword(v, ctx = {}) {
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
__name(validatePassword, "validatePassword");
async function derive(password, saltBytes, iterations) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations },
    key,
    256
  );
  return new Uint8Array(bits);
}
__name(derive, "derive");
async function hashPassword(password, iterations = PASSWORD_ITERATIONS, ctx = {}) {
  validatePassword(password, ctx);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, iterations);
  return {
    password_hash: bytesToBase64Url(hash),
    password_salt: bytesToBase64Url(salt),
    password_iterations: iterations
  };
}
__name(hashPassword, "hashPassword");
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
__name(timingSafeEqual, "timingSafeEqual");
async function verifyPassword(password, user) {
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
__name(verifyPassword, "verifyPassword");
// Username + 5-digit PIN login (stage 1: legacy username/password login
// stays available until every user has set a PIN).
function validatePin(v) {
  const pin = normalizePasswordDigits(String(v ?? "")).trim();
  const bad = (msg) => Object.assign(new Error(msg), { status: 400, code: "WEAK_PIN" });
  if (!/^\d{5}$/.test(pin)) throw bad("پین باید دقیقاً پنج رقم باشد");
  if (/^(\d)\1{4}$/.test(pin)) throw bad("پین نباید از تکرار یک رقم ساخته شود");
  if (isDigitRun(pin)) throw bad("پین نباید دنباله ساده‌ای مثل ۱۲۳۴۵ باشد");
  if (["12121","21212","11211","12221","10001","20002","12321","11222","11122","12340"].includes(pin)) throw bad("این پین خیلی ساده و قابل حدس است؛ پین دیگری انتخاب کنید");
  return pin;
}
__name(validatePin, "validatePin");
async function hashPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive("pin:" + pin, salt, PASSWORD_ITERATIONS);
  return { pin_hash: bytesToBase64Url(hash), pin_salt: bytesToBase64Url(salt), pin_iterations: PASSWORD_ITERATIONS };
}
__name(hashPin, "hashPin");
async function verifyPin(pin, user) {
  if (!user?.pin_hash || !user?.pin_salt || !user?.pin_iterations) {
    await derive("pin:" + String(pin ?? ""), new Uint8Array(16), PASSWORD_ITERATIONS).catch(() => {});
    return false;
  }
  try {
    const actual = await derive("pin:" + String(pin ?? ""), base64UrlToBytes(user.pin_salt), user.pin_iterations);
    return timingSafeEqual(actual, base64UrlToBytes(user.pin_hash));
  } catch { return false; }
}
__name(verifyPin, "verifyPin");

function newSessionToken() {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}
__name(newSessionToken, "newSessionToken");
async function sha256Base64Url(value) {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(String(value)));
  return bytesToBase64Url(new Uint8Array(digest));
}
__name(sha256Base64Url, "sha256Base64Url");
function parseCookies(header) {
  const out = {};
  for (const part of String(header || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
__name(parseCookies, "parseCookies");
function sessionCookie(token, maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1e3)) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Lax`;
}
__name(sessionCookie, "sessionCookie");
function clearSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}
__name(clearSessionCookie, "clearSessionCookie");
function redactSecrets(value) {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [
      k,
      /password|token|secret/i.test(k) ? "[\u062D\u0630\u0641 \u0634\u062F]" : redactSecrets(v)
    ]));
  }
  return value;
}
__name(redactSecrets, "redactSecrets");

// src/worker.js
var json = /* @__PURE__ */ __name((data, status = 200, extraHeaders = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", ...extraHeaders } }), "json");
var now = /* @__PURE__ */ __name(() => Date.now(), "now");
var uid = /* @__PURE__ */ __name(() => crypto.randomUUID(), "uid");
var TABLES = ["users", "projects", "phases", "priorities", "box_columns", "company_payments", "partner_payouts", "expenses", "attendance", "daily_notes", "invoices", "invoice_columns"];
var OPTIONAL_BACKUP_TABLES = ["support_tickets", "project_parts"];
var AUTO_BACKUP_THROTTLE_MS = 5 * 60 * 1e3;
var RESTORE_CHUNK_SIZE = 50;
// v40: stay safely below D1's 2,000,000-byte maximum row size for backups.payload.
var BACKUP_PAYLOAD_MAX_CHARS = 1800 * 1024;
function httpError(message, status = 400, code) {
  return Object.assign(new Error(message), { status, code });
}
__name(httpError, "httpError");
function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    email: u.email,
    username: u.username || null,
    has_pin: u.pin_hash ? 1 : (u.has_pin ? 1 : 0),
    display_name: u.display_name,
    role: u.role,
    partner_slot: u.partner_slot,
    is_active: u.is_active,
    must_change_password: u.must_change_password ? 1 : 0,
    has_password: u.password_hash ? 1 : 0
  };
}
__name(publicUser, "publicUser");
function adminEmail(env) {
  return normalizeUsername(env.ADMIN_EMAIL);
}
__name(adminEmail, "adminEmail");
// v18: the primary owner is the account whose email is ADMIN_EMAIL. Other users may
// also have role "admin", but they can never demote, deactivate, reset the password
// of, or sign out the primary owner.
function isPrimaryOwner(u, env) {
  return !!u && normalizeUsername(u.email) === adminEmail(env);
}
__name(isPrimaryOwner, "isPrimaryOwner");
async function setupRequired(env) {
  const row = await env.DB.prepare("SELECT COUNT(*) n FROM users WHERE password_hash IS NOT NULL").first();
  return !row?.n;
}
__name(setupRequired, "setupRequired");
async function createSession(env, userId) {
  const token = newSessionToken();
  const id = await sha256Base64Url(token);
  const t = now();
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at<=? OR last_seen_at<?").bind(t, t - SESSION_IDLE_MS).run();
  await env.DB.prepare("INSERT INTO sessions(id,user_id,created_at,last_seen_at,expires_at) VALUES(?,?,?,?,?)").bind(id, userId, t, t, t + SESSION_TTL_MS).run();
  await touchUserLastSeen(env, userId, t).catch(() => {});
  return token;
}
__name(createSession, "createSession");
async function sessionUser(request, env, { allowMustChange = false } = {}) {
  const host = new URL(request.url).hostname;
  if (env.ALLOW_DEV_AUTH === "true" && ["localhost", "127.0.0.1", "::1"].includes(host)) {
    const dev = normalizeUsername(request.headers.get("x-dev-email"));
    if (dev) {
      let user2 = await env.DB.prepare("SELECT * FROM users WHERE email=?").bind(dev).first();
      if (!user2 && dev === adminEmail(env)) {
        const t = now();
        await env.DB.prepare("INSERT INTO users(id,email,display_name,role,partner_slot,is_active,created_at,updated_at) VALUES(?,?,?,?,1,1,?,?)").bind(uid(), dev, env.ADMIN_NAME || "\u0645\u062F\u06CC\u0631", "admin", t, t).run();
        user2 = await env.DB.prepare("SELECT * FROM users WHERE email=?").bind(dev).first();
      }
      if (user2?.is_active) return { user: user2, sessionId: null, dev: true };
    }
  }
  const token = parseCookies(request.headers.get("cookie"))[SESSION_COOKIE];
  if (!token) throw httpError("\u0648\u0631\u0648\u062F \u0644\u0627\u0632\u0645 \u0627\u0633\u062A", 401, "AUTH_REQUIRED");
  const sessionId = await sha256Base64Url(token);
  const row = await env.DB.prepare(`SELECT s.id AS session_id,s.expires_at,s.last_seen_at AS session_last_seen_at,u.*
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=?`).bind(sessionId).first();
  const t = now();
  if (!row || row.expires_at <= t || (t - row.session_last_seen_at) > SESSION_IDLE_MS || !row.is_active) {
    if (row) await env.DB.prepare("DELETE FROM sessions WHERE id=?").bind(sessionId).run().catch(() => {
    });
    throw httpError("نشست شما به دلیل عدم فعالیت یا انقضا تمام شده است؛ دوباره وارد شوید", 401, "AUTH_REQUIRED");
  }
  if (row.must_change_password && !allowMustChange)
    throw httpError("\u0628\u0631\u0627\u06CC \u0627\u062F\u0627\u0645\u0647\u060C \u0631\u0645\u0632 \u0645\u0648\u0642\u062A \u0631\u0627 \u0639\u0648\u0636 \u06A9\u0646\u06CC\u062F", 403, "PASSWORD_CHANGE_REQUIRED");
  if (t - row.session_last_seen_at > SESSION_TOUCH_MS) {
    await env.DB.prepare("UPDATE sessions SET last_seen_at=? WHERE id=?").bind(t, sessionId).run().catch(() => {
    });
    await touchUserLastSeen(env, row.id, t).catch(() => {});
  }
  const { session_id, expires_at, session_last_seen_at, ...user } = row;
  return { user, sessionId };
}
__name(sessionUser, "sessionUser");
async function attemptKey(request, username) {
  const ip = request.headers.get("cf-connecting-ip") || String(request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  return sha256Base64Url(normalizeUsername(username) + "\n" + ip);
}
__name(attemptKey, "attemptKey");
async function pwChangeAttemptKey(request, userId) {
  const ip = request.headers.get("cf-connecting-ip") || String(request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  return sha256Base64Url("pwchange:" + String(userId) + ":" + ip);
}
__name(pwChangeAttemptKey, "pwChangeAttemptKey");
async function checkLoginLock(env, key, lockMessage, lockCode = "LOGIN_LOCKED") {
  const row = await env.DB.prepare("SELECT * FROM login_attempts WHERE attempt_key=?").bind(key).first();
  if (row?.locked_until && row.locked_until > now())
    throw httpError(lockMessage || "تلاش‌های ورود زیاد بوده است؛ چند دقیقه بعد دوباره امتحان کنید", 429, lockCode);
  return row;
}
var SUPPORT_CATEGORIES = /* @__PURE__ */ new Set(["bug", "feature", "account", "general"]);
var SUPPORT_STATUSES = /* @__PURE__ */ new Set(["open", "in_progress", "resolved"]);
let supportTicketsTableReady = false;
async function ensureSupportTicketsTable(env) {
  if (supportTicketsTableReady) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS support_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT,
      user_name TEXT,
      user_email TEXT,
      category TEXT DEFAULT 'general',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      admin_reply TEXT DEFAULT '',
      replied_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_support_tickets_status_created ON support_tickets(status, created_at)")
  ]);
  supportTicketsTableReady = true;
}
__name(ensureSupportTicketsTable, "ensureSupportTicketsTable");
var ALLOWED_PHOTO_MIMES = /* @__PURE__ */ new Set(["image/jpeg", "image/png", "image/webp"]);
var MAX_PHOTO_BYTES = 950 * 1024;
let columnPhotosTableReady = false;
async function ensureColumnPhotosTable(env) {
  if (columnPhotosTableReady) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS column_photos (
      id TEXT PRIMARY KEY,
      column_id TEXT NOT NULL,
      storage_type TEXT NOT NULL DEFAULT 'd1',
      r2_key TEXT,
      mime_type TEXT NOT NULL,
      data_base64 TEXT,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      created_by TEXT
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_column_photos_column_id ON column_photos(column_id, created_at)")
  ]);
  columnPhotosTableReady = true;
}
__name(ensureColumnPhotosTable, "ensureColumnPhotosTable");
let projectPartsTableReady = false;
async function ensureProjectPartsTable(env) {
  if (projectPartsTableReady) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS project_parts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL,
      code TEXT NOT NULL,
      part_type TEXT NOT NULL DEFAULT '',
      unit_weight_kg REAL NOT NULL DEFAULT 0,
      total_qty INTEGER NOT NULL DEFAULT 1,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(project_id, code)
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_project_parts_project ON project_parts(project_id)")
  ]);
  projectPartsTableReady = true;
}
__name(ensureProjectPartsTable, "ensureProjectPartsTable");
function splitMovedNote(note) {
  const s = String(note || "").trim();
  const i = s.indexOf(" — ");
  if (i < 0) return { part_type: "", description: s };
  return { part_type: s.slice(0, i).trim(), description: s.slice(i + 3).trim() };
}
__name(splitMovedNote, "splitMovedNote");
function base64ToBytes(b64) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  let bin;
  try {
    bin = atob(clean);
  } catch {
    throw httpError("فرمت فایل عکس معتبر نیست", 400);
  }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, clean };
}
__name(base64ToBytes, "base64ToBytes");
let usernameColumnReady = false;
async function ensureUsernameColumn(env) {
  if (usernameColumnReady) return;
  try {
    await env.DB.prepare("ALTER TABLE users ADD COLUMN username TEXT").run();
  } catch (e) {
    if (!String(e?.message || "").toLowerCase().includes("duplicate column")) throw e;
  }
  await env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS uq_users_username ON users(lower(username)) WHERE username IS NOT NULL AND username <> ''").run();
  usernameColumnReady = true;
}
__name(ensureUsernameColumn, "ensureUsernameColumn");
let pinColumnsReady = false;
async function ensurePinColumns(env) {
  if (pinColumnsReady) return;
  for (const col of ["pin_hash TEXT", "pin_salt TEXT", "pin_iterations INTEGER", "pin_updated_at INTEGER"]) {
    try { await env.DB.prepare("ALTER TABLE users ADD COLUMN " + col).run(); }
    catch (e) { if (!String(e?.message || "").toLowerCase().includes("duplicate column")) throw e; }
  }
  pinColumnsReady = true;
}
__name(ensurePinColumns, "ensurePinColumns");
// Last visit per user, persisted on the user row (sessions expire and are
// deleted, so they cannot be the source). Only the primary owner ever
// receives this value; see getState.
let lastSeenColumnReady = false;
async function ensureLastSeenColumn(env) {
  if (lastSeenColumnReady) return;
  try { await env.DB.prepare("ALTER TABLE users ADD COLUMN last_seen_at INTEGER").run(); }
  catch (e) { if (!String(e?.message || "").toLowerCase().includes("duplicate column")) throw e; }
  // Seed from still-live sessions so existing activity shows up at once.
  await env.DB.prepare("UPDATE users SET last_seen_at=(SELECT MAX(last_seen_at) FROM sessions WHERE sessions.user_id=users.id) WHERE last_seen_at IS NULL").run().catch(() => {});
  lastSeenColumnReady = true;
}
__name(ensureLastSeenColumn, "ensureLastSeenColumn");
async function touchUserLastSeen(env, userId, t) {
  await ensureLastSeenColumn(env);
  await env.DB.prepare("UPDATE users SET last_seen_at=? WHERE id=? AND (last_seen_at IS NULL OR last_seen_at<?)")
    .bind(t, userId, t - SESSION_TOUCH_MS).run();
}
__name(touchUserLastSeen, "touchUserLastSeen");
// Stricter per-account PIN lockout: 5 wrong PINs within an hour lock PIN
// login for the rest of that hour (legacy password login is unaffected).
var PIN_LOCK_MAX_FAILURES = 5;
async function pinLockKey(userId) { return sha256Base64Url("pin-lock:\n" + String(userId)); }
__name(pinLockKey, "pinLockKey");
async function checkPinLock(env, userId) {
  const row = await env.DB.prepare("SELECT * FROM login_attempts WHERE attempt_key=?").bind(await pinLockKey(userId)).first();
  if (row?.locked_until && row.locked_until > now())
    throw httpError("به دلیل تلاش‌های ناموفق زیاد، ورود با پین موقتاً قفل شده است؛ کمی بعد دوباره امتحان کنید یا با روش قبلی وارد شوید", 429, "PIN_LOCKED");
}
__name(checkPinLock, "checkPinLock");
async function recordPinFailure(env, userId) {
  const key = await pinLockKey(userId); const t = now();
  const row = await env.DB.prepare("SELECT * FROM login_attempts WHERE attempt_key=?").bind(key).first();
  const fresh = !row || t - row.window_started_at > USER_LOCK_WINDOW_MS;
  const failures = fresh ? 1 : row.failures + 1;
  const started = fresh ? t : row.window_started_at;
  const lockedUntil = failures >= PIN_LOCK_MAX_FAILURES ? started + USER_LOCK_WINDOW_MS : null;
  await env.DB.prepare(`INSERT INTO login_attempts(attempt_key,failures,window_started_at,locked_until,updated_at) VALUES(?,?,?,?,?)
    ON CONFLICT(attempt_key) DO UPDATE SET failures=excluded.failures,window_started_at=excluded.window_started_at,
    locked_until=excluded.locked_until,updated_at=excluded.updated_at`).bind(key, failures, started, lockedUntil, t).run();
}
__name(recordPinFailure, "recordPinFailure");
async function clearPinFailures(env, userId) {
  await env.DB.prepare("DELETE FROM login_attempts WHERE attempt_key=?").bind(await pinLockKey(userId)).run();
}
__name(clearPinFailures, "clearPinFailures");
async function setUserPin(env, userId, pin) {
  const hashed = await hashPin(pin);
  const t = now();
  await env.DB.prepare("UPDATE users SET pin_hash=?,pin_salt=?,pin_iterations=?,pin_updated_at=?,updated_at=? WHERE id=?")
    .bind(hashed.pin_hash, hashed.pin_salt, hashed.pin_iterations, t, t, userId).run();
  await clearPinFailures(env, userId).catch(() => {});
}
__name(setUserPin, "setUserPin");

function validateSupportTicketInput(body) {
  const subject = String(body?.subject ?? "").trim();
  if (!subject) throw httpError("موضوع تیکت را وارد کنید", 400);
  if (subject.length > 200) throw httpError("موضوع تیکت نباید بیشتر از ۲۰۰ نویسه باشد", 400);
  const message = String(body?.message ?? "").trim();
  if (!message) throw httpError("توضیحات تیکت را وارد کنید", 400);
  if (message.length > 4000) throw httpError("توضیحات تیکت نباید بیشتر از ۴۰۰۰ نویسه باشد", 400);
  const category = String(body?.category ?? "general").trim() || "general";
  if (!SUPPORT_CATEGORIES.has(category)) throw httpError("دسته‌بندی نامعتبر است", 400);
  return { subject, message, category };
}
__name(validateSupportTicketInput, "validateSupportTicketInput");
function validateSupportTicketUpdate(body) {
  const id = Number(body?.id);
  if (!Number.isInteger(id) || id <= 0) throw httpError("شناسه تیکت نامعتبر است", 400);
  const status = String(body?.status ?? "").trim();
  if (!SUPPORT_STATUSES.has(status)) throw httpError("وضعیت تیکت نامعتبر است", 400);
  const admin_reply = String(body?.admin_reply ?? "").trim();
  if (admin_reply.length > 4000) throw httpError("پاسخ مدیر نباید بیشتر از ۴۰۰۰ نویسه باشد", 400);
  return { id, status, admin_reply };
}
__name(validateSupportTicketUpdate, "validateSupportTicketUpdate");
__name(checkLoginLock, "checkLoginLock");
async function recordLoginFailure(env, key) {
  const t = now(), windowMs = 15 * 6e4;
  const row = await env.DB.prepare("SELECT * FROM login_attempts WHERE attempt_key=?").bind(key).first();
  const fresh = !row || t - row.window_started_at > windowMs;
  const failures = fresh ? 1 : row.failures + 1;
  const lockedUntil = failures >= 5 ? t + 15 * 6e4 : null;
  await env.DB.prepare(`INSERT INTO login_attempts(attempt_key,failures,window_started_at,locked_until,updated_at) VALUES(?,?,?,?,?)
    ON CONFLICT(attempt_key) DO UPDATE SET failures=excluded.failures,window_started_at=excluded.window_started_at,
    locked_until=excluded.locked_until,updated_at=excluded.updated_at`).bind(key, failures, fresh ? t : row.window_started_at, lockedUntil, t).run();
  if (Math.random() < 0.1) await env.DB.prepare("DELETE FROM login_attempts WHERE updated_at < ?").bind(t - 864e5).run().catch(() => {});
}
__name(recordLoginFailure, "recordLoginFailure");
// v36: per-user failed-login lockout, independent of IP (uses the existing
// login_attempts table with a separate key namespace; no schema change).
// 20 failures within 1 hour lock that account's login for the rest of the hour.
var USER_LOCK_MAX_FAILURES = 20;
var USER_LOCK_WINDOW_MS = 60 * 6e4;
async function userLoginLockKey(userId) {
  return sha256Base64Url("user-lock:\n" + String(userId));
}
__name(userLoginLockKey, "userLoginLockKey");
async function checkUserLoginLock(env, userId) {
  const key = await userLoginLockKey(userId);
  const row = await env.DB.prepare("SELECT * FROM login_attempts WHERE attempt_key=?").bind(key).first();
  if (row?.locked_until && row.locked_until > now())
    throw httpError("به دلیل تلاش‌های ناموفق زیاد، ورود این حساب موقتاً قفل شده است؛ کمی بعد دوباره امتحان کنید", 429, "LOGIN_LOCKED");
}
__name(checkUserLoginLock, "checkUserLoginLock");
async function recordUserLoginFailure(env, userId) {
  const key = await userLoginLockKey(userId);
  const t = now();
  const row = await env.DB.prepare("SELECT * FROM login_attempts WHERE attempt_key=?").bind(key).first();
  const fresh = !row || t - row.window_started_at > USER_LOCK_WINDOW_MS;
  const failures = fresh ? 1 : row.failures + 1;
  const started = fresh ? t : row.window_started_at;
  const lockedUntil = failures >= USER_LOCK_MAX_FAILURES ? started + USER_LOCK_WINDOW_MS : null;
  await env.DB.prepare(`INSERT INTO login_attempts(attempt_key,failures,window_started_at,locked_until,updated_at) VALUES(?,?,?,?,?)
    ON CONFLICT(attempt_key) DO UPDATE SET failures=excluded.failures,window_started_at=excluded.window_started_at,
    locked_until=excluded.locked_until,updated_at=excluded.updated_at`).bind(key, failures, started, lockedUntil, t).run();
}
__name(recordUserLoginFailure, "recordUserLoginFailure");
async function clearUserLoginFailures(env, userId) {
  await env.DB.prepare("DELETE FROM login_attempts WHERE attempt_key=?").bind(await userLoginLockKey(userId)).run();
}
__name(clearUserLoginFailures, "clearUserLoginFailures");
async function clearLoginFailures(env, key) {
  await env.DB.prepare("DELETE FROM login_attempts WHERE attempt_key=?").bind(key).run();
}
__name(clearLoginFailures, "clearLoginFailures");
function requireSameOrigin(request, url, env) {
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const source = origin || referer;
  if (source) {
    let sourceOrigin = "";
    try {
      sourceOrigin = new URL(source).origin;
    } catch {
      throw httpError("\u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A", 403);
    }
    // v40: compare the full origin (scheme + host + port), not only the host, so e.g.
    // http://<same host> can never pass as same-origin. The request's own origin is accepted
    // (same-origin browsers and the Android WebView send exactly this), plus the canonical
    // production origin, plus local dev origins only when ALLOW_DEV_AUTH is enabled.
    const allowed = sourceOrigin === url.origin || sourceOrigin === "https://boxcolumnapp.dpdns.org";
    let devAllowed = false;
    if (!allowed && env && env.ALLOW_DEV_AUTH === "true") {
      try {
        const so = new URL(sourceOrigin);
        devAllowed = so.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(so.hostname);
      } catch {
      }
    }
    if (!allowed && !devAllowed) throw httpError("\u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A", 403);
  }
  if (request.headers.get("x-box-app") !== "1") throw httpError("\u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A", 403);
}
__name(requireSameOrigin, "requireSameOrigin");
// v39: request bodies are size-limited. Default 2 MB; photo uploads and /api/action get 15 MB
// (part.bulkUpsert imports and future photo-bearing backups must never be rejected), and a
// non-restore /api/action larger than 2 MB is rejected after parsing.
var JSON_BODY_LIMIT = 2 * 1024 * 1024;
var JSON_BODY_LARGE_LIMIT = 15 * 1024 * 1024;
var BODY_TOO_LARGE_MSG = "حجم درخواست بیش از حد مجاز است";
async function readJson(request, maxBytes = JSON_BODY_LIMIT) {
  const tooLarge = () => httpError(BODY_TOO_LARGE_MSG, 413, "PAYLOAD_TOO_LARGE");
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw tooLarge();
  let text;
  try {
    const buf = await request.arrayBuffer();
    if (buf.byteLength > maxBytes) throw tooLarge();
    text = new TextDecoder().decode(buf);
  } catch (e) {
    if (e && e.status === 413) throw e;
    throw httpError("\u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A", 400);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw httpError("\u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A", 400);
  }
}
__name(readJson, "readJson");
async function all(env, sql, ...binds) {
  return (await env.DB.prepare(sql).bind(...binds).all()).results || [];
}
__name(all, "all");
async function snapshot(env, kind = "auto") {
  if (kind === "auto") {
    const latest = await env.DB.prepare("SELECT created_at FROM backups WHERE kind='auto' ORDER BY created_at DESC LIMIT 1").first();
    if (latest && now() - Number(latest.created_at) < AUTO_BACKUP_THROTTLE_MS) {
      return null;
    }
  }
  await ensureSupportTicketsTable(env);
  await ensureProjectPartsTable(env);
  await ensureUsernameColumn(env);
  const allTables = [...TABLES, ...OPTIONAL_BACKUP_TABLES];
  const data = {};
  const rows = await Promise.all(allTables.map((t) => t === "users" ? all(env, "SELECT id,email,username,display_name,role,partner_slot,is_active,created_at,updated_at FROM users") : all(env, `SELECT * FROM ${t}`)));
  allTables.forEach((t, i) => {
    data[t] = rows[i];
  });
  const ts = now();
  // v40: manual backups ("پشتیبان دستی") also carry column_photos so a download/restore
  // keeps the column pictures. Auto and pre_restore snapshots stay photo-free: they are written on
  // every change (throttled) into D1 rows, and base64 photos (up to ~1.3 MB each) would quickly hit
  // D1's 2 MB row limit and slow every write.
  let photosIncluded = false;
  if (kind === "manual") {
    try {
      await ensureColumnPhotosTable(env);
      const photos = await all(env, "SELECT id,column_id,storage_type,r2_key,mime_type,data_base64,size_bytes,created_at,created_by FROM column_photos ORDER BY created_at ASC");
      const baseLen = JSON.stringify({ version: 1, created_at: ts, data }).length;
      const photosLen = JSON.stringify(photos).length;
      if (baseLen + photosLen <= BACKUP_PAYLOAD_MAX_CHARS) {
        data.column_photos = photos;
        photosIncluded = true;
      } else {
        console.error("manual backup: column_photos omitted, payload would exceed D1 row limit", baseLen + photosLen);
      }
    } catch (e) {
      console.error("manual backup: column_photos not included", e && e.message);
    }
  }
  const payload = JSON.stringify(kind === "manual" ? { version: 1, created_at: ts, photos_included: photosIncluded, data } : { version: 1, created_at: ts, data });
  await env.DB.prepare("INSERT INTO backups(id,kind,label,payload,created_at) VALUES(?,?,?,?,?)").bind(uid(), kind, (/* @__PURE__ */ new Date(ts)).toISOString(), payload, ts).run();
  if (kind === "auto") {
    await env.DB.prepare(`DELETE FROM backups WHERE kind='auto' AND id NOT IN (SELECT id FROM backups WHERE kind='auto' ORDER BY created_at DESC LIMIT 20)`).run();
  }
  if (kind === "manual") {
    // Cap manual snapshots at 30, and only after a new manual snapshot was written successfully.
    await env.DB.prepare(`DELETE FROM backups WHERE kind='manual' AND id NOT IN (SELECT id FROM backups WHERE kind='manual' ORDER BY created_at DESC LIMIT 30)`).run();
  }
  return payload;
}
__name(snapshot, "snapshot");

// --- External backup: scheduled full dump from D1 to Workers KV (free) ---
// Runs inside this Worker via Cron Trigger (wrangler.toml [triggers]) with the
// BACKUP_KV binding. Workers KV is included in the Workers Free plan (1 GB
// storage, 1000 writes/day, 25 MiB max value) and needs NO payment method,
// unlike R2 activation. The binding is declared without a namespace id, so
// Cloudflare automatic provisioning creates the namespace on deploy. If the
// binding is missing the app keeps working and the status recorded below
// (visible only to the primary owner) says "not enabled".
var EXTERNAL_BACKUP_DAILY_KEEP_DAYS = 30;
var EXTERNAL_BACKUP_MONTHLY_KEEP_MONTHS = 12;
let externalBackupTableReady = false;
async function ensureExternalBackupTable(env) {
  if (externalBackupTableReady) return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS external_backup_status (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    last_run_at INTEGER,
    last_success_at INTEGER,
    last_status TEXT,
    last_error TEXT,
    last_key TEXT,
    last_size INTEGER,
    last_trigger TEXT
  )`).run();
  externalBackupTableReady = true;
}
__name(ensureExternalBackupTable, "ensureExternalBackupTable");
function externalBackupEnabled(env) {
  return !!(env && env.BACKUP_KV && typeof env.BACKUP_KV.put === "function" && typeof env.BACKUP_KV.get === "function");
}
__name(externalBackupEnabled, "externalBackupEnabled");
function tehranDateParts(ts) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(ts));
  const get = (t) => parts.find((p) => p.type === t).value;
  return { date: get("year") + "-" + get("month") + "-" + get("day"), month: get("year") + "-" + get("month"), day: Number(get("day")) };
}
__name(tehranDateParts, "tehranDateParts");
function bytesToBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(bin);
}
__name(bytesToBase64, "bytesToBase64");
async function recordExternalBackupStatus(env, fields) {
  try {
    await ensureExternalBackupTable(env);
    const prev = await env.DB.prepare("SELECT * FROM external_backup_status WHERE id=1").first().catch(() => null);
    const row = { ...(prev || {}), ...fields };
    await env.DB.prepare(`INSERT INTO external_backup_status(id,last_run_at,last_success_at,last_status,last_error,last_key,last_size,last_trigger)
      VALUES(1,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET last_run_at=excluded.last_run_at,last_success_at=excluded.last_success_at,
      last_status=excluded.last_status,last_error=excluded.last_error,last_key=excluded.last_key,last_size=excluded.last_size,last_trigger=excluded.last_trigger`)
      .bind(row.last_run_at ?? null, row.last_success_at ?? null, row.last_status ?? null,
        row.last_error ? String(row.last_error).slice(0, 500) : null, row.last_key ?? null,
        row.last_size ?? null, row.last_trigger ?? null).run();
  } catch (e) {
    console.error("external backup status record failed", e && e.message);
  }
}
__name(recordExternalBackupStatus, "recordExternalBackupStatus");
async function getExternalBackupStatus(env) {
  const enabled = externalBackupEnabled(env);
  let row = null;
  try {
    await ensureExternalBackupTable(env);
    row = await env.DB.prepare("SELECT * FROM external_backup_status WHERE id=1").first();
  } catch (e) {
    console.error("external backup status read failed", e && e.message);
  }
  return {
    enabled,
    storage: "Workers KV (رایگان، بدون کارت بانکی)",
    schedule: "هر شب ساعت ۰۰:۱۵ تهران",
    status: !enabled ? "not_enabled" : (row?.last_status || "never_run"),
    last_run_at: row?.last_run_at ?? null,
    last_success_at: row?.last_success_at ?? null,
    last_error: row?.last_error ?? null,
    last_key: row?.last_key ?? null,
    last_size: row?.last_size ?? null,
    last_trigger: row?.last_trigger ?? null
  };
}
__name(getExternalBackupStatus, "getExternalBackupStatus");
async function buildExternalBackupPayload(env, ts) {
  await Promise.all([ensureSupportTicketsTable(env), ensureProjectPartsTable(env), ensureUsernameColumn(env), ensurePinColumns(env), ensureLastSeenColumn(env), ensureColumnPhotosTable(env)]);
  // Full business dump. Sessions, login attempts, idempotency keys and the
  // in-D1 backups table itself are deliberately excluded (secrets/bloat);
  // user rows are complete so accounts can be rebuilt after a disaster.
  const tables = [...TABLES, ...OPTIONAL_BACKUP_TABLES, "events"];
  const data = {};
  const rows = await Promise.all(tables.map((t) => all(env, `SELECT * FROM ${t}`)));
  tables.forEach((t, i) => { data[t] = rows[i]; });
  const photos = await all(env, "SELECT id,column_id,storage_type,r2_key,mime_type,data_base64,size_bytes,created_at,created_by FROM column_photos ORDER BY created_at ASC");
  for (const ph of photos) {
    if (!ph.data_base64 && ph.r2_key && env.PHOTOS_R2) {
      const obj = await env.PHOTOS_R2.get(ph.r2_key);
      if (obj) ph.data_base64 = bytesToBase64(new Uint8Array(await obj.arrayBuffer()));
    }
  }
  data.column_photos = photos;
  const counts = Object.fromEntries(Object.entries(data).map(([t, r]) => [t, r.length]));
  return JSON.stringify({ version: 2, kind: "external-kv", created_at: ts, photos_included: true, counts, data });
}
__name(buildExternalBackupPayload, "buildExternalBackupPayload");
var EXTERNAL_BACKUP_CHUNK_BYTES = 8 * 1024 * 1024;
async function gzipBytes(bytes) {
  if (typeof CompressionStream !== "function") return { bytes, encoding: "identity" };
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
  return { bytes: new Uint8Array(await new Response(stream).arrayBuffer()), encoding: "gzip" };
}
__name(gzipBytes, "gzipBytes");
async function gunzipBytes(bytes, encoding) {
  if (encoding !== "gzip") return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
__name(gunzipBytes, "gunzipBytes");
// KV values are capped at 25 MiB, so the (gzipped) payload is stored in
// chunks under <baseKey>/part-XXXX with a manifest at <baseKey>/manifest.json
// carrying the SHA-256 of the original JSON for verified restore.
async function writeExternalBackup(env, baseKey, payload, meta, chunkBytes) {
  const raw = new TextEncoder().encode(payload);
  const { bytes, encoding } = await gzipBytes(raw);
  const size = chunkBytes || EXTERNAL_BACKUP_CHUNK_BYTES;
  const chunks = Math.max(1, Math.ceil(bytes.byteLength / size));
  for (let i = 0; i < chunks; i++) {
    await env.BACKUP_KV.put(baseKey + "/part-" + String(i).padStart(4, "0"), bytes.slice(i * size, (i + 1) * size));
  }
  const manifest = { version: 2, kind: "external-kv", base_key: baseKey, encoding, chunks, chunk_bytes: size, stored_bytes: bytes.byteLength, size: raw.byteLength, sha256: meta.sha256, trigger: meta.trigger, created_at: meta.created_at };
  await env.BACKUP_KV.put(baseKey + "/manifest.json", JSON.stringify(manifest));
  return manifest;
}
__name(writeExternalBackup, "writeExternalBackup");
async function readExternalBackup(env, baseKey) {
  const manifestText = await env.BACKUP_KV.get(baseKey + "/manifest.json");
  if (!manifestText) throw new Error("مانیفست پشتیبان پیدا نشد: " + baseKey);
  const manifest = JSON.parse(manifestText);
  const parts = [];
  let total = 0;
  for (let i = 0; i < manifest.chunks; i++) {
    const part = await env.BACKUP_KV.get(baseKey + "/part-" + String(i).padStart(4, "0"), { type: "arrayBuffer" });
    if (!part) throw new Error("بخش پشتیبان گم شده است: " + i);
    const bytes = new Uint8Array(part);
    parts.push(bytes); total += bytes.byteLength;
  }
  const stored = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) { stored.set(part, offset); offset += part.byteLength; }
  const raw = await gunzipBytes(stored, manifest.encoding);
  const digest = await crypto.subtle.digest("SHA-256", raw);
  const sha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (sha256 !== manifest.sha256) throw new Error("هش پشتیبان با مانیفست نمی‌خواند");
  return { manifest, payload: new TextDecoder().decode(raw) };
}
__name(readExternalBackup, "readExternalBackup");
async function pruneExternalBackups(env, ts) {
  const kv = env.BACKUP_KV;
  const today = tehranDateParts(ts);
  const dailyCutoff = new Date(Date.parse(today.date + "T00:00:00Z") - (EXTERNAL_BACKUP_DAILY_KEEP_DAYS - 1) * 864e5).toISOString().slice(0, 10);
  const [year, month] = today.month.split("-").map(Number);
  const monthlyIndex = year * 12 + (month - 1) - (EXTERNAL_BACKUP_MONTHLY_KEEP_MONTHS - 1);
  const monthlyCutoff = Math.floor(monthlyIndex / 12) + "-" + String(monthlyIndex % 12 + 1).padStart(2, "0");
  for (const [prefix, cutoff, pattern] of [["daily/backup-", dailyCutoff, /backup-(\d{4}-\d{2}-\d{2})\//], ["monthly/backup-", monthlyCutoff, /backup-(\d{4}-\d{2})\//]]) {
    let cursor;
    do {
      const listed = await kv.list({ prefix, cursor });
      for (const entry of listed.keys || []) {
        const m = pattern.exec(entry.name);
        if (m && m[1] < cutoff) await kv.delete(entry.name);
      }
      cursor = listed.list_complete ? undefined : listed.cursor;
    } while (cursor);
  }
}
__name(pruneExternalBackups, "pruneExternalBackups");
// Never throws: cron and manual runs record success/failure for the primary
// owner instead of breaking the app when KV is not set up yet.
async function runExternalBackup(env, trigger = "cron", opts = {}) {
  const ts = now();
  if (!externalBackupEnabled(env)) {
    const error = "پشتیبان بیرونی فعال نشده است: بایندینگ BACKUP_KV در دسترس نیست";
    await ensureExternalBackupTable(env).catch(() => {});
    const prevRow = await env.DB.prepare("SELECT last_status FROM external_backup_status WHERE id=1").first().catch(() => null);
    await recordExternalBackupStatus(env, { last_run_at: ts, last_status: "not_enabled", last_error: error, last_trigger: trigger });
    if (trigger === "cron" && (!prevRow || prevRow.last_status !== "not_enabled") && typeof notifyBackupFailure === "function") {
      await notifyBackupFailure(env, error).catch(() => {});
    }
    return { ok: false, enabled: false, error };
  }
  try {
    const payload = await buildExternalBackupPayload(env, ts);
    const size = new TextEncoder().encode(payload).byteLength;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
    const sha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const { date, month, day } = tehranDateParts(ts);
    const meta = { sha256, trigger, created_at: ts };
    const key = "daily/backup-" + date;
    await writeExternalBackup(env, key, payload, meta, opts.chunkBytes);
    let monthlyKey = null;
    if (day === 1) {
      monthlyKey = "monthly/backup-" + month;
      await writeExternalBackup(env, monthlyKey, payload, meta, opts.chunkBytes);
    }
    await pruneExternalBackups(env, ts);
    await recordExternalBackupStatus(env, { last_run_at: ts, last_success_at: ts, last_status: "ok", last_error: null, last_key: key, last_size: size, last_trigger: trigger });
    return { ok: true, enabled: true, key, monthly_key: monthlyKey, size, sha256 };
  } catch (e) {
    const error = "پشتیبان بیرونی شکست خورد: " + String(e && e.message || e).slice(0, 400);
    console.error("external backup failed", e && e.stack || e);
    await ensureExternalBackupTable(env).catch(() => {});
    const prevRow = await env.DB.prepare("SELECT last_status FROM external_backup_status WHERE id=1").first().catch(() => null);
    await recordExternalBackupStatus(env, { last_run_at: ts, last_status: "error", last_error: error, last_trigger: trigger });
    if (trigger === "cron" && (!prevRow || prevRow.last_status !== "error") && typeof notifyBackupFailure === "function") {
      await notifyBackupFailure(env, error).catch(() => {});
    }
    return { ok: false, enabled: true, error };
  }
}
__name(runExternalBackup, "runExternalBackup");

// --- Web Push notifications (PWA, delivered even when the app is closed) ---
// Standard Web Push (RFC 8291 aes128gcm payload encryption + RFC 8292 VAPID)
// implemented with WebCrypto only; no dependency and NO manual key step:
// the VAPID key pair is generated once inside this Worker and the private key
// is stored only in D1 (push_vapid_keys) -- never in the repo or chat, and
// deliberately excluded from every backup payload (the TABLES lists are
// fixed). Optional override: set VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY as
// Cloudflare secrets to use your own pair instead; rotating keys invalidates
// old subscriptions, which the app re-creates on next open (key comparison).
// Events are deliberately few: new column, attendance, and external-backup
// failure (primary owner only). The actor never gets their own notification.
var PUSH_TTL_SECONDS = 86400;
var PUSH_ENDPOINT_HOST_SUFFIXES = ["fcm.googleapis.com", ".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com"];
let pushTablesReady = false;
async function ensurePushTables(env) {
  if (pushTablesReady) return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS push_vapid_keys (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    public_key TEXT NOT NULL,
    private_jwk TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    last_success_at INTEGER,
    failure_count INTEGER NOT NULL DEFAULT 0
  )`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS push_preferences (
    user_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    updated_at INTEGER NOT NULL
  )`).run();
  pushTablesReady = true;
}
__name(ensurePushTables, "ensurePushTables");
function pushB64UrlToBytes(s) {
  const str = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = str + "=".repeat((4 - (str.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
__name(pushB64UrlToBytes, "pushB64UrlToBytes");
function pushBytesToB64Url(bytes) {
  let bin = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i += 32768) bin += String.fromCharCode(...arr.subarray(i, i + 32768));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
__name(pushBytesToB64Url, "pushBytesToB64Url");
async function getVapidKeys(env) {
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
    const publicKey = String(env.VAPID_PUBLIC_KEY).trim();
    const rawPrivate = String(env.VAPID_PRIVATE_KEY).trim();
    let privateJwk;
    if (rawPrivate.startsWith("{")) {
      privateJwk = JSON.parse(rawPrivate);
    } else {
      // Raw private scalar (base64url "d"); x/y come from the public point.
      const point = pushB64UrlToBytes(publicKey);
      if (point.length !== 65 || point[0] !== 4) throw new Error("VAPID_PUBLIC_KEY معتبر نیست");
      privateJwk = {
        kty: "EC", crv: "P-256",
        x: pushBytesToB64Url(point.slice(1, 33)),
        y: pushBytesToB64Url(point.slice(33, 65)),
        d: rawPrivate
      };
    }
    return { publicKey, privateJwk, source: "env" };
  }
  await ensurePushTables(env);
  let row = await env.DB.prepare("SELECT public_key, private_jwk FROM push_vapid_keys WHERE id=1").first();
  if (!row) {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const publicKey = pushBytesToB64Url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
    const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    // INSERT OR IGNORE + re-read: if two isolates race on first use, both end
    // up with the single stored pair, so subscriptions always match the key
    // the server signs with.
    await env.DB.prepare("INSERT OR IGNORE INTO push_vapid_keys(id,public_key,private_jwk,created_at) VALUES(1,?,?,?)")
      .bind(publicKey, JSON.stringify(privateJwk), now()).run();
    row = await env.DB.prepare("SELECT public_key, private_jwk FROM push_vapid_keys WHERE id=1").first();
  }
  if (!row) throw new Error("کلید اعلان ساخته نشد");
  return { publicKey: row.public_key, privateJwk: JSON.parse(row.private_jwk), source: "d1" };
}
__name(getVapidKeys, "getVapidKeys");
async function vapidAuthorization(env, keys, endpoint) {
  const aud = new URL(endpoint).origin;
  const header = pushBytesToB64Url(new TextEncoder().encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = pushBytesToB64Url(new TextEncoder().encode(JSON.stringify({
    aud,
    exp: Math.floor(now() / 1000) + 12 * 3600,
    sub: env.VAPID_SUBJECT || ("mailto:" + adminEmail(env))
  })));
  const signingInput = header + "." + claims;
  const privateKey = await crypto.subtle.importKey("jwk", keys.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, new TextEncoder().encode(signingInput));
  return "vapid t=" + signingInput + "." + pushBytesToB64Url(new Uint8Array(signature)) + ", k=" + keys.publicKey;
}
__name(vapidAuthorization, "vapidAuthorization");
async function pushHkdf(ikm, salt, info, bits) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info }, key, bits));
}
__name(pushHkdf, "pushHkdf");
// RFC 8291 aes128gcm encryption for one subscription.
async function encryptPushPayload(subscription, payloadText) {
  const uaPublic = pushB64UrlToBytes(subscription.p256dh);
  const authSecret = pushB64UrlToBytes(subscription.auth);
  const ephemeral = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", ephemeral.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "ECDH", public: uaKey }, ephemeral.privateKey, 256));
  const keyInfo = new Uint8Array([
    ...new TextEncoder().encode("WebPush: info\0"), ...uaPublic, ...asPublic
  ]);
  const ikm = await pushHkdf(ecdhSecret, authSecret, keyInfo, 256);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await pushHkdf(ikm, salt, new TextEncoder().encode("Content-Encoding: aes128gcm\0"), 128);
  const nonce = await pushHkdf(ikm, salt, new TextEncoder().encode("Content-Encoding: nonce\0"), 96);
  const plaintext = new Uint8Array([...new TextEncoder().encode(payloadText), 2]);
  const aesKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, plaintext));
  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, 4096);
  return new Uint8Array([...salt, ...recordSize, asPublic.length, ...asPublic, ...ciphertext]);
}
__name(encryptPushPayload, "encryptPushPayload");
function validatePushSubscription(body) {
  const sub = body && body.subscription;
  const endpoint = String(sub && sub.endpoint || "").trim();
  const p256dh = String(sub && sub.keys && sub.keys.p256dh || "").trim();
  const auth = String(sub && sub.keys && sub.keys.auth || "").trim();
  let url;
  try { url = new URL(endpoint); } catch { throw httpError("اشتراک اعلان معتبر نیست", 400); }
  const hostOk = PUSH_ENDPOINT_HOST_SUFFIXES.some((s) => url.hostname === s || url.hostname.endsWith(s));
  if (url.protocol !== "https:" || endpoint.length > 2048 || !hostOk) throw httpError("اشتراک اعلان معتبر نیست", 400);
  let p256dhBytes, authBytes;
  try { p256dhBytes = pushB64UrlToBytes(p256dh); authBytes = pushB64UrlToBytes(auth); }
  catch { throw httpError("کلید اشتراک اعلان معتبر نیست", 400); }
  if (p256dhBytes.length !== 65 || p256dhBytes[0] !== 4 || authBytes.length < 16 || authBytes.length > 64) {
    throw httpError("کلید اشتراک اعلان معتبر نیست", 400);
  }
  return { endpoint, p256dh, auth };
}
__name(validatePushSubscription, "validatePushSubscription");
async function savePushSubscription(env, user, body, userAgent) {
  const sub = validatePushSubscription(body);
  await ensurePushTables(env);
  const t = now();
  await env.DB.prepare(`INSERT INTO push_subscriptions(id,user_id,endpoint,p256dh,auth,user_agent,created_at,updated_at,failure_count)
    VALUES(?,?,?,?,?,?,?,?,0)
    ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,
      user_agent=excluded.user_agent,updated_at=excluded.updated_at,failure_count=0`)
    .bind(uid(), user.id, sub.endpoint, sub.p256dh, sub.auth, String(userAgent || "").slice(0, 300), t, t).run();
  await env.DB.prepare(`INSERT INTO push_preferences(user_id,enabled,updated_at) VALUES(?,1,?)
    ON CONFLICT(user_id) DO UPDATE SET enabled=1,updated_at=excluded.updated_at`).bind(user.id, t).run();
  return { subscribed: true };
}
__name(savePushSubscription, "savePushSubscription");
async function removePushSubscription(env, user, body) {
  await ensurePushTables(env);
  const t = now();
  if (body && body.all) {
    const res = await env.DB.prepare("DELETE FROM push_subscriptions WHERE user_id=?").bind(user.id).run();
    await env.DB.prepare(`INSERT INTO push_preferences(user_id,enabled,updated_at) VALUES(?,0,?)
      ON CONFLICT(user_id) DO UPDATE SET enabled=0,updated_at=excluded.updated_at`).bind(user.id, t).run();
    return { removed: Number(res && res.meta && res.meta.changes || 0), prefEnabled: false };
  }
  const endpoint = String(body && body.endpoint || "").trim();
  if (!endpoint) throw httpError("اشتراک اعلان مشخص نیست", 400);
  // Only the owner's own subscription can be removed.
  const res = await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint=? AND user_id=?").bind(endpoint, user.id).run();
  return { removed: Number(res && res.meta && res.meta.changes || 0) };
}
__name(removePushSubscription, "removePushSubscription");
// Status for the settings card. Never throws: if push is unavailable the app
// keeps working and the card explains it is not enabled.
async function getPushStatus(env, user) {
  try {
    const keys = await getVapidKeys(env);
    await ensurePushTables(env);
    const devices = await env.DB.prepare("SELECT COUNT(*) n FROM push_subscriptions WHERE user_id=?").bind(user.id).first();
    const pref = await env.DB.prepare("SELECT enabled FROM push_preferences WHERE user_id=?").bind(user.id).first();
    return {
      enabled: true,
      publicKey: keys.publicKey,
      devices: Number(devices && devices.n || 0),
      prefEnabled: !pref || Number(pref.enabled) !== 0
    };
  } catch (e) {
    console.error("push status failed", e && e.message);
    return { enabled: false, publicKey: null, devices: 0, prefEnabled: true };
  }
}
__name(getPushStatus, "getPushStatus");
// Send to subscriptions selected by filter: {excludeUserId} (everyone else),
// {onlyUserId} (test), {onlyPrimaryOwner:true} (backup failure). Disabled
// preferences and inactive users are skipped in SQL; expired subscriptions
// (404/410, or 403 after a key rotation) are deleted. Never throws.
async function sendPushNotification(env, payload, filter = {}) {
  const result = { sent: 0, removed: 0, failed: 0, skipped: 0 };
  try {
    const keys = await getVapidKeys(env);
    await ensurePushTables(env);
    const rows = (await env.DB.prepare(`SELECT s.id,s.user_id,s.endpoint,s.p256dh,s.auth,s.failure_count,
        u.email,u.display_name,u.role,u.is_active
      FROM push_subscriptions s
      JOIN users u ON u.id = s.user_id
      LEFT JOIN push_preferences p ON p.user_id = s.user_id
      WHERE u.is_active = 1 AND COALESCE(p.enabled, 1) = 1`).all()).results || [];
    const targets = rows.filter((row) => {
      if (filter.onlyUserId && row.user_id !== filter.onlyUserId) return false;
      if (filter.excludeUserId && row.user_id === filter.excludeUserId) return false;
      if (filter.onlyPrimaryOwner && !isPrimaryOwner(row, env)) return false;
      return true;
    });
    result.skipped = rows.length - targets.length;
    const bodyText = JSON.stringify({
      title: String(payload.title || "رصین سازه").slice(0, 120),
      body: String(payload.body || "").slice(0, 300),
      url: String(payload.url || "/").slice(0, 200),
      tag: String(payload.tag || "rasin").slice(0, 64)
    });
    const authByOrigin = new Map();
    for (const sub of targets) {
      try {
        const origin = new URL(sub.endpoint).origin;
        if (!authByOrigin.has(origin)) authByOrigin.set(origin, await vapidAuthorization(env, keys, sub.endpoint));
        const encrypted = await encryptPushPayload(sub, bodyText);
        const res = await fetch(sub.endpoint, {
          method: "POST",
          headers: {
            "authorization": authByOrigin.get(origin),
            "content-encoding": "aes128gcm",
            "content-type": "application/octet-stream",
            "ttl": String(payload.ttl || PUSH_TTL_SECONDS),
            "urgency": payload.urgency === "high" ? "high" : "normal"
          },
          body: encrypted
        });
        if (res.status >= 200 && res.status < 300) {
          result.sent++;
          await env.DB.prepare("UPDATE push_subscriptions SET last_success_at=?,failure_count=0 WHERE id=?").bind(now(), sub.id).run().catch(() => {});
        } else if (res.status === 403 || res.status === 404 || res.status === 410) {
          result.removed++;
          await env.DB.prepare("DELETE FROM push_subscriptions WHERE id=?").bind(sub.id).run().catch(() => {});
        } else {
          result.failed++;
          if (Number(sub.failure_count || 0) + 1 >= 10) {
            result.removed++;
            await env.DB.prepare("DELETE FROM push_subscriptions WHERE id=?").bind(sub.id).run().catch(() => {});
          } else {
            await env.DB.prepare("UPDATE push_subscriptions SET failure_count=failure_count+1 WHERE id=?").bind(sub.id).run().catch(() => {});
          }
        }
      } catch (e) {
        result.failed++;
        console.error("push send failed", e && e.message);
      }
    }
  } catch (e) {
    console.error("push notify failed", e && e.message);
    result.error = String(e && e.message || e).slice(0, 200);
  }
  return result;
}
__name(sendPushNotification, "sendPushNotification");
function pushActorName(actor) {
  return (actor && (actor.display_name || actor.username || actor.email)) || "یکی از همکارها";
}
__name(pushActorName, "pushActorName");
async function notifyColumnCreated(env, actor, info = {}) {
  let projectName = "";
  if (info.projectId) {
    const project = await env.DB.prepare("SELECT name FROM projects WHERE id=?").bind(info.projectId).first().catch(() => null);
    projectName = project && project.name || "";
  }
  const weight = Number(info.weightKg);
  const parts = [pushActorName(actor) + " ستون «" + String(info.code || "").slice(0, 60) + "» را ثبت کرد"];
  if (projectName) parts.push("پروژه «" + projectName + "»");
  if (Number.isFinite(weight) && weight > 0) parts.push(weight + " کیلو");
  return sendPushNotification(env, {
    title: "ستون تازه ثبت شد",
    body: parts.join(" • "),
    url: "/#columns",
    tag: "column-created"
  }, { excludeUserId: actor && actor.id });
}
__name(notifyColumnCreated, "notifyColumnCreated");
async function notifyAttendance(env, actor, info = {}) {
  const labels = { present: "حاضر", absent: "غایب", half: "نیم‌روز" };
  const slotNumber = Number(info.partnerSlot);
  let partnerName = "شریک " + (slotNumber || "");
  const partner = await env.DB.prepare("SELECT display_name FROM users WHERE partner_slot=?").bind(slotNumber).first().catch(() => null);
  if (partner && partner.display_name) partnerName = partner.display_name;
  return sendPushNotification(env, {
    title: "حضور و غیاب ثبت شد",
    body: pushActorName(actor) + ": " + partnerName + " — " + (labels[info.status] || info.status || "") +
      (info.attDate ? " (" + info.attDate + ")" : ""),
    url: "/#attendance",
    tag: "attendance-" + String(info.attDate || "")
  }, { excludeUserId: actor && actor.id });
}
__name(notifyAttendance, "notifyAttendance");
// External-backup failure goes only to the primary owner (cron runs only;
// a manual run already shows the error to the owner in the app).
async function notifyBackupFailure(env, error) {
  return sendPushNotification(env, {
    title: "خطای پشتیبان بیرونی",
    body: String(error || "پشتیبان بیرونی شکست خورد").slice(0, 240),
    url: "/#settings",
    tag: "backup-failure",
    urgency: "high",
    ttl: 259200
  }, { onlyPrimaryOwner: true });
}
__name(notifyBackupFailure, "notifyBackupFailure");
// --- End Web Push ---
async function event(env, user, action, detail = "") {
  await env.DB.prepare("INSERT INTO events(id,actor_email,action,detail,created_at) VALUES(?,?,?,?,?)").bind(uid(), user.email, action, String(detail).slice(0, 500), now()).run();
}
__name(event, "event");
function int(v, name) {
  const n = Number(v);
  if (!Number.isInteger(n)) throw Object.assign(new Error(name + " \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A"), { status: 400 });
  return n;
}
__name(int, "int");
function date(v) {
  if (!isValidJalaliDate(v)) throw Object.assign(new Error("\u062A\u0627\u0631\u06CC\u062E \u0634\u0645\u0633\u06CC \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A"), { status: 400 });
  return v;
}
__name(date, "date");
function positive(v, name) {
  const n = int(v, name);
  if (n <= 0) throw Object.assign(new Error(name + " \u0628\u0627\u06CC\u062F \u0628\u06CC\u0634\u062A\u0631 \u0627\u0632 \u0635\u0641\u0631 \u0628\u0627\u0634\u062F"), { status: 400 });
  return n;
}
__name(positive, "positive");
function slot(v) {
  const n = int(v, "\u0634\u0631\u06CC\u06A9");
  if (![1, 2, 3].includes(n)) throw Object.assign(new Error("\u0634\u0631\u06CC\u06A9 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A"), { status: 400 });
  return n;
}
__name(slot, "slot");
function text(v, name) {
  const s = String(v ?? "").trim();
  if (!s) throw Object.assign(new Error(name + " \u0644\u0627\u0632\u0645 \u0627\u0633\u062A"), { status: 400 });
  return s;
}
__name(text, "text");
async function getState(env, user) {
  await Promise.all([ensureUsernameColumn(env), ensurePinColumns(env), ensureLastSeenColumn(env), ensureColumnPhotosTable(env), ensureProjectPartsTable(env)]);
  const t = now();
  const [projectParts, users, projects, phases, priorities, columns, payments, payouts, expenses, attendance, notes, invoices, invoiceColumns, backups, events, sessionCounts, columnPhotosRows] = await Promise.all([
    all(env, "SELECT id, project_id, code, part_type, unit_weight_kg, total_qty, description, created_at FROM project_parts ORDER BY project_id, id"),
    all(env, "SELECT id,email,username,display_name,role,partner_slot,is_active,must_change_password,last_seen_at,(password_hash IS NOT NULL) AS has_password,(pin_hash IS NOT NULL) AS has_pin FROM users ORDER BY partner_slot IS NULL,partner_slot,email"),
    all(env, "SELECT * FROM projects WHERE archived=0 ORDER BY created_at"),
    all(env, "SELECT * FROM phases ORDER BY sort_order,created_at"),
    all(env, "SELECT * FROM priorities ORDER BY sort_order,created_at"),
    all(env, "SELECT * FROM box_columns WHERE deleted_at IS NULL ORDER BY work_date DESC,created_at DESC"),
    all(env, "SELECT * FROM company_payments WHERE deleted_at IS NULL ORDER BY pay_date DESC,created_at DESC"),
    all(env, "SELECT * FROM partner_payouts WHERE deleted_at IS NULL ORDER BY pay_date DESC,created_at DESC"),
    all(env, "SELECT * FROM expenses WHERE deleted_at IS NULL ORDER BY exp_date DESC,created_at DESC"),
    all(env, "SELECT * FROM attendance WHERE deleted_at IS NULL ORDER BY att_date DESC"),
    all(env, "SELECT * FROM daily_notes WHERE deleted_at IS NULL ORDER BY note_date DESC,created_at DESC"),
    all(env, "SELECT * FROM invoices WHERE deleted_at IS NULL ORDER BY created_at DESC"),
    all(env, "SELECT * FROM invoice_columns WHERE released_at IS NULL"),
    user.role === "admin" ? all(env, "SELECT id,kind,label,created_at,length(payload) AS size FROM backups ORDER BY created_at DESC LIMIT 30") : Promise.resolve([]),
    user.role === "admin" ? all(env, "SELECT * FROM events ORDER BY created_at DESC LIMIT 100") : Promise.resolve([]),
    user.role === "admin" ? all(env, "SELECT user_id, COUNT(*) AS cnt FROM sessions WHERE expires_at>? AND last_seen_at>=? GROUP BY user_id", t, t - SESSION_IDLE_MS) : Promise.resolve([]),
    all(env, "SELECT id, column_id, mime_type, size_bytes, created_at FROM column_photos ORDER BY created_at ASC")
  ]);
  const photosByCol = new Map();
  for (const ph of columnPhotosRows) {
    let arr = photosByCol.get(ph.column_id);
    if (!arr) { arr = []; photosByCol.set(ph.column_id, arr); }
    arr.push({ id: ph.id, url: "/api/column-photos/" + ph.id, mimeType: ph.mime_type, sizeBytes: Number(ph.size_bytes || 0), createdAt: ph.created_at });
  }
  const columnsWithPhotos = columns.map((c) => ({ ...c, photos: photosByCol.get(c.id) || [] }));
  const activeSessions = user.role === "admin" ? Object.fromEntries(sessionCounts.map((r) => [r.user_id, Number(r.cnt || 0)])) : void 0;
  const total = columns.reduce((s, c) => s + c.amount, 0);
  // External (R2) backup status goes ONLY to the primary owner, like last_seen_at.
  const externalBackup = isPrimaryOwner(user, env) ? await getExternalBackupStatus(env) : void 0;
  const push = await getPushStatus(env, user);
  return {
    me: publicUser(user),
    // last_seen_at goes ONLY to the primary owner (not every admin, not
    // regular users); it is stripped from everyone else's payload.
    users: user.role === "admin" ? users.map((u) => { const { last_seen_at, ...rest } = u; return { ...rest, ...(isPrimaryOwner(user, env) ? { last_seen_at: last_seen_at ?? null } : {}), active_sessions: activeSessions[u.id] || 0, is_primary: isPrimaryOwner(u, env) ? 1 : 0 }; }) : users.map((u) => { const { last_seen_at, ...rest } = u; return { ...rest, email: "", phone: null }; }),
    ...(user.role === "admin" ? { activeSessions } : {}),
    projects,
    archivedProjects: user.role === "admin" ? await all(env, "SELECT * FROM projects WHERE archived<>0 ORDER BY created_at DESC") : [],
    project_parts: projectParts,
    phases,
    priorities,
    columns: columnsWithPhotos,
    payments,
    payouts,
    expenses,
    attendance,
    notes,
    invoices,
    invoiceColumns,
    backups,
    ...(externalBackup ? { externalBackup } : {}),
    push,
    events,
    summary: { totalAmount: total, totalGrams: columns.reduce((s, c) => s + c.weight_grams, 0), shares: splitShares(total) }
  };
}
__name(getState, "getState");
var EDITOR_ACTIONS = /* @__PURE__ */ new Set(["part.bulkUpsert", "part.delete", "part.bulkDelete", "column.create", "column.update", "column.status", "expense.create", "expense.update", "attendance.upsert", "note.create", "note.update"]);
// v39: generous input caps on writes. Existing data is far below these limits, and bulk part
// imports keep their existing silent truncation (slice) so offline/import replays are unaffected.
var MAX_SHORT_TEXT = 200;
var MAX_LONG_TEXT = 2000;
var MAX_ID_TEXT = 100;
var SHORT_TEXT_FIELDS = { code: "کد", name: "نام", invoice_no: "شماره صورت‌وضعیت", display_name: "نام", username: "نام کاربری", email: "نام کاربری یا ایمیل", label: "برچسب", part_type: "نوع قطعه" };
var LONG_TEXT_FIELDS = { note: "توضیح", description: "شرح", body: "متن یادداشت" };
var ID_FIELDS = ["id", "project_id", "phase_id", "priority_id", "invoice_id"];
var EXPENSE_PAYERS = /* @__PURE__ */ new Set(["shared", "company", "partner1", "partner2", "partner3"]);
function checkLen(value, max, label) {
  if (value === void 0 || value === null) return;
  if (typeof value === "object") throw httpError("مقدار «" + label + "» نامعتبر است", 400);
  if (String(value).length > max) throw httpError(label + " نباید بیشتر از " + max + " نویسه باشد", 400);
}
__name(checkLen, "checkLen");
async function validateActionPayload(env, type, payload) {
  if (typeof type !== "string" || type === "backup.restore") return;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return;
  const p = payload;
  for (const [k, label] of Object.entries(SHORT_TEXT_FIELDS)) checkLen(p[k], MAX_SHORT_TEXT, label);
  for (const [k, label] of Object.entries(LONG_TEXT_FIELDS)) checkLen(p[k], MAX_LONG_TEXT, label);
  for (const k of ID_FIELDS) checkLen(p[k], MAX_ID_TEXT, "شناسه");
  if (Array.isArray(p.ids) && p.ids.length > 5000) throw httpError("تعداد موارد بیش از حد مجاز است", 400);
  if (type === "expense.create" || type === "expense.update") {
    if (p.payer !== void 0 && p.payer !== null && p.payer !== "" && !EXPENSE_PAYERS.has(String(p.payer))) {
      throw httpError("پرداخت‌کننده هزینه معتبر نیست", 400);
    }
  }
  // Optional project reference on expenses / invoices: reject unknown projects (archived ones stay valid).
  if ((type === "expense.create" || type === "expense.update" || type === "invoice.create") && p.project_id !== void 0 && p.project_id !== null && p.project_id !== "") {
    const project = await env.DB.prepare("SELECT id FROM projects WHERE id=?").bind(String(p.project_id)).first();
    if (!project) throw httpError("پروژه پیدا نشد", 404);
  }
}
__name(validateActionPayload, "validateActionPayload");
async function validatePaymentInvoice(env, invoiceId) {
  if (!invoiceId) return;
  const inv = await env.DB.prepare("SELECT id, status FROM invoices WHERE id=? AND deleted_at IS NULL").bind(invoiceId).first();
  if (!inv || inv.status === 'cancelled') throw httpError('صورت‌وضعیت معتبر یا فعال نیست', 400);
}
function expectedCount(v) {
  if (v === undefined || v === null || v === '') return null;
  return positive(v, 'تعداد کل');
}
async function doAction(env, user, type, p, sessionId = null) {
  const t = now();
  if (!EDITOR_ACTIONS.has(type)) requireRole(user, ["admin"]);
  else requireRole(user, ["admin", "editor"]);
  const run = /* @__PURE__ */ __name((sql, ...b) => env.DB.prepare(sql).bind(...b).run(), "run");
  switch (type) {
    case "part.bulkUpsert": {
      await ensureProjectPartsTable(env);
      const project = await env.DB.prepare("SELECT id FROM projects WHERE id=?").bind(p.project_id).first();
      if (!project) throw Object.assign(new Error("\u067E\u0631\u0648\u0698\u0647 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F"), { status: 404 });
      const list = Array.isArray(p.parts) ? p.parts : [];
      if (!list.length) throw Object.assign(new Error("\u0647\u06CC\u0686 \u0642\u0637\u0639\u0647\u200C\u0627\u06CC \u0628\u0631\u0627\u06CC \u0630\u062E\u06CC\u0631\u0647 \u0627\u0631\u0633\u0627\u0644 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A"), { status: 400 });
      if (list.length > 5000) throw Object.assign(new Error("\u062A\u0639\u062F\u0627\u062F \u0642\u0637\u0639\u0627\u062A \u0628\u06CC\u0634 \u0627\u0632 \u062D\u062F \u0645\u062C\u0627\u0632 \u0627\u0633\u062A"), { status: 400 });
      const byCode = new Map();
      for (const it of list) {
        const code = normalizeCode(text(it && it.code, "\u06A9\u062F \u0642\u0637\u0639\u0647"));
        const w = Number(it.unit_weight_kg ?? it.weight_kg);
        if (!Number.isFinite(w) || w <= 0) throw Object.assign(new Error("\u0648\u0632\u0646 \u0642\u0637\u0639\u0647 \u00AB" + code + "\u00BB \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A"), { status: 400 });
        let qty = Math.round(Number(it.total_qty ?? it.qty));
        if (!Number.isFinite(qty) || qty < 1) qty = 1;
        byCode.set(code, { code, part_type: String(it.part_type ?? "").trim().slice(0, 200), unit_weight_kg: Math.round(w * 1e3) / 1e3, total_qty: qty, description: String(it.description ?? "").trim().slice(0, 500) });
      }
      const rows = [...byCode.values()];
      const sql = `INSERT INTO project_parts(project_id,code,part_type,unit_weight_kg,total_qty,description) VALUES(?,?,?,?,?,?)
        ON CONFLICT(project_id, code) DO UPDATE SET part_type=excluded.part_type, unit_weight_kg=excluded.unit_weight_kg, total_qty=excluded.total_qty, description=excluded.description`;
      for (let i = 0; i < rows.length; i += 50) {
        await env.DB.batch(rows.slice(i, i + 50).map((r) => env.DB.prepare(sql).bind(p.project_id, r.code, r.part_type, r.unit_weight_kg, r.total_qty, r.description)));
      }
      return { ok: true, saved: rows.length };
    }
    case "part.delete": {
      await ensureProjectPartsTable(env);
      const id = Number(p.id);
      if (!Number.isInteger(id) || id <= 0) throw Object.assign(new Error("\u0642\u0637\u0639\u0647 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A"), { status: 400 });
      await run("DELETE FROM project_parts WHERE id=?", id);
      return { ok: true };
    }
    case "part.bulkDelete": {
      await ensureProjectPartsTable(env);
      const raw = Array.isArray(p.ids) ? p.ids : [];
      if (!raw.length) throw Object.assign(new Error("هیچ قطعه‌ای برای حذف انتخاب نشده است"), { status: 400 });
      if (raw.length > 5000) throw Object.assign(new Error("تعداد قطعات بیش از حد مجاز است"), { status: 400 });
      const ids = [...new Set(raw.map((x) => Number(x)))];
      if (ids.some((n) => !Number.isInteger(n) || n <= 0)) throw Object.assign(new Error("شناسه قطعه معتبر نیست"), { status: 400 });
      let deleted = 0;
      for (let i = 0; i < ids.length; i += 40) {
        const chunk = ids.slice(i, i + 40);
        const ph = chunk.map(() => "?").join(",");
        const res = await env.DB.prepare(`DELETE FROM project_parts WHERE id IN (${ph})`).bind(...chunk).run();
        deleted += Number(res?.meta?.changes ?? 0);
      }
      return { ok: true, deleted };
    }
    case "part.clearProject": {
      await ensureProjectPartsTable(env);
      const project = await env.DB.prepare("SELECT id FROM projects WHERE id=?").bind(p.project_id).first();
      if (!project) throw Object.assign(new Error("\u067E\u0631\u0648\u0698\u0647 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F"), { status: 404 });
      const c = await env.DB.prepare("SELECT COUNT(*) n FROM project_parts WHERE project_id=?").bind(p.project_id).first();
      await run("DELETE FROM project_parts WHERE project_id=?", p.project_id);
      return { ok: true, deleted: Number(c?.n || 0) };
    }
    case "part.moveColumnsToParts": {
      await ensureProjectPartsTable(env);
      await ensureColumnPhotosTable(env);
      const project = await env.DB.prepare("SELECT id FROM projects WHERE id=?").bind(p.project_id).first();
      if (!project) throw Object.assign(new Error("\u067E\u0631\u0648\u0698\u0647 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F"), { status: 404 });
      const status = p.status === undefined || p.status === null || p.status === "" ? "assembled" : String(p.status);
      if (!["assembled", "delivered", "approved", "all"].includes(status)) throw Object.assign(new Error("\u0648\u0636\u0639\u06CC\u062A \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A"), { status: 400 });
      const workDate = p.work_date ? date(p.work_date) : null;
      let sql = "SELECT id, code, code_norm, weight_grams, note FROM box_columns WHERE project_id=? AND deleted_at IS NULL";
      const binds = [p.project_id];
      if (status !== "all") { sql += " AND status=?"; binds.push(status); }
      if (workDate) { sql += " AND work_date=?"; binds.push(workDate); }
      sql += " ORDER BY created_at, id";
      const cols = await all(env, sql, ...binds);
      if (!cols.length) return { ok: true, moved: 0, savedParts: 0, skipped: 0 };
      const ids = cols.map((c) => c.id);
      const blocked = new Set();
      for (let i = 0; i < ids.length; i += 45) {
        const chunk = ids.slice(i, i + 45);
        const ph = chunk.map(() => "?").join(",");
        const inv = await all(env, `SELECT DISTINCT ic.column_id FROM invoice_columns ic JOIN invoices i ON i.id=ic.invoice_id WHERE ic.released_at IS NULL AND i.status<>'cancelled' AND ic.column_id IN (${ph})`, ...chunk);
        inv.forEach((r) => blocked.add(r.column_id));
        const photos = await all(env, `SELECT DISTINCT column_id FROM column_photos WHERE column_id IN (${ph})`, ...chunk);
        photos.forEach((r) => blocked.add(r.column_id));
      }
      const movable = cols.filter((c) => !blocked.has(c.id));
      const skipped = cols.length - movable.length;
      if (!movable.length) return { ok: true, moved: 0, savedParts: 0, skipped };
      const partsMap = new Map();
      for (const c of movable) {
        const code = normalizeCode(c.code_norm || c.code);
        if (partsMap.has(code)) { partsMap.get(code).total_qty += 1; continue; }
        const sp = splitMovedNote(c.note);
        partsMap.set(code, { code, part_type: sp.part_type.slice(0, 200), description: sp.description.slice(0, 500), unit_weight_kg: Math.round(Number(c.weight_grams || 0)) / 1e3, total_qty: 1 });
      }
      const parts = [...partsMap.values()];
      const upSql = `INSERT INTO project_parts(project_id,code,part_type,unit_weight_kg,total_qty,description) VALUES(?,?,?,?,?,?)
        ON CONFLICT(project_id, code) DO UPDATE SET unit_weight_kg=excluded.unit_weight_kg,
          part_type=CASE WHEN excluded.part_type<>'' THEN excluded.part_type ELSE project_parts.part_type END,
          description=CASE WHEN excluded.description<>'' THEN excluded.description ELSE project_parts.description END,
          total_qty=MAX(project_parts.total_qty, excluded.total_qty)`;
      for (let i = 0; i < parts.length; i += 8) {
        await env.DB.batch(parts.slice(i, i + 8).map((r) => env.DB.prepare(upSql).bind(p.project_id, r.code, r.part_type, r.unit_weight_kg, r.total_qty, r.description)));
      }
      const ts = now();
      const mids = movable.map((c) => c.id);
      for (let i = 0; i < mids.length; i += 45) {
        const chunk = mids.slice(i, i + 45);
        const ph = chunk.map(() => "?").join(",");
        await env.DB.prepare(`UPDATE box_columns SET deleted_at=?, updated_at=?, updated_by=? WHERE deleted_at IS NULL AND id IN (${ph})`).bind(ts, ts, user.email, ...chunk).run();
      }
      return { ok: true, moved: movable.length, savedParts: parts.length, skipped };
    }
    case "project.create": {
      const id = uid();
      await run("INSERT INTO projects(id,name,price_per_kg,created_at,updated_at) VALUES(?,?,?,?,?)", id, text(p.name, "\u0646\u0627\u0645 \u067E\u0631\u0648\u0698\u0647"), positive(p.price, "\u0642\u06CC\u0645\u062A"), t, t);
      return { id };
    }
    case "project.archive": {
      const flag = p.archived ? 1 : 0;
      const found = await run('UPDATE projects SET archived=?,updated_at=? WHERE id=?', flag, t, p.id);
      if (!found.meta?.changes) throw httpError('پروژه پیدا نشد', 404);
      return {};
    }
    case "project.update":
      await run("UPDATE projects SET name=?,price_per_kg=?,updated_at=? WHERE id=?", text(p.name, "\u0646\u0627\u0645 \u067E\u0631\u0648\u0698\u0647"), positive(p.price, "\u0642\u06CC\u0645\u062A"), t, p.id);
      return {};
    case "phase.create": {
      const id = uid();
      await run("INSERT INTO phases(id,project_id,name,expected_count,sort_order,created_at,updated_at) VALUES(?,?,?,?,?,?,?)", id, p.project_id, text(p.name, "\u0646\u0627\u0645 \u0641\u0627\u0632"), expectedCount(p.expected_count), int(p.sort_order || 0, "\u062A\u0631\u062A\u06CC\u0628"), t, t);
      return { id };
    }
    case "phase.update":
      await run("UPDATE phases SET name=?,expected_count=?,updated_at=? WHERE id=?", text(p.name, "\u0646\u0627\u0645 \u0641\u0627\u0632"), expectedCount(p.expected_count), t, p.id);
      return {};
    case "phase.delete": {
      const c = await env.DB.prepare("SELECT COUNT(*) n FROM box_columns WHERE phase_id=? AND deleted_at IS NULL").bind(p.id).first();
      if (c.n) throw Object.assign(new Error("\u0627\u06CC\u0646 \u0641\u0627\u0632 \u0633\u062A\u0648\u0646 \u062F\u0627\u0631\u062F \u0648 \u062D\u0630\u0641 \u0646\u0645\u06CC\u200C\u0634\u0648\u062F"), { status: 409 });
      await run("DELETE FROM priorities WHERE phase_id=?", p.id);
      await run("DELETE FROM phases WHERE id=?", p.id);
      return {};
    }
    case "priority.create":
    case "priority.bulk": {
      const phase = await env.DB.prepare("SELECT * FROM phases WHERE id=?").bind(p.phase_id).first();
      if (!phase) throw Object.assign(new Error("\u0641\u0627\u0632 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F"), { status: 404 });
      const names = type === "priority.bulk" ? Array.from({ length: Math.min(50, Math.max(1, int(p.count, "\u062A\u0639\u062F\u0627\u062F"))) }, (_, i) => "\u0627\u0648\u0644\u0648\u06CC\u062A " + (int(p.start || 1, "\u0634\u0631\u0648\u0639") + i)) : [text(p.name, "\u0646\u0627\u0645 \u0627\u0648\u0644\u0648\u06CC\u062A")];
      const ids = names.map(() => uid());
      await env.DB.batch(names.map((name, i) => env.DB.prepare("INSERT INTO priorities(id,project_id,phase_id,name,expected_count,sort_order,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)").bind(ids[i], phase.project_id, phase.id, name, expectedCount(p.expected_count), i, t, t)));
      return type === "priority.create" ? { id: ids[0] } : { ids };
    }
    case "priority.update":
      await run("UPDATE priorities SET name=?,expected_count=?,updated_at=? WHERE id=?", text(p.name, "\u0646\u0627\u0645 \u0627\u0648\u0644\u0648\u06CC\u062A"), expectedCount(p.expected_count), t, p.id);
      return {};
    case "priority.delete": {
      const c = await env.DB.prepare("SELECT COUNT(*) n FROM box_columns WHERE priority_id=? AND deleted_at IS NULL").bind(p.id).first();
      if (c.n) throw Object.assign(new Error("\u0627\u06CC\u0646 \u0627\u0648\u0644\u0648\u06CC\u062A \u0633\u062A\u0648\u0646 \u062F\u0627\u0631\u062F \u0648 \u062D\u0630\u0641 \u0646\u0645\u06CC\u200C\u0634\u0648\u062F"), { status: 409 });
      await run("DELETE FROM priorities WHERE id=?", p.id);
      return {};
    }
    case "column.create":
    case "column.update": {
      const colStatus = p.status === undefined || p.status === "" ? "assembled" : p.status;
      if (!["assembled", "delivered", "approved"].includes(colStatus)) throw Object.assign(new Error("\u0648\u0636\u0639\u06CC\u062A \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A"), { status: 400 });
      const project = await env.DB.prepare("SELECT * FROM projects WHERE id=?").bind(p.project_id).first();
      if (!project) throw Object.assign(new Error("\u067E\u0631\u0648\u0698\u0647 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F"), { status: 404 });
      let price = project.price_per_kg;
      if (type === "column.update") {
        const old = await env.DB.prepare("SELECT * FROM box_columns WHERE id=? AND deleted_at IS NULL").bind(p.id).first();
        if (!old) throw Object.assign(new Error("\u0633\u062A\u0648\u0646 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F"), { status: 404 });
        price = p.project_id !== old.project_id ? project.price_per_kg : old.price_per_kg;
        const locked = await env.DB.prepare(`SELECT i.status FROM invoice_columns ic JOIN invoices i ON i.id=ic.invoice_id WHERE ic.column_id=? AND ic.released_at IS NULL AND i.status<>'cancelled'`).bind(p.id).first();
        if (locked) throw Object.assign(new Error("\u0633\u062A\u0648\u0646 \u062F\u0631 \u0635\u0648\u0631\u062A\u200C\u0648\u0636\u0639\u06CC\u062A \u0646\u0647\u0627\u06CC\u06CC \u0627\u0633\u062A \u0648 \u0648\u06CC\u0631\u0627\u06CC\u0634 \u0646\u0645\u06CC\u200C\u0634\u0648\u062F"), { status: 409 });
      }
      const { grams, amount } = amountFor(p.weight_kg, price);
      const code = text(p.code, "\u06A9\u062F \u0633\u062A\u0648\u0646"), d = date(p.work_date);
      try {
        if (type === "column.create") {
          const id = uid();
          await run(`INSERT INTO box_columns(id,project_id,phase_id,priority_id,code,code_norm,weight_grams,price_per_kg,amount,work_date,work_month,status,note,created_by,updated_by,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, p.project_id, p.phase_id || null, p.priority_id || null, code, normalizeCode(code), grams, price, amount, d, monthOf(d), colStatus, p.note || "", user.email, user.email, t, t);
          return { id, amount };
        }
        await run(
          `UPDATE box_columns SET project_id=?,phase_id=?,priority_id=?,code=?,code_norm=?,weight_grams=?,price_per_kg=?,amount=?,work_date=?,work_month=?,status=?,note=?,updated_by=?,updated_at=? WHERE id=?`,
          p.project_id,
          p.phase_id || null,
          p.priority_id || null,
          code,
          normalizeCode(code),
          grams,
          price,
          amount,
          d,
          monthOf(d),
          colStatus,
          p.note || "",
          user.email,
          t,
          p.id
        );
        return { amount };
      } catch (e) {
        if (String(e.message).includes("UNIQUE")) throw Object.assign(new Error("\u0627\u06CC\u0646 \u06A9\u062F \u0642\u0628\u0644\u0627\u064B \u062F\u0631 \u0647\u0645\u06CC\u0646 \u067E\u0631\u0648\u0698\u0647 \u062B\u0628\u062A \u0634\u062F\u0647 \u0627\u0633\u062A"), { status: 409 });
        if (String(e.message).includes("FOREIGN KEY")) throw Object.assign(new Error("\u0641\u0627\u0632 \u06CC\u0627 \u0627\u0648\u0644\u0648\u06CC\u062A \u0628\u0627 \u067E\u0631\u0648\u0698\u0647 \u0647\u0645\u0627\u0647\u0646\u06AF \u0646\u06CC\u0633\u062A"), { status: 400 });
        throw e;
      }
    }
    case "column.status": {
      if (!["assembled", "delivered", "approved"].includes(p.status)) throw Object.assign(new Error("\u0648\u0636\u0639\u06CC\u062A \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A"), { status: 400 });
      const locked = await env.DB.prepare(`SELECT 1 x FROM invoice_columns ic JOIN invoices i ON i.id=ic.invoice_id WHERE ic.column_id=? AND ic.released_at IS NULL AND i.status<>'cancelled'`).bind(p.id).first();
      if (locked) throw Object.assign(new Error("\u0633\u062A\u0648\u0646 \u062F\u0631 \u0635\u0648\u0631\u062A\u200C\u0648\u0636\u0639\u06CC\u062A \u0627\u0633\u062A \u0648 \u062A\u063A\u06CC\u06CC\u0631 \u0648\u0636\u0639\u06CC\u062A \u0622\u0646 \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A"), { status: 409 });
      await run("UPDATE box_columns SET status=?,status_changed_at=?,updated_by=?,updated_at=? WHERE id=? AND deleted_at IS NULL", p.status, t, user.email, t, p.id);
      return {};
    }
    case "column.delete": {
      const locked = await env.DB.prepare(`SELECT 1 x FROM invoice_columns ic JOIN invoices i ON i.id=ic.invoice_id WHERE ic.column_id=? AND ic.released_at IS NULL AND i.status<>'cancelled'`).bind(p.id).first();
      if (locked) throw Object.assign(new Error("\u0633\u062A\u0648\u0646 \u062F\u0631 \u0635\u0648\u0631\u062A\u200C\u0648\u0636\u0639\u06CC\u062A \u0627\u0633\u062A \u0648 \u062D\u0630\u0641 \u0646\u0645\u06CC\u200C\u0634\u0648\u062F"), { status: 409 });
      await run("UPDATE box_columns SET deleted_at=?,updated_at=? WHERE id=?", t, t, p.id);
      await ensureColumnPhotosTable(env);
      const colPhotos = await all(env, "SELECT id, r2_key FROM column_photos WHERE column_id=?", p.id);
      if (env.PHOTOS_R2) {
        for (const ph of colPhotos) {
          if (ph.r2_key) await env.PHOTOS_R2.delete(ph.r2_key).catch(() => {});
        }
      }
      if (colPhotos.length) await run("DELETE FROM column_photos WHERE column_id=?", p.id);
      return {};
    }
    case "column.bulkDelete": {
      const raw = Array.isArray(p.ids) ? p.ids : [];
      if (!raw.length) throw Object.assign(new Error("هیچ ستونی برای حذف انتخاب نشده است"), { status: 400 });
      if (raw.length > 5000) throw Object.assign(new Error("تعداد ستون‌ها بیش از حد مجاز است"), { status: 400 });
      const ids = [...new Set(raw.map((x) => String(x ?? "").trim()))];
      if (ids.some((x) => !x || x.length > 80)) throw Object.assign(new Error("شناسه ستون معتبر نیست"), { status: 400 });
      await ensureColumnPhotosTable(env);
      const existing = [];
      const locked = new Set();
      for (let i = 0; i < ids.length; i += 40) {
        const chunk = ids.slice(i, i + 40);
        const ph = chunk.map(() => "?").join(",");
        const rows = await all(env, `SELECT id FROM box_columns WHERE deleted_at IS NULL AND id IN (${ph})`, ...chunk);
        rows.forEach((r) => existing.push(r.id));
        const inv = await all(env, `SELECT DISTINCT ic.column_id FROM invoice_columns ic JOIN invoices i ON i.id=ic.invoice_id WHERE ic.released_at IS NULL AND i.status<>'cancelled' AND ic.column_id IN (${ph})`, ...chunk);
        inv.forEach((r) => locked.add(r.column_id));
      }
      const deletable = existing.filter((id) => !locked.has(id));
      const skipped = existing.length - deletable.length;
      if (!deletable.length) return { ok: true, deleted: 0, skipped };
      const photos = [];
      for (let i = 0; i < deletable.length; i += 40) {
        const chunk = deletable.slice(i, i + 40);
        const ph = chunk.map(() => "?").join(",");
        const rows = await all(env, `SELECT id, r2_key FROM column_photos WHERE column_id IN (${ph})`, ...chunk);
        rows.forEach((r) => photos.push(r));
      }
      if (env.PHOTOS_R2) {
        for (const ph of photos) {
          if (ph.r2_key) await env.PHOTOS_R2.delete(ph.r2_key).catch(() => {});
        }
      }
      for (let i = 0; i < deletable.length; i += 37) {
        const chunk = deletable.slice(i, i + 37);
        const ph = chunk.map(() => "?").join(",");
        await env.DB.prepare(`UPDATE box_columns SET deleted_at=?, updated_at=?, updated_by=? WHERE deleted_at IS NULL AND id IN (${ph})`).bind(t, t, user.email, ...chunk).run();
        await env.DB.prepare(`DELETE FROM column_photos WHERE column_id IN (${ph})`).bind(...chunk).run();
      }
      return { ok: true, deleted: deletable.length, skipped };
    }
    case "payment.create": {
      await validatePaymentInvoice(env, p.invoice_id);
      const d = date(p.pay_date);
      await run("INSERT INTO company_payments(id,amount,pay_date,pay_month,invoice_id,note,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)", uid(), positive(p.amount, "\u0645\u0628\u0644\u063A"), d, monthOf(d), p.invoice_id || null, p.note || "", user.email, t, t);
      return {};
    }
    case "payment.update": {
      await validatePaymentInvoice(env, p.invoice_id);
      const d = date(p.pay_date);
      await run("UPDATE company_payments SET amount=?,pay_date=?,pay_month=?,invoice_id=?,note=?,updated_at=? WHERE id=?", positive(p.amount, "مبلغ"), d, monthOf(d), p.invoice_id || null, p.note || "", t, p.id);
      return {};
    }
    case "payment.delete":
      await run("UPDATE company_payments SET deleted_at=? WHERE id=?", t, p.id);
      return {};
    case "payout.create": {
      const d = date(p.pay_date);
      await run("INSERT INTO partner_payouts(id,partner_slot,kind,amount,pay_date,pay_month,note,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)", uid(), slot(p.partner_slot), p.kind === "advance" ? "advance" : "payout", positive(p.amount, "\u0645\u0628\u0644\u063A"), d, monthOf(d), p.note || "", user.email, t, t);
      return {};
    }
    case "payout.update": {
      const d = date(p.pay_date);
      await run('UPDATE partner_payouts SET partner_slot=?,kind=?,amount=?,pay_date=?,pay_month=?,note=? WHERE id=? AND deleted_at IS NULL', slot(p.partner_slot), p.kind==='advance'?'advance':'payout', positive(p.amount,'مبلغ'), d, monthOf(d), p.note||'', p.id);
      return {};
    }
    case "payout.delete":
      await run("UPDATE partner_payouts SET deleted_at=? WHERE id=?", t, p.id);
      return {};
    case "expense.create":
    case "expense.update": {
      const d = date(p.exp_date);
      if (type === "expense.create") await run("INSERT INTO expenses(id,exp_date,exp_month,description,amount,payer,project_id,note,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)", uid(), d, monthOf(d), text(p.description, "\u0634\u0631\u062D \u0647\u0632\u06CC\u0646\u0647"), positive(p.amount, "\u0645\u0628\u0644\u063A"), p.payer || "shared", p.project_id || null, p.note || "", user.email, t, t);
      else await run("UPDATE expenses SET exp_date=?,exp_month=?,description=?,amount=?,payer=?,project_id=?,note=?,updated_at=? WHERE id=?", d, monthOf(d), text(p.description, "\u0634\u0631\u062D \u0647\u0632\u06CC\u0646\u0647"), positive(p.amount, "\u0645\u0628\u0644\u063A"), p.payer || "shared", p.project_id || null, p.note || "", t, p.id);
      return {};
    }
    case "expense.delete":
      await run("UPDATE expenses SET deleted_at=? WHERE id=?", t, p.id);
      return {};
    case "attendance.upsert": {
      if (!["present", "absent", "half"].includes(p.status)) throw Object.assign(new Error("\u0648\u0636\u0639\u06CC\u062A \u062D\u0636\u0648\u0631 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A"), { status: 400 });
      const d = date(p.att_date);
      await run(
        `INSERT INTO attendance(id,att_date,att_month,partner_slot,status,note,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)
        ON CONFLICT(att_date,partner_slot) WHERE deleted_at IS NULL DO UPDATE SET status=excluded.status,note=excluded.note,updated_at=excluded.updated_at`,
        uid(),
        d,
        monthOf(d),
        slot(p.partner_slot),
        p.status,
        p.note || "",
        user.email,
        t,
        t
      );
      return {};
    }
    case "attendance.delete":
      await run("UPDATE attendance SET deleted_at=? WHERE id=?", t, p.id);
      return {};
    case "note.create":
    case "note.update": {
      const d = date(p.note_date);
      if (type === "note.create") await run("INSERT INTO daily_notes(id,note_date,note_month,body,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?)", uid(), d, monthOf(d), text(p.body, "\u06CC\u0627\u062F\u062F\u0627\u0634\u062A"), user.email, t, t);
      else await run("UPDATE daily_notes SET note_date=?,note_month=?,body=?,updated_at=? WHERE id=?", d, monthOf(d), text(p.body, "\u06CC\u0627\u062F\u062F\u0627\u0634\u062A"), t, p.id);
      return {};
    }
    case "note.delete":
      await run("UPDATE daily_notes SET deleted_at=? WHERE id=?", t, p.id);
      return {};
    case "invoice.create": {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(p.period_ym || "")) throw Object.assign(new Error("\u0645\u0627\u0647 \u0635\u0648\u0631\u062A\u200C\u0648\u0636\u0639\u06CC\u062A \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A"), { status: 400 });
      let cols = await all(
        env,
        `SELECT c.* FROM box_columns c WHERE c.deleted_at IS NULL AND c.work_month=?
        AND (? IS NULL OR c.project_id=?) AND NOT EXISTS(SELECT 1 FROM invoice_columns ic WHERE ic.column_id=c.id AND ic.released_at IS NULL)`,
        p.period_ym,
        p.project_id || null,
        p.project_id || null
      );
      if (Array.isArray(p.column_ids)) cols = cols.filter((c) => p.column_ids.includes(c.id));
      if (!cols.length) throw Object.assign(new Error("\u0633\u062A\u0648\u0646\u06CC \u0628\u0631\u0627\u06CC \u0627\u06CC\u0646 \u0645\u0627\u0647 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F"), { status: 400 });
      const id = uid();
      const stmts = [env.DB.prepare(`INSERT INTO invoices(id,invoice_no,period_ym,project_id,status,sent_date,note,total_count,total_grams,total_amount,created_by,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
        id,
        text(p.invoice_no, "\u0634\u0645\u0627\u0631\u0647 \u0635\u0648\u0631\u062A\u200C\u0648\u0636\u0639\u06CC\u062A"),
        p.period_ym,
        p.project_id || null,
        ["draft", "sent"].includes(p.status) ? p.status : "draft",
        p.sent_date ? date(p.sent_date) : null,
        p.note || "",
        cols.length,
        cols.reduce((s, c) => s + c.weight_grams, 0),
        cols.reduce((s, c) => s + c.amount, 0),
        user.email,
        t,
        t
      )];
      for (const c of cols) stmts.push(env.DB.prepare("INSERT INTO invoice_columns(id,invoice_id,column_id,created_at) VALUES(?,?,?,?)").bind(uid(), id, c.id, t));
      try {
        await env.DB.batch(stmts);
      } catch (e) {
        if (String(e.message).includes("UNIQUE")) throw Object.assign(new Error("\u0634\u0645\u0627\u0631\u0647 \u062A\u06A9\u0631\u0627\u0631\u06CC \u0627\u0633\u062A \u06CC\u0627 \u0633\u062A\u0648\u0646\u06CC \u0642\u0628\u0644\u0627\u064B \u062F\u0631 \u0635\u0648\u0631\u062A\u200C\u0648\u0636\u0639\u06CC\u062A \u062F\u06CC\u06AF\u0631\u06CC \u0622\u0645\u062F\u0647"), { status: 409 });
        throw e;
      }
      return { id };
    }
    case "invoice.status": {
      const cur = await env.DB.prepare("SELECT * FROM invoices WHERE id=? AND deleted_at IS NULL").bind(p.id).first();
      if (!cur) throw Object.assign(new Error("\u0635\u0648\u0631\u062A\u200C\u0648\u0636\u0639\u06CC\u062A \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F"), { status: 404 });
      const allowed = { draft: ["sent", "cancelled"], sent: ["approved", "cancelled"], approved: ["paid", "cancelled"], paid: [], cancelled: [] };
      if (p.status !== cur.status && !allowed[cur.status]?.includes(p.status)) throw Object.assign(new Error("\u0627\u06CC\u0646 \u062A\u063A\u06CC\u06CC\u0631 \u0648\u0636\u0639\u06CC\u062A \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A"), { status: 409 });
      if (p.date) date(p.date);
      const field = { sent: "sent_date", approved: "approved_date", paid: "paid_date" }[p.status];
      if (p.status === "cancelled") {
        const linkedPay = await env.DB.prepare("SELECT 1 x FROM company_payments WHERE invoice_id=? AND deleted_at IS NULL").bind(p.id).first();
        if (linkedPay) throw Object.assign(new Error("\u0627\u06CC\u0646 \u0635\u0648\u0631\u062A\u200C\u0648\u0636\u0639\u06CC\u062A \u062F\u0627\u0631\u0627\u06CC \u062F\u0631\u06CC\u0627\u0641\u062A\u06CC \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u0627\u0633\u062A \u0648 \u0644\u063A\u0648 \u0646\u0645\u06CC\u200C\u0634\u0648\u062F"), { status: 409 });
        await env.DB.batch([
          env.DB.prepare("UPDATE invoices SET status=?,updated_at=? WHERE id=?").bind("cancelled", t, p.id),
          env.DB.prepare("UPDATE invoice_columns SET released_at=? WHERE invoice_id=? AND released_at IS NULL").bind(t, p.id)
        ]);
      } else if (field) {
        await run(`UPDATE invoices SET status=?,${field}=COALESCE(?,${field}),updated_at=? WHERE id=?`, p.status, p.date || null, t, p.id);
      } else await run("UPDATE invoices SET status=?,updated_at=? WHERE id=?", p.status, t, p.id);
      return {};
    }
    case "invoice.delete": {
      const cur = await env.DB.prepare("SELECT status FROM invoices WHERE id=? AND deleted_at IS NULL").bind(p.id).first();
      if (!cur) throw Object.assign(new Error("\u0635\u0648\u0631\u062A\u200C\u0648\u0636\u0639\u06CC\u062A \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F"), { status: 404 });
      if (cur.status === "paid") throw Object.assign(new Error("\u0635\u0648\u0631\u062A\u200C\u0648\u0636\u0639\u06CC\u062A \u067E\u0631\u062F\u0627\u062E\u062A\u200C\u0634\u062F\u0647 \u0642\u0627\u0628\u0644 \u062D\u0630\u0641 \u0646\u06CC\u0633\u062A"), { status: 409 });
      const linkedPay = await env.DB.prepare("SELECT 1 x FROM company_payments WHERE invoice_id=? AND deleted_at IS NULL").bind(p.id).first();
      if (linkedPay) throw Object.assign(new Error("\u0627\u06CC\u0646 \u0635\u0648\u0631\u062A\u200C\u0648\u0636\u0639\u06CC\u062A \u062F\u0627\u0631\u0627\u06CC \u062F\u0631\u06CC\u0627\u0641\u062A\u06CC \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u0627\u0633\u062A \u0648 \u062D\u0630\u0641 \u0646\u0645\u06CC\u200C\u0634\u0648\u062F"), { status: 409 });
      await env.DB.batch([
        env.DB.prepare("UPDATE invoice_columns SET released_at=? WHERE invoice_id=? AND released_at IS NULL").bind(t, p.id),
        env.DB.prepare("UPDATE invoices SET deleted_at=?,updated_at=? WHERE id=?").bind(t, t, p.id)
      ]);
      return {};
    }
    case "user.create": {
      await ensureUsernameColumn(env);
      const email = normalizeUsername(text(p.email, "\u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC \u06CC\u0627 \u0627\u06CC\u0645\u06CC\u0644"));
      if (!isValidUsername(email)) throw httpError("\u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC \u06CC\u0627 \u0627\u06CC\u0645\u06CC\u0644 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A", 400);
      if (email === adminEmail(env)) throw httpError("\u0627\u06CC\u0646 \u0627\u06CC\u0645\u06CC\u0644 \u0628\u0631\u0627\u06CC \u0645\u062F\u06CC\u0631 \u0627\u0635\u0644\u06CC \u0627\u0633\u062A", 409);
      const existingConflict = await env.DB.prepare("SELECT id FROM users WHERE lower(email)=? OR lower(username)=?").bind(email, email).first();
      if (existingConflict) throw httpError("\u0627\u06CC\u0646 \u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC \u0642\u0628\u0644\u0627\u064B \u062B\u0628\u062A \u0634\u062F\u0647 \u0627\u0633\u062A", 409);
      const newUserRole = ["admin", "editor"].includes(p.role) ? p.role : "viewer";
      const password = validatePassword(p.password, { username: email, email, role: newUserRole });
      const hashed = await hashPassword(password, PASSWORD_ITERATIONS, { username: email, email, role: newUserRole });
      try {
        await run(
          `INSERT INTO users(id,email,display_name,role,partner_slot,is_active,password_hash,password_salt,password_iterations,password_updated_at,must_change_password,created_at,updated_at)
          VALUES(?,?,?,?,?,1,?,?,?,?,1,?,?)`,
          uid(),
          email,
          String(p.display_name || "").trim(),
          ["admin", "editor"].includes(p.role) ? p.role : "viewer",
          p.partner_slot ? slot(p.partner_slot) : null,
          hashed.password_hash,
          hashed.password_salt,
          hashed.password_iterations,
          t,
          t,
          t
        );
      } catch (e) {
        if (String(e.message).includes("UNIQUE")) throw httpError("\u0627\u06CC\u0646 \u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC \u0642\u0628\u0644\u0627\u064B \u062B\u0628\u062A \u0634\u062F\u0647 \u06CC\u0627 \u062C\u0627\u06CC \u0627\u06CC\u0646 \u0634\u0631\u06CC\u06A9 \u067E\u0631 \u0627\u0633\u062A", 409);
        throw e;
      }
      return {};
    }
    case "user.update": {
      await ensureUsernameColumn(env);
      const target = await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(p.id).first();
      if (!target) throw httpError("\u06A9\u0627\u0631\u0628\u0631 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F", 404);
      const nextRole = p.role || target.role;
      const nextActive = p.is_active === void 0 ? target.is_active : p.is_active ? 1 : 0;
      if (!["admin", "editor", "viewer"].includes(nextRole)) throw httpError("\u0646\u0642\u0634 \u0645\u0639\u062a\u0628\u0631 \u0646\u06cc\u0633\u062a", 400);
      if (isPrimaryOwner(target, env) && (nextRole !== "admin" || !nextActive))
        throw httpError("\u062f\u0633\u062a\u0631\u0633\u06cc \u0645\u062f\u06cc\u0631 \u0627\u0635\u0644\u06cc \u06a9\u0645 \u06cc\u0627 \u0642\u0637\u0639 \u0646\u0645\u06cc\u200c\u0634\u0648\u062f", 409);
      if (target.id === user.id && (nextRole !== target.role || !nextActive))
        throw httpError("\u0646\u0645\u06cc\u200c\u062a\u0648\u0627\u0646\u06cc\u062f \u0646\u0642\u0634 \u06cc\u0627 \u062f\u0633\u062a\u0631\u0633\u06cc \u062d\u0633\u0627\u0628 \u062e\u0648\u062f\u062a\u0627\u0646 \u0631\u0627 \u062a\u063a\u06cc\u06cc\u0631 \u062f\u0647\u06cc\u062f", 409);
      let nextUsername = target.username ?? null;
      if (p.username !== void 0) {
        const rawUsername = normalizeUsername(p.username);
        if (!rawUsername) {
          nextUsername = null;
        } else {
          if (!isValidUsername(rawUsername)) throw httpError("\u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A", 400);
          const clash = await env.DB.prepare("SELECT id FROM users WHERE id<>? AND (lower(email)=? OR lower(username)=?)").bind(p.id, rawUsername, rawUsername).first();
          if (clash) throw httpError("\u0627\u06CC\u0646 \u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC \u0642\u0628\u0644\u0627\u064B \u062B\u0628\u062A \u0634\u062F\u0647 \u0627\u0633\u062A", 409);
          nextUsername = rawUsername;
        }
      }
      try {
        await run(
          "UPDATE users SET display_name=?,username=?,role=?,partner_slot=?,is_active=?,updated_at=? WHERE id=?",
          p.display_name ?? target.display_name,
          nextUsername,
          nextRole,
          p.partner_slot === void 0 ? target.partner_slot : p.partner_slot ? slot(p.partner_slot) : null,
          nextActive,
          t,
          p.id
        );
      } catch (e) {
        if (String(e.message).includes("UNIQUE")) throw httpError("\u0627\u06CC\u0646 \u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC \u06CC\u0627 \u062C\u0627\u06CC \u0634\u0631\u06CC\u06A9 \u0642\u0628\u0644\u0627\u064B \u067E\u0631 \u0634\u062F\u0647 \u0627\u0633\u062A", 409);
        throw e;
      }
      if (!nextActive) await run("DELETE FROM sessions WHERE user_id=?", p.id);
      return {};
    }
    case "user.resetPassword": {
      const target = await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(p.id).first();
      if (!target) throw httpError("\u06A9\u0627\u0631\u0628\u0631 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F", 404);
      if (isPrimaryOwner(target, env)) throw httpError("\u0631\u0645\u0632 \u0645\u062F\u06CC\u0631 \u0627\u0635\u0644\u06CC \u0627\u0632 \u0628\u062E\u0634 \u062A\u063A\u06CC\u06CC\u0631 \u0631\u0645\u0632 \u0639\u0648\u0636 \u0645\u06CC\u200C\u0634\u0648\u062F", 409);
      const resetCtx = { username: target.username, email: target.email, role: target.role };
      const hashed = await hashPassword(validatePassword(p.password, resetCtx), PASSWORD_ITERATIONS, resetCtx);
      await env.DB.batch([
        env.DB.prepare(`UPDATE users SET password_hash=?,password_salt=?,password_iterations=?,password_updated_at=?,must_change_password=1,updated_at=? WHERE id=?`).bind(hashed.password_hash, hashed.password_salt, hashed.password_iterations, t, t, p.id),
        env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(p.id)
      ]);
      return {};
    }
    case "session.revokeUser": {
      requireRole(user, ["admin"]);
      const targetId = text(p.user_id || p.id, "شناسه کاربر");
      const target = await env.DB.prepare("SELECT id,email FROM users WHERE id=?").bind(targetId).first();
      if (!target) throw httpError("کاربر پیدا نشد", 404);
      if (isPrimaryOwner(target, env) && !isPrimaryOwner(user, env))
        throw httpError("\u0641\u0642\u0637 \u0645\u062f\u06cc\u0631 \u0627\u0635\u0644\u06cc \u0645\u06cc\u200c\u062a\u0648\u0627\u0646\u062f \u062f\u0633\u062a\u06af\u0627\u0647\u200c\u0647\u0627\u06cc \u0645\u062f\u06cc\u0631 \u0627\u0635\u0644\u06cc \u0631\u0627 \u062e\u0627\u0631\u062c \u06a9\u0646\u062f", 403);
      const res = targetId === user.id && sessionId
        ? await run("DELETE FROM sessions WHERE user_id=? AND id<>?", targetId, sessionId)
        : await run("DELETE FROM sessions WHERE user_id=?", targetId);
      return { ok: true, revoked: Number(res?.meta?.changes || 0) };
    }
    case "session.revokeAll": {
      requireRole(user, ["admin"]);
      // A non-primary admin cannot sign the primary owner out.
      const keepOwner = isPrimaryOwner(user, env) ? "" : " AND user_id NOT IN (SELECT id FROM users WHERE lower(email)=?)";
      const ownerArgs = keepOwner ? [adminEmail(env)] : [];
      const res = sessionId
        ? await run("DELETE FROM sessions WHERE id<>?" + keepOwner, sessionId, ...ownerArgs)
        : await run("DELETE FROM sessions WHERE 1=1" + keepOwner, ...ownerArgs);
      return { ok: true, revoked: Number(res?.meta?.changes || 0) };
    }
    case "backup.create":
      await snapshot(env, "manual");
      return {};
    case "backup.externalRun":
    case "backup.r2Run": {
      if (!isPrimaryOwner(user, env)) throw httpError("فقط مدیر اصلی می‌تواند پشتیبان بیرونی را اجرا کند", 403);
      const result = await runExternalBackup(env, "manual");
      if (!result.ok) throw httpError(result.error, result.enabled ? 502 : 409);
      return result;
    }
    case "backup.restore": {
      const b = await env.DB.prepare("SELECT * FROM backups WHERE id=?").bind(p.id).first();
      if (!b) throw Object.assign(new Error("پشتیبان پیدا نشد"), { status: 404 });
      let parsed;
      try {
        parsed = JSON.parse(b.payload);
      } catch {
        throw Object.assign(new Error("فایل پشتیبان معتبر نیست"), { status: 400 });
      }
      const data = parsed?.data;
      if (!data || typeof data !== "object" || TABLES.some((table) => !Array.isArray(data[table]))) {
        throw Object.assign(new Error("فایل پشتیبان کامل نیست"), { status: 400 });
      }
      const restoreTables = TABLES.filter((table) => table !== "users");
      for (const opt of OPTIONAL_BACKUP_TABLES) {
        if (Array.isArray(data[opt])) restoreTables.push(opt);
      }
      // v40: photos are replaced only if this backup actually contains them.
      const restorePhotos = Array.isArray(data.column_photos);
      if (restorePhotos) {
        await ensureColumnPhotosTable(env);
        restoreTables.push("column_photos");
      }
      const identRe = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
      for (const table of restoreTables) {
        for (const row of data[table]) {
          if (!row || typeof row !== "object" || Array.isArray(row)) {
            throw Object.assign(new Error("ساختار داده پشتیبان نامعتبر است"), { status: 400 });
          }
          const cols = Object.keys(row);
          if (!cols.length || cols.some((c) => !identRe.test(c))) {
            throw Object.assign(new Error("ستون نامعتبر در فایل پشتیبان"), { status: 400 });
          }
        }
      }
      const insertStmts = [];
      for (const table of restoreTables) {
        for (const row of data[table]) {
          const cols = Object.keys(row);
          const sql = `INSERT INTO ${table} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`;
          insertStmts.push(env.DB.prepare(sql).bind(...cols.map((col) => row[col] ?? null)));
        }
      }
      const deleteStmts = [
        sessionId
          ? env.DB.prepare("DELETE FROM sessions WHERE id<>?").bind(sessionId)
          : env.DB.prepare("DELETE FROM sessions")
      ];
      for (const table of [...restoreTables].reverse()) {
        deleteStmts.push(env.DB.prepare(`DELETE FROM ${table}`));
      }
      const allRestoreStmts = [...deleteStmts, ...insertStmts];
      // Validate capacity BEFORE taking a pre-restore snapshot so a rejected restore cannot prune backups.
      if (allRestoreStmts.length > 4000) throw httpError('پشتیبان برای بازیابی اتمیک بسیار بزرگ است', 400);
      await ensureSupportTicketsTable(env);
      await ensureProjectPartsTable(env);
      await snapshot(env, "pre_restore");
      await env.DB.batch(allRestoreStmts);
      // Prune only old pre-restore snapshots AFTER a successful restore; manual backups are never auto-pruned.
      try {
        await env.DB.prepare("DELETE FROM backups WHERE kind='pre_restore' AND id NOT IN (SELECT id FROM backups WHERE kind='pre_restore' ORDER BY created_at DESC LIMIT 5)").run();
      } catch (pruneError) {
        console.error('pre_restore cleanup failed after successful restore', pruneError);
      }
      if (!restorePhotos) {
        // Older backup without photos: keep current photos, only drop ones whose column no longer exists
        // (checked AFTER the restored columns are inserted).
        await ensureColumnPhotosTable(env);
        await env.DB.prepare("DELETE FROM column_photos WHERE column_id NOT IN (SELECT id FROM box_columns)").run();
      }
      return { restoredTables: restoreTables.length, insertedRows: insertStmts.length };
    }
    default:
      throw Object.assign(new Error("\u0639\u0645\u0644\u06CC\u0627\u062A \u0634\u0646\u0627\u062E\u062A\u0647 \u0646\u0634\u062F"), { status: 400 });
  }
}
__name(doAction, "doAction");
var ICON_PNGS = {
  "/icon-192.png": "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",
  "/icon-512.png": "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",
  "/icon-192-maskable.png": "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",
  "/icon-512-maskable.png": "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",
  "/apple-touch-icon.png": "iVBORw0KGgoAAAANSUhEUgAAALQAAAC0CAMAAAAKE/YAAAADAFBMVEX////+///+/v/+/v78/Pz5+PHg3t393FTzwD3GxMPvrTb5khSwqaGtknPqfRXiaAqffF+kZDXYVgOyURKTWDCTSxp2cW9sXld0U0VaUlBtSjlYS0ZPSkpJRkaxPQKQOw6YLgGHKQJxPCBxLQ95IgFsHwFZQDZMPztEQ0NEPTtZNCJGNC5aJRBIJBQ/P0A7Ozw6Nzc0NTY1MjE3LCguLi8rKis0Jh81HxUqJSMmJiciIiIeHR0cHR1mGgBbGABRGAFQFABIFwJEEwBGEQA/EAA6EwM4EAAqGxQtEwk4DwAyDwAuDgEdHBwbGxwaGhoeGBUZGRkYGRkYGBkYGBgYGBcYFxgXGBgXFxgWFxcaFRMWFhYVFRYTFRUYEQ8TEhMSExMSEhMSEhIREhISEhESERIRERIRERESEQ8QEREREBAQEBEQEBAQEA8PEBEPEBAPEA8OEA8QDw8PDxAPDw8PDw4PDg4ODxAODw8ODw4ODg8ODg4ODg0NDg45DAAwDAAsDQAtCgAqDAAoDAAoCwApCQAlDAIlCwAkCgAhCgEhCQAfCQAgCAAdCgIdCAAcCAAXCgUZCAEcBwAaBwAZBwAXBwAYBgAWBgAUBgAUBQAPDQsNDQ4NDQ0NDQsNDAsMDAwMCwsLDAwLCwwLCwsKCwsKCwoPCAUKCgsKCgoKCgkKCQkRBgESBQARBQAQBQEPBQEOBgMOBQIOBQENBQEOBQALBQEQBAAOBAANBAENBAANAwAMBAEMAwALBAEKBAAKAwAJCQkICAgIBwcHBwgHBwcHBwYGBwcIBgUGBgcGBgYGBgQFBgYHBQQFBQYFBQUFBQQEBQUEBQQJBAEFBAQEBAUEBAQEBAMDBAQJAwAIAwAHAwEHAwAEAwIDAwQDAwMDAwICAwIPAQAIAgAHAgAGAgEGAgAGAQAFAgEFAgAFAQADAgIEAgADAgAEAQADAQADAAACAgMCAgIBAgICAgABAgEBAgACAQECAQABAQIBAQEBAQABAAAAAgAAAQEAAQAAAAEAAAA4TfnuAAA1EUlEQVR42s2dCUCTV7r3cz8ERVFrEXBDFFSURRZFXOoKAqLTxfbTuqFtBRVb+wkzY2EURVQWWQQJUL0f09JSZ9gckE02aenC2EFFoyA2ahCEgjAZLmUSWpr7f855A8EmqJ3eO31ECBiSX/7v/zzPc8573igKCgzcy2OPn5+v7xtvbN+xY7vP1q0+iK2bt2zevHnj/93I4tVXX0asX/8K4uWXX+TxG8QLLJYsEb5oixdeWLeu/67rcPtFPNQr61/lsf7lVzeq43U845YtW33eQLzp6+vr57fbf7dAuG8fKPFVFBgQsE+ApvvseGMHh95KfzcT86uvbnyVMa8n6Fde4dACNkDWvaCmXgKcwaj0id9ex6jZfde98BsG/fKrGzbgUfHxCoPesPHVDRs3MugtW3cQNBHt9t/r77eHiBmnv//ePaLAwADhGz+61xsE7SNAk86vMy02qIXm1C9rQjMBiQZgOoRWU69b94KgOVd6A8mMY8eU3sCeaMPrr2/eslWAhs6+fqDE3717uSWgOkEHMmg/BEHv2A6hCXorXi+oXxceSw39yivsWdZzavCqVSWWF18U7kO/w47Oq6+8LBwP8KoPA1MaD7SBKY1He5lUeU0tD1Oa/OHry5X2A/HevW/vV/t4EPSbgtLbt7LYAku/zp4ZD7VBDb1+PTMKUF5e//oWnzf3BqemXaqsqq6RSKVyuVyhUKh68Ufxo0ql6MUfxD/l30rvSGqqP608lxoc6OezBZ57hUuNB8YgWU+sG7nBYWs19Bu+0NqXQ78L6re1QTNquHr7dq40Qb++EVpAaYjCrQHYVzdv9Q1Oq6yWylU/LxTyO9WVaWf8fTZvoMNC7Bs3CP7Y+DqH3r7jTeZpX2YJ8gaHfpsGogDNqHEXQL+xox8aj7BxPWnLjiSAX9zoE3ypRhtsX99j32ujffyH8upzQds3r38FTgb1a+vhckogRL19+w6WP/w46b69b+97dy/XWhTUnz327t7dD+0jePp1Br2BHT0Ml62BlVLd8g3c/PGJWv+gcVtaedDndRJ7I6RZT57eSszbWfbw89urTnjvvvsuu7GfoIG9710i383EJo/4wCFbBOoNzHGvvubzx5qnPfy92n/cp/sXalJ3vL5+A1Fv2CwIDX+8AWaWORh0IMsfb+9n0PsCAvj3/sh7foD2fZO5mnv6dXr567cEVz+1ck8Xj7+Cvr+d2coSnuCOHTveeNOPagsBQ1NiJFfve/u3gEbWxvc0PPlg9MVh8YFBtvT741WfSz93yD1TyC/t2LiBPS3KBLLYW2+qoQN5kK1xm0Pv2/d24Ntkj927oTRMrZGoN27cUflMkg0RT/Z6lS8lDzw5dRNvPA79LqADA37L7EF+JuX9CdqPst52gXrr5o0+lU91qPuezRJ9fbqxiRlCv7Gde5rbA8gB+PwuBP6tKDiQQ/P0wZSG1EJ5wSj+UPHERNCnQ/QfntLomi8Av6K49CaKODVBb74pJI99ZF7KcoI9ggM1Up6//242EtXQWw5In1K/vkE3eApUaB6AgX/74THOvsdU/1ElPeuznRKvwOxPzRJcso/1efsYtJoZhcef2QOvEJmaHHLpqY95P9MPupJD31Mo3X9UK323v0nZw28Pejx/MPvzNm/fPuQ6eDpwwB0wEEGD+i1Ab90reZpD2/fM47NvkG8074djI/yTNBhp+i3YFULvFhQmpTEODwQDWvD0PhqIftwd4PbZelb+s/LtE+6tRAOl7FX29Cp7e4f6VUUa3MGh/Vl+C0CWJuxATWi12L6Up1ETL/2r1UIbcU9PR09PL/7ga0ePEqH7tyrfZMwEzaof0huG4T5SOvgAecWf10o2Dnklr/7FS0dfL7EOCtCDW5cGNXt9mZ74FPD/KEkzXwceeA/QgQPQe9lA9PV7c/fVX5oYcL1AftSKePQIXzrxhYH36MJWSQK5M0C6j0PD0Qeg9EEIv9+fgl4RSx+7ff0lvzByH4h7vmXILa38UwvHB3SPUtdolh7gbg6kzww+IICgzxygH6mhiRrF/MYvSdyrgpV7oSn0bWpqaWpoaXjQ1NDEAuQkd48urRk1m8YKiiMAfRbVRUjVBA1mf99f2M9KQPeQyk0NnQ1NDYj6enySNYC8oYmwSWztw1oS+E4AV3rfuwGBB+gPQR+ES/ZxjxO0n79f5S9J/OO321Rk3Uct0Lgxrr6+gkcdQiYj+JaWtvaOXl1i18AP8DPq+NtkjkAOfSYYPxXkZ7OXc79cdlZQMff0VN2GykCua3aNk5VerJAVlxSXlzN2yN3Q1NnMxuNPHraPHqEq4ADr8JgVyBzBgD4bHHQgcJ+aea/f2WcfZTq+4fX9O5Wrp6qpBZ6oqGgtzSkuqoj2Ki0svlBcXFxYejGvoryp1vXhgEP6fqLMOXgCpg7kzAL0weDAfui9foHyZxX4B113ZQe8t+ehynWTqhbMJRXH40oLskq97EujozMzcwoKEu0vlhTJ7L16WzpRbHr7lAOvWqMhOcsLOGWQ3wZqQAfyfgSZo+YXG378qZE2HvYuiGuGFQpbXb1KU1JSYlzv29unpCQl3bd3leU0u9rcr2toYTlEu69vBAZwa5DQ/dBBgdzUEPrcL1S6+xQKHAElCndHR0vLX16SlZZeLPQCcZL4dHyM2G7lcVdx0nH7+1nFGa455XB2G6iVfdqP2iV/miIe4Mx/IOgzB4PVUu/d+1vFL1xUqAg2NTT/Ja6iMKvU3vX+qYTYmMgTJ+087G1SVtsfT0opiMssKalDFkEKGcggg8WAQQ5QvBv43nvBTOmDgA6i/E1SP6M5NHpMdJUK1vZrzgeRoYm5oaI0I6MgMyXaJj4+JjL8xOETK0Ps7OMtV4tjxSkF2RdKyoj6dlsH+hPt9fxAfwQfDH6PoJnUVHR2p/3sqofhe5m9DIVCo6FXMp0b6iqKCjMyk5O87L1iToSFrg3x9g6xc19teex4VEK0a0F2cWlZRV2Tqiw9/esu+tUH579+zISXAoMF6INq6IP4SQA5XfqziBV9QN7p7DR/sU81n2cp+BFQQGeUlLqKkkLoLBZ72Z88ERbi4bFyld1yu0N2dsdCT8Tbe6Vk5hQWZ5fG2S/Y9OW3ZJBvPT3jHl9cAOJ7QH4PQgf/ljxNUlPZ2XvpZyEr5QrVZ4scXRa5zHcC+A5msS45rII26eHthrpSYk4Wi2NOrj4M5lXu461MZq5ws1zp7X1s9er4hOSMnJyMOFfX9AcPO3p1FMZKJjOYB0OD+uesyCgUcpXiBaf5i3i4ODk5uSzZTeDf3bn+9dcPezvLLhYXpKSIExJi1q4O9fZYtXyZyXSLpcuWWq5Yvnr1SntX8ankrOzsOJmq45HQOvUqfmLtrjNBLN2RKwKpIlKgEXn35witIGfMdwItEbOY7+Tg4Dh/SZBU1Xt9m71nXM7FbHgjNiLipLeNh8eqFTOnW0yfPn2GlclSq1V2K5fb24tPFSS5xjWUNbA+Vdc8JjCIM2P8iTgz3XxP+jOQ5apKFwcXQWWGPB8mcXJymOvg5PKb1DsVca6eGcni07FRJ+3sjqy0c19uNWPGVItpxtNNLGbMtLNzt7MMiUzxsnE9X9bQ8OhRj5Z+T3B1MGWOwdDvHdh37lnqCH33w3/BGYsBx2A58HwytoODA4E7OjrCKtviTpHOx0+sHGfiZmW3zMJi2tSpU42nGVvMmGGxwsry0JFwe5to9FBotNvaOpRKhUaF0ig25wKDGfSBfuj3At8bOkejVv2osWzQ9z1K3j2VaocTZHYZiPlMaNgDzPOdwe0wZ47tPFev4+Hhh4+sHGe5wmLGdOOpU58HtfG06RbwiNuhlTb28UnJpc35DW2YL2iU8sHlsUYNfeCA4Gmkk7OKocQdvCLUR8j/UFUtcnJZvJgZQ22Q+c7zCdXJyZmEdnR0dna2tbWdZWtjb2+53N3Sagac8fzzY/EB9mkWJjOt7GxWHzsRmwUb3a5NTy8bsMcPikHPr0gNErJzsChV8Me7lU9dmmm1SyElZ7gsWUyxaFE/MzM0yQxyB4J2dLSlsJllOWm8pZ3JDAvjsWPHjhkzdszzJDecbXfI+8jqtV6e28obMry84jqVOlcmDzBoKuMC9Hu/faZhCGvsdHRwWbyIIbswiyzigxDJw4nZ2oFRO8If1razbBCW48ebjAPzqDEjR40aBbWNpxpbLHNzX24y3sbeS1bW2NKr6u3QuYTz7Vlq7uAR6vLOsNKS+mxZQ+E4ZdGLS5i+iyndMWzGPB+OcHR0mDt3Lv6Sp+dYW1vPmjVpkqWlpYnJuDFjRo4YMXzE8FGjxox93njajKXL3ewsV4dGnLooa2xoePBIZ3nBUORCHzxI0AcxTXy78qmbTtZXvDDR1NR0osOixUsWs4G4aCDbId2BmVFzpTnzeITJeOOxY0YOHz7cwGD4iDFjx06dNt1q2co1x8Jj4u3tvWh2jvKic/W7mpgPHjxzFtCgDgrc/2wrHdUOs82nmJlycOJm3kC6cJrr4DBbCMKeQ+6wnjVp3HNgHjdunPGYkSOHG+jr6xsMHz7qeWNj+GOFu3dYZEJKcnZ9S0srrTrpelIp65MADE8zp/zhGRrpHxWqS+ZTzAkPeo8ebWo2d9HLv1k0n+w8l4KAGbTD3Dlkj1lqpWGOUcQsEon0DQxGjhljbGJhYQfo+Oi40grMyx8JE1ytszlFGkPuhw58xhnLORz/2XMBDsKJpqONjEzNYBWXfui53NJz5zJHM3sQ9rhxI5nQIj29YfrDR44xnmYxfebyQ0dOxCZnFxN0W4fOOk4zmCAB+oNUBl31TN2z4hKEnGKOgNqQfO5EUyOE6cS5Ts74gTmn5kr3Q08ge2AYAloPSg8fPuZ5YwuL6VYo5qHRWYUlZQ0tTe0dHb1DmDL4bD/0mYN/CJY+UzOqrJxrTg4AHiwyZYr5bEcHczNTI0NDAnckW3O95zB7qJUeR7kD4xBKw9MjRmIgzphhZWdn6RWdU1xOSmtZIdOoi1IO/Z+itNRUKH326S2N4tLdVTkXzPC1+ZSJUyZOBDa+glwNbmbu4DgXrwiSP6Y0twdG4fDhYEb/gXF45GR8SnYpoNmcXKE7fSlSNaDPBqc97VlYVsMJ2nz2lImO24572lpPNDMD90T6NNl6jqO12WgOPmUu5RFzNfSECYKl9Q1GjKBUPXIMoC0sV3qsDU9ILigtqSPo9sH2eKyROAdPp55NFaWRqQMrn9zYKdXIYG7/lEwx0TPSzWSciaWNzSyAM2h8TLa2nWOuBjd3nGNtPhkhQI8bbaA/HBkEJRFOMUZpWb4yJDImMSunuKKxiea2vUN4WlVJ/kgVoIOfYhbep2buU3b1/JkMPWXBkTEjRo0cMZLAZ00A9wSKyQA3nzPH3FQAt7a1njyZ/gHZw0jfcNzzaD0QY8caG5tYua+Bo8VJBVnJ6efPt6hUHUOeiKk+eDb1Aw6N9kP6tHZWQzvMhT0WLB8xlnrjMQL4JAY9YdIkMyb5nDmTyeIEPnkW/dtzBgbPWVgYo81DTDU2WWY13s792OrjycnZhUVF6ds8PbcNdRJGpboD5g8+APSHgE5VPDUxmLvbH/3ZwXzKFDNbqxFUiWcsnTFNDW6J8TZ+PKGTyyfD0ZO5VUZPmGCkb2S5zArU1E3DzuPs3JZbjbeMEScXFBRXyJpaaz0tXb9TDrFCKE8DNCkN6rNpz8Dc19fV1vEplDY3s2bQM2YuXYaYaSGAW1laTmDYZhNIbwxOa9QfQ0MDQzN7ezsrq+kWpDagTSzt3A+ttLRJSc66UFJR39jUqmre9vXQRe3DDz5ISxWdI+pLT9w7oFa5r7u7o60NSiOdmc3i0MuWr3BbuQIxCHwSMzmgzc2RE61tjQztXQmasInbwsrKznLlkcPha08VlF4or2uQNfe2KJ8gXSXckZYm+uijtLTUqqfQWcmt0dXe1tbWlI4sbG42y4JDr3Bb5U6xaqXbihVLCXzkmHEWVnbM45NZwCxmngvs7W3s7EANYAsTKzs3K8vVkRHizFNezbK6xkfb0pUdT6Cu+mMaQZ8j6OqnHIHdPe3tgG5pTEcKnmI2yWLEmOcZtPuaNWu8vb3XeHi4u7u5uS2bTuCkOKVD8ghK0GRXV1d7G3tQWwLaCtCHMNU6GZOYfN/LPqOpvrXsvJK3eLrHYnUqjMGU/jBV8lR2/l7Z1UbR0iBD9nCYo4ZGH+9OzCEhIYcPHzmyxuOwd8ihQyvU4HY2EHqy+cTJCxa4YqoIi1haErmV/bFVNqsTTiWlZDd72X/Z1NTT26F8wmmR68ScRp5OezpoJXNGW0tTU2Pjn52Qp80mqKFXEnQIQYeGHgsJFZ+MPBF6OOSQO1d8pg1pzaApMMW1ZCaxP+llZy9OTMkuzutMP/+opb2jp+8J0FLSGNCffPjhH6VPZlZ2d7SgSW+h6UVDXbrT3LnWBD2KoJetWOXRDx0WEpYiFifEx0SeOLw25JDbUuORdszUkxd4unoyaDs79mEfQ8uPyVmFxc1lza3UlvZp2dQw6AfyTyhviMjSQ+6eEZh7OtoAzc5YNtYTtONsDj11+kxmaoJeq4ZOSkw8nRAffzI81HvVijHjZoHabIonC3tKIjQi7V3F4uP29zNyZNFevbVNLe093d/39Q2ttYIZg6A/PKd4ArNSyZBbOLKsroKKy5xB0B5rBqAzxYmJRJ1A3GvdjEfOopE45SUGbWNPYrva2Li6ppwqcPWS5RZdtIl71NTyqLu7u28Q9U/5FZcYNOXpS0/SubvjEXmZTg431tXVlZVDaXPzAWiYmqT2FuyRScynwJwAuUPdTUZOmsiglxC2jSt3tiWgE5Mz7c+X5sqOx3VQM/0Tai2Tl7SP0qgipg1VW1h27uvooOTc2NgAZ9TV1ZaVpGNOYt0PvXTZylXulPJCQo4cBnQymBMSYhOY1Ax6AoOmcLXx5NSAz0yJk3ltK83Lb26iE7ct7V1PhK4EL8seqZVPMEdPG7JzS2Njo6yOMxenO6uhx06dzkaiOumFhHqHJZ86dSohNj4eH/ExobDHBAa96aWXPF+ysYHcHNsTvV2crCL3fHl5LZ3gxxRRkHqInSupqC7IHmmpn+rcTsWYOzra21ugc2MdndIuLy0pLoQ9+qFZ+nBzdz9Erj4SEgqlSeLY+FjijjmsAb1uySYb+wHowuyC6NwLJTl/kdUz6La2ru+fIHUVmo8PROdAXTWkoXvIHE2NTY2yitra2vLSouLigjhHTWiYmkEzfyBPJ8byiMFH5NoVHHoKKQ17ePLxiOznWZB9MS6uIrcsLqNBkPrRkwxSnYoQffTJJzqruDrX8Yoiq+DWKC7MyU53nP1T6ENrGLT3YUDHxESdjIqKijnJoScR9DaCJnJPIS5mFmR5VeSW5OTU1dYzqR896uZtji7oGtZPn0s798dqnWfqSed2trkEQxAyl3PmrDin2XMmm403GYB2I2j441hYyNqEKIqTJyMjT54M915G0NaTp5hvY1JrQN/PzCr1ipZllFRUlNXJuEE6OLUu6MupHzLotLQa3a0dE7qlqbmJMZeAuSArOyMzzsnRcZZpPzS6Dze3Q4eY0OEha+NP8gB0JIcmT3PoTRrUBZnZhadc76cUlspwGOsJmtYQhjJIDYP+RGfrIQxC7g3GXFyUW5ibk5WVlRLnOMd2ltk4Do1ETSPx0CEaiGHhISHxnJgi/IQHoMdPmGzOld60adOA2AXJWRnNNpbReY2uyCJ1jU1NdIa8p3sIaEnqh9R7nEv7o25o0vkRjlt9fT10zi0sJG9kJSfFOc+Z0w9NUxcB+sgxKO0dExEREYm/EeHh4WEc2noOKc2DU4MbxSXl4mpLr6JWL5vmoor6plYU846O7iGopTzlgVqq0xyohCR0A2Muyi0uBHJWZnJinNMcTP76oZetIOg1BA2lvaM4L8UJgh4BpR1nm7+1adNmHzU0aZ2SmJSUlOIad7Gw1MYL6VQGG7Y+etQzBLWUFxfd0NzQbWSO+trasqLcosKcjMzMlOTE01DaevJzzw2Cpu4U0Me8PSLVxCfCw0JXLyVoa3Pz2bt8Nvm85UPQgrHFpxPF4pTjnrLsUi+b0pI6GQzS+oi07tO1N1KKMv6xTmg2g+1BIWxQm+PChcIckjkp8XT8KWdH21mAHq6GpuzBxiFBR5xgxCdOhIWFHXZfyjw9haA3+7z1Vr9DAB17Gq1VildiQQakbq2tr29E99vejrmAUkcGkZ879zGHlutwR1c7g26oY4YGc3YBY06IjXaebT1rglppwdIQmkOHHw0D8NGjR0NDQ9eqoaeY7wLyrrfUzJs8PRNiYhNOJyZFHwe0l2tzfn1dPbyInqGbJtBK7dAffzI0NDmahK5DghYMnSwWo+WMj4Y9Zj03GHpNP/SJ0KNHOTLmL6vU0LN37XoLQf7ganvGRMXEoxMURydnZxSWFpfX1lEGaQG1Eg2fVqm7Pk775COCPvedjvrdw0chMZfk5VLiyExizCejna2tJ2lCuwtZmqBXAzqUEYceXuu9aqbaHm/vAfVOn03qJOJ5MuJkTHw8qJOSs7ILL1aAmhVGSE1TpT6ts4CPzp3TDs2pe7oYNAldkldUDObkJDF6zviYkxGaSs9cps4dgD52bM1qAZnC23vlzOcJ2nrO7P27du3a6ePjs23Ttm3bCBppMSoqNkEsFidnZeUUlpbX1gtSo3HS7g/FuU8AfencuT8rdHQdvK6g4yBzXIDONPlDXxEVyaCZp9UzFyY0h3bnvIfXrl3r7b1m5YyxlPKszQG9x3fnTmBvegvU215yDT8BanJIYlIKSU3+qOPdXnff91r9oSCRRZcuaYdW9ig7BKHryqmuFMDQtJ2AeqGI45Q9BqCFygLo0GPHQlaFrcXEi5hDvL09OPQsQO/as3+PH4OG2tDaFSkxIhIOIYNkZucUlpQz6Ka2tnYU86Ghzyl0JmkqhrLa8oqi3JzsTNodgx45JioqPMLZfEDppbwcHiFoULtNWw5mRgxmj+X90Ht27dmxc/9OjEUBOuwooEENhzBXg5oV8yaSWqm114OnMRB1QGP0drQzaMp3RUUXcminSeJpYkZHcdzFkUOzdY9+aCriM6dNW7pixSoPb5jDw8PDXYCeM2furrf27PDd7+e3k1Hv2uQaGoqEDupY5OtktdSy5mYG/X2fDug0UvpPP7UHmLt6ehh0A3VKsDRqIYROiIk5GYUuCNBkD/WyGJgFaDcgu61Z4+62AuDuHt4cehx6U4L22+Hr779/D4y98y1AHwk9CodERiKDoAvJyC4sLgd1U3ML80e3dui0j5g9/qQNWuhJYWkonYccnYF0J6ZRGBUBaHjalqDHErTQ4YUcOzRj2gz3Ne4ea0hit+XLME1fqQENZl//gAB//z179hA0Ju9h4WTr2PjTSYDOKSLoRmbqLqVSm9aKPw8xENk2QFC3yOrq68rzcnPhjmQxJteUOk6cOD5/zhzrCePZqmn/ODy2bNp0txDI7O4hLKKuWLZ05oxpgB7Pld65YydR72UD8jWC5lLHxJ9OJGj4o5xSNaCpadIyEvs9rQW6W8nWoVuaWurr6ypIadZ0JDBLo3U7vtAZSk/g0NzSx9ynT1t6aM0aggbwKiCvWL582dIZ08aMGE/Qc/bv2rGD/BGAP347fDa70uJOGMsgsQmJKckZOblFcHUDS3rIXt1aDELQn1Ce1jIQu3u6BXvUUcoj6OQUQNO2ywgOPc920gRaVKfkQULPnDYDZl7jwYndOLJa6QmTbAENK3Povf6+O3ZucfVGYkSXEhEZRabOyM5m0LIWlj4ArdQOnaYLWtndJcxn6+qpHhaiv6P2LiaG3BF2fLHLvHmTNaBXTJu2/BBpvAoTL3ZegJCJeTopTZ6es2vnTl9ihqn9fX0ZNKQmaFI6KRn2KMovp6apAdDUfmizxydomAB9SQs00ge3R6OMinghmqXkZOrvYA8GvXDevFmTGDTs4TZj6gz3QxyZ8S5nyGAG9FRAT2L2eAvu2B/wO3aBiq/vFtc1a5k/IiJjBOjckvxyPldEzkMyUGqD/uhj7Xm6r7unS71yQG1p3gUq4smJiQw6/MTR40sE6OdpICI1L2OecFsh0LJYupQJTdATZsEe7+/0o2GIeCfA33fPVtc1kBpDEfaI4dBFNBBpWt6G6YtSW/dBDROD/vN3WpIHTQBopZSULsvLu5ADaHRLlPMioPSShQvnzZrAT8lNnTp92QoWgr7LlgrIM2cI0JNm2do6vL/X1xfe2Ls3IGgQdDizR3JGBqW8WlQX8jSgv9eaPahhqtTWMPWRoQR7NNSVlRXlURlPpr6USx0B6AXWE+yQpxHTZ/KzctwQFEs5swa0ta3DH/ZA6HeAHcBs7eNKVfMwQcfEnv4pdLe2lCdnvcenl7R4Gu1St6B0U0NtWRnrpilRo47HYCyGRy9ZTNBuaE3HwCHTps+YwWmBOYNuL136mNLWcxzef3vPbv+9QQcCgoKCAv39twLam6AjmacBXQjoClk/tFI79KVLoqrKS1qur2bXAHHoxroKUOfmsnYa+YPW6CKj1y1euNDW7BBNEumU8VQC7w81NpeaQdvYAnq//27/oINBQWfOBMEgHJrsEdUPXcY6pkYMxB52XkArdKWoUjt0d3ePcMKisb6ioqykKLeQ+mkyCLBjol9cDKnNJh0yGTliBG1WY+CMfRrDH1CepTxAw9P79+4DMe2eOhMUELCdoFl1iSJ7pHCl6+ob+abTDqV2e1yqrBThb6U2pVkdb2lpU0PnXchm1ImJNA+I+81iSnpmE2xmWhiDe+SosWP5aXqBfAB7OooLG4iO7//uwDsHDhw8c+DgQQjNoddyaN57YBpQLpMJ0D09WqGJF0pXanlThr4eJc0Q20hpGfmjOK8IWS+LLvmgAPSihUggk58b/dx4q+kmY0ZAcICPJXY1N8dGRRxpCWZnx/8ffOCd35M9Dh78/Tv+ATuY0mg+IqNi4zF3yUTrUUYrNi1sIZKt6f0Umnjh6cpLUi1Kd/dD1xN0UV5eIU0DkpOSxElJSckvLAK1y7wFyHvPjR49zmS6xbiRDHwM4xZcPmMAeh6g/xAUEBzE4vdIIDtcV3v3Jw9xSmYBaktFBS3YtKgXIrUs1nBojEQta3moiGzVA3m6oY7ZI5c29oMZ0MnJWS8vWkxaz5s3b4G9DXGPHmdhYTyGdvmowYHNxiRB29jOm+f0xz/AF2fOgvvg7+GPNwka04AIzLfEEDo750IJckdjY+MDttVtCGj81QLdh9/ppiWxZnY2Kx85L7cgO4Nm46cxoUspeJ+28iKDLFwwz9bWxsZm0jhwPzfewmTMyOGC4Awb3APQZ5E3zpxl9jjwTsBur9XkjgjqljAdL0DnQfYQoNmZUO3Qlxi0lvVpQFPH1NpMJ4coUaO8ZGBim0B5mhrJ9G2wNflajW1jOZ4JbkIjc/gA99SpBD2PoIMBnXom6OCZMzA1oD0oSWMQ4thlFmRfKCwtKatF8rhN9ujSDi25pIb+q7arNZVKVJfWRj4O8yhPZ6YkJtAMMZJmG/Hi5Iz3X1vcjy1wawoupBRAQ+gF850+Dg5WQ58h6ONhaJXYVByGRot3saSitr6h6fZt2p+HDk/bYo1EnT0uVWuH7mInD+vrqbgUcWjMAdBOH6WFDVSFmNOn4jZRmVkAIRm3pSW4nxttxBzORia4R420t5230MU57WzwmbOAJpMEBb2zH8ctAWYTJ6dkZmXnIHfkl5PQD4Zwh6qm39Ofa4XmM1uePEpKWPMBd1BnSqtd3t4sy56IjI3b9tIShj2Pb0gncOJ+zoSnwpHDLeznzXNxdj5HOwGZ0mdTD/qerS1nIzs5OTMrC9CFxfll5RD6wW1+FkP7+nRNf/bQAo0+r5uoKU9XlOWjjufA00mnaeYCpRk0D+/D4SchOPWqXO5ZCBvLSRNglNHI4cbjLI7gX1zmz/9T6tmzlDzgkaC9lZ2N5SUFqFeZjLkA5igrBzSdgm/56d7e/lNylZVVVQxa28lPQLOayKDLkT5yqPlITGCXuR0lqdmUm4WHd2h4DATn5ra1ncW4kVIwMp+bsPKIK5hdnOf/6Szq95mgA8FnAoLvdD6ory0rLMimUwvZNGcpKa+ooLOJLTxL6zqPWPU5g66q/FTHUi9NyJvRMZWXlZWT1DTjSog/GcGoacnLg80HKQB+LDI67qWF8zi3rbWtNcqgve0EU9OJtgvYZRkfp0LoM0HoOyp7HjU21pbl5xUW5GRT5BbllZTX0snEB7ToofO9BgCNEH0B6EptWydoFaHnEa3X0DSghEmdmUK7T6Ieo17JY5X7mpBjJ6M3eUJvZ1t2qYgtsgbcvnAhbWOf//FZGodn/H93s+fhAxkSaVlR7oUcos4pzCvBt7UNjVTBManVtV29tx+6qvI7XdBsOY83p0U52QVZKTQNYFpjMK7VoGbTQgL3DouM3kaCOzvPU4fLQnaJQxqgPzzr9/F3HQ8fNMAcvGTlALmwkDHXc+YhhFZUfyHYo6pSrh1avQYpg0HyS3Kzc7LR5dG6aSRLe7TGyHy9SoBm4OAODY+mkeniQl52WbjQZdEiULt8nHrmowMBNb1tDxob6ivy84uKcnNziwtzcwtzLwCathNS29HWo3vvJqCr1NDazxRhysWoH9BYLMnnpxDFbEpOKeToYLGXa3KvORyZgJHJrsxAvZ+PYejk8smHqbvTvut88IBOpcJw6GfAW1gI9pLSsvLaRjYIaR6u1LXPTf7FF6AWVeuGVgoLeg+bZTK4uqgwOyO7IEXMJoowyIkwTr1msEcEn6z2Dj0pTk7fto5faASlF106uLuqt/XB7du369HOcKEp8vLyiLmBmFvb2nuG2DMmrWJKM2itp2zRnsIgSNWQRlZO1LnZGWx17BSf3YI6tH88soWwfm5yt4fH2rCT4oLz729eQte/OC4++8G3vQ+QH27XYowAmoCL83KLaF2J1UImdLuyp0/njkJAwyCi6urPtUPTuno3O8/c8qCJpuQl+Xm52Vmayx8wNhebW1vgFnLJKuRvVJ4TJ5MK8tI3wyFbLqs68PrpPSeIOX9A6BLkVLZNpfURc7TuXZASQFcT9Beff1qj63x+n7JL2OyBVJ1flJeTkZGVlRQbGx0THxNx/DiwBY/0l5pV6qCiA+qQw0fDY8Qp99PTb7djak8nrJFB8/PzyNAXiDkfM8MyGoS0SeVRlzBh0VHFq6qrv2LQX1RVq4Y8pQ9qGajzMXZyYJDmzmaZGCBiMTv5Teex+MkKAheKJCP2oL1Yaw+zCffplJwLFXW1CJKZ0ebmXMgtLqIMzfcwId+1dHUrh9oNVPNF9VewxxcE/XnvEJsnutoGkvXF3JzkRjsTE2O7AtSQeRHsLHjY0dABcG9a7KVVdbq9FkH9IK1CR51OLiimdMyWUYTALI6SHSvfTQ9baFm6Z8j99V98QdBVlEOqFLql5ot6zU31+SRRcW6yymTUqFEWKtNhwwyi49kGCXYSnJ84XBsSQpeyr+UBYIqwE6COiElMzim8UFSC4ppXXFjM3ZxPzHVsAxMVFlpJH2oDZDVPeV9VUQsiH2IXE9sy3Xq7WXWeRMpN/pFDjxaJDKLZxp/ICL5JIoyfWD7M8XHz6NGwsBOhJ8OBjKlgVGxiVs4FNvSQNZA28oryOXN9E9/g1tYheENnbQExH4hUXu4MAf09rUV+rfrUUYWGt7wo+wHsYWLfaaqnB2h2EiYyUr3BA5qfCAMqXgDtQsBPjortvCNptT8K0Bno9XPUOQNuLiXmCoGZ3gVGOfSmb2mVkKcxGquqdO1F7uv+nm00/VLlYygyVTWeLy8pzenEP6Q3m5LSiafo5EBMlJo8Ivw4cgrnZ5+Pi+1GGYsxe42i5Vy6qj1bqCewCXN4bX3tl1/j4xE1St1D70SWVLEANGVqnde59KHAKLu/VjkbiIaJjCp708vySra99NK2uF4GLT516tTpaATAo6JoE5D4fgqj5xEutoeXTFIiYqKjYxNOJWVkZWekp6f/JQ/WxtSignb65fNnut3e1XXtlnTI60Bqqqhf+pxBo7PWaQ/awnBNZa4vGqY3TGTookpP7zXV1zfqVRF0XEqiOPFUyv3SlNjYqKT7BQkR8fNMDc3uH6c9V/B6VGRMtPGoUVZJUbH3m1NiTzOlkalK/1JSkg/4/Pr6/HrVIlMjQ6O5qjtPuoqBddPwRbXoK+ZpXSOxr6+3p/uuavYw6CzCX31z1fuEa9jCoNMLkpMTU1ytreclRd83NTQ0TblvJBIZ3T8ew5QXwxUpx8falUbFRjuPNkpJyszOyImjbYUV+SUkcG99fud1U7qmUgTzKV42MjLaolIMkTxYUQE0p5bqlFp5V7FE//8ME5mZQW3RMPNOlRmG4Ptc6cKMzLhe5BEjWXQrcEffv2+GTHgKNgd1tGupODZGLE6Jir4/GVgLZRk5GTJP3FrSeT7/vJmp6YsPe18zZHrgME5ULcENJ5Xut5GQAxrMDLp6iJEI6msqI9GwYRNVKmd6fOBOFIn0lwjQ2TkZKiM9PVPZNvpiJCtYgBe24H40Kv39ifqmm3AjITYhOmXesGF6E3sJ2hav6ned5+vSIbC5ajGNFX0jI/1heoZd/2kwbNgUle69/tIvmJmrydNVoK7ReZWcQvW2vh4O3qdfq66AXjRFNVukpzdfDV2Y3guJTTu3dZIxOjPiDEQi6/vRp0+doltG96NpA3iimL4x/SEuO713Cn7vy6b81k36w4Y57mLje51KNUVPNGyJCncyU+m+qqKmuh/6K2ZqnU6Sq1z0RPpbar6+87kiVR+iqhxEeiIHDv2X9PS4DDzVxG/j7huCUcG+mMmiE6ObzTB2J8pOJdIqa5wML8mwOe58nJxGRO3583ec9fAopIKpSvV59SZ9EYQwJGtLhrA0aGEN2OMrUH/2mVQ39HyRnv469v67LzNoZ0DPBvQw/YWqZpnKUY+euPQlHA+D1vsyBh2XeCrHUA+YScnJySmZmXE4DnR3WSeBGfSqMDLgY0N6Xaq/dvWpzGG5F58ALYeTv8IfKM1G4mef1eiGXgccQ4fNb7/mRMLMpRcBN0JIkaH5fGdzemYD59fI+CLTTZNxZ/PmuMT784bpicxa47JYUFrH3We7zDeFt/RGu7hMMYDS+E1TVeVfP93jgO8Muwh6tG5oCUFfrr7MlaaRWK3bHwpDaCnSp8u9MRCrGPRsmAZUov+gkY+nH4bDi1si/f/AYXmpNCOucyLubCvLyMjJxoSYQRMkuzvLnpQw8HsGLOgHZqonQNeAmAxSI2I2gdKf6cw0UtUUPAHL0/g0RaVwwDM4qlhOGaYn/IseFR/KiXr6IiNVRm46HQm9eUhyhbnoNzi0+u4Dv0YvRMQf2QhPNKQ9yNJ/JeoaEY3Ir7747DPdlRwGMR3GH1ukb6ailKc3bKHqepqh8MNhZvyW2UR2N4OF9eeLAQ0lHa+nU1+XUxj3g6lI/RhGo/lXAyORRhhV36hRGIj0dENLhdzxN0CDmvXUuv1BY5EuO0XFW4TvPjVEcflTz02VciL7qZGD6n1UQ6PZnZ3OdI3n4ubs0qLzveYsMcSls8iDiHqGo9lj9KrM2NfNKmd2NauBAXsMhOMwyqi6UsL1y1/RAKyuIejLGJAoNFVDvKHRwOMsNhvNUqvq656HXeof5reyL38536nq7VS1nqdFNNk2ffhlonpKZMpzG0XLTeFnVwZdC/Kyk6kBfmOjrjL+3WUEc8dlQDPsL6qrrg/Rqcgl9F7696rkDszAevMVN3t6vv36y9rbt2vza5tu40b+142N+efzy87n19KbDp4nzyMlm5pNnGhmakjDzkl6pf3hjzfvtPzY1d5+8693u+9duyVX0HvJyGv+vk6fDU8jnUJLGPRl4mXQNewVVD/56uAfVFcMaOyYqe4pO3p6HtEbOzbxK7oamx7cbkTUNzSyd6asfbjZgI1cjZF2veuuyjVOqfJKb29XKtVXOfK6qzAcpo/ctEih44AraoBcw2kFaEb9FNdhS6CfvuFcMNPqZAe9qyq72A9/Hzx4QBfwNDby19BY1jufMpk+C9J8153bDSrXUcY/2o8y+bGNzqlozLslVGGp9ZXrHIYQ+TKnJujLBI1kUvPkhhY1fcoSleouXYrCsDva21ox7W1tejzgFdVm+F8IA9NPO+sbeo6PGTUKDfYoyx9bBp8IkqucjUwdVbpbvBpkDXWIJFzpp5WaPcE99TWK7K13IXdba2uLBjATvvFBba9q11z+riUOf1Z13sY08DaILYwJuo2gH5/AKnQXi+qaGg3oaxoGeYpr3uVSuapv4MrK3p6e9g5MfDm5gC5cbNl0O79T/WudXz5sb+to671ubKVKH2ulav/JpQoKqWQI0WpqBkFLBOjLl/9a/Szv8iFoTaHsaW/vADuXnb2HsPBevA++pvjyy+sP2zra29t72vv+qWpXfanq6ut7pvetlj4OfY2yB0+CNYpnpaZg7yPdw97gmC6oe9Te3tZO8OT4DvYJvO0dXXTuqUvZ1acEs+qZQlHzODRJLUBXP+O7IbM1bCQvdtaR3gqbgqjbib6dv8d0T1cP46U79vXSDlKl6hnjm5qrGswSgmY/qObTAvmzUvcJe57UmnfzF9Af9GMGzKGf0RZCMWSsVxn5lZqa6wQtEV4HQV9X/Zxgi8I8ujkne49spQDN32K6W/ulCU9hjus1NzSFZkpLrvLBWEPNyM9770r1nJJczj7YRYXsRVDN6/5ZAg8ahRLSmCFLrogkNwj7xtXrnPtKzXeqfy0GWYBdD9n3rz2g/Ap3BSfm0ELcuCF4/brq1xXIHDe4pW8IqNfU0PiB2jeSXxc0Wfe6BEZQM8PTtyQawUek9NfELGUtB9ngKgBvcmhN5GuC1r8ianmNkO5qrmoorQF9TQ1dI/91MV8l5w4w3xRJpRrU6rzyL6eQX1pnpAk15K2bBD2I+to1hl0t/5Ukjqs1f6u5evWqkCuImexB0N9IBnH/WhyiuC6holJzVa3yLYREG/SNq1d/Jb5WcBvf4BLfFKhxg9lDOsgi1D9d+RXkELnkKtOQo9+Rkshc6Tuiv6up7whJUNKfQ/6t1FKe5hDMyFJuZwYtFd2TqkMN3U99RaL4t1lDynuhG+TnW4MK4GBo4r7FR+lVoXn6d4ktp1J3gwbhjYGcwS0sld6SiuTyfuS7t6TSm1zua1d4t/psE7BfSmaUC8obQunu9/KtWzcJWgroe/e+1RT7jvogXPk3OVshFZpQau4k/dC3uMxSDo2QstH4Df4wi9xSO5vXmf/d5CeX/I1D39CAJlzJN9+oHcGhNY0t+UZIgOpZwf8mtlzCp4JkixqJRrsBJw/YWPRPoh5kkP6srZ4xVNf89Yr0f8HbP8oFoaDx1asD3QZCcMGAPf5BWsulUm3g1zg08/b/MLZcqjl3pcp8QxNaqqm0GhrUd7XJrX4ckEv+57gV0hvq9UUojOSsSTyY+e7db5mn1fG42DfV1JevsPlwDbwl/8XBFf2u4APvhmSgDRWqYD/wPcYpUii++wfztfye/N5jUjO10UBdqVFXGwnN1yRSuaLvF+KVSjSXNDD2bmhK/A0NQc1AomPQ7H/5JeguQW4Nl9wSPKLu/AB/nddXevF/p9/8Wax4vr/TgRQeiy0CsDm3ZrGGxoNFJGGlgtIUPzXJ3QGHMJdcu3oNzTjgJdc1O5TrrJ9hd/07++1/Kn4SbNTI+0eJ8LIByB6phqUpPD6+9veg/X5Q37gnl6r57qmh//nPfzCp/84G5N1Bo3GgX9HIQtcEu1/vP7KXBw7yDT4PrdESxAfOa3wicpMxX4XW127oGHcace/ePUJm9lAI9pD/FxdkQG0oeEvSjz1oXoZnvYbjCfnJ6RI6xELdv36Fuobr7OVcx3G5fl1jui+5cqPmuuSn0T9vvakhs2bK+FZ+T5B5wB7/GDDHXToW3wqDkvHeklLtvymR3rr5zcAk5xqZ8erAFJ7nGTYCbqpXUTQPixZSjYnHVYnaFRLtMkPLe/cERlFXl0LxX9/Jv2MjET8Fs/zuXfZV3T3d4iEZ0OLKNSo7V65c4YOoRqid1K5IuFVxj/4XceXalSuSK/xY0Au4zj6uDIwW9rKuSQaJfHdQapZKv5XfvXfvLlf6vwGhsrKSgGwzdwAAAABJRU5ErkJggg=="
};
// Rasin Sazeh Android APK 3.2 (new icon, English label, direct camera),
// embedded like ICON_PNGS because the build fetches /rasin-saze.apk from
// the live site, which still serves the previous file. Serving it here
// puts the new file on the site with this deploy.
var APK_3_2_B64 =
  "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" +
  "Dg4PDg4ODQ4QDQ4ODA4QDQ0ODQ0NDA0NDAwMEQoHDwcDEQYCDQYCEgUAEAUADwUBDgUCDgUBDgUADQUBDAUCDwQBDQQBDAQBDAQACw0NCwsMCwsLCgsLCgoL" +
  "CgoKCQkJCQkICAgJCAgICQcEBwcIBwcHBwcGCgYFBgYHBgYGBgYFCgUCBwUEBQUGBQUFBQUEBAUFCwQBCgQACQQCBgQDBAQFBAQEBAQDAwQEFgIADgEACgMA" +
  "CwIBCQMBCQMACAMACAEABwMBBwIABgIABgAABQMCBQICBQIABAIBBAIABAEABQAAAwMEAwMDAwMBAwICAwIAAwEAAgMCAgICAgIAAQIBAgEBAgEAAQECAQEB" +
  "AQEAAgAAAQAAAAEAAAAAKtbtzgAABktJREFUeNqNlnk8lHkcxx8rEjXrKOUWFmGpNJFjIjmSULEiVzpIKSVNO3ZzlXNFzqU1SVopDc0qei1brd2pJvWUoydH" +
  "S5ktS03hqTRT8+zvmecZxuvltdv3j+f8vL/H73i+D8Skxx2Ijdm7O2pH5I6IbUGBgQEBAYFbtgQGBYHDlm8CgrZFRERGRkbFHDh4mA4MEgP7cGD7tsjYyubf" +
  "OTCC8MWGwFzOjZaq2KgdETujYmJJoLw8If5gbMzunTvpHBSb0VAOIypyb2wcnc48cgQqp9Pj42L37mYiM4pFxAk5gwOMcgYTpEQ/HLd/X+vMzoXCT+QV5wAA" +
  "EuhigH4wfmb3E2MjI0MjE2SQcjozgVEBVTEYjBn1wj/GRtra+wcHec+F4gfdQM+sgKqZjDjOtKwF4CAQCIQXLjYWFoacyM7LI6vhxicwK6GqysM10nogbxU7" +
  "+MRrPBGS6emSUth36Tb24j141MKowAEGf5r+UYSjI81//62Ljb3HNzibWLqtL8xt+/QGT4tfUVkJ/cxsnpZ6Jc3B0cGOamNnvynYytJQ38DEav2pzn+Ily0V" +
  "eA1cKTnHxoa2cbOjnQ11BdXa4it1BQVlA2fP7LYXxGu4ogqqrkSl8tlhZmZmvmzZihVUKtXadKHKLGiWmmViLY8cWrS6GjrfLF3A9qW2S/T0tLS0dM2Wgwhz" +
  "Zn0xy8A5pX1IMn3NALgxNaDvsIilRmpG6gsX6mhqaGhozqcsUFUzcWH1XbhNSlrPQzWTJYhEb7FdS1UM3Z0tjdXVF5qaa2m6WBqbWPkWXukka8C4NVANPKV/" +
  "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" +
  "jysCfygDbycIbR0AWS8cWCUPWxsCWRcATxYAPjItMzMzPSkgLy8wLSknQR4PRhcCRBQAMB8XMRcNKSkqJiYmJCIiIh0cHR0dHBwdIxkVGxoaGRkZGBkZGBgZ" +
  "GBgYGBgXFxgYIRYRGRUTFxcXFhYXFhMTFRUWFBUVExQUExMUTBAAQg8APREAPQ4ANxACNxAANw0AMQ8BLw4ALw0AMAwALAsAJw8FKQwAJQwBKAsAJQsAIwsB" +
  "KQkAJgkAIwoAIgoAIQkAIAkAIQgAFhEQEhITEhISEhIREhERERISERESERERERARHgwFHgkAHggAHAgAFgsHGggAFggDHAcAGgcAGQcAGAcAFwYAFgYAFAYB" +
  "EgYBEBEREBAREBAQEBAPDxARDxAQDxAPDhASEA8QDw8QDw8PEA8ODw4MDg8QDg8PDg8ODg4PDg4ODQ4PDQ4ODQ4NDw0LDQ0ODQ0NDQ0LDQwLDA0NDAwMCwwM" +
  "DQoJCwsMCwsLCwsKCwoJCgsLCgoKCgoJCQoKCgkJCQkJCQkICAkIDgYDCAgIBwgHBwcIBwcHBwcGBwYGBgcHBgYHBgYGBgYFBQYGFgUAEgUAEQUAEAUBDwUA" +
  "DgUDDgUBDQUBDgUACgUCBQUGBQUFBQUEBAUFBAUEFwMADwMADgQADQQBDQQADQIADAQBDAQACwQBCwIACgQBCgQACQQACgMBCgMACQMACQEACAQBCAMABwMA" +
  "BgMACAIABwIABgIBBgIABwEABQQEBAQFBAQEBAQDBAMCBQIBBQIABAICBAIABQEABAEABAAAAwQEAwMEAwMDAgMDAgMCAwICAgIDAgICAwIAAgIAAQIBAQIA" +
  "AwEAAgEBAgEAAgAAAQECAQEBAQEAAQAAAAIAAAEBAAEAAAABAAAA6Q+nLAAAHwRJREFUeNrtnAlYVGeW9wsIoiCyryoICMguFKCN2whq3BBxAcQFRDFuULJv" +
  "go0T6G4C8rV0iwk9MmkcTdNRElkatUEtQARkExQLLQ0BtCt2A8oUU0Wa3DnnvQVIVSlXk/Qz3/NwDMVa9/3V/3/Oed/33lth/fX/fLCmEKcQpxCnEKcQpxCn" +
  "EKcQpxD/DyGmp6emQBw9cvjwgdDQ0PVr169fv3b16tWrVqyCWLF86dLly5ctW7Z06ZIlS5f8go7Fi+nH1+MXr8eSpUuXriCxjBwGYvXqD9euO3DgwOHDh48k" +
  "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" +
  "AFBMVEX////+/vz6+vn08eXq15zixW7zri30lhqwramrknPucQnBeDCbclF0bmzHVAu3QAKQUi2RPBBxV01vT0JdU09mRjdrOSJTUE9RSklKRkVLQT5BQUJM" +
  "OjNBOjg8PD05OTk2NTaWLQGAJwNxKAluHQBZLBlbHgVbGABQFwBBMCo0MC88KB8vMDEtLC0tKCdIHAlGFQFFEwEzIRg0GAsoKCkmJSUjISEeHh8kHBgdHR0c" +
  "HB0bGxsjGRUbGRkZGRkYGRkYGBkYGBgYGBcXGBggFhEZFhMXFhYWFhYVFRYUFRUUFBQTExQSExNMEABAEAA8EAA5EAA1EAE3DQAxDwExDgAtDgAvDQAvDAAu" +
  "CQAoDgMqDAAnDAEoCwAkCwAoCgAjCgAhCgAjCQAgCQAWERASEhMSEhISEhESEREREhIRERIRERERERAREBEeCwUeCQAeCAAcCAAWCgYbCAAWCAMcBwAaBwAY" +
  "BwAYBgAXBwAWBgAVBgATBgERBgEQEREQEBEQEBAQEA8PERAPEBEPEBAOEBEPEA8PDxAQDw8PDw8PDw4ODxAODw8NDxAODw4ODg8ODg4ODg0NDg4ODQ4NDQ4N" +
  "DQ0NDQwOCwoMDQ0MDAwMCwsLDAwLCwwLCwsLCwoKCwsNCQcKCgsKCgoKCgkKCQgJCQkICQgICAgICAcOBgMHBwgHBwcHBwYHBgYGBwcGBgcGBgYGBgUFBgYW" +
  "BQASBQARBQAQBQAPBQEOBQIOBQENBQEOBQAKBQIFBQYFBQUFBQQEBQUEBQQXAwAPAwAOBAANBAENBAANAgAMBAELBAELAgAKBAEJBAAKAwAJAwEJAwAJAQAI" +
  "BAEIAwAHAwAGAwEIAgAHAgEHAgAGAgEGAgAHAQAFBAUEBAUEBAQEBAMEAwEFAgEFAgAEAgEEAgAFAQAEAQAEAAADBAQDAwQDAwMCAwMDAwIDAgICAgMCAgID" +
  "AgACAgABAgIBAgADAQEDAQACAQECAQACAAABAQIBAQEBAQABAAAAAgAAAQEAAQAAAAEAAAANZz4lAAAyEElEQVR42u2dCVxUV7buETqCAyrIjCiKBSoKCoKk" +
  "xURbHOIAIjiAggwalU4xDzIIvuZKSOhI8/RGEonGbhtp0gnKdB0CKoNQgCCDCFLaFURTmi5oHoEUJOTctfY+BaVWoYe2p/djAVWMVed/vrW+vfY+5xQqX/9/" +
  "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" +
  "OSIXLiIcJygoJSUlISAgaBsAXRkAUhkBURQARxcDRRMBRBAALxsSOBMEOxEANRABOQ4AMw8AMA4ALQ4AIxoWHR0dHBwcGxobGRoaGRkZGBgZGBgYFxgYHRYT" +
  "FxcXHhEMFhYXFRUWFhIRFBQVExMUExISEhITEhISEhIRERISExERERESEREREREQEBEREhAQEBAREBAQEBAPDxARDxAQDhASDxAPEQ8PDw8QDw8PDw4NDg8P" +
  "Dg8ODg4PDg4ODg4NDQ8RDQ4OOwwAMQwALQ0ALQoAKw0AKQwAKQoAJgwBJgsAJAsAJQoAIgwCIwoAIQoAIgkAIgcAHQsEHgkBHggAHAgAHAcAFgoGGAgBGQcA" +
  "FwcBGQYAFwYAFgYAFAYAFAUADwwKDQ0ODQ0NDQ0MDQwLDAwMDAsLCwwMCwsMCwsLCwsKCgsLDwgFCgoKCggHEQYBEgUAEQUAEAYBEAUBDwUBDgUBDgUADQUB" +
  "CwUCEAQADgQADQQBDQMADAQBDAQADAMACwQBCgQACgMACQkJCAgICAcFBwcIBwcHBwcGBgcHBwYFBgYHBgYGBgYFBQYGBwUEBQUGBQUFBQUEBAUFBAUECQQA" +
  "BgQDBAQFBAQEBAQDAwQECQMBCQMACAMABwMABQMCAwMEAwMDAwMCAgMDEAEACAIABwIBBwIABwAABgIBBgIABgEABQIBBQIABQEAAwICBAIAAwIABAEAAwEB" +
  "AwEAAwAAAgIDAgICAQICAgIAAQIBAQIAAgECAgEAAQECAQEBAQEAAQAAAAIAAAEBAAEAAAABAAAAR6oXrQAAJOVJREFUeNq9nAtAVOW2x/c9iCQSmKEgAqKg" +
  "vOQtLwUVdERBzMwH4jOTY1DcgoNwD4LyfshTBIbkHjISBATkMSLPIhPzjMhxVMAmIRQbBS40cWwCTrTvWt+eAYSN2unUisABZu/f/P9rrW/tx0D5+/v5YLzr" +
  "dfjwwYMHDhzYt3ffvn17PT137961fRfEju3btm17661tGG9u3QofW98gsQWD+fxsvCH9Ofy/9U188nYS28jmMHbv9vTcu+/gwYOHIby8j3j7+PiSD/gH5e/n" +
  "S4C8Dh46hEAAsxc+gGf39u07duzatX37tgmBPFtle9wiw3oB0I4d29+Cl7SdvLztOwiQ596DsEcAOuLj5QUgBMPb513K358AeREgFAiJPBmBtuOzZTxEozff" +
  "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" +
  "8VC89LfE3aiLulmya3usf8ObP8V/VieStctC8YXHZF5m3jARkLgSQBjhAuAFAawt8Icuc8icMN+Zn0wpY6e/9Wpv0O/rWGdF8mVmSWRTtNs6jZ1NYnQ6Kx3t" +
  "Ns4eU5+srTMhmU63RZEtlcqjrTnofB5a5pE9KJ3tlDO5Km1OJNHjmWciAr1iwPcG85fhY8vnrI8rugevgTc+JXzNB0dRqRGhhkJNK0T/Ju8/QT8izKz3lX7N" +
  "it584kdoPPzqfaK2W7kD/bPzDVBLAwQAAAAACAAAACEAOrcxbNwAAADAAQAAKwAAAHJlcy9taXBtYXAtYW55ZHBpLXYyNi9pY19sYXVuY2hlcl9yb3VuZC54" +
  "bWyFUE1rAjEQfWO0Bj+ghx4EPepF0EDxULz0t8TdqIu6WbJre6x/w5s/xX9WJ5K1y0LxhcdkXmbeMBGQuBJAGOEC4AUBrC3why5zyJww35mfTCljp7/1am/Q" +
  "7+tYZ0XyZWZJZFO02zqNnU1idDorHe02zh5Tn6ytMyGZTrdFkS2VyqOtOeh8HlrmkT0one2UM7kqbU4k0eOZZyICvWLA9wbzl+Fjy+esjyu6B6+BNz4lfM0H" +
  "R1GpEaGGQk0rRP8m7z9BPyLMrPeVfs2K3nziR2g8/Op9orZbuQP9s/MNUEsDBAAAAAAAAAAAIQD+b9qU4AkAAOAJAAAOAAQAcmVzb3VyY2VzLmFyc2MAAAAA" +
  "AgAMAOAJAAABAAAAAQAcAEgDAAARAAAAAAAAAAABAABgAAAAAAAAAAAAAAAoAAAAVgAAAHsAAACrAAAA1gAAAPsAAAArAQAAVgEAAHwBAACtAQAA2QEAAAAC" +
  "AAAyAgAAXwIAAIcCAAC6AgAAJSVyZXMvbWlwbWFwLWFueWRwaS12MjYvaWNfbGF1bmNoZXIueG1sACsrcmVzL21pcG1hcC1hbnlkcGktdjI2L2ljX2xhdW5j" +
  "aGVyX3JvdW5kLnhtbAAiInJlcy9taXBtYXAtaGRwaS12NC9pY19sYXVuY2hlci5wbmcALS1yZXMvbWlwbWFwLWhkcGktdjQvaWNfbGF1bmNoZXJfZm9yZWdy" +
  "b3VuZC5wbmcAKChyZXMvbWlwbWFwLWhkcGktdjQvaWNfbGF1bmNoZXJfcm91bmQucG5nACIicmVzL21pcG1hcC1tZHBpLXY0L2ljX2xhdW5jaGVyLnBuZwAt" +
  "LXJlcy9taXBtYXAtbWRwaS12NC9pY19sYXVuY2hlcl9mb3JlZ3JvdW5kLnBuZwAoKHJlcy9taXBtYXAtbWRwaS12NC9pY19sYXVuY2hlcl9yb3VuZC5wbmcA" +
  "IyNyZXMvbWlwbWFwLXhoZHBpLXY0L2ljX2xhdW5jaGVyLnBuZwAuLnJlcy9taXBtYXAteGhkcGktdjQvaWNfbGF1bmNoZXJfZm9yZWdyb3VuZC5wbmcAKSly" +
  "ZXMvbWlwbWFwLXhoZHBpLXY0L2ljX2xhdW5jaGVyX3JvdW5kLnBuZwAkJHJlcy9taXBtYXAteHhoZHBpLXY0L2ljX2xhdW5jaGVyLnBuZwAvL3Jlcy9taXBt" +
  "YXAteHhoZHBpLXY0L2ljX2xhdW5jaGVyX2ZvcmVncm91bmQucG5nACoqcmVzL21pcG1hcC14eGhkcGktdjQvaWNfbGF1bmNoZXJfcm91bmQucG5nACUlcmVz" +
  "L21pcG1hcC14eHhoZHBpLXY0L2ljX2xhdW5jaGVyLnBuZwAwMHJlcy9taXBtYXAteHh4aGRwaS12NC9pY19sYXVuY2hlcl9mb3JlZ3JvdW5kLnBuZwArK3Jl" +
  "cy9taXBtYXAteHh4aGRwaS12NC9pY19sYXVuY2hlcl9yb3VuZC5wbmcAAAIgAYwGAAB/AAAAYwBvAG0ALgBiAG8AeABjAG8AbAB1AG0AbgAuAGEAcABwAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACABAAAAAAAAdAEAAAAAAAAAAAAAAQAcAFQAAAADAAAAAAAAAAAAAAAoAAAAAAAAAAAA" +
  "AAAOAAAAHgAAAAUAYwBvAGwAbwByAAAABgBtAGkAcABtAGEAcAAAAAUAcwB0AHkAbABlAAAAAQAcAJAAAAAFAAAAAAAAAAABAAAwAAAAAAAAAAAAAAAZAAAA" +
  "JwAAAEAAAABUAAAAFhZpY19sYXVuY2hlcl9iYWNrZ3JvdW5kAAsLaWNfbGF1bmNoZXIAFhZpY19sYXVuY2hlcl9mb3JlZ3JvdW5kABERaWNfbGF1bmNoZXJf" +
  "cm91bmQACAhBcHBUaGVtZQAAAgIQABQAAAABAAAAAQAAAAAAAAABAlQAaAAAAAEAAAABAAAAWAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAAAAAAIAAAdGBYW/wICEAAcAAAAAgAAAAMAAAAABQAAAAEAAAAFAAABAlQAkAAAAAIA" +
  "AAADAAAAYAAAAEAAAAAAAAAAAAAAAAAAoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAACAAAAAIAAAA" +
  "AQAAAAgAAAMFAAAACAAAAAIAAAAIAAADBgAAAAgAAAADAAAACAAAAwcAAAABAlQAkAAAAAIAAAADAAAAYAAAAEAAAAAAAAAAAAAAAAAA8AAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAACAAAAAIAAAAAQAAAAgAAAMCAAAACAAAAAIAAAAIAAADAwAAAAgAAAADAAAA" +
  "CAAAAwQAAAABAlQAkAAAAAIAAAADAAAAYAAAAEAAAAAAAAAAAAAAAAAAQAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAEAAAACAAAAAIAAAAAQAAAAgAAAMIAAAACAAAAAIAAAAIAAADCQAAAAgAAAADAAAACAAAAwoAAAABAlQAkAAAAAIAAAADAAAAYAAAAEAAAAAAAAAA" +
  "AAAAAAAA4AEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAACAAAAAIAAAAAQAAAAgAAAMLAAAACAAAAAIA" +
  "AAAIAAADDAAAAAgAAAADAAAACAAAAw0AAAABAlQAkAAAAAIAAAADAAAAYAAAAEAAAAAAAAAAAAAAAAAAgAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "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" +
  "x6plPpjAwSBrR8wr8rTU9WHEGlSrFogUYjSGJmUbwddHp/99534BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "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" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD4DwAAAAAAAEFQSyBTaWcgQmxvY2sg" +
  "NDJQSwECAAAAAAAACAAAACEAjaZO6IkEAADwDAAAEwAAAAAAAAAAAAAAAAAAAAAAQW5kcm9pZE1hbmlmZXN0LnhtbFBLAQIAAAAAAAAAAAAAIQB2gbJ9kAkA" +
  "AJAJAAAiAAAAAAAAAAAAAAAAALoEAAByZXMvbWlwbWFwLW1kcGktdjQvaWNfbGF1bmNoZXIucG5nUEsBAgAAAAAAAAAAAAAhAMGiAO+YEwAAmBMAAC0AAAAA" +
  "AAAAAAAAAAAAjA4AAHJlcy9taXBtYXAtbWRwaS12NC9pY19sYXVuY2hlcl9mb3JlZ3JvdW5kLnBuZ1BLAQIAAAAAAAAAAAAAIQDJ9sgZjggAAI4IAAAoAAAA" +
  "AAAAAAAAAAAAAHAiAAByZXMvbWlwbWFwLW1kcGktdjQvaWNfbGF1bmNoZXJfcm91bmQucG5nUEsBAgAAAAAAAAAAAAAhAB3yPx5jDwAAYw8AACIAAAAAAAAA" +
  "AAAAAAAARisAAHJlcy9taXBtYXAtaGRwaS12NC9pY19sYXVuY2hlci5wbmdQSwECAAAAAAAAAAAAACEARix330kiAABJIgAALQAAAAAAAAAAAAAAAADrOgAA" +
  "cmVzL21pcG1hcC1oZHBpLXY0L2ljX2xhdW5jaGVyX2ZvcmVncm91bmQucG5nUEsBAgAAAAAAAAAAAAAhAC2fcyVnDQAAZw0AACgAAAAAAAAAAAAAAAAAgV0A" +
  "AHJlcy9taXBtYXAtaGRwaS12NC9pY19sYXVuY2hlcl9yb3VuZC5wbmdQSwECAAAAAAAAAAAAACEAwkEHbDQWAAA0FgAAIwAAAAAAAAAAAAAAAAAvawAAcmVz" +
  "L21pcG1hcC14aGRwaS12NC9pY19sYXVuY2hlci5wbmdQSwECAAAAAAAAAAAAACEAumegKFU1AABVNQAALgAAAAAAAAAAAAAAAACkgQAAcmVzL21pcG1hcC14" +
  "aGRwaS12NC9pY19sYXVuY2hlcl9mb3JlZ3JvdW5kLnBuZ1BLAQIAAAAAAAAAAAAAIQAz4RIwRBMAAEQTAAApAAAAAAAAAAAAAAAAAEW3AAByZXMvbWlwbWFw" +
  "LXhoZHBpLXY0L2ljX2xhdW5jaGVyX3JvdW5kLnBuZ1BLAQIAAAAAAAAAAAAAIQARL+SoKigAACooAAAkAAAAAAAAAAAAAAAAANDKAAByZXMvbWlwbWFwLXh4" +
  "aGRwaS12NC9pY19sYXVuY2hlci5wbmdQSwECAAAAAAAAAAAAACEAGv5mv8ZmAADGZgAALwAAAAAAAAAAAAAAAAA+8wAAcmVzL21pcG1hcC14eGhkcGktdjQv" +
  "aWNfbGF1bmNoZXJfZm9yZWdyb3VuZC5wbmdQSwECAAAAAAAAAAAAACEAA3WouF0iAABdIgAAKgAAAAAAAAAAAAAAAABSWgEAcmVzL21pcG1hcC14eGhkcGkt" +
  "djQvaWNfbGF1bmNoZXJfcm91bmQucG5nUEsBAgAAAAAAAAAAAAAhAJLPNO7BPgAAwT4AACUAAAAAAAAAAAAAAAAA+XwBAHJlcy9taXBtYXAteHh4aGRwaS12" +
  "NC9pY19sYXVuY2hlci5wbmdQSwECAAAAAAAAAAAAACEA6rAKj76oAAC+qAAAMAAAAAAAAAAAAAAAAAD9uwEAcmVzL21pcG1hcC14eHhoZHBpLXY0L2ljX2xh" +
  "dW5jaGVyX2ZvcmVncm91bmQucG5nUEsBAgAAAAAAAAAAAAAhAALxNW1MNgAATDYAACsAAAAAAAAAAAAAAAAACmUCAHJlcy9taXBtYXAteHh4aGRwaS12NC9p" +
  "Y19sYXVuY2hlcl9yb3VuZC5wbmdQSwECAAAAAAAACAAAACEAOrcxbNwAAADAAQAAJQAAAAAAAAAAAAAAAACgmwIAcmVzL21pcG1hcC1hbnlkcGktdjI2L2lj" +
  "X2xhdW5jaGVyLnhtbFBLAQIAAAAAAAAIAAAAIQA6tzFs3AAAAMABAAArAAAAAAAAAAAAAAAAAL+cAgByZXMvbWlwbWFwLWFueWRwaS12MjYvaWNfbGF1bmNo" +
  "ZXJfcm91bmQueG1sUEsBAgAAAAAAAAAAAAAhAP5v2pTgCQAA4AkAAA4AAAAAAAAAAAAAAAAA5J0CAHJlc291cmNlcy5hcnNjUEsBAh4DFAAAAAgATIKaXVgi" +
  "p0IRIAAAGD4AAAsAGAAAAAAAAAAAALCB9KcCAGNsYXNzZXMuZGV4VVQFAAPQ6C9rdXgLAAEEAAAAAAQAAAAAUEsBAhQAFAAACAgATIKaXVTPKCPjAwAAGQkA" +
  "ABQAAAAAAAAAAAAAAAAASsgCAE1FVEEtSU5GL0FORFJPSURELlNGUEsBAhQAFAAACAgATIKaXXrs+O4tBAAA3QQAABUAAAAAAAAAAAAAAAAAX8wCAE1FVEEt" +
  "SU5GL0FORFJPSURELlJTQVBLAQIUABQAAAgIAEyCml3YyTRgbgMAAJoIAAAUAAAAAAAAAAAAAAAAAL/QAgBNRVRBLUlORi9NQU5JRkVTVC5NRlBLBQYAAAAA" +
  "FwAXAFgHAAAA8AIAAAA=";
var worker_default = {
  async scheduled(controller, env, ctx) {
    const task = runExternalBackup(env, "cron");
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(task);
    else await task;
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      if (url.pathname === "/rasin-saze.apk") {
        const bin = atob(APK_3_2_B64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Response(bytes, { headers: { "content-type": "application/vnd.android.package-archive", "content-disposition": 'attachment; filename="rasin-saze.apk"', "cache-control": "no-cache", "x-content-type-options": "nosniff" } });
      }
      if (ICON_PNGS[url.pathname]) {
        const bin = atob(ICON_PNGS[url.pathname]);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Response(bytes, { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" } });
      }
      const res = await env.ASSETS.fetch(request);
      const h = new Headers(res.headers);
      if (url.searchParams.has("v") && /\.(js|css|svg|webmanifest)$/.test(url.pathname))
        h.set("cache-control", "public, max-age=31536000, immutable");
      else if (url.pathname === "/sw.js" || url.pathname === "/" || url.pathname.endsWith(".html"))
        h.set("cache-control", "no-cache");
      else if (url.pathname.endsWith(".apk"))
        h.set("cache-control", "public, max-age=3600");
      else if (/\.(js|css|svg|webmanifest|png|ico)$/.test(url.pathname))
        h.set("cache-control", "public, max-age=86400");
      // Safeguard: always send the correct Content-Type for static assets,
      // even if the asset store returns none or a wrong type (e.g. text/plain).
      if (res.status !== 304) {
        const ctPath = url.pathname;
        const servedType = (res.headers.get("content-type") || "").toLowerCase();
        let forcedType = null;
        if (ctPath === "/" || ctPath.endsWith("/") || ctPath.endsWith(".html")) forcedType = "text/html; charset=utf-8";
        else if (ctPath.endsWith(".js") || ctPath.endsWith(".mjs")) forcedType = "application/javascript; charset=utf-8";
        else if (ctPath.endsWith(".css")) forcedType = "text/css; charset=utf-8";
        else if (ctPath.endsWith(".svg")) forcedType = "image/svg+xml";
        else if (ctPath.endsWith(".png")) forcedType = "image/png";
        else if (ctPath.endsWith(".webmanifest")) forcedType = "application/manifest+json";
        else if (ctPath.endsWith(".woff2")) forcedType = "font/woff2";
        else if (ctPath.endsWith(".woff")) forcedType = "font/woff";
        else if (ctPath.endsWith(".ico")) forcedType = "image/x-icon";
        else if (ctPath.endsWith(".json")) forcedType = "application/json; charset=utf-8";
        else if (ctPath.endsWith(".apk")) { forcedType = "application/vnd.android.package-archive"; h.set("content-disposition", 'attachment; filename="rasin-saze.apk"'); }
        else if (!/\.[a-z0-9]+$/i.test(ctPath) && (res.ok || res.status === 404)) forcedType = "text/html; charset=utf-8"; // SPA fallback route
        if (forcedType) h.set("content-type", forcedType);
        else if (!servedType) h.set("content-type", "application/octet-stream");
      }
      h.set("x-content-type-options", "nosniff");
      h.set("referrer-policy", "no-referrer");
      h.set("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; frame-ancestors 'none';");
      return new Response(res.body, { status: res.status, headers: h });
    }
    try {
      if (url.pathname === "/api/app-version" && request.method === "GET") {
        // Public, cache-free shell version so the page (including the APK
        // WebView, where service-worker updates may not fire) can show the
        // in-app update banner when a newer deploy is live.
        return json({ version: "58", apkUrl: "/rasin-saze.apk", apkVersion: "3.2" });
      }
      if (url.pathname === "/api/auth/status" && request.method === "GET") {
        const needsSetup = await setupRequired(env);
        let me = null;
        try {
          me = publicUser((await sessionUser(request, env, { allowMustChange: true })).user);
        } catch {
        }
        return json({
          setupRequired: needsSetup,
          authenticated: !!me,
          me,
          ...needsSetup ? { adminEmail: adminEmail(env) } : {}
        });
      }
      if (url.pathname === "/api/auth/setup" && request.method === "POST") {
        requireSameOrigin(request, url, env);
        const body = await readJson(request);
        const email2 = normalizeUsername(body.email);
        const key = await attemptKey(request, email2);
        await checkLoginLock(env, key);
        if (!await setupRequired(env) || email2 !== adminEmail(env)) {
          await recordLoginFailure(env, key);
          throw httpError("\u0633\u0627\u062E\u062A \u062D\u0633\u0627\u0628 \u0645\u062F\u06CC\u0631 \u062F\u0631 \u062F\u0633\u062A\u0631\u0633 \u0646\u06CC\u0633\u062A", 403, "SETUP_CLOSED");
        }
        const setupCtx = { username: email2, email: email2, role: "admin" };
        const hashed = await hashPassword(validatePassword(body.password, setupCtx), PASSWORD_ITERATIONS, setupCtx);
        const t = now();
        let user2 = null;
        const existing = await env.DB.prepare("SELECT * FROM users WHERE email=?").bind(email2).first();
        try {
          if (existing) {
            if (existing.role !== "admin" || existing.password_hash) throw httpError("\u0633\u0627\u062E\u062A \u062D\u0633\u0627\u0628 \u0645\u062F\u06CC\u0631 \u062F\u0631 \u062F\u0633\u062A\u0631\u0633 \u0646\u06CC\u0633\u062A", 403, "SETUP_CLOSED");
            const r = await env.DB.prepare(`UPDATE users SET display_name=?,is_active=1,password_hash=?,password_salt=?,password_iterations=?,password_updated_at=?,must_change_password=0,updated_at=?
              WHERE id=? AND password_hash IS NULL`).bind(env.ADMIN_NAME || existing.display_name || "\u0645\u062F\u06CC\u0631", hashed.password_hash, hashed.password_salt, hashed.password_iterations, t, t, existing.id).run();
            if (!r.meta?.changes) throw httpError("\u0633\u0627\u062E\u062A \u062D\u0633\u0627\u0628 \u0645\u062F\u06CC\u0631 \u062F\u0631 \u062F\u0633\u062A\u0631\u0633 \u0646\u06CC\u0633\u062A", 403, "SETUP_CLOSED");
          } else {
            await env.DB.prepare(`INSERT INTO users(id,email,display_name,role,partner_slot,is_active,password_hash,password_salt,password_iterations,password_updated_at,must_change_password,created_at,updated_at)
              VALUES(?,?,?,?,1,1,?,?,?,?,0,?,?)`).bind(uid(), email2, env.ADMIN_NAME || "\u0645\u062F\u06CC\u0631", "admin", hashed.password_hash, hashed.password_salt, hashed.password_iterations, t, t, t).run();
          }
        } catch (e) {
          if (String(e.message).includes("UNIQUE")) throw httpError("\u0633\u0627\u062E\u062A \u062D\u0633\u0627\u0628 \u0645\u062F\u06CC\u0631 \u062F\u0631 \u062F\u0633\u062A\u0631\u0633 \u0646\u06CC\u0633\u062A", 403, "SETUP_CLOSED");
          throw e;
        }
        user2 = await env.DB.prepare("SELECT * FROM users WHERE email=?").bind(email2).first();
        await clearLoginFailures(env, key);
        await event(env, user2, "auth.setup", "");
        const token = await createSession(env, user2.id);
        return json({ ok: true, me: publicUser(user2) }, 200, { "set-cookie": sessionCookie(token) });
      }
      if (url.pathname === "/api/auth/login" && request.method === "POST") {
        requireSameOrigin(request, url, env);
        await ensureUsernameColumn(env);
        const body = await readJson(request);
        const email2 = normalizeUsername(body.email ?? body.username);
        const key = await attemptKey(request, email2);
        await checkLoginLock(env, key);
        const user2 = await env.DB.prepare("SELECT * FROM users WHERE lower(email)=? OR lower(username)=?").bind(email2, email2).first();
        if (user2) await checkUserLoginLock(env, user2.id);
        const ok = await verifyPassword(body.password, user2);
        if (!user2 || !user2.is_active || !ok) {
          await recordLoginFailure(env, key);
          if (user2) await recordUserLoginFailure(env, user2.id);
          throw httpError("\u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC \u06CC\u0627 \u0631\u0645\u0632 \u0627\u0634\u062A\u0628\u0627\u0647 \u0627\u0633\u062A", 401, "BAD_CREDENTIALS");
        }
        await clearLoginFailures(env, key);
        await clearUserLoginFailures(env, user2.id);
        await event(env, user2, "auth.login", "");
        const token = await createSession(env, user2.id);
        return json({ ok: true, me: publicUser(user2) }, 200, { "set-cookie": sessionCookie(token) });
      }
      
      if (url.pathname === "/api/auth/login-pin" && request.method === "POST") {
        requireSameOrigin(request, url, env);
        await Promise.all([ensureUsernameColumn(env), ensurePinColumns(env)]);
        const body = await readJson(request);
        const username = normalizeUsername(body.username ?? body.email);
        const key = await attemptKey(request, "pin:" + username);
        await checkLoginLock(env, key);
        const user2 = username ? await env.DB.prepare("SELECT * FROM users WHERE lower(email)=? OR lower(username)=?").bind(username, username).first() : null;
        if (user2) await checkPinLock(env, user2.id);
        const pin = normalizePasswordDigits(String(body.pin ?? "")).trim();
        const ok = /^\d{5}$/.test(pin) && await verifyPin(pin, user2);
        if (!user2 || !user2.is_active || !ok) {
          await recordLoginFailure(env, key);
          if (user2) await recordPinFailure(env, user2.id);
          throw httpError("نام کاربری یا پین اشتباه است", 401, "BAD_CREDENTIALS");
        }
        await clearLoginFailures(env, key);
        await clearPinFailures(env, user2.id);
        await event(env, user2, "auth.loginPin", "");
        const token = await createSession(env, user2.id);
        return json({ ok: true, me: publicUser(user2) }, 200, { "set-cookie": sessionCookie(token) });
      }
      if (url.pathname === "/api/auth/set-pin" && request.method === "POST") {
        requireSameOrigin(request, url, env);
        await ensurePinColumns(env);
        const { user: user2 } = await sessionUser(request, env, { allowMustChange: true });
        const pwKey = await pwChangeAttemptKey(request, user2.id);
        await checkLoginLock(env, pwKey, "تلاش‌های ناموفق زیاد بوده است؛ چند دقیقه بعد دوباره امتحان کنید", "PWCHANGE_LOCKED");
        const body = await readJson(request);
        if (!await verifyPassword(body.currentPassword ?? body.current_password, user2)) {
          await recordLoginFailure(env, pwKey);
          throw httpError("رمز فعلی اشتباه است", 401, "BAD_CREDENTIALS");
        }
        const pin = validatePin(body.pin);
        await setUserPin(env, user2.id, pin);
        await clearLoginFailures(env, pwKey);
        await event(env, user2, "auth.pinSet", "");
        const fresh = await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(user2.id).first();
        return json({ ok: true, me: publicUser(fresh) });
      }
      if (url.pathname === "/api/auth/admin-set-pin" && request.method === "POST") {
        requireSameOrigin(request, url, env);
        await ensurePinColumns(env);
        const { user: actor } = await sessionUser(request, env);
        requireRole(actor, ["admin"]);
        const body = await readJson(request);
        const target = await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(String(body.userId || "")).first();
        if (!target) throw httpError("کاربر پیدا نشد", 404);
        if (isPrimaryOwner(target, env) && target.id !== actor.id)
          throw httpError("پین مدیر اصلی را فقط خودش می‌تواند تغییر دهد", 403);
        const pin = validatePin(body.pin);
        await setUserPin(env, target.id, pin);
        await event(env, actor, "auth.adminPinSet", target.email);
        return json({ ok: true });
      }
      if (url.pathname === "/api/auth/logout" && request.method === "POST") {
        requireSameOrigin(request, url, env);
        try {
          const { user: user2, sessionId } = await sessionUser(request, env, { allowMustChange: true });
          if (sessionId) await env.DB.prepare("DELETE FROM sessions WHERE id=?").bind(sessionId).run();
          await event(env, user2, "auth.logout", "").catch(() => {
          });
        } catch {
        }
        return json({ ok: true }, 200, { "set-cookie": clearSessionCookie() });
      }
      if (url.pathname === "/api/auth/change-password" && request.method === "POST") {
        requireSameOrigin(request, url, env);
        const { user: user2, sessionId } = await sessionUser(request, env, { allowMustChange: true });
        const pwKey = await pwChangeAttemptKey(request, user2.id);
        await checkLoginLock(env, pwKey, "تلاش‌های تغییر رمز زیاد بوده است؛ چند دقیقه بعد دوباره امتحان کنید", "PWCHANGE_LOCKED");
        const body = await readJson(request);
        const currentPassword = body.currentPassword ?? body.current_password;
        const newPassword = body.newPassword ?? body.new_password;
        if (!await verifyPassword(currentPassword, user2)) {
          await recordLoginFailure(env, pwKey);
          throw httpError("رمز فعلی اشتباه است", 401, "BAD_CREDENTIALS");
        }
        const next = validatePassword(newPassword, { username: user2.username, email: user2.email, role: user2.role });
        if (next === String(currentPassword || "")) throw httpError("رمز جدید باید با رمز فعلی فرق داشته باشد", 400);
        const hashed = await hashPassword(next);
        const t = now();
        await env.DB.batch([
          env.DB.prepare(`UPDATE users SET password_hash=?,password_salt=?,password_iterations=?,password_updated_at=?,must_change_password=0,updated_at=? WHERE id=?`).bind(hashed.password_hash, hashed.password_salt, hashed.password_iterations, t, t, user2.id),
          ...sessionId ? [env.DB.prepare("DELETE FROM sessions WHERE user_id=? AND id<>?").bind(user2.id, sessionId)] : []
        ]);
        await clearLoginFailures(env, pwKey);
        await event(env, user2, "auth.changePassword", "");
        return json({ ok: true });
      }
      const { user, sessionId } = await sessionUser(request, env);
      const email = user.email;
      if (url.pathname === "/api/state" && request.method === "GET") return json(await getState(env, user));
      if (url.pathname.startsWith("/api/push/")) {
        requireRole(user, ["admin", "editor", "viewer"]);
        if (url.pathname === "/api/push/status" && request.method === "GET") {
          return json({ ok: true, push: await getPushStatus(env, user) });
        }
        if (request.method === "POST") {
          requireSameOrigin(request, url, env);
          const body = await readJson(request).catch(() => ({}));
          if (url.pathname === "/api/push/subscribe") {
            return json({ ok: true, ...(await savePushSubscription(env, user, body, request.headers.get("user-agent") || "")) });
          }
          if (url.pathname === "/api/push/unsubscribe") {
            return json({ ok: true, ...(await removePushSubscription(env, user, body)) });
          }
          if (url.pathname === "/api/push/test") {
            const sent = await sendPushNotification(env, {
              title: "اعلان آزمایشی رصین سازه",
              body: "اعلان‌ها روی این دستگاه فعال است؛ حتی وقتی برنامه بسته باشد پیام می‌رسد.",
              url: "/#settings",
              tag: "push-test"
            }, { onlyUserId: user.id });
            return json({ ok: true, ...sent });
          }
        }
        return json({ error: "مسیر پیدا نشد" }, 404);
      }
      const mColPhotoPost = /^\/api\/columns\/([^/]+)\/photos$/.exec(url.pathname);
      if (mColPhotoPost && request.method === "POST") {
        requireSameOrigin(request, url, env);
        requireRole(user, ["admin", "editor"]);
        await ensureColumnPhotosTable(env);
        const columnId = decodeURIComponent(mColPhotoPost[1]);
        const col = await env.DB.prepare("SELECT id FROM box_columns WHERE id=? AND deleted_at IS NULL").bind(columnId).first();
        if (!col) throw httpError("ستون پیدا نشد", 404);
        const body = await readJson(request, JSON_BODY_LARGE_LIMIT);
        let raw = String(body.dataBase64 || "").trim();
        let mimeType = String(body.mimeType || "").trim().toLowerCase();
        const dataUrlMatch = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/is.exec(raw);
        if (dataUrlMatch) {
          if (!mimeType) mimeType = dataUrlMatch[1].toLowerCase();
          raw = dataUrlMatch[2];
        }
        if (mimeType === "image/jpg") mimeType = "image/jpeg";
        if (!ALLOWED_PHOTO_MIMES.has(mimeType)) throw httpError("فرمت عکس پشتیبانی نمی‌شود (فقط JPG، PNG یا WebP)", 400);
        const { bytes, clean } = base64ToBytes(raw);
        if (!bytes.byteLength) throw httpError("فایل عکس خالی است", 400);
        if (bytes.byteLength > MAX_PHOTO_BYTES) throw httpError("حجم عکس پس از فشرده‌سازی بیش از حد مجاز است (حداکثر ۹۵۰ کیلوبایت)", 413);
        const id = uid();
        const ts = new Date().toISOString();
        let storageType = "d1";
        let r2Key = null;
        let dataBase64 = clean;
        if (env.PHOTOS_R2) {
          r2Key = "columns/" + columnId + "/" + id;
          await env.PHOTOS_R2.put(r2Key, bytes, { httpMetadata: { contentType: mimeType } });
          storageType = "r2";
          dataBase64 = null;
        }
        await env.DB.prepare(
          "INSERT INTO column_photos(id,column_id,storage_type,r2_key,mime_type,data_base64,size_bytes,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?)"
        ).bind(id, columnId, storageType, r2Key, mimeType, dataBase64, bytes.byteLength, ts, user.email).run();
        await event(env, user, "column.photo.upload", columnId + ":" + id).catch(() => {});
        return json({ ok: true, photo: { id, columnId, url: "/api/column-photos/" + id, mimeType, sizeBytes: bytes.byteLength, createdAt: ts } }, 201);
      }
      const mColPhotoItem = /^\/api\/column-photos\/([^/]+)$/.exec(url.pathname);
      if (mColPhotoItem && request.method === "GET") {
        await ensureColumnPhotosTable(env);
        const photoId = decodeURIComponent(mColPhotoItem[1]);
        const ph = await env.DB.prepare("SELECT id, storage_type, r2_key, mime_type, data_base64 FROM column_photos WHERE id=?").bind(photoId).first();
        if (!ph) throw httpError("عکس پیدا نشد", 404);
        if (ph.storage_type === "r2" && env.PHOTOS_R2 && ph.r2_key) {
          const obj = await env.PHOTOS_R2.get(ph.r2_key);
          if (!obj) throw httpError("عکس پیدا نشد", 404);
          return new Response(obj.body, {
            status: 200,
            headers: { "content-type": ph.mime_type || "image/jpeg", "cache-control": "no-store", "x-content-type-options": "nosniff" }
          });
        }
        if (!ph.data_base64) throw httpError("عکس پیدا نشد", 404);
        const { bytes } = base64ToBytes(ph.data_base64);
        return new Response(bytes, {
          status: 200,
          headers: { "content-type": ph.mime_type || "image/jpeg", "cache-control": "no-store", "x-content-type-options": "nosniff" }
        });
      }
      if (mColPhotoItem && request.method === "DELETE") {
        requireSameOrigin(request, url, env);
        requireRole(user, ["admin"]);
        await ensureColumnPhotosTable(env);
        const photoId = decodeURIComponent(mColPhotoItem[1]);
        const ph = await env.DB.prepare("SELECT id, column_id, r2_key FROM column_photos WHERE id=?").bind(photoId).first();
        if (!ph) throw httpError("عکس پیدا نشد", 404);
        if (ph.r2_key && env.PHOTOS_R2) await env.PHOTOS_R2.delete(ph.r2_key).catch(() => {});
        await env.DB.prepare("DELETE FROM column_photos WHERE id=?").bind(photoId).run();
        await event(env, user, "column.photo.delete", ph.column_id + ":" + photoId).catch(() => {});
        return json({ ok: true, id: photoId });
      }
      if (url.pathname === "/api/support/tickets" && request.method === "GET") {
        await ensureSupportTicketsTable(env);
        const q = user.role === "admin"
          ? env.DB.prepare("SELECT * FROM support_tickets ORDER BY id DESC LIMIT 200")
          : env.DB.prepare("SELECT * FROM support_tickets WHERE user_id=? ORDER BY id DESC LIMIT 200").bind(user.id);
        const r = await q.all();
        return json({ ok: true, tickets: r.results || [] });
      }
      if (url.pathname === "/api/support/tickets" && request.method === "POST") {
        requireSameOrigin(request, url, env);
        await ensureSupportTicketsTable(env);
        const body = await readJson(request);
        const { subject, message, category } = validateSupportTicketInput(body);
        const ts = new Date().toISOString();
        const r = await env.DB.prepare(
          "INSERT INTO support_tickets(user_id,user_name,user_email,category,subject,message,status,admin_reply,replied_by,created_at,updated_at) VALUES(?,?,?,?,?,?,'open','','',?,?)"
        ).bind(user.id, user.display_name || user.email, user.email, category, subject, message, ts, ts).run();
        const ticket = await env.DB.prepare("SELECT * FROM support_tickets WHERE id=?").bind(r.meta?.last_row_id).first();
        await event(env, user, "support.ticket.create", subject.slice(0, 120)).catch(() => {});
        return json({ ok: true, ticket }, 201);
      }
      if (url.pathname === "/api/support/tickets/update" && request.method === "POST") {
        requireSameOrigin(request, url, env);
        requireRole(user, ["admin"]);
        await ensureSupportTicketsTable(env);
        const body = await readJson(request);
        const { id, status, admin_reply } = validateSupportTicketUpdate(body);
        const existing = await env.DB.prepare("SELECT id FROM support_tickets WHERE id=?").bind(id).first();
        if (!existing) throw httpError("تیکت پیدا نشد", 404);
        const ts = new Date().toISOString();
        await env.DB.prepare(
          "UPDATE support_tickets SET status=?, admin_reply=?, replied_by=?, updated_at=? WHERE id=?"
        ).bind(status, admin_reply, user.display_name || user.email, ts, id).run();
        const ticket = await env.DB.prepare("SELECT * FROM support_tickets WHERE id=?").bind(id).first();
        await event(env, user, "support.ticket.update", "#" + id + ":" + status).catch(() => {});
        return json({ ok: true, ticket });
      }
      if (url.pathname.startsWith("/api/backups/") && url.pathname.endsWith("/download")) {
        requireRole(user, ["admin"]);
        const id = url.pathname.split("/")[3];
        const b = await env.DB.prepare("SELECT * FROM backups WHERE id=?").bind(id).first();
        if (!b) return json({ error: "\u067E\u0634\u062A\u06CC\u0628\u0627\u0646 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F" }, 404);
        return new Response(b.payload, { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="box-backup-${b.created_at}.json"`, "cache-control": "no-store", "x-content-type-options": "nosniff" } });
      }
      if (url.pathname === "/api/action" && request.method === "POST") {
        requireSameOrigin(request, url, env);
        const key = request.headers.get("idempotency-key");
        const body = await readJson(request, JSON_BODY_LARGE_LIMIT);
        if (body && typeof body === "object" && body.type !== "backup.restore") {
          const actionBytes = new TextEncoder().encode(JSON.stringify(body)).byteLength;
          if (actionBytes > JSON_BODY_LIMIT) throw httpError(BODY_TOO_LARGE_MSG, 413, "PAYLOAD_TOO_LARGE");
        }
        await validateActionPayload(env, body && body.type, body && body.payload);
        const reqHash = await sha256Base64Url(JSON.stringify(body));
        if (key) {
          const old = await env.DB.prepare("SELECT response, created_at FROM idempotency_keys WHERE actor_email=? AND key=?").bind(email, key).first();
          if (old) {
            const saved = JSON.parse(old.response);
            if (saved.hash !== reqHash) return json({ error: "\u06A9\u0644\u06CC\u062F \u062B\u0628\u062A \u062A\u06A9\u0631\u0627\u0631\u06CC \u0628\u0627 \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u062F\u06CC\u06AF\u0631\u06CC \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0634\u062F\u0647 \u0627\u0633\u062A" }, 409);
            if (saved.pending) {
              if (now() - Number(old.created_at || 0) <= 6e4) {
                return json({ error: "\u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0642\u0628\u0644\u06CC \u0647\u0646\u0648\u0632 \u062F\u0631 \u062D\u0627\u0644 \u0627\u0646\u062C\u0627\u0645 \u0627\u0633\u062A\u061B \u0686\u0646\u062F \u0644\u062D\u0638\u0647 \u0628\u0639\u062F \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F" }, 409);
              }
              await env.DB.prepare("DELETE FROM idempotency_keys WHERE actor_email=? AND key=?").bind(email, key).run();
            } else {
              return json(saved.response);
            }
          }
          await env.DB.prepare("INSERT INTO idempotency_keys(actor_email,key,response,created_at) VALUES(?,?,?,?)").bind(email, key, JSON.stringify({ hash: reqHash, pending: true }), now()).run();
          if (Math.random() < 0.05) await env.DB.prepare("DELETE FROM idempotency_keys WHERE created_at < ?").bind(now() - 7 * 864e5).run().catch(() => {});
        }
        let result;
        try {
          result = await doAction(env, user, body.type, body.payload || {}, sessionId);
        } catch (e) {
          if (key) await env.DB.prepare("DELETE FROM idempotency_keys WHERE actor_email=? AND key=?").bind(email, key).run().catch(() => {
          });
          throw e;
        }
        await event(env, user, body.type, JSON.stringify(redactSecrets(body.payload || {})).slice(0, 300));
        if (body.type === "column.create" || body.type === "attendance.upsert") {
          const pushTask = (body.type === "column.create"
            ? notifyColumnCreated(env, user, { code: body.payload && body.payload.code, projectId: body.payload && body.payload.project_id, weightKg: body.payload && body.payload.weight_kg })
            : notifyAttendance(env, user, { partnerSlot: body.payload && body.payload.partner_slot, status: body.payload && body.payload.status, attDate: body.payload && body.payload.att_date })
          ).catch((e) => console.error("push notify failed", e && e.message));
          if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(pushTask);
          else await pushTask;
        }
        if (body.type !== "backup.restore") {
          // Auto-backup runs in the background so the action response (e.g.
          // registering a column) never waits for a full database dump.
          const backupTask = snapshot(env, "auto").catch((e) => {
            console.error("backup failed", e.message);
          });
          if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(backupTask);
          else await backupTask;
        }
        const response = { ok: true, result };
        if (key) await env.DB.prepare("UPDATE idempotency_keys SET response=? WHERE actor_email=? AND key=?").bind(JSON.stringify({ hash: reqHash, response }), email, key).run();
        return json(response);
      }
      return json({ error: "\u0645\u0633\u06CC\u0631 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F" }, 404);
    } catch (e) {
      const extra = {};
      if (e.code === "AUTH_REQUIRED" && url.pathname === "/api/state") {
        try {
          extra.setupRequired = await setupRequired(env);
          if (extra.setupRequired) extra.adminEmail = adminEmail(env);
        } catch {
        }
      }
      // v39: never leak internal error details on 5xx; intentional 4xx messages are kept.
      const errStatus = Number(e && e.status) || 500;
      if (errStatus >= 500) {
        console.error("request failed", request.method, url.pathname, e && e.stack || e && e.message || e);
        return json({ error: "خطای داخلی سرور؛ لطفاً دوباره تلاش کنید", code: e && e.code || null }, 500);
      }
      return json({ error: e.message || "\u062E\u0637\u0627\u06CC \u0633\u0631\u0648\u0631", code: e.code || null, ...extra }, errStatus, e.code === "AUTH_REQUIRED" ? { "set-cookie": clearSessionCookie() } : {});
    }
  }
};
// v36: add safe security headers to every response. CSP (including the existing
// script-src 'unsafe-inline') is intentionally left unchanged.
function withSecurityHeaders(res) {
  const h = new Headers(res.headers);
  h.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  h.set("x-frame-options", "DENY");
  h.set("permissions-policy", "camera=(self), microphone=(), geolocation=()");
  h.set("x-content-type-options", "nosniff");
  h.set("referrer-policy", "no-referrer");
  h.set("content-security-policy-report-only", "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
__name(withSecurityHeaders, "withSecurityHeaders");
var worker_secure = {
  async scheduled(controller, env, ctx) {
    return worker_default.scheduled(controller, env, ctx);
  },
  async fetch(request, env, ctx) {
    let secured = withSecurityHeaders(await worker_default.fetch(request, env, ctx));
    const contentType = secured.headers.get("content-type") || "";
    if (secured.status === 200 && contentType.includes("text/html") && request.method === "GET") {
      const html = await secured.text();
      const enhanced = html.includes("</head>") ? html.replace("</head>", "<style id=\"rs-motion-theme\">\n:root{--rs-violet:#7a36ea;--rs-motion:cubic-bezier(.16,1,.3,1);--rs-glow:0 12px 34px rgba(100,48,190,.18)}\nhtml{scroll-behavior:smooth}\nbody{position:relative;isolation:isolate}\nbody:before{content:\"\";position:fixed;inset:-40%;z-index:-2;pointer-events:none;background:radial-gradient(ellipse at 12% 18%,rgba(122,54,234,.22),transparent 38%),radial-gradient(ellipse at 85% 72%,rgba(65,118,255,.16),transparent 40%),radial-gradient(ellipse at 52% 48%,rgba(183,125,255,.08),transparent 48%);animation:rs-ambient 15s ease-in-out infinite alternate}\nbody:after{content:\"\";position:fixed;inset:0;z-index:-1;pointer-events:none;opacity:.12;background-image:radial-gradient(rgba(122,54,234,.25) .65px,transparent .65px);background-size:22px 22px;mask-image:linear-gradient(to bottom,black,transparent 85%)}\n@keyframes rs-ambient{0%{transform:translate3d(-2%,-1%,0) scale(1) rotate(0)}100%{transform:translate3d(2%,1.5%,0) scale(1.08) rotate(2deg)}}\n@keyframes rs-enter{0%{opacity:0;transform:translate3d(0,22px,0) scale(.985);filter:blur(4px)}100%{opacity:1;transform:translate3d(0,0,0) scale(1);filter:blur(0)}}\n@keyframes rs-shimmer{0%{transform:translateX(-140%) skewX(-18deg)}100%{transform:translateX(240%) skewX(-18deg)}}\n@keyframes rs-ring{0%{box-shadow:0 0 0 0 rgba(122,54,234,.28)}70%{box-shadow:0 0 0 9px rgba(122,54,234,0)}100%{box-shadow:0 0 0 0 rgba(122,54,234,0)}}\n@keyframes rs-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}\n@keyframes rs-gradient{0%{background-position:0% 50%}100%{background-position:100% 50%}}\n@keyframes rs-spin{to{transform:rotate(360deg)}}\nmain,.page,.page-content,.app-content{animation:rs-enter .65s var(--rs-motion) both}\n.card,.tool-card,.kpi-card,.stat-card,.menu-card,.dashboard-card,.panel,.section-card{position:relative;isolation:isolate;animation:rs-enter .7s var(--rs-motion) both;transition:transform .35s var(--rs-motion),box-shadow .35s ease,border-color .35s ease}\n.card:nth-of-type(2),.tool-card:nth-of-type(2),.kpi-card:nth-of-type(2),.menu-card:nth-of-type(2){animation-delay:.06s}\n.card:nth-of-type(3),.tool-card:nth-of-type(3),.kpi-card:nth-of-type(3),.menu-card:nth-of-type(3){animation-delay:.12s}\n.card:nth-of-type(4),.tool-card:nth-of-type(4),.kpi-card:nth-of-type(4),.menu-card:nth-of-type(4){animation-delay:.18s}\n@media(hover:hover){.card:hover,.tool-card:hover,.kpi-card:hover,.stat-card:hover,.menu-card:hover,.dashboard-card:hover,.panel:hover,.section-card:hover{transform:translateY(-5px) scale(1.008);box-shadow:var(--rs-glow);border-color:rgba(122,54,234,.24)}}\nbutton,.btn,[role=\"button\"],a.btn{position:relative;overflow:hidden;isolation:isolate;transition:transform .24s var(--rs-motion),box-shadow .28s ease,filter .28s ease;transform:translateZ(0)}\nbutton:before,.btn:before,a.btn:before{content:\"\";position:absolute;inset:-20% auto -20% -60%;width:38%;pointer-events:none;background:linear-gradient(100deg,transparent,rgba(255,255,255,.34),transparent);transform:skewX(-18deg);opacity:0}\n@media(hover:hover){button:hover:before,.btn:hover:before,a.btn:hover:before{opacity:1;animation:rs-shimmer .8s ease}}\n@media(hover:hover){button:hover,.btn:hover,[role=\"button\"]:hover,a.btn:hover{transform:translateY(-2px);filter:brightness(1.06);box-shadow:0 9px 24px rgba(86,42,160,.2)}}\nbutton:active,.btn:active,[role=\"button\"]:active,a.btn:active{transform:scale(.955);filter:brightness(.98)}\nbutton:focus-visible,.btn:focus-visible,[role=\"button\"]:focus-visible,a:focus-visible{outline:2px solid rgba(122,54,234,.72);outline-offset:3px}\nnav a,nav button,[role=\"tab\"]{transition:color .25s ease,background .25s ease,transform .25s var(--rs-motion)}\nnav a:active,nav button:active,[role=\"tab\"]:active{transform:scale(.94)}\nsvg{transition:transform .3s var(--rs-motion),filter .3s ease}\n@media(hover:hover){button:hover svg,.btn:hover svg,nav a:hover svg{transform:scale(1.12);filter:drop-shadow(0 2px 5px rgba(122,54,234,.24))}}\n.badge,.chip,.status-badge{animation:rs-enter .5s var(--rs-motion) both}\ninput,select,textarea{transition:border-color .22s ease,box-shadow .22s ease,background .22s ease}\ninput:focus,select:focus,textarea:focus{box-shadow:0 0 0 4px rgba(122,54,234,.11)!important}\n.progress-bar,.progress-fill,[role=\"progressbar\"]{transition:width 1s var(--rs-motion),transform .3s ease}\n[aria-busy=\"true\"],.loading,.spinner{animation:rs-ring 1.8s ease-out infinite}\n.modal,.dialog,.sheet,.bottom-sheet{animation:rs-enter .38s var(--rs-motion) both}\n@media(prefers-reduced-motion:reduce){*,*:before,*:after{scroll-behavior:auto!important;animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}\n\n/* RS premium motion layer v75 */\n:root{--rs-motion:cubic-bezier(.16,1,.3,1)}\nbody:before{background:radial-gradient(ellipse at 12% 18%,rgba(142,72,255,.34),transparent 38%),radial-gradient(ellipse at 86% 76%,rgba(55,132,255,.27),transparent 42%),radial-gradient(ellipse at 50% 50%,rgba(218,128,255,.15),transparent 52%);animation:rs-ambient 9s ease-in-out infinite alternate,rs-hue 18s linear infinite}\n@keyframes rs-hue{0%,100%{filter:hue-rotate(0deg) saturate(1.05)}50%{filter:hue-rotate(24deg) saturate(1.3)}}\n@keyframes rs-borderglow{0%,100%{opacity:.42;filter:blur(8px)}50%{opacity:.9;filter:blur(14px)}}\n@keyframes rs-cardfloat{0%,100%{translate:0 0}50%{translate:0 -3px}}\n@keyframes rs-buttonbeat{0%,100%{box-shadow:0 7px 22px rgba(122,54,234,.16)}50%{box-shadow:0 10px 32px rgba(122,54,234,.32),0 0 0 4px rgba(122,54,234,.07)}}\n@keyframes rs-navshine{0%{background-position:-180% 0}100%{background-position:180% 0}}\n:is(.card,.tool-card,.kpi-card,.stat-card,.menu-card,.dashboard-card,.panel,.section-card){position:relative;isolation:isolate;transition:transform .42s var(--rs-motion),box-shadow .42s var(--rs-motion),border-color .35s ease;animation:rs-enter .72s var(--rs-motion) both}\n:is(.card,.tool-card,.kpi-card,.stat-card,.menu-card,.dashboard-card,.panel,.section-card):after{content:'';position:absolute;inset:-1px;border-radius:inherit;padding:1px;background:linear-gradient(125deg,rgba(161,105,255,0),rgba(161,105,255,.55),rgba(79,151,255,.42),rgba(161,105,255,0));background-size:220% 220%;opacity:.22;z-index:-1;pointer-events:none;animation:rs-navshine 8s linear infinite}\n@media(hover:hover){:is(.card,.tool-card,.kpi-card,.stat-card,.menu-card,.dashboard-card,.panel,.section-card):hover{transform:translateY(-7px) scale(1.012);box-shadow:0 18px 46px rgba(76,38,145,.19),0 0 0 1px rgba(145,91,245,.13)}:is(button,.btn,[role=button]):hover{transform:translateY(-3px) scale(1.025);filter:saturate(1.18)}:is(a,button,.btn,[role=button]):active{transform:scale(.965)}}\n:is(button,.btn,[role=button]){position:relative;overflow:hidden;transition:transform .24s var(--rs-motion),box-shadow .3s ease,filter .3s ease}\n:is(button,.btn):not(:disabled){animation:rs-buttonbeat 4.8s ease-in-out infinite}\n:is(button,.btn,[role=button]):before{content:'';position:absolute;inset:0;pointer-events:none;background:linear-gradient(110deg,transparent 25%,rgba(255,255,255,.34) 48%,transparent 70%);background-size:220% 100%;animation:rs-navshine 5.5s ease-in-out infinite}\nnav a,[role=tab]{transition:transform .3s var(--rs-motion),color .25s ease,background .25s ease}\nnav a[aria-current=page],nav a.active,[role=tab][aria-selected=true]{box-shadow:0 5px 20px rgba(122,54,234,.17);animation:rs-ring 2.4s ease-out infinite}\n:is(.kpi-card,.stat-card){animation:rs-enter .7s var(--rs-motion) both,rs-cardfloat 7s ease-in-out infinite;animation-delay:0s,1.2s}\n:is(input,select,textarea):focus{transform:translateY(-1px);box-shadow:0 0 0 4px rgba(122,54,234,.16),0 8px 24px rgba(122,54,234,.1)!important}\n@media(prefers-reduced-motion:reduce){body:before,:is(.card,.tool-card,.kpi-card,.stat-card,.menu-card,.dashboard-card,.panel,.section-card),:is(button,.btn):not(:disabled){animation:none!important}}\n</style>" + "</head>") : html;
      secured = new Response(enhanced, { status: secured.status, statusText: secured.statusText, headers: secured.headers });
    }
    const headers = new Headers(secured.headers);
    const pathname = new URL(request.url).pathname;
    if (pathname === "/sw.js" || pathname === "/" || pathname === "/index.html") {
      headers.set("cache-control", "no-cache");
    }
    return new Response(secured.body, { status: secured.status, statusText: secured.statusText, headers });
  }
};
export {
  worker_secure as default
};
//# sourceMappingURL=worker.js.map





