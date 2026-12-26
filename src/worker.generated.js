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
  "/apple-touch-icon.png": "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"
};
// Rasin Sazeh Android APK 3.1 (new icon, English label, direct camera),
// embedded like ICON_PNGS because the build fetches /rasin-saze.apk from
// the live site, which still serves the previous file. Serving it here
// puts the new file on the site with this deploy.
var APK_3_1_B64 =
  "UEsDBAAAAAAIAAAAIQBl2jU8iAQAAPAMAAATAAAAQW5kcm9pZE1hbmlmZXN0LnhtbJWWz28bVRDHZ712Yqgd3CZt0yZN0jRNSts4rUAIcQsmiEIaqiYFxAWZ" +
  "2EmsJo6xNz/aCz0ihDjwByAOnDgAB86c+wdwqhCHnjlw4oCQ2s+bfet9XtvCrPVd7/u+me/Mmzf7bF+y8ldOxJNJmRsWuSHx9bvzPAImwRXwKngHfAq+Aj+A" +
  "x+Ap+BfMeyLvggo4Bt+AX8Fv4B9wIyXyMTgGj8CX4HvwC3gMnoCcL/IW+AI8AYU0mqACjsG34A/wWkZkA+yAh+BH8BT8DU4NkSvISCA7UpU9YEa7Uib3Kt8i" +
  "aanJpuxLXZ/rzIRWWe7H0mCmiXdVKnAnmD1QLcPWeKox02JmVLZhyvgHck/n7jDTRKvGfIu7iWAs8zbaFty2lNAyXttWJ68edVkn3n35QDUibxP/sIMpca9o" +
  "tsmZtfY6RuVIFSvwR+juEzmQWzANXcvttkaBURkNk0vQN4MyVdtVrTd53sTmACVTrya2nzGq6VNYr5bORlVsyV3upupj8C1dc4lxVeMGWvFANrSSW1qhTWxf" +
  "YLyPvVnDrfZendSnPbRrqtA733MDWEVVrDs1K8KGI5PL29b7jmZyyKiiM2a/ilSwrBVeJpbpiEPtjAfMpuSmviu+vILdTa3IXaxbaj9DNmV5iNIOM0NazaCd" +
  "ebY9jvWGtVcqmkVNK3w2wRS1n5o8Hel3FWbTWYnI+S6PmnZtVe/FjizM2pap+Rp+M//hZ6KY0bbu9QOYVXzv4VvirFhh3SILXRqNHm9JEb8SnxXqsy6foLBC" +
  "T3wo76PxHuN1RstgRfd3MMUSHrc1i2W8Jgb0MivfUK8wh7D/TT/vam+WO/YrWYG4R4ucNvv0thnt0sl7qh4qiUwNYFXUt8H0YKOrB6+y5wGfhrwhS3xaKISn" +
  "nem0Ytdaw2hLqnyf76a+h0tdvZXv2OFFm0Fgo2ZVvw63pf6B9mfDngllPUVExrVWpi5bWpU9To0D1an0eQv/j8+ac1p31yXXPmMWNUejeKCrFXnJmeu190Yx" +
  "tmjpqcFvlZeVj/TX0PM8kAI+KIBxMAGmQS7FM5gE10ADPAJfg598z/sz7XnXM57XBK2MkSqwanNeiDzjmjC/oWYM/7PDm+uKnp5j1Dq85vWEDOezHOIZy72o" +
  "p4NZh/hnLXfKsZu13Cg4Y+3O2PmX+Z6z3JzlriZ8zfM1hxux+a5qH8T5Ltl8U06+Wcdv3HK5hL5va5LUMjFe1zcx5os2hufE4C+DXLRruOjoJf0ivdwAetNW" +
  "b9rRy/XRyw+gN2P1Zhy9fA+9Ve3YmF/sUVPf/j8zepOWG4lrara+HSOpFfXZqMPP9ugzifVYiv+54Tx9Y8O40V6mOuxSapd3cjHf804eLldI5Dyv52isl0LP" +
  "5BvY9Ub5nrf5phM1OW1zO225dI+YwzF38rt0aHfC4Qq2RnO2p6KYCzZmdEV7P+vYnOuz9xdsXhecfUn6RXqXHP5SH70pqzfl6CX9Ij65hohP1jOq84LDX+9T" +
  "5zEbf6xHnSM7czZdtnaXLTeU2I8ol2TMiE/2qJ84O6Mz0utzpj4HUEsDBAAAAAAAAAAAIQBaOl+dgQcAAIEHAAAiAAMAcmVzL21pcG1hcC1tZHBpLXY0L2lj" +
  "X2xhdW5jaGVyLnBuZwAAAIlQTkcNChoKAAAADUlIRFIAAAAwAAAAMAgDAAAAYNwJtQAAAwBQTFRF/PXw7ejl59/a3dXR38y10svGzcXAycG8wbm0urCqraWg" +
  "u5uCpZ2Zl46J4Hcq42sdp4FcqWUwkIaAioN/iH96hG9gf3h0eHZ1eXNwdnBsb2tob2lmbWZjZmVlt1sdq1wlrFQZskwUkFw4jFQxpk0YpEsWgVk8iFIval9W" +
  "bFQ4e0oogEQiakgtZV9bYFhVWFtdWlVSVlFOVE5MT09PW0c3UEtKS0lIR0dHRkVFQURGkT0RiD0UdjcVcDoZcDgWakAlbjgXaDgdbCwJYD0oWzchUDsrXC4U" +
  "SysYUycPSyoWUCMMRkFARD05PkBCPT09QTs1Ozo6Ozc2QS8jQyoaSCkYRiYURSQUPiUXOjo6Mz1CNDc5Ljc9KTZAODQzMzM0KjM4MzAtLi8xMC0rLioqJzA2" +
  "KCwwJiouOScdNyMYNiIYNiIXMyQaMCEXKyQhJicoIyIiIiEhHCQqICImFiIpSh0ILyAYKhwVJCAfIiAgIxwZHyAgHx4eIBwcHxsZHhkYGh4iHBsbGhsdGhsb" +
  "GxobHRkYGxkaGhkaGxgXGR4iGRoaGRoZGRkcGRkbGRkaGRkZGRgaGRgZGRgYGRcYGB0gGBkaGBkZGBgbGBgaGBgZGBgYGBcZGBcYGBcXFxwhFxkaFxgaFxgZ" +
  "FxgYFxcaFxcZFxcYFhkcFhkaFhgaFhgZFhgYFhcZFhcYFhcWFRgaFRcZFBcZEhgcDRcfFxYYFhYZFhYYFhYWFRYYFRYXFBYXEhYZERYaDxYaJREJGxIPFxEP" +
  "FRUYFRUXFRUWFBUXFBQWFBEQExUYExMWExMVEhMUEhIUEhITEg8PERQWEREUERESEREREQ8PEBUaEBQYDxQZDhUZDRUbDRQaDxMYDxIUEBETDBUbDBQaDBQZ" +
  "CxIYChIYChEXCREYCREVBxEYEBASDw8SDhASDg4PDg0PDQ0PDQ0OCQ8TDA0PDQwMCwwPCwsMCgwOCgoLCQkKCAkMBwgLBgkKBQYJAwgMAAYQBQUIBAQHAwUH" +
  "AAQJAwMGAgECAAIHAAAAxg6P1wAABDxJREFUeNpjOE8iYBg2GraAwOaTHz+cXL0KDBZPmAFhrFp96sPHk5vBCtA1TH/x99T8FStWzJvaOe/i3cvzOqesWLFy" +
  "waoVp/6+mI5dw7NzjfPndTYtu3J/R7ZL+pqHV5Z1dc3bsqrx8TPsGrYcXzV/3pTr91uCdLTsXXXUdNLn3N09b8GKZauPb8GuYTHQOcuDdDQ1TRI23C+O0BBV" +
  "c86et37hvBVbcGlYMGNXDj+fkn/xxlfH8xOiYqJ15OVLd02Zj0fDnRCnEkV+PvWcb4/qfdSUlFxdQq9NnLcEh4Yl82fcCnH4/nuPkxy/nJaSgICGb7xz+JWJ" +
  "uG2Y0nsrRHvj1ldAPVb8GuKyBhYgDXMW4LJh8fTe2+5axVXbTzz7913FQFLGGKRh94z5i3FqaLvtrpyS17jj6ZcLCoayUsaW0fYZF6fi9MPiKZ3XPJWik6qW" +
  "3vhyWsFIVt/YPNo+c1fvApw2zOuFajjz9bScIVC9ZYp9zq6+hVtw++Gqp3JkUtX6G0ANZsaWvhFpjmUbFszH6aQZbVdD1SOTqnc8/bVPwc/MMjGx0K1y/eJ5" +
  "m3AH69Uwrfi8phvvgBoCLPwSUwvdatdPn47ThsWzb4c5FlbPPHHz1V6FCL+41Lx6t7q1C6bg0rBlwczbobbFBRUFBXPLVOIC0vKKGj1a161asBqXhvkLLpVZ" +
  "2ftY+gakpqsGxubld2zwWLJt8WLciW/Fkp37vKzVJPSjg1QDE4o6cj28dq3eshinp+fNXzxr3aPTJdpKZkGKJknpHl5lZ7YBNeCKuC0rFixYsHjC8nvPS6xU" +
  "+ARtvPa8ur5ky+rVi7di17D47LZ58+bNn79gwrTde61Z+Lzad9TOWrx68eLtZxdjLwRevmucAtQyb8Gshr7KkPDKlhltK1ZsWdzz7iX2QmDRs/9vti4A2rDu" +
  "8uXLl+7dvX553apVK7YcfPf/2SLsfjh86jGwfNi0vy4TCDIysjLqtgHD5/i5UwdweXoxEGzZdLTMDgpKL20CC+KKhy1Leg8fA1px9MH9Bw8e3L3/4Cg0AnBo" +
  "WNRz9nNNBcj61tbZk2afnz0JrH5xz/Qtm7Bp2Hzhc6yBIefHxi3dr19P39If27xqy/Qt03sP/3i6eD8WDduOsJvm6pmyvnux+KeR4etDE3gnPZ7+fNrL9xVS" +
  "gU/aD2No6Pmsy8ruz6PHfpo3SUSa7U9F8g8R03aeN0I+HJxM5Zw+r2egaWj+KczMVsesy8TGwMrAxvVfjOe/ECMHAwcDAxMX6392yT896E460KrrzcN22lTa" +
  "W8ZbJv+nBKMMM6+YpESsroRkjTBT8s3FmKH0r0Ko4OzrH2+/vv16eNtWEU6xP3pCNZ8+/fh1XCjw7XQswdp84M+xxdN7QHDxlv1f/3yd9uTDlv6e5p7FP59O" +
  "xx5xPYsRsdTT3bNlOlSgB0cNRAgMs5YACQAAHYwBaxm0vekAAAAASUVORK5CYIJQSwMEAAAAAAAAAAAhAPWuKmMrBgAAKwYAAC0AAAByZXMvbWlwbWFwLW1k" +
  "cGktdjQvaWNfbGF1bmNoZXJfZm9yZWdyb3VuZC5wbmeJUE5HDQoaCgAAAA1JSERSAAAAbAAAAGwIAwAAALi4p/8AAADzUExURQAAAPXs5piKgqaXj9zSzNjM" +
  "xb6zrP79/P/4wYNkVIctAObZ0qU7A2FPRTs+QXZycFhXV21oZYd4b/x1F3JkW8ZLCfCgU4o3C8aBPa5ID//qnOiWSm8qCGhZT4hhOOlcC/KGMKxaKsRpKkgd" +
  "CM18RveZPpRDE4tKJRwhJhUcIrFRFUpISMq6sjU1NfB7J2I7I1FCOEc5Mat4S0AtIu5oFdVYEK9nLltgZSgbFVQ2HHhTNt1gF3BJLzEiGsmHTMx7N281E+7j" +
  "2ztCR9HEvPfEZZx1So9XLbuupWtAH7OlnJFQHwcJC5GDe7V1OE0oExYWGCgoKRZH2jYAAAABdFJOUwBA5thmAAAE5klEQVRo3u2ZAVfiRhDHTxC3LS0kEZtL" +
  "JWc8PQ0ue83SQFdKAOEajy6y+/0/TWcTOINKNbLY9r3Me4gksL/8Z2dnJ5N37worrLDCCivsTUzotFwwntgLR37iy7lhOYRsDcvlti1hGwbdTNMM4+L68mu0" +
  "A9jjwdh13Iv78V1vED0lcAvYw4Giwd2oN5C8JaTbGSqextBfd158N+y4xPdbggkpCW50hneXkeDaYTS+6/zpEqlMffYJIXgCvPOPlwvNsFPvU4e2WoBQLNDi" +
  "S0ICjAEZ9E97f1GNMNY9CT9/Gn4AXiuFgR/BkZQSvxXF3uhjpBM2bjrd0Dt+34+WKxdYSiaNR14vEPZCJ4xxfmYfnRx6Xu8rUzQpfRl8eH886hNfygutyhZJ" +
  "ll3YR6HiXSfLYPTzccedEDVxjl7YMquzpgPT533u9bzjoWUaBk6ixGE6YfTbHsIZuDP0hq5h1uumkbD0wkK6tmktnJPBpG7VzV3BZJbGwhgvhSmYvNIKC3yZ" +
  "oYkUBsKMGq4pZUIrTBLp30sD2MQwwQCGiaRXWmGDNFGtaCzspzDIj6BMM8wl32gKFoUDBXPVnE30w2rrsMMEliyzHSibKGn+CrY4HGDDSIRBNMqduDED6wNs" +
  "Jcynzg7cmFU2SVAp7NcLnbA/foJ8uwYLagpWS5a0ZlhXDZsJEIARjI0kVcE1jG29sEmwhPEMbEKSqqQ1HmuFBcmwGRgly7SoH3ZEVzCehdV2BJNZVgILMsoW" +
  "WmGrejEt53kzpISmrlUndMMg6plcVRp8rGApy9cOcyKo3JQ0X6ryW4xDSIipLh8uQ7OyAZFRUiouJ2kdZuuECbt7AV6jeLmKW/aJ8qKiQY0MyiKtNxZnPx7F" +
  "bpp7a0TB5EqYbAlu64VBQfyDc9qAusMwIBnaXbkKxZaINmWr198MQi0AOKv+O4a7iYtuGvjgxIVtn+m+GUxxTef0e0yodMJgAOu8xRZ2k21uKWzV4UnV9QOA" +
  "xQD7bfyPqC1higfVtzPoeueXg4tnUNvDEtzJ4Zcvh0c2e64ls11rIlnhgo29737xmmzBko+aWhNPOYkBbHF53onHLFKgaKcdHgWMGMhiTHM76U0bZW/bAny7" +
  "5uaGEVfFAdca+o8CY/zQ2A5hztUD2yHs3n8v8+N/t9X+b8ByLu3Xw1RPDNM3gsmIY3T7bOt5axhsV5ygGcAO+COGtIhGGK9XAy7krckpat/D6PKO0EVz/mhm" +
  "+athU4Qo/D4CWIWn9xOcW8hKR2QNmcZNegL+Maf7ZbXGZX4YOK+KqiKqVLlE+6CkRLhVZm46f0l+dGcEjt9iwUoNHsG1IVSG9+orYFPEywjzfYQZqnLeBplV" +
  "xASAwRoQn3yGXA7fcWFip7yCZixQJytwILcbb5B7ADATWQIhy0RobsG7hfaTsFGObaCKa+2hA3eGKreoTXEZJheOznPD4JIRmgo+R3VQBba3fJlcRUeJS/ir" +
  "rAqvG5RalYr7Wc0V+u7cZHCdiPDILM2xtEqYzOdYxUMDtWHOZqhsWVS4JUsSa3ZwW25AGekmYZUbBrEnK4kSsdoxV0WGBDHtKtqDBe8ajWWgqnMSwuReWM4M" +
  "Up3iJx+hYRV7bXBa5aaNsntaZe0H+WCbniGBBirTZwmSrFewfBdbDH9Bkiw2zwK2FaywwgorrLDC/o/2N54gasJ0alNwAAAAAElFTkSuQmCCUEsDBAAAAAAA" +
  "AAAAIQBaOl+dgQcAAIEHAAAoAAMAcmVzL21pcG1hcC1tZHBpLXY0L2ljX2xhdW5jaGVyX3JvdW5kLnBuZwAAAIlQTkcNChoKAAAADUlIRFIAAAAwAAAAMAgD" +
  "AAAAYNwJtQAAAwBQTFRF/PXw7ejl59/a3dXR38y10svGzcXAycG8wbm0urCqraWgu5uCpZ2Zl46J4Hcq42sdp4FcqWUwkIaAioN/iH96hG9gf3h0eHZ1eXNw" +
  "dnBsb2tob2lmbWZjZmVlt1sdq1wlrFQZskwUkFw4jFQxpk0YpEsWgVk8iFIval9WbFQ4e0oogEQiakgtZV9bYFhVWFtdWlVSVlFOVE5MT09PW0c3UEtKS0lI" +
  "R0dHRkVFQURGkT0RiD0UdjcVcDoZcDgWakAlbjgXaDgdbCwJYD0oWzchUDsrXC4USysYUycPSyoWUCMMRkFARD05PkBCPT09QTs1Ozo6Ozc2QS8jQyoaSCkY" +
  "RiYURSQUPiUXOjo6Mz1CNDc5Ljc9KTZAODQzMzM0KjM4MzAtLi8xMC0rLioqJzA2KCwwJiouOScdNyMYNiIYNiIXMyQaMCEXKyQhJicoIyIiIiEhHCQqICIm" +
  "FiIpSh0ILyAYKhwVJCAfIiAgIxwZHyAgHx4eIBwcHxsZHhkYGh4iHBsbGhsdGhsbGxobHRkYGxkaGhkaGxgXGR4iGRoaGRoZGRkcGRkbGRkaGRkZGRgaGRgZ" +
  "GRgYGRcYGB0gGBkaGBkZGBgbGBgaGBgZGBgYGBcZGBcYGBcXFxwhFxkaFxgaFxgZFxgYFxcaFxcZFxcYFhkcFhkaFhgaFhgZFhgYFhcZFhcYFhcWFRgaFRcZ" +
  "FBcZEhgcDRcfFxYYFhYZFhYYFhYWFRYYFRYXFBYXEhYZERYaDxYaJREJGxIPFxEPFRUYFRUXFRUWFBUXFBQWFBEQExUYExMWExMVEhMUEhIUEhITEg8PERQW" +
  "EREUERESEREREQ8PEBUaEBQYDxQZDhUZDRUbDRQaDxMYDxIUEBETDBUbDBQaDBQZCxIYChIYChEXCREYCREVBxEYEBASDw8SDhASDg4PDg0PDQ0PDQ0OCQ8T" +
  "DA0PDQwMCwwPCwsMCgwOCgoLCQkKCAkMBwgLBgkKBQYJAwgMAAYQBQUIBAQHAwUHAAQJAwMGAgECAAIHAAAAxg6P1wAABDxJREFUeNpjOE8iYBg2GraAwOaT" +
  "Hz+cXL0KDBZPmAFhrFp96sPHk5vBCtA1TH/x99T8FStWzJvaOe/i3cvzOqesWLFywaoVp/6+mI5dw7NzjfPndTYtu3J/R7ZL+pqHV5Z1dc3bsqrx8TPsGrYc" +
  "XzV/3pTr91uCdLTsXXXUdNLn3N09b8GKZauPb8GuYTHQOcuDdDQ1TRI23C+O0BBVc86et37hvBVbcGlYMGNXDj+fkn/xxlfH8xOiYqJ15OVLd02Zj0fDnRCn" +
  "EkV+PvWcb4/qfdSUlFxdQq9NnLcEh4Yl82fcCnH4/nuPkxy/nJaSgICGb7xz+JWJuG2Y0nsrRHvj1ldAPVb8GuKyBhYgDXMW4LJh8fTe2+5axVXbTzz7913F" +
  "QFLGGKRh94z5i3FqaLvtrpyS17jj6ZcLCoayUsaW0fYZF6fi9MPiKZ3XPJWik6qW3vhyWsFIVt/YPNo+c1fvApw2zOuFajjz9bScIVC9ZYp9zq6+hVtw++Gq" +
  "p3JkUtX6G0ANZsaWvhFpjmUbFszH6aQZbVdD1SOTqnc8/bVPwc/MMjGx0K1y/eJ5m3AH69Uwrfi8phvvgBoCLPwSUwvdatdPn47ThsWzb4c5FlbPPHHz1V6F" +
  "CL+41Lx6t7q1C6bg0rBlwczbobbFBRUFBXPLVOIC0vKKGj1a161asBqXhvkLLpVZ2ftY+gakpqsGxubld2zwWLJt8WLciW/Fkp37vKzVJPSjg1QDE4o6cj28" +
  "dq3eshinp+fNXzxr3aPTJdpKZkGKJknpHl5lZ7YBNeCKuC0rFixYsHjC8nvPS6xU+ARtvPa8ur5ky+rVi7di17D47LZ58+bNn79gwrTde61Z+Lzad9TOWrx6" +
  "8eLtZxdjLwRevmucAtQyb8Gshr7KkPDKlhltK1ZsWdzz7iX2QmDRs/9vti4A2rDu8uXLl+7dvX553apVK7YcfPf/2SLsfjh86jGwfNi0vy4TCDIysjLqtgHD" +
  "5/i5UwdweXoxEGzZdLTMDgpKL20CC+KKhy1Leg8fA1px9MH9Bw8e3L3/4Cg0AnBoWNRz9nNNBcj61tbZk2afnz0JrH5xz/Qtm7Bp2Hzhc6yBIefHxi3dr19P" +
  "39If27xqy/Qt03sP/3i6eD8WDduOsJvm6pmyvnux+KeR4etDE3gnPZ7+fNrL9xVSgU/aD2No6Pmsy8ruz6PHfpo3SUSa7U9F8g8R03aeN0I+HJxM5Zw+r2eg" +
  "aWj+KczMVsesy8TGwMrAxvVfjOe/ECMHAwcDAxMX6392yT896E460KrrzcN22lTaW8ZbJv+nBKMMM6+YpESsroRkjTBT8s3FmKH0r0Ko4OzrH2+/vv16eNtW" +
  "EU6xP3pCNZ8+/fh1XCjw7XQswdp84M+xxdN7QHDxlv1f/3yd9uTDlv6e5p7FP59Oxx5xPYsRsdTT3bNlOlSgB0cNRAgMs5YACQAAHYwBaxm0vekAAAAASUVO" +
  "RK5CYIJQSwMEAAAAAAAAAAAhAHUaVPEpCwAAKQsAACIAAwByZXMvbWlwbWFwLWhkcGktdjQvaWNfbGF1bmNoZXIucG5nAAAAiVBORw0KGgoAAAANSUhEUgAA" +
  "AEgAAABICAMAAABiM0N1AAADAFBMVEX////+/fz/+uX89vL58u707uvx6uXu5N/m3tjXzcfPxL7Rs5a8s66zqaP3gSrVgzutmIe5djvmahvUbSOyazOaj4mK" +
  "gXyEeXN7eHeSblB3bWZwbmxsaGbSXRa5VhuzViCwTRWqTRakTBanSRWjSRSTXjSSUylyYlNxVkORRhiASiVpUDtxSS9gYmNeXFtdWldVV1haU09ZT0pPUFFL" +
  "TU5XRjxKSUlHSElGRUNDRkhDQkI9Q0idPAqQOw+GPxR6MwxnNRZfLxNsKwlgKw1XPixJPjhWOCRJNixYLRVMMiJUJAtKJRBCQD5AQEBDPDk9QEI5PD9BOTY6" +
  "OTg2OTs3Nzg+NTE9My83NDI0NTU+Lyc1Lis8JBYvNjsxNDYuMzcvMjUtMDIuLi0oLzQlLjMuKyoqKy0uKCUoKy0nKSonJygjKC0sJSMzIRgzIRcoIyMqHxkk" +
  "JSckIyQjISEkHx4gIiQgISIfHx8bJCwcICMVIClHGwUtHRgkHRogHBofGhccHB0cGhscGRkcGBcaGxwaGhsaGRsaGRoaGRkaGBgZGhsZGRsZGRoZGRkZGBoZ" +
  "GBgZFxcYGhwYGRsYGRoYGRkYGBsYGBoYGBkYGBgYFxkYFxgXGhwXGRoXGRkXGBoXGBkXGBgXFxoXFxkXFxgXFxcWGhsRGyIWGBoWGBkWGBgUGBoWFxoWFxkW" +
  "FxgWFxcVFxgUFxkRFxsaFhYXFhkXFhgXFhcWFhkWFhgWFhcVFhkVFhgVFhcTFhgPFhodExEXExQVFRgVFRcVExQUFRcUFBcUFBYUFBQSFRcTFBYTExUSExYS" +
  "EhQRFRcRExUREREQFRkQFBkPFBgOFRkNFBkPExcNExgQEhQQERMOEhQMFRoLFBoJFBwLExkJEhkLERYIExsYEA0SDxAQDg8PEBMPDxEPDg8OEBMODxIODhAO" +
  "CwoMDxIMDhAMDQ8LDA0KDA4LCQoHDxYJDRIDDRYJCgwDCQ4HCAkBCA0HBgcGBgcCBgoFBQYEAwMABAwBAQQAAAUBAAAAAAA77NGCAAAH5ElEQVR42u2Ye1QT" +
  "VxrAwyIKnASFAFmQ4qsggjwEBEGMiggqCgikICJSBdSqiAWCIIpiNluI+IhOhE5m3BuLozspdDc6SqltlkWQ6FKfFC1VMCIYXpWCLFDN3qhVdk8x0+7uHz3H" +
  "L5ObmZyb3/nu9z5h/ON/JIy3oN8wiPpJlGp1W5vqHLwj4Usn8peLXPcsV6ra2tRq5av9o4HOVj/TDqkpAgqqWwiMIPDnNy9WgvhcPaR9Vn1WP0g7AArRVyB0" +
  "//7y04IjUvh0ijh1CsVJ4hA+oNUPAheHqEIMhRAURcWCgtNNTbn5Pd9K9xVICVwqRTGKJFDl0EWgF6RqK5SgOkiBoKC+57ttwc6ODs5L83uaTu4XHZGiuFyn" +
  "ZsclvSCqugpFEBQVCr/uubVlpoPDzFV5m2bbWDos3d3TdFogOILrzlxdrdfYFEVISajPtaspMy1tps/ekP3Fp3lZ63yn25g7Bm/7tqn8FCkliNe73wDCcAIT" +
  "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" +
  "8vny7vTu6/Hq5e7k3+be2NfNx8/EvtGzlryzrrOpo/eBKtWDO62Yh7l2O+ZqG9RtI7JrM5qPiYqBfIR5c3t4d5JuUHdtZnBubGxoZtJdFrlWG7NWILBNFapN" +
  "FqRMFqdJFaNJFJNeNJJTKXJiU3FWQ5FGGIBKJWlQO3FJL2BiY15cW11aV1VXWFpTT1lPSk9QUUtNTldGPEpJSUdISUZFQ0NGSENCQj1DSJ08CpA7D4Y/FHoz" +
  "DGc1Fl8vE2wrCWArDVc+LEk+OFY4JEk2LFgtFUwyIlQkC0olEEJAPkBAQEM8OT1AQjk8P0E5Njo5ODY5Ozc3OD41MT0zLzc0MjQ1NT4vJzUuKzwkFi82OzE0" +
  "Ni4zNy8yNS0wMi4uLSgvNCUuMy4rKiorLS4oJSgrLScpKicnKCMoLSwlIzMhGDMhFygjIyofGSQlJyQjJCMhISQfHiAiJCAhIh8fHxskLBwgIxUgKUcbBS0d" +
  "GCQdGiAcGh8aFxwcHRwaGxwZGRwYFxobHBoaGxoZGxoZGhoZGRoYGBkaGxkZGxkZGhkZGRkYGhkYGBkXFxgaHBgZGxgZGhgZGRgYGxgYGhgYGRgYGBgXGRgX" +
  "GBcaHBcZGhcZGRcYGhcYGRcYGBcXGhcXGRcXGBcXFxYaGxEbIhYYGhYYGRYYGBQYGhYXGhYXGRYXGBYXFxUXGBQXGREXGxoWFhcWGRcWGBcWFxYWGRYWGBYW" +
  "FxUWGRUWGBUWFxMWGA8WGh0TERcTFBUVGBUVFxUTFBQVFxQUFxQUFhQUFBIVFxMUFhMTFRITFhISFBEVFxETFRERERAVGRAUGQ8UGA4VGQ0UGQ8TFw0TGBAS" +
  "FBAREw4SFAwVGgsUGgkUHAsTGQkSGQsRFggTGxgQDRIPEBAODw8QEw8PEQ8ODw4QEw4PEg4OEA4LCgwPEgwOEAwNDwsMDQoMDgsJCgcPFgkNEgMNFgkKDAMJ" +
  "DgcICQEIDQcGBwYGBwIGCgUFBgQDAwAEDAEBBAAABQEAAAAAADvs0YIAAAfkSURBVHja7Zh7VBNXGsDDIgqcBIUAWZDiqyCCPAQEQYyKCCoKCKQgIlIF1KqI" +
  "BYIgimI2W4j4iE6ETmbcG4ujOyl0NzpKqW2WRZDoUp8ULVUwIhhelYIsUM3eqFV2TzHT7u4fPccvk5uZnJvf+e73PmH8438kjLeg3zCI+kmUanVbm+ocvCPh" +
  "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" +
  "9iJ6KiTZ3N2K6GrAywt2g672vzT3nVXknzmo2yAplpGq9q6jelOEPCz5jywowqrOw3NUVXz1utWIfln2v+q+OrsqFIpfXUZoyP8N9PZPlreg/0b+BSsLoa8f" +
  "L2ceAAAAAElFTkSuQmCCUEsDBAAAAAAAAAAAIQDaL1fEig8AAIoPAAAjAAIAcmVzL21pcG1hcC14aGRwaS12NC9pY19sYXVuY2hlci5wbmcAAIlQTkcNChoK" +
  "AAAADUlIRFIAAABgAAAAYAgDAAAA1UaHCgAAAwBQTFRF/////P///v78/vnx+PLt8enj6N7Y2s/I38Oiyby0uKujsaSc75E+8YEvwo5fw31A7W8i3m4my2wn" +
  "s3E5ppiPmouDkX9zgXp0jm9Ve21mcW5sbmll7WAO2mAT0F0W3FYMxmEewVgWvE4QpmEtoVMhq0oTmkgXc2JVeVc8eE0tgkcgZGNjXl9eZVpUWVlZXFZSW1FM" +
  "UVJTT1BQWElCTUlHSElKRkZGQ0dJQERGQUNFnjoFgzcNcTkXcy4KYjYbYC4TXyoOUUA2Rj03QkFBQj05US8bQjQuTCgTTSIMP0BCPj08OUBFOTw/ODs+PDk5" +
  "OTg4PDY1ODg5Njg6NDY4OTMxNDQ1MzM0OC4pNysiOiMZLjQ4LjEzLjAwKS80Ly0tKiwuJS0zKisrLCgnKCkqJiotIiowJCcpJCYoLCQgKCMgJCMkISMkLR8Y" +
  "Kx4YJh4aIh8fHiMnHyEjHiAhHR8gHR4fFh0jMhsQIRoXHxoYHxoXHxkYHhkYGxscHBobGxkaHBgXGhsdGhsaGhocGhoaGhkaGRsdGRobGRkcGRkbGRkaGRkZ" +
  "GRgbGRgaGRgYGRcYGBscGBkbGBkaGBkZGBgbGBgaGBgZGBgYGBcaGBcZGBcYFxobFxkdFxkaFxkZFxkYFxgbFxgaFxgZFxgXFxcaFxcZFxcYFxcXFhobFhga" +
  "FhgZFhgYExogExgbFhcaFhcZFhcYFRcYFRcXExcaHBYUFxYZFxYYFxYXFhYZFhYYFhYXFRYZFRYYFRYXFBYYEBYaIBQPFxMSFRUYFRUXFRQWFBUXFBQWFBAP" +
  "ExUYExUXEhUXExQWExMVEhIUEw4OERUXERQYERQWERMVERIUERESEREREQ0KDhQYDxIUDxEUDhASChQbCRQbChMaCBMaCREXBhEZDw8QDg8RDg4PDA4RDwwN" +
  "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" +
  "LXY0L2ljX2xhdW5jaGVyX3JvdW5kLnBuZwAAAIlQTkcNChoKAAAADUlIRFIAAABgAAAAYAgDAAAA1UaHCgAAAwBQTFRF/////P///v78/vnx+PLt8enj6N7Y" +
  "2s/I38Oiyby0uKujsaSc75E+8YEvwo5fw31A7W8i3m4my2wns3E5ppiPmouDkX9zgXp0jm9Ve21mcW5sbmll7WAO2mAT0F0W3FYMxmEewVgWvE4QpmEtoVMh" +
  "q0oTmkgXc2JVeVc8eE0tgkcgZGNjXl9eZVpUWVlZXFZSW1FMUVJTT1BQWElCTUlHSElKRkZGQ0dJQERGQUNFnjoFgzcNcTkXcy4KYjYbYC4TXyoOUUA2Rj03" +
  "QkFBQj05US8bQjQuTCgTTSIMP0BCPj08OUBFOTw/ODs+PDk5OTg4PDY1ODg5Njg6NDY4OTMxNDQ1MzM0OC4pNysiOiMZLjQ4LjEzLjAwKS80Ly0tKiwuJS0z" +
  "KisrLCgnKCkqJiotIiowJCcpJCYoLCQgKCMgJCMkISMkLR8YKx4YJh4aIh8fHiMnHyEjHiAhHR8gHR4fFh0jMhsQIRoXHxoYHxoXHxkYHhkYGxscHBobGxka" +
  "HBgXGhsdGhsaGhocGhoaGhkaGRsdGRobGRkcGRkbGRkaGRkZGRgbGRgaGRgYGRcYGBscGBkbGBkaGBkZGBgbGBgaGBgZGBgYGBcaGBcZGBcYFxobFxkdFxka" +
  "FxkZFxkYFxgbFxgaFxgZFxgXFxcaFxcZFxcYFxcXFhobFhgaFhgZFhgYExogExgbFhcaFhcZFhcYFRcYFRcXExcaHBYUFxYZFxYYFxYXFhYZFhYYFhYXFRYZ" +
  "FRYYFRYXFBYYEBYaIBQPFxMSFRUYFRUXFRQWFBUXFBQWFBAPExUYExUXEhUXExQWExMVEhIUEw4OERUXERQYERQWERMVERIUERESEREREQ0KDhQYDxIUDxEU" +
  "DhASChQbCRQbChMaCBMaCREXBhEZDw8QDg8RDg4PDA4RDwwNDQ0ODA0PCQ4SCgwOBQ4VAg0VCwsMCQsNCAoNCggJCAgKCAcJBgkLAgoQBwcIBQcJBwYIBgYI" +
  "CAUFBQUHAwUHAAUJAgICAAIHAgAAAAADAAAAd/+luQAADEVJREFUeNrtmXlYFFcSwFsOWQRCuEVRwiXIpUBAueSS4VBBJUCGm4Ccyk3IRlBAJKMBwmCPgU2z" +
  "272+cR0NM6wE0ohoRDBRNBFJ5BDlEgICjngQjo3s6xmzRrOb0LrZP/azvm+6v2ne1O9VvXpV9Rrk299ZkFeAV4BXgP8pgPy5tEBpvdzaRP6mNMFh1OhnHv4m" +
  "ANybm5ufGWoR8Hl8AuPxcZ5I+DwewaeuPD746QHZOjQ3Pzd3D9ADPJifF5KlpSItmFi7+P7kS6XoepzHAzy8UCCcn39AGzBWigJCrBj76Va2b99BjFeJ8bDK" +
  "41D58eMYDqCRWOEYXcCR6WkWiqIYTlCKxVKYh13vHb11LG9fGfWVV1n5ZwxjA5LyHzo9fYSeBVOXWQT+RHMl1JOXjfWMfsU01nf/42jvp5ABfURUVlZiApLy" +
  "GtY+Rc8CcohPQAOgZjbKLsvLO9k7utfdWEVvtZGeit6GpNHek4VlbAKSMUK82uQQvSgiLxPYEZyNYUUFOYVnRkeTNugpqhgxznyfecLXSFFRb8OuW71nCvPY" +
  "0AS+aOX5rTQBJBWbGIazv+m9/vZqFUVFw40pKam5p5PToiOCLJa+pqjnsFPEKKvmUzHAJ2kCCEwUN+xjULvKUiPvHdFRUVEZF9v274/29XVbv8nCUEVRxZjZ" +
  "09v412oqrPi1NAEAgzsK55xhvq4gr8fIzIwNiYxJLG1rLzwWExKyzc3GOyhou+tqZWXj+MbjVJwB2gCUx8NBcbeHtraWgryiESP1RGYGZ7CP+CohLMzfzc3b" +
  "b0esu76S8hsON/cRBI4SfLoAnASALO52X/muo66IsfrtW/cnBw5fTI0K890SGuGip6Sg4pLp5HCzgMsFOArou4jAwMFud537j+++a6+r/bqCgorD2X/cv5WR" +
  "mpnislQREn0jInYYO/QWc7kE3NEvsAZ8fmG308q/D4zN/uM7TztdLcjQ21DTGb9aUf61pWvWbbFx8w81drpZcpQLMPoWsAmYRvdAwEeXrg0MTczOnnU2gK5S" +
  "UFCWl39NY7mpqYW1zbZtERBQTBzl4hwubQswNsbac8NpZRqLuNY1ODA0OTsLl0NLS8HIYrnGsmUmlpbe/tsiVjn1FoP6eoKgawEKdzGGQ8CKxOwMfltnV9fw" +
  "2NjsYyFTe+UWUw2N5Sbm1ta2fv4Rq9x7CrH6esAppwuAmagShy5SislITM+r7ugYHBkRzty+s0ppneky6CILG0tb/4Ad+h7dhRguADzaFnwICSi0QCk4KjIx" +
  "G2+82NE18nBubHSVkrX58mXLTUxtvdZtD4gw8OguoJIiRhcA9aM4mnPTSckvJCQ2LY9ovNoxPDkzdMdAaZOl6bJly03Xr7feQgGuH0BhyaEdRR8WoSiB7ulx" +
  "UtrsFxCZmpGNf93RNQ5dBAEWJsvhGnhZ227eHqHDPAMBsPzQBeBsFOWwc6CL1nv7QhNyP4KAkZmBO7rKFMDE3NLaev1mv1AIKHohFwHqV1SYKq1z8wuJTMvI" +
  "PdbWOS4GmJuamFpAgNcWvwCdnScPYBjK4dAFfAwBqGiR13n7B0Smpf3pk68hYEgEMDc3hfqtN/sFh+jsOsnGOOhh7gvsA/aHYoBPQEhUYvqxk192UQAd6CJz" +
  "cwtrW2vb7UHRYbpZn1IALn0AimNslNoH67y8Q6ISMv726dddEzNj93WUgyzXWNjYekEPBUeHGew+Rq0AQdBNFQTK4Yn2gfImL6+QyNiMqsarg+MQsPKNIEtL" +
  "Sxsvr81+QeE7Ag3gMJwQ4LQX+WMO5xBauqfbWXm9m3dAZEJu41cXB4VigJuNheXm7cHBwdEpb9udhHUJ8Kn+iKaLDnNg5wUBb2xy8wmLSt4HN9rI5NzY5Eq9" +
  "UDdbaxu/gJDw8OgUpt2ZMkBQHRTdkonCMoiiBTecdfx8/CMT0vOutvULp+f6J1foRbjZ2Nhs8wuJDo/OZNpd5wABDkOCdrLDUGh68Q1n3VD/sNiEdHbH8JhQ" +
  "OD71cIV+qBsUGKHR4TGZTPueMqIBzgUjaEeRgASflXQ760aHRSZkHG7/9vK1/uGRyRlt/aCNbm6+wSHhMTExJzzse2A3DCdDOxehOElyyYJuZ4OYyNSDdXkZ" +
  "2c0dnZc6vu/X1g/1gcseHh6TmCIGVPII2LgQ9LsKASAP3nA2yEhOjH0n+WA1K3f/frzx0opVET7e/iHh0dGJqYndno7dJQAWb4J+0Yez4sO2xdlgh89bcRmp" +
  "sbCxS0hMTT+otWqHz0bYhcXEpKam9Tg73izmwzMPAAKaAC7cnuTpih4P7dWRKbEBPt6+vr4B4TEpyVrGoa5bA8IpWHr6GWennsPVAh4AXLq9KRAQRHUDWV3n" +
  "qKu7+s31NhZv2npt8Q+Jidc23ur6Vhi0Ji09NbnX0/lmBZ+sBoCkD+BhggaS2zh6wdlO18jUxASWAK/gWAgIdQ2LjU1MTEg9cWKvvUd3heD0adj60l4DHOYY" +
  "gYAnqOi4c8XTzkBPQ8PE1No3Ok7LeOvGMMY7CamZmTsd7Z1rTgqqBdD/gH5nxzuOoSQfVJ+ubxsdgI2diqb5pq0BgVrGVi6B7ySc+ITpaO954f5VorqaT53T" +
  "XqCzg30RjD8+dFTFRRFCb63bVnctfSOXwOh4D3tHz9v3O88LGpobeAJSQB+AwyMeDzZsMAChC5paR/s97Vbqu2zQUtZzYTjYO747Mdp6/vxp8XrBGk43TFt4" +
  "4Hglj4/BYzDMltWnm0rOjfZ52mmvUJBX0NW1PzvU2VLX1CRyPRwBSED3jNYnPnlDN6HQDJiXPi/fXd921nGFvLS8jjMzKyurqaUZ1MINwOdSVhJ9NN9VCJtQ" +
  "6pAJW2BY/XlE+cdQV07S+0wH+T/Ir/JgMuvqm5lZMP4B+Rm8ALxFSO+cjE4Lc3Eco3oXUdcDj8MATSL37GI6OW1wZ+7cXQHwgmLRAVnkpkLhNEr3XUX7Plhz" +
  "xEd9NrQBTrOh/OjhpJycnbtBSR08NB3DxACSbCj99gVehsz15R8s42BP5k9QCO7RiuKSkvractilEOKXOXxoAFraN0cbMD0/P/+gvQ7OGzZtlH+4FeWcIk55" +
  "ObxVVFQUF3MIwKXcX082tU/BwdM031W0DwwMDA1cpt54UYkSnPrmOWkGfHH+Od8OBw4MtNPdaEeOHEGf1sFzu3c9J+83P21jUTiY7k5+VkpuOax8ThxulfzK" +
  "D+gCyIaS956TkgbyvwkgG758Tn5V/4IBtU89W/uckC8PgNFzqa2ZfCFZCAA0g+bkuN3nfvFjDvrSgCN/gfm3s6ZlSl3KcLLgX8Qnt/5B8JKAhr7bF3PGrRab" +
  "zasjmlP7njytahPr72S4dj5L4OR/wKKe1C4QgA5rLvni0jAEzGkgGtP5rAMkmV/QciWe2ta1VVekJWs+gY/IfHgpgh9W/9Tdh5cAyWpcGKC28exiRLbm1MR3" +
  "NQ81EfXp3IkJ8tzUZJbs4qRWQJaz+jQ1hiahl85NTXwOhieaSu8x1OTU32v9XFjTtCAAa3ytpDSiOvOWrOq8IaImzDE0q0hWN7sig7iMFIGOwVPjM/GaZl14" +
  "vJpZ3TWrNckPNCURBFkyVqImE98GFgCouiAjvUtGMouBSF1Yg6jOZ0lI/xiIyM5rSGg+zO4MdK3LHrRCZH+cZcBnP8ggZzUQaUMXacm4u7KI4cOC3waAjjiJ" +
  "xYEySODjJQjDCpFhqC9a7Kq2SJYhh2g+zJhWlVg7Up0kLWXIkFsk42ImKaUuIW2VZCYlnTRpJSH3qHBBFshSJrfPLUFc4yjrJeCHuksHdpZCRwVezYVXKFI/" +
  "XeAfJTS7ZtcuUl0QoLwzXl1Ofe8PmhKLswatVOVUrQzlVF005VQZg+ipL2QkrH6cY0hJq8lpxJnJyZkFqsnKyMiquQwLGTKI2SRrIWEK2qbuPnaVQSTXjucP" +
  "P7r7aGTi3qNB4b1H/Sj5wT1VRGqJnDSiPp+1JtDsi+mRzqnbV66MPfp+r6oEIncbX9hGA/nZbQxJWZdxFllUyCosYn0g+sAMAVqTlkCHSKnVTGgicojZYHZ5" +
  "/qGqqkP5uXdlpTWvNHNpdHaBF0ZYv0wBoG0s0MolTniqOdkqzirnaVW7Fhc/VQXoJLvOqqJ/l2TAoc6RkQ5WLXlpvG38Z6kWXGvLr6WVTcv/Ux4rLyqiZsot" +
  "AgeeIYOXq2i/Qz14BXj1795XgFeA/yPAPwE1a7RVExHDrwAAAABJRU5ErkJgglBLAwQAAAAAAAAAACEAtPkhvVEbAABRGwAAJAAAAHJlcy9taXBtYXAteHho" +
  "ZHBpLXY0L2ljX2xhdW5jaGVyLnBuZ4lQTkcNChoKAAAADUlIRFIAAACQAAAAkAgDAAAA0JgSigAAAwBQTFRF///////8/v/+/P7//Pz9/vv1/vXu+u7n9OXY" +
  "69jC4cq408C0+6VL9JdDyLSntZ2N9okz2YhEq4x0mYN2/3EU/m0Q6nUhyXIwnnRXiHFjeHVzcWxp+2cN9GAK318Sw2Ed3VgM21EGwlMRwEkIqGEvh2NKbGdj" +
  "clxNolMiokkVg0wpbFA9ZGRjYWBgXV1cWFhXU1RVYU5CUlFRTU9QSktNWUY6SklKSElKRkZFRERFQERHQUJDrD0EkDkLdDoaby4NUzssXjEXVywUTyQOQkA/" +
  "QD8/Pz8/QDw6QzcwQjIpQisdQiYXQiEQOT5COjw+OTs9Ojo6NTk9ODc3NjY3NDY4NDU3ODMxNDMzMzM0MjIzNy0nNycfNSIYNR8ULjQ4LjE0LTAyLy8vKi8y" +
  "LSwtKywsKSwuIywyKioqKyclKCkqJykrJyYnJSgrJCUnIScsICUpLyEbLh8YKCIgKh0YJR0ZIiQlISMlISIjISAgHyIkHiAiHh4gHR0eGiAlGh4hGh0fGRwe" +
  "LRkRIBoXGxoaHBgXGhsbGhobGhkbGhkaGhkZGhgZGRobGRkcGRkbGRkaGRkZGRgbGRgYGRcYGBobGBkbGBkaGBkZGBgbGBgaGBgZGBgYGBcaGBcZGBcYFxoc" +
  "FxkbFxkaFxkZFxkYFxgbFxgaFxgZFxgYFxcaFxcZFxcYFxcXFhkZFhgaFhgZFhgYFhcaFhcZFhcYFhcXFRgaFRcaFRcYEhkeExcZGhYWFxYZFxYYFxYXFhYZ" +
  "FhYYFhYXFRYZFRYYFBYZFRYXEhYZDRYaHRMQFxMTFRUZFRUXFRUWFRQVFBUXFBQUFBMVEhUYEhQWExMVEhITERQXERMWERIUERETERERFg8NEwwJEBQYDhUa" +
  "EBQVDxMWDxIVDhEVDxESDxASDBQaDBEUDBATBxIaBxAYDw8QDQ8RDA4RDQwNCwwOCg0QCQsNBwwQAw0VCwoLCQoMCwgJCAkLCAcIBwgKBggLAgkNBgYIAgYK" +
  "BQUFAwMEAQQFAgECAAMIAAADAAAAK9q/DwAAGAxJREFUeNrtnAlYFFe2gFtkFQSEuBA3BBREBdkFZHFjUUFAQQEXEBCRzQQQWRSCghoEEelMt2mSwlQl1WiT" +
  "7siSYJpBDT60FRQ1KIpA2DeR3S3yzq1uE5M3zkycypt57+NIV1dXdd/665xzzzm37v1k/PgfJoxxoHGgcaBxoHGgcaBxoD8VSPg35CuWWL76XvhuQrJet/C3" +
  "zv5xoK4+JANDfW03K4V8vlDIJ0k+egn4fIGAJOEAEqFQADtwhg/HqC8I0FcFlTfb+oYGqDY66QF6OYbkZd9NkuDxSB6fh2EYj0fAi5Jz8A8+ErxzOIk+YzxS" +
  "coZHiLfCO31j4jboAXqO2uojM3KYuORCwMInftmnyDAJXx7svj7FK4AbQHTYKT6F9Jw+oLaMT0ne2dcXQlfHJHvYr8ewc+KdggKKpaBAAsQHdZ5qoxWoLYMk" +
  "WTgu0RCB/0JEARVQ5oNXHpZHHaFQYAP7OCkUCJCl09toBOrLEHcUjOAjq2BvCg/LY6alfnLsE9g/c0ZyrqAg70xeAfrAAp8XYF8RPMFf+ugCevlc3GlBLzjG" +
  "w34reZ8cOlbS2tr0uAlLTfskL09MdRZ8CTtD5J3FWIJyIV/sZ+RzuoDa0lgc1m+1IpH0Qycut7ZGr9CZrre25nHT+dQ0JpYHgjybOAM7GAF9X2xdPquNnl5W" +
  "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" +
  "YXVuY2hlcl9yb3VuZC5wbmcAAACJUE5HDQoaCgAAAA1JSERSAAAAkAAAAJAIAwAAANCYEooAAAMAUExURf///////P7//vz+//z8/f779f717vru5/Tl2OvY" +
  "wuHKuNPAtPulS/SXQ8i0p7WdjfaJM9mIRKuMdJmDdv9xFP5tEOp1IclyMJ50V4hxY3h1c3FsaftnDfRgCt9fEsNhHd1YDNtRBsJTEcBJCKhhL4djSmxnY3Jc" +
  "TaJTIqJJFYNMKWxQPWRkY2FgYF1dXFhYV1NUVWFOQlJRUU1PUEpLTVlGOkpJSkhJSkZGRURERUBER0FCQ6w9BJA5C3Q6Gm8uDVM7LF4xF1csFE8kDkJAP0A/" +
  "Pz8/P0A8OkM3MEIyKUIrHUImF0IhEDk+Qjo8Pjk7PTo6OjU5PTg3NzY2NzQ2ODQ1NzgzMTQzMzMzNDIyMzctJzcnHzUiGDUfFC40OC4xNC0wMi8vLyovMi0s" +
  "LSssLCksLiMsMioqKisnJSgpKicpKycmJyUoKyQlJyEnLCAlKS8hGy4fGCgiICodGCUdGSIkJSEjJSEiIyEgIB8iJB4gIh4eIB0dHhogJRoeIRodHxkcHi0Z" +
  "ESAaFxsaGhwYFxobGxoaGxoZGxoZGhoZGRoYGRkaGxkZHBkZGxkZGhkZGRkYGxkYGBkXGBgaGxgZGxgZGhgZGRgYGxgYGhgYGRgYGBgXGhgXGRgXGBcaHBcZ" +
  "GxcZGhcZGRcZGBcYGxcYGhcYGRcYGBcXGhcXGRcXGBcXFxYZGRYYGhYYGRYYGBYXGhYXGRYXGBYXFxUYGhUXGhUXGBIZHhMXGRoWFhcWGRcWGBcWFxYWGRYW" +
  "GBYWFxUWGRUWGBQWGRUWFxIWGQ0WGh0TEBcTExUVGRUVFxUVFhUUFRQVFxQUFBQTFRIVGBIUFhMTFRISExEUFxETFhESFBERExERERYPDRMMCRAUGA4VGhAU" +
  "FQ8TFg8SFQ4RFQ8REg8QEgwUGgwRFAwQEwcSGgcQGA8PEA0PEQwOEQ0MDQsMDgoNEAkLDQcMEAMNFQsKCwkKDAsICQgJCwgHCAcICgYICwIJDQYGCAIGCgUF" +
  "BQMDBAEEBQIBAgADCAAAAwAAACvavw8AABgMSURBVHja7ZwJWBRXtoBbZBUEhLgQNwQURAXZBWRxY1FBQEEBFxAQkc0EEFkUgoIaBBHpTLdpksJUJdVok+7I" +
  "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" +
  "d3V1bmn6aA73YwvrYxDWZR3qWgneVgjPVhDLSgWqXimoUB2yRgyQRBZ1aWF5Xkx3VDt7SSZlZWNgYF9dW1pYWFhYVFJTU1NRUVFOT1FMTE1gRjdLSUhISUpH" +
  "R0dFR0lERUdDREVDQkNAQkWoPASPOQxuORppLxFWPjBZNSBXLxdYKBFFPjpBQEBAPz8+P0A9PT1FOTJHMyhELB9GIxI8PT84PUA6Ozw6Ojs5OTk1ODs5NjY2" +
  "Njc1NjczNTc2MzIzMzQyMzQxMjMyMC81KiU2JBw1HxQuMjUtMDItLzEtLi8tLS0pLTAsKysqKywoKy0lKi4pKSknKSspJiYmKColJSYkJyojJSYhJisiJCYk" +
  "IiIhIiQtHhckHRofIiUfISIfICIeHh8dICMcHiAdHR4ZHiEbHB0aGx0YGx4kGRUbGRkaGhwaGhoaGRsaGRoaFxgZGhsZGRsZGRoZGBsZGBoZGBkZFxgYGhsY" +
  "GRsYGRoYGRkYGBsYGBoYGBkYGBgYFxoYFxkYFxgXGhwXGRwXGRoXGRkXGRgXGBsXGBoXGBkXGBgXFxoXFxkXFxgXFxcWGRoWGBsWGBkWGBgWGBcWFxoWFxkW" +
  "FxgWFxcVGBoVFxoVFxgVFxcUGBoQGB0cFhUXFhkXFhgXFhcWFhkWFhgWFhcVFhgVFhcUFhgRFhkfEw0XEhEVFRcVFRYVEA8UFRcUFBYUERMTFRcSFBYTExUS" +
  "EhQSDw4RFBcRExURERIRERERDg8PFBgPExYPEhQNEhQPERMPEBENERMLFBoLExkIExoKEhgIERgHERgKEBYFEBgDEBcODxAODg8NDhALDxENDQ4LDQ4KDhIJ" +
  "DREKDA4HDRMMCwsKCgwJCgwHCw4ICgsLCAgICAkHCAkGCQsDCQwEBwoEBggFBAQBAgMABAcAAAMAAADfNBAPAAAmqUlEQVR42u2cB1hUV9r4R0AJTTTEQgJi" +
  "AQw9NEFBKRaKgNKLEJSu9C5VOgoKKu6MC3Ewc5M7yJBvJsqqwb0gIAqhCOYvCGqMZhERDUoVkPB/z72Dmt3sl/12HTd5Hs7DDFPvvL/z1nPuOZf23R+80eYA" +
  "5gDmAOYA5gDmAOYA5gDmAOYA5gDmAOYAfkcAxD9v+C8a8Xbav3zQ/xygoZXfmlpb29pam/5j2avg1kQeqmn20A0CBMBvzLxqU89uNF0mcAzj8AicxWJhHA7c" +
  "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" +
  "M9G7GMOkQ55X1BrZhSidStw04XzH6fKbEthU0tcie/TzbxP+y/EDxntBa9c9C+SSWn07ulgzvxR6QgFq0Xk82Dma4l0cJH4XYwisOTu/3SEjPofB8Vp7/orj" +
  "zFrXE/IexTRxDiGYPU5eDHqzUwO9izEsnEmT3MTeGdCqaEKnotP0Yp7QaS5ug1Om9e/2wSDOecB3MYbAbvCChn23YLxW4TywxhHYRAuBITAEhsBQCAyBITAE" +
  "hkJgCAyBITAUAkNgCAyBoRAYAkNgCAyFwBAYAkNgCAyBITAEhsAQGAJDYAgMgSEwBIbAUCgUCoVCoVAoFAqFQqFQKBQKhUKhUCgUCoVCoVAoFAqFQqFQKBQK" +
  "hUKhUCgUCoVCoVAoFAqFQqFQKBQKhUKhUCgUCoVCoVAoFAqFQqFQKBQKhUKhUCgUCoW6hfr/Sd/hZR8xaOAAAAAASUVORK5CYIJQSwMEAAAAAAAAAAAhAEdK" +
  "dMHuKQAA7ikAACsAAwByZXMvbWlwbWFwLXh4eGhkcGktdjQvaWNfbGF1bmNoZXJfcm91bmQucG5nAAAAiVBORw0KGgoAAAANSUhEUgAAAMAAAADACAMAAABl" +
  "Apw1AAADAFBMVEX///////v+///8///8/f35/P37+/v++/X7+ff+8+j66tz038nny7DcuJj8qE7HqZX9mT37jTPTlWGtkH79exn5cBXhfDDeciiwe1GXeWZ6" +
  "d3V1bmn6aA73YwvrYxDWZR3qWgneVgjPVhDLSgWqXimoUB2yRgyQRBZ1aWF5Xkx3VDt7SSZlZWNgYF9dW1pYWFhYVFJTU1NRUVFOT1FMTE1gRjdLSUhISUpH" +
  "R0dFR0lERUdDREVDQkNAQkWoPASPOQxuORppLxFWPjBZNSBXLxdYKBFFPjpBQEBAPz8+P0A9PT1FOTJHMyhELB9GIxI8PT84PUA6Ozw6Ojs5OTk1ODs5NjY2" +
  "Njc1NjczNTc2MzIzMzQyMzQxMjMyMC81KiU2JBw1HxQuMjUtMDItLzEtLi8tLS0pLTAsKysqKywoKy0lKi4pKSknKSspJiYmKColJSYkJyojJSYhJisiJCYk" +
  "IiIhIiQtHhckHRofIiUfISIfICIeHh8dICMcHiAdHR4ZHiEbHB0aGx0YGx4kGRUbGRkaGhwaGhoaGRsaGRoaFxgZGhsZGRsZGRoZGBsZGBoZGBkZFxgYGhsY" +
  "GRsYGRoYGRkYGBsYGBoYGBkYGBgYFxoYFxkYFxgXGhwXGRwXGRoXGRkXGRgXGBsXGBoXGBkXGBgXFxoXFxkXFxgXFxcWGRoWGBsWGBkWGBgWGBcWFxoWFxkW" +
  "FxgWFxcVGBoVFxoVFxgVFxcUGBoQGB0cFhUXFhkXFhgXFhcWFhkWFhgWFhcVFhgVFhcUFhgRFhkfEw0XEhEVFRcVFRYVEA8UFRcUFBYUERMTFRcSFBYTExUS" +
  "EhQSDw4RFBcRExURERIRERERDg8PFBgPExYPEhQNEhQPERMPEBENERMLFBoLExkIExoKEhgIERgHERgKEBYFEBgDEBcODxAODg8NDhALDxENDQ4LDQ4KDhIJ" +
  "DREKDA4HDRMMCwsKCgwJCgwHCw4ICgsLCAgICAkHCAkGCQsDCQwEBwoEBggFBAQBAgMABAcAAAMAAADfNBAPAAAmqUlEQVR42u2cB1hUV9r4R0AJTTTEQgJi" +
  "AQw9NEFBKRaKgNKLEJSu9C5VOgoKKu6MC3Ewc5M7yJBvJsqqwb0gIAqhCOYvCGqMZhERDUoVkPB/z72Dmt3sl/12HTd5Hs7DDFPvvL/z1nPuOZf23R+80eYA" +
  "5gDmAOYA5gDmAOYA5gDmAOYA5gDmAOYAfkcAxD9v+C8a8Xbav3zQ/xygoZXfmlpb29pam/5j2avg1kQeqmn20A0CBMBvzLxqU89uNF0mcAzj8AicxWJhHA7c" +
  "c8jGhRdwLpcDr+EceMDl4hx4wsUwDG7oZQw+ymUT8IzLa2jtefby9YFv4O8CYKqHyM+nc5CA8FfKZDKR2Oie38q5CKacg4O05YgONXgb53L+vmFMOuty79S7" +
  "BHjZS8/HWHTWKxlIyXHstVBM8o98h/n6pdkX32g4EIGGOMeLet8dwFRrPjKdN4UhxWT+8unfPWSeqWDxn1RUoNtXX5EAs2+nN029I4BJHuuvr373lZjM17Iy" +
  "Z7u9YpaA/wrcfVXBB/gKHjHPkBrgEOitCiZv8p0ATOEsnI7Ti1h0+iv5WcxZFTBfAVR8xcdA96XMUvJlJghfUVGO7r9CLxTRSXGxM8iZmMTUOwB42QTSUw3E" +
  "Ie2+lPn3DV4qR/JhX1RQPKdPv/pQaUVF6enS0orT8BgOQgGcQnGKgze9FDxAbzZffOh1DHtlMr9spaWlp5l5OXl1dTk5J9Dz06dPU6/DXUVp6VcVyGTQUwqA" +
  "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" +
  "K0T/Ju8/QT8izKz3lX7Nit584kdoPPzqfaK2W7kD/bPzDVBLAwQAAAAAAAAAACEA/m/alOAJAADgCQAADgACAHJlc291cmNlcy5hcnNjAAACAAwA4AkAAAEA" +
  "AAABABwASAMAABEAAAAAAAAAAAEAAGAAAAAAAAAAAAAAACgAAABWAAAAewAAAKsAAADWAAAA+wAAACsBAABWAQAAfAEAAK0BAADZAQAAAAIAADICAABfAgAA" +
  "hwIAALoCAAAlJXJlcy9taXBtYXAtYW55ZHBpLXYyNi9pY19sYXVuY2hlci54bWwAKytyZXMvbWlwbWFwLWFueWRwaS12MjYvaWNfbGF1bmNoZXJfcm91bmQu" +
  "eG1sACIicmVzL21pcG1hcC1oZHBpLXY0L2ljX2xhdW5jaGVyLnBuZwAtLXJlcy9taXBtYXAtaGRwaS12NC9pY19sYXVuY2hlcl9mb3JlZ3JvdW5kLnBuZwAo" +
  "KHJlcy9taXBtYXAtaGRwaS12NC9pY19sYXVuY2hlcl9yb3VuZC5wbmcAIiJyZXMvbWlwbWFwLW1kcGktdjQvaWNfbGF1bmNoZXIucG5nAC0tcmVzL21pcG1h" +
  "cC1tZHBpLXY0L2ljX2xhdW5jaGVyX2ZvcmVncm91bmQucG5nACgocmVzL21pcG1hcC1tZHBpLXY0L2ljX2xhdW5jaGVyX3JvdW5kLnBuZwAjI3Jlcy9taXBt" +
  "YXAteGhkcGktdjQvaWNfbGF1bmNoZXIucG5nAC4ucmVzL21pcG1hcC14aGRwaS12NC9pY19sYXVuY2hlcl9mb3JlZ3JvdW5kLnBuZwApKXJlcy9taXBtYXAt" +
  "eGhkcGktdjQvaWNfbGF1bmNoZXJfcm91bmQucG5nACQkcmVzL21pcG1hcC14eGhkcGktdjQvaWNfbGF1bmNoZXIucG5nAC8vcmVzL21pcG1hcC14eGhkcGkt" +
  "djQvaWNfbGF1bmNoZXJfZm9yZWdyb3VuZC5wbmcAKipyZXMvbWlwbWFwLXh4aGRwaS12NC9pY19sYXVuY2hlcl9yb3VuZC5wbmcAJSVyZXMvbWlwbWFwLXh4" +
  "eGhkcGktdjQvaWNfbGF1bmNoZXIucG5nADAwcmVzL21pcG1hcC14eHhoZHBpLXY0L2ljX2xhdW5jaGVyX2ZvcmVncm91bmQucG5nACsrcmVzL21pcG1hcC14" +
  "eHhoZHBpLXY0L2ljX2xhdW5jaGVyX3JvdW5kLnBuZwAAAiABjAYAAH8AAABjAG8AbQAuAGIAbwB4AGMAbwBsAHUAbQBuAC4AYQBwAHAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAEAAAAAAAB0AQAAAAAAAAAAAAABABwAVAAAAAMAAAAAAAAAAAAAACgAAAAAAAAAAAAAAA4AAAAeAAAA" +
  "BQBjAG8AbABvAHIAAAAGAG0AaQBwAG0AYQBwAAAABQBzAHQAeQBsAGUAAAABABwAkAAAAAUAAAAAAAAAAAEAADAAAAAAAAAAAAAAABkAAAAnAAAAQAAAAFQA" +
  "AAAWFmljX2xhdW5jaGVyX2JhY2tncm91bmQACwtpY19sYXVuY2hlcgAWFmljX2xhdW5jaGVyX2ZvcmVncm91bmQAERFpY19sYXVuY2hlcl9yb3VuZAAICEFw" +
  "cFRoZW1lAAACAhAAFAAAAAEAAAABAAAAAAAAAAECVABoAAAAAQAAAAEAAABYAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAAAAAAAAAAgAAB0YFhb/AgIQABwAAAACAAAAAwAAAAAFAAAAAQAAAAUAAAECVACQAAAAAgAAAAMAAABgAAAA" +
  "QAAAAAAAAAAAAAAAAACgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAIAAAAAgAAAABAAAACAAAAwUA" +
  "AAAIAAAAAgAAAAgAAAMGAAAACAAAAAMAAAAIAAADBwAAAAECVACQAAAAAgAAAAMAAABgAAAAQAAAAAAAAAAAAAAAAADwAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAIAAAAAgAAAABAAAACAAAAwIAAAAIAAAAAgAAAAgAAAMDAAAACAAAAAMAAAAIAAADBAAAAAEC" +
  "VACQAAAAAgAAAAMAAABgAAAAQAAAAAAAAAAAAAAAAABAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAA" +
  "IAAAAAgAAAABAAAACAAAAwgAAAAIAAAAAgAAAAgAAAMJAAAACAAAAAMAAAAIAAADCgAAAAECVACQAAAAAgAAAAMAAABgAAAAQAAAAAAAAAAAAAAAAADgAQAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAIAAAAAgAAAABAAAACAAAAwsAAAAIAAAAAgAAAAgAAAMMAAAA" +
  "CAAAAAMAAAAIAAADDQAAAAECVACQAAAAAgAAAAMAAABgAAAAQAAAAAAAAAAAAAAAAACAAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAQAAAAIAAAAAgAAAABAAAACAAAAw4AAAAIAAAAAgAAAAgAAAMPAAAACAAAAAMAAAAIAAADEAAAAAECVACAAAAAAgAAAAMAAABgAAAA" +
  "QAAAAAAAAAAAAAAAAAD+/wAAAAAAAAAAGgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/////EAAAAAgAAAABAAAACAAAAwAA" +
  "AAAIAAAAAwAAAAgAAAMBAAAAAgIQABQAAAADAAAAAQAAAAAAAAABAlQAjAAAAAMAAAABAAAAWAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAABAAQAAABBAgMBAwAAAFQAAQEIAAAd/////1EEAQEIAAAdJxgR/1IEAQEIAAAdJxgR/1BL" +
  "AwQUAAAACABnfZpdWCKnQhEgAAAYPgAACwAcAGNsYXNzZXMuZGV4VVQJAAOS4C9rkuAva3V4CwABBAAAAAAEAAAAAI17DWBcxXXuuffurmT9rla2JS22dbWS" +
  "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" +
  "moGGPOfBJRaEwskUN6ona62+RXRLAES9sU0PxtXt6BXv2yHHm6/nNtRMiNbaSziNinrU+fNmbTSi7UgbrarWBuIPEHmsQrnD7dSXhU5iEtFBQamqtl1hwcQk" +
  "S8QRHOi8zFIsgKW2t+sFSo0T4g71Cvj9mLdXGstSc956s5jHam42gUdkb05/5uwMEn0QYLY+5o2fc7EU3WF92SnH68RlhXdHtjk58z7FiEBj9PfRNwtjWbjQ" +
  "3UkA5pVLje097BXxPwh6e6vHk5IKHW9MOliH/BDrui64htmwjJjMnFGvGtI+7fPDO0ncg31Zq6yookCmVXyW7U0Hwzgiez5AYW7KGgLTe6NrYjkRGyL073Kv" +
  "kP86atWh6MeLHqA2+uQfXXR74FGYs2PGFzac69ruqYY0qxljxZRMsUFTElziiMvPT+B3AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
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
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPgPAAAAAAAAQVBLIFNpZyBCbG9jayA0MlBLAQIAAAAAAAAIAAAAIQBl2jU8" +
  "iAQAAPAMAAATAAAAAAAAAAAAAAAAAAAAAABBbmRyb2lkTWFuaWZlc3QueG1sUEsBAgAAAAAAAAAAAAAhAFo6X52BBwAAgQcAACIAAAAAAAAAAAAAAAAAuQQA" +
  "AHJlcy9taXBtYXAtbWRwaS12NC9pY19sYXVuY2hlci5wbmdQSwECAAAAAAAAAAAAACEA9a4qYysGAAArBgAALQAAAAAAAAAAAAAAAAB9DAAAcmVzL21pcG1h" +
  "cC1tZHBpLXY0L2ljX2xhdW5jaGVyX2ZvcmVncm91bmQucG5nUEsBAgAAAAAAAAAAAAAhAFo6X52BBwAAgQcAACgAAAAAAAAAAAAAAAAA8xIAAHJlcy9taXBt" +
  "YXAtbWRwaS12NC9pY19sYXVuY2hlcl9yb3VuZC5wbmdQSwECAAAAAAAAAAAAACEAdRpU8SkLAAApCwAAIgAAAAAAAAAAAAAAAAC9GgAAcmVzL21pcG1hcC1o" +
  "ZHBpLXY0L2ljX2xhdW5jaGVyLnBuZ1BLAQIAAAAAAAAAAAAAIQCrNe62SAoAAEgKAAAtAAAAAAAAAAAAAAAAACkmAAByZXMvbWlwbWFwLWhkcGktdjQvaWNf" +
  "bGF1bmNoZXJfZm9yZWdyb3VuZC5wbmdQSwECAAAAAAAAAAAAACEAdRpU8SkLAAApCwAAKAAAAAAAAAAAAAAAAAC8MAAAcmVzL21pcG1hcC1oZHBpLXY0L2lj" +
  "X2xhdW5jaGVyX3JvdW5kLnBuZ1BLAQIAAAAAAAAAAAAAIQDaL1fEig8AAIoPAAAjAAAAAAAAAAAAAAAAAC08AAByZXMvbWlwbWFwLXhoZHBpLXY0L2ljX2xh" +
  "dW5jaGVyLnBuZ1BLAQIAAAAAAAAAAAAAIQBF47hC8g4AAPIOAAAuAAAAAAAAAAAAAAAAAPpLAAByZXMvbWlwbWFwLXhoZHBpLXY0L2ljX2xhdW5jaGVyX2Zv" +
  "cmVncm91bmQucG5nUEsBAgAAAAAAAAAAAAAhANovV8SKDwAAig8AACkAAAAAAAAAAAAAAAAAOlsAAHJlcy9taXBtYXAteGhkcGktdjQvaWNfbGF1bmNoZXJf" +
  "cm91bmQucG5nUEsBAgAAAAAAAAAAAAAhALT5Ib1RGwAAURsAACQAAAAAAAAAAAAAAAAADmsAAHJlcy9taXBtYXAteHhoZHBpLXY0L2ljX2xhdW5jaGVyLnBu" +
  "Z1BLAQIAAAAAAAAAAAAAIQB4lhwzkRoAAJEaAAAvAAAAAAAAAAAAAAAAAKGGAAByZXMvbWlwbWFwLXh4aGRwaS12NC9pY19sYXVuY2hlcl9mb3JlZ3JvdW5k" +
  "LnBuZ1BLAQIAAAAAAAAAAAAAIQC0+SG9URsAAFEbAAAqAAAAAAAAAAAAAAAAAIGhAAByZXMvbWlwbWFwLXh4aGRwaS12NC9pY19sYXVuY2hlcl9yb3VuZC5w" +
  "bmdQSwECAAAAAAAAAAAAACEAR0p0we4pAADuKQAAJQAAAAAAAAAAAAAAAAAdvQAAcmVzL21pcG1hcC14eHhoZHBpLXY0L2ljX2xhdW5jaGVyLnBuZ1BLAQIA" +
  "AAAAAAAAAAAAIQCYF08BcCgAAHAoAAAwAAAAAAAAAAAAAAAAAE7nAAByZXMvbWlwbWFwLXh4eGhkcGktdjQvaWNfbGF1bmNoZXJfZm9yZWdyb3VuZC5wbmdQ" +
  "SwECAAAAAAAAAAAAACEAR0p0we4pAADuKQAAKwAAAAAAAAAAAAAAAAAMEAEAcmVzL21pcG1hcC14eHhoZHBpLXY0L2ljX2xhdW5jaGVyX3JvdW5kLnBuZ1BL" +
  "AQIAAAAAAAAIAAAAIQA6tzFs3AAAAMABAAAlAAAAAAAAAAAAAAAAAEY6AQByZXMvbWlwbWFwLWFueWRwaS12MjYvaWNfbGF1bmNoZXIueG1sUEsBAgAAAAAA" +
  "AAgAAAAhADq3MWzcAAAAwAEAACsAAAAAAAAAAAAAAAAAZTsBAHJlcy9taXBtYXAtYW55ZHBpLXYyNi9pY19sYXVuY2hlcl9yb3VuZC54bWxQSwECAAAAAAAA" +
  "AAAAACEA/m/alOAJAADgCQAADgAAAAAAAAAAAAAAAACKPAEAcmVzb3VyY2VzLmFyc2NQSwECHgMUAAAACABnfZpdWCKnQhEgAAAYPgAACwAYAAAAAAAAAAAA" +
  "sIGYRgEAY2xhc3Nlcy5kZXhVVAUAA5LgL2t1eAsAAQQAAAAABAAAAABQSwECFAAUAAAICABnfZpdB2EA9eYDAAAZCQAAFAAAAAAAAAAAAAAAAADuZgEATUVU" +
  "QS1JTkYvQU5EUk9JREQuU0ZQSwECFAAUAAAICABnfZpdkZHq9i0EAADdBAAAFQAAAAAAAAAAAAAAAAAGawEATUVUQS1JTkYvQU5EUk9JREQuUlNBUEsBAhQA" +
  "FAAACAgAZ32aXa2alzfNAgAAmggAABQAAAAAAAAAAAAAAAAAZm8BAE1FVEEtSU5GL01BTklGRVNULk1GUEsFBgAAAAAXABcAWAcAAACQAQAAAA==";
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
        const bin = atob(APK_3_1_B64);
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
        return json({ version: "57", apkUrl: "/rasin-saze.apk", apkVersion: "3.1" });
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





