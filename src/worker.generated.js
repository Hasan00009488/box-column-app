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
  "/apple-touch-icon.png": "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"
};
// Rasin Sazeh Android APK 3.0 (direct camera capture), embedded like
// ICON_PNGS because the build fetches /rasin-saze.apk from the live
// site, which still serves the old 2.0 file. Serving it here puts
// the new file on the site with this deploy.
var APK_3_0_B64 =
  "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" +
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
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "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" +
  "xiZOKj5VQBWm3q6PLDOa+GA+s2M5ygiIHXs5GFMOsU4eGQkpOuet3F738YkdS/bCdo785WAY4V8tGi7bwaHTx1HeW/XqvseWXIja6tNj+C3d0gsQKfeT4irv" +
  "26+dA1S1KfZYP45AlumZTBOWq2afYCP15tg4KKHQRr3wIbr7SYZStmfUXUcLrpLf5NFMa4xpAK4+UiYBAAAwggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEK" +
  "AoIBAQCwSqtu2ptd2TPYgFvkawF10ExlEjrCChIrsrJhLeBPqjaYsglLG4qedMLW6uGmT/UBYr+B3f9xCsrpziogTQNJ/ueuME2j4p2pftltCngOsNmUaGo5" +
  "WD0pDweFJZP9F26H++1NdATAWKNWEBVURcEQEW9K1fei0GWUQWhevYDAduUM6KFCI5ROA3Xd+Zk7X5Y+ZJxpVq1x3qqfxrmcfjDe7ENoUGDRt1v6c2jLxhB0" +
  "IdnVm05QtFxLCjGNdjtc/jIUj1ZT1PsyoY1361lPlfFyJgWedcNZHb8JcGFAQjp3HwsBgnYDmbmAwass2gIWEiCJfygTT5OFuR0d++PNrMzXAgMBAAFOBAAA" +
  "AAAAAHdlckIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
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
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD4DwAAAAAAAEFQSyBTaWcgQmxvY2sgNDJQSwECAAAAAAAACAAAACEAIU0GOowEAADsDAAAEwAAAAAAAAAAAAAA" +
  "AAAAAAAAQW5kcm9pZE1hbmlmZXN0LnhtbFBLAQIAAAAAAAAIAAAAIQCDqc1zjQEAAEADAAAcAAAAAAAAAAAAAAAAAL0EAAByZXMvZHJhd2FibGUvaWNfbGF1" +
  "bmNoZXIueG1sUEsBAgAAAAAAAAAAAAAhAJM14JsQAwAAEAMAAA4AAAAAAAAAAAAAAAAAhAYAAHJlc291cmNlcy5hcnNjUEsBAh4DFAAAAAgAhx2aXdOc6oic" +
  "HwAA+DwAAAsAGAAAAAAAAAAAALCBwAkAAGNsYXNzZXMuZGV4VVQFAAMNOC9rdXgLAAEEAAAAAAQAAAAAUEsBAhQAFAAACAgAhx2aXe6B8xhgAQAAAAIAABQA" +
  "AAAAAAAAAAAAAAAAoSkAAE1FVEEtSU5GL0FORFJPSURELlNGUEsBAhQAFAAACAgAhx2aXTZ/9MguBAAA3QQAABUAAAAAAAAAAAAAAAAAMysAAE1FVEEtSU5G" +
  "L0FORFJPSURELlJTQVBLAQIUABQAAAgIAIcdml3dWSsTEgEAAIEBAAAUAAAAAAAAAAAAAAAAAJQvAABNRVRBLUlORi9NQU5JRkVTVC5NRlBLBQYAAAAABwAH" +
  "AN8BAAAAUAAAAAA=";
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
        const bin = atob(APK_3_0_B64);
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
        return json({ version: "55", apkUrl: "/rasin-saze.apk", apkVersion: "3.0" });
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





