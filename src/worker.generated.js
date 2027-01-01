// GENERATED FILE — do not edit directly.
// Built deterministically by scripts/build-worker.mjs from canonical text
// sources: src/lib.js, src/auth.js, src/worker-main.js.
// Edit those sources and run: npm run build:worker
var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/lib.js
function splitShares(total) {
  if (!Number.isInteger(total)) throw new Error('total must be integer tomans');
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const base = Math.floor(abs / 3);
  const rem = abs % 3;
  return [0,1,2].map(i => sign * (base + (i < rem ? 1 : 0)));
}
__name(splitShares, "splitShares");
function normalizeCode(code) {
  return String(code ?? '').replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/ي/g,'ی').replace(/ك/g,'ک').trim().replace(/\s+/g,' ').toUpperCase();
}
__name(normalizeCode, "normalizeCode");
function amountFor(weightKg, pricePerKg) {
  const grams = Math.round(Number(weightKg) * 1000);
  if (!Number.isFinite(grams) || grams <= 0) throw Object.assign(new Error('وزن معتبر نیست'),{status:400});
  if (!Number.isInteger(pricePerKg) || pricePerKg <= 0) throw Object.assign(new Error('قیمت معتبر نیست'),{status:400});
  return { grams, amount: Math.round(grams * pricePerKg / 1000) };
}
__name(amountFor, "amountFor");
function isValidJalaliDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s||''));
  if (!m) return false;
  const y=+m[1], mo=+m[2], d=+m[3];
  if (y<1300||y>1500||mo<1||mo>12||d<1) return false;
  const max = mo<=6?31:mo<=11?30:(isLeapJalali(y)?30:29);
  return d<=max;
}
__name(isValidJalaliDate, "isValidJalaliDate");
function isLeapJalali(y) {
  const breaks=[-61,9,38,199,426,686,756,818,1111,1181,1210,1635,2060,2097,2192,2262,2324,2394,2456,3178];
  let jp=breaks[0], jump=0;
  for(let i=1;i<breaks.length;i++){const jm=breaks[i];jump=jm-jp;if(y<jm)break;jp=jm;}
  let n=y-jp;
  if(jump-n<6)n=n-jump+Math.floor((jump+4)/33)*33;
  let leap=((n+1)%33-1)%4;
  if(leap===-1)leap=4;
  return leap===0;
}
__name(isLeapJalali, "isLeapJalali");
function monthOf(date){ return String(date).slice(0,7); }
__name(monthOf, "monthOf");
function requireRole(user, roles){
  if(!user || !user.is_active) { const e=new Error('دسترسی شما فعال نیست'); e.status=403; throw e; }
  if(!roles.includes(user.role)){ const e=new Error('برای این کار دسترسی ندارید'); e.status=403; throw e; }
}
__name(requireRole, "requireRole");

// src/auth.js
// Authentication primitives for Rasin Sazeh (PBKDF2 password/PIN hashing,
// the strengthened password policy actually shipped in the Worker, and
// session-cookie helpers). This module is the canonical text source: the
// deployable bundle src/worker.generated.js is produced from it by
// scripts/build-worker.mjs — edit here, then run `npm run build:worker`.
// Keep values in sync with what the Worker ships (tests import this file
// directly, and test/build-reproducible.test.js pins the parity).
const PASSWORD_ITERATIONS = 100000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_IDLE_MS = 24 * 60 * 60 * 1000;
const SESSION_TOUCH_MS = 5 * 60 * 1000;
const SESSION_COOKIE = "__Host-box-session";
// Preview channel: a server-side, per-session beta shell for the admin only.
// The stable shell stays at version "79"; the preview overlay has its own version.
const PREVIEW_VERSION = "82-preview.1";
const PREVIEW_ASSET_PREFIX = "/__preview/";
const enc = new TextEncoder();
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
const WEAK_PASSWORDS = new Set([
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
      /password|passwd|pin|token|secret|hash|salt|credential|cookie|authorization/i.test(k) ? "[حذف شد]" : redactSecrets(v)
    ]));
  }
  return value;
}
__name(redactSecrets, "redactSecrets");

// src/worker-main.js
var json = /* @__PURE__ */ __name((data, status = 200, extraHeaders = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", ...extraHeaders } }), "json");
var now = /* @__PURE__ */ __name(() => Date.now(), "now");
var uid = /* @__PURE__ */ __name(() => crypto.randomUUID(), "uid");
var TABLES = ["users", "projects", "phases", "priorities", "box_columns", "company_payments", "partner_payouts", "expenses", "attendance", "daily_notes", "invoices", "invoice_columns"];
var OPTIONAL_BACKUP_TABLES = ["support_tickets", "project_parts", "investment_assets", "investment_asset_partner_txns", "investment_asset_expenses", "investment_partners", "investment_contribution_ledger", "investment_settlement_payments"];
// Personal ledger + finance tables ride along ONLY in the external KV backup
// (run/download/restore are primary-owner only). personal_backups is excluded:
// it stores the snapshots themselves. Internal snapshot() stays lean on purpose.
var PERSONAL_BACKUP_TABLES = ["personal_people", "personal_entries", "personal_entry_history", "finance_accounts", "finance_categories", "finance_transactions", "finance_journal_entries", "finance_journal_lines"];
var AUTO_BACKUP_THROTTLE_MS = 5 * 60 * 1e3;
var RESTORE_CHUNK_SIZE = 50;
// v40: stay safely below D1's 2,000,000-byte maximum row size for backups.payload.
var BACKUP_PAYLOAD_MAX_CHARS = 1800 * 1024;
function httpError(message, status = 400, code) {
  return Object.assign(new Error(message), { status, code });
}
__name(httpError, "httpError");
function publicUser(u, env) {
  if (!u) return null;
  return {
    id: u.id,
    email: u.email,
    username: u.username || null,
    has_pin: u.pin_hash ? 1 : (u.has_pin ? 1 : 0),
    display_name: u.display_name,
    role: u.role,
    partner_slot: u.partner_slot,
    is_primary: env && isPrimaryOwner(u, env) ? 1 : 0,
    // Column-only accounts (ثبت و ویرایش ستون): see column_editor_accounts.
    column_only: u.column_only ? 1 : 0,
    is_active: u.is_active,
    must_change_password: u.must_change_password ? 1 : 0,
    has_password: u.password_hash ? 1 : 0
  };
}
__name(publicUser, "publicUser");

// Column-only access: accounts listed in column_editor_accounts may ONLY
// register and edit columns (plus the reads the column form/list needs).
// Stored outside users.role so the users CHECK constraint and the sessions
// foreign key stay untouched. The primary owner is never restricted.
var columnEditorTableReady = false;
async function ensureColumnEditorTable(env) {
  if (columnEditorTableReady) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS column_editor_accounts (user_id TEXT PRIMARY KEY, created_at INTEGER NOT NULL)").run();
  columnEditorTableReady = true;
}
__name(ensureColumnEditorTable, "ensureColumnEditorTable");
async function isColumnOnlyUser(env, user) {
  if (!user || !user.id || isPrimaryOwner(user, env)) return false;
  try {
    await ensureColumnEditorTable(env);
    const row = await env.DB.prepare("SELECT 1 x FROM column_editor_accounts WHERE user_id=?").bind(user.id).first();
    return !!row;
  } catch (e) {
    return false;
  }
}
__name(isColumnOnlyUser, "isColumnOnlyUser");
async function markColumnOnly(env, user) {
  if (user) user.column_only = (await isColumnOnlyUser(env, user)) ? 1 : 0;
  return user;
}
__name(markColumnOnly, "markColumnOnly");
var COLUMN_ONLY_ACTIONS = /* @__PURE__ */ new Set(["column.create", "column.update", "column.status"]);
function columnOnlyApiAllowed(method, pathname) {
  const m = String(method || "GET").toUpperCase();
  const read = m === "GET" || m === "HEAD";
  if (pathname === "/api/state" && read) return true;
  if (pathname === "/api/action" && m === "POST") return true; // action type checked in doAction
  if (pathname === "/api/app-version" && read) return true;
  if (pathname.startsWith("/api/auth/")) return ["/api/auth/status", "/api/auth/logout", "/api/auth/change-password", "/api/auth/set-pin"].includes(pathname);
  if (/^\/api\/columns\/[^/]+\/photos$/.test(pathname) && m === "POST") return true;
  if (/^\/api\/column-photos\/[^/]+$/.test(pathname) && read) return true;
  if (pathname === "/api/push/status" && read) return true;
  if (pathname === "/api/push/unsubscribe" && m === "POST") return true;
  return false;
}
__name(columnOnlyApiAllowed, "columnOnlyApiAllowed");
function restrictStateForColumnOnly(state) {
  if (!state || typeof state !== "object") return state;
  for (const k of ["payments", "payouts", "expenses", "attendance", "notes", "invoices", "backups", "events", "archivedProjects", "project_parts"]) {
    if (k in state) state[k] = [];
  }
  if (state.full && typeof state.full === "object") {
    for (const k of ["archivedProjects", "project_parts", "backups", "events"]) if (k in state.full) state.full[k] = [];
  }
  if (state.changed && typeof state.changed === "object") {
    for (const k of ["payments", "payouts", "expenses", "attendance", "notes", "invoices"]) if (k in state.changed) state.changed[k] = [];
  }
  if (state.deleted && typeof state.deleted === "object") {
    for (const k of ["payments", "payouts", "expenses", "attendance", "notes", "invoices"]) if (k in state.deleted) state.deleted[k] = [];
  }
  delete state.externalBackup;
  delete state.backupHealth;
  delete state.activeSessions;
  if (state.summary) state.summary = { totalAmount: 0, totalGrams: 0, shares: [0, 0, 0] };
  if (Array.isArray(state.users)) state.users = state.users.map((u) => ({ id: u.id, display_name: u.display_name, role: u.role, partner_slot: u.partner_slot, email: "" }));
  return state;
}
__name(restrictStateForColumnOnly, "restrictStateForColumnOnly");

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
      if (user2?.is_active) { await markColumnOnly(env, user2); return { user: user2, sessionId: null, dev: true }; }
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
  await markColumnOnly(env, user);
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
  try {
    await env.DB.prepare("ALTER TABLE support_tickets ADD COLUMN idempotency_key TEXT").run();
  } catch (e) {
    if (!String(e?.message || "").toLowerCase().includes("duplicate column")) throw e;
  }
  await env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS uq_support_tickets_user_idem ON support_tickets(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL").run();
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
      created_by TEXT,
      idempotency_key TEXT
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_column_photos_column_id ON column_photos(column_id, created_at)")
  ]);
  try {
    await env.DB.prepare("ALTER TABLE column_photos ADD COLUMN idempotency_key TEXT").run();
  } catch (e) {
    if (!String(e?.message || "").toLowerCase().includes("duplicate column")) throw e;
  }
  await env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS uq_column_photos_idem ON column_photos(idempotency_key) WHERE idempotency_key IS NOT NULL").run();
  columnPhotosTableReady = true;
}
__name(ensureColumnPhotosTable, "ensureColumnPhotosTable");
function normalizePhotoIdempotencyKey(value) {
  const key = value ? String(value).trim().slice(0, 120) : "";
  return key || null;
}
__name(normalizePhotoIdempotencyKey, "normalizePhotoIdempotencyKey");
function columnPhotoFromRow(row) {
  return { id: row.id, columnId: row.column_id, url: "/api/column-photos/" + row.id, mimeType: row.mime_type, sizeBytes: Number(row.size_bytes || 0), createdAt: row.created_at };
}
__name(columnPhotoFromRow, "columnPhotoFromRow");
async function columnPhotoByIdempotencyKey(env, key, columnId) {
  if (!key) return null;
  const existing = await env.DB.prepare("SELECT id,column_id,mime_type,size_bytes,created_at FROM column_photos WHERE idempotency_key=?").bind(key).first();
  if (!existing) return null;
  if (columnId && existing.column_id !== columnId) throw httpError("کلید ارسال عکس با ستون دیگری استفاده شده است", 409);
  return existing;
}
__name(columnPhotoByIdempotencyKey, "columnPhotoByIdempotencyKey");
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

// --- Investment Assets Module (Phase 1: Admin + Preview Channel only) ---
var INV_HEADERS = { "cache-control": "private, no-store", "vary": "Cookie" };
var INV_MAX_AMOUNT = 1000000000000;
var INV_MAX_PHOTOS_PER_ASSET = 10;
var INV_ASSET_TYPES = /* @__PURE__ */ new Set(["car", "land", "other"]);
var INV_STATUSES = /* @__PURE__ */ new Set(["active", "sold", "archived"]);
var INV_PAYERS = /* @__PURE__ */ new Set(["shared", "company", "partner1", "partner2", "partner3"]);
var INV_SETTLEMENT_STATUSES = /* @__PURE__ */ new Set(["none", "pending", "partial", "settled"]);
var INV_META_ALLOWLIST = {
  car: ["brand", "model", "year", "mileage", "color", "plate", "vin", "gearbox", "fuel", "custom_type_label"],
  land: ["area_sqm", "location", "usage_type", "deed_status", "registry_no", "dimensions", "custom_type_label"],
  other: ["custom_type_label"]
};
var investmentAssetTablesReady = new WeakSet();
async function ensureInvestmentAssetTables(env) {
  if (!env || !env.DB) return;
  if (investmentAssetTablesReady.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS investment_assets (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      asset_type TEXT NOT NULL DEFAULT 'other' CHECK(length(asset_type) BETWEEN 1 AND 40),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','sold','archived')),
      purchase_price INTEGER CHECK(purchase_price IS NULL OR purchase_price >= 0),
      purchase_date TEXT,
      seller TEXT NOT NULL DEFAULT '',
      purchase_note TEXT NOT NULL DEFAULT '',
      sale_price INTEGER CHECK(sale_price IS NULL OR sale_price >= 0),
      sale_fees INTEGER NOT NULL DEFAULT 0 CHECK(sale_fees >= 0),
      sale_date TEXT,
      buyer TEXT NOT NULL DEFAULT '',
      sale_note TEXT NOT NULL DEFAULT '',
      sale_snapshot_json TEXT,
      settlement_status TEXT NOT NULL DEFAULT 'none' CHECK(settlement_status IN ('none','pending','partial','settled')),
      meta_json TEXT NOT NULL DEFAULT '{}',
      note TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      updated_by TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted_at INTEGER
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_inv_assets_status ON investment_assets(status, deleted_at)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_inv_assets_type ON investment_assets(asset_type, deleted_at)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS investment_asset_partner_txns (
      id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL REFERENCES investment_assets(id) ON DELETE CASCADE,
      partner_slot INTEGER NOT NULL CHECK(partner_slot IN (1,2,3)),
      kind TEXT NOT NULL CHECK(kind IN ('deposit','withdrawal')),
      amount INTEGER NOT NULL CHECK(amount > 0),
      txn_date TEXT NOT NULL,
      txn_month TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      updated_by TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted_at INTEGER
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_inv_txns_asset_slot ON investment_asset_partner_txns(asset_id, partner_slot, deleted_at)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_inv_txns_date ON investment_asset_partner_txns(txn_date)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS investment_asset_expenses (
      id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL REFERENCES investment_assets(id) ON DELETE CASCADE,
      category TEXT NOT NULL DEFAULT '',
      amount INTEGER NOT NULL CHECK(amount > 0),
      exp_date TEXT NOT NULL,
      exp_month TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      payer TEXT NOT NULL DEFAULT 'shared' CHECK(payer IN ('shared','company','partner1','partner2','partner3')),
      receipt_note TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      updated_by TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted_at INTEGER
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_inv_exp_asset ON investment_asset_expenses(asset_id, deleted_at)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_inv_exp_date ON investment_asset_expenses(exp_date)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS investment_asset_photos (
      id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL,
      storage_type TEXT NOT NULL DEFAULT 'd1',
      r2_key TEXT,
      mime_type TEXT NOT NULL,
      data_base64 TEXT,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      caption TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_cover INTEGER NOT NULL DEFAULT 0 CHECK(is_cover IN (0,1)),
      created_at TEXT NOT NULL,
      created_by TEXT
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_inv_photos_asset ON investment_asset_photos(asset_id, sort_order, created_at)"),
    env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS uq_inv_photos_cover ON investment_asset_photos(asset_id) WHERE is_cover=1"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS investment_partners (
      id TEXT PRIMARY KEY,
      partner_slot INTEGER NOT NULL UNIQUE CHECK(partner_slot IN (1,2,3)),
      display_name TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS investment_contribution_ledger (
      id TEXT PRIMARY KEY,
      partner_id TEXT NOT NULL REFERENCES investment_partners(id),
      partner_slot INTEGER NOT NULL CHECK(partner_slot IN (1,2,3)),
      entry_type TEXT NOT NULL CHECK(entry_type IN ('contribution','withdrawal','reimbursable_expense','reimbursable_repayment','reversal')),
      amount INTEGER NOT NULL CHECK(amount > 0),
      signed_amount INTEGER NOT NULL,
      effective_date TEXT NOT NULL,
      effective_at INTEGER NOT NULL,
      asset_id TEXT,
      reverses_entry_id TEXT,
      idempotency_key TEXT UNIQUE,
      note TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      created_at INTEGER NOT NULL
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_inv_ledger_partner ON investment_contribution_ledger(partner_slot, effective_at)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_inv_ledger_date ON investment_contribution_ledger(effective_date)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_inv_ledger_reverses ON investment_contribution_ledger(reverses_entry_id)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS investment_settlement_payments (
      id TEXT PRIMARY KEY,
      partner_id TEXT NOT NULL REFERENCES investment_partners(id),
      partner_slot INTEGER NOT NULL CHECK(partner_slot IN (1,2,3)),
      direction TEXT NOT NULL CHECK(direction IN ('to_partner','from_partner')),
      amount INTEGER NOT NULL CHECK(amount > 0),
      payment_date TEXT NOT NULL,
      effective_at INTEGER NOT NULL,
      asset_id TEXT,
      idempotency_key TEXT UNIQUE,
      note TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      created_at INTEGER NOT NULL
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_inv_settle_partner ON investment_settlement_payments(partner_slot, effective_at)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_inv_settle_date ON investment_settlement_payments(payment_date)")
  ]);
  await ensureInvestmentPartnersAndMigrate(env);
  investmentAssetTablesReady.add(env.DB);
}
__name(ensureInvestmentAssetTables, "ensureInvestmentAssetTables");

function invJson(data, status = 200) {
  return json(data, status, INV_HEADERS);
}
__name(invJson, "invJson");

function invNormalizeDigits(s) {
  return String(s ?? "")
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06F0))
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660));
}
__name(invNormalizeDigits, "invNormalizeDigits");

function invIntAmount(v, label, { allowZero = false, allowNull = false } = {}) {
  if (v === null || v === undefined || v === "") {
    if (allowNull) return null;
    if (allowZero) return 0;
    throw httpError(`${label} الزامی است`, 400);
  }
  let n;
  if (typeof v === "number") {
    n = v;
  } else if (typeof v === "string") {
    const norm = invNormalizeDigits(v).trim();
    const hasSep = /[,\u066C\u060C]/.test(norm);
    if (hasSep && !/^\d{1,3}(?:[,\u066C]\d{3})+$/.test(norm)) {
      throw httpError(`${label} باید عدد صحیح نامنفی باشد (ممیز اعشاری مجاز نیست)`, 400);
    }
    const clean = norm.replace(/[\s,\u066C]/g, "");
    if (!/^\d+$/.test(clean)) throw httpError(`${label} باید عدد صحیح نامنفی باشد`, 400);
    n = Number(clean);
  } else {
    throw httpError(`${label} معتبر نیست`, 400);
  }
  if (!Number.isSafeInteger(n)) throw httpError(`${label} باید عدد صحیح معتبر باشد`, 400);
  if (allowZero ? n < 0 : n <= 0) throw httpError(`${label} باید ${allowZero ? "نامنفی" : "بیشتر از صفر"} باشد`, 400);
  if (n > INV_MAX_AMOUNT) throw httpError(`${label} از سقف مجاز بیشتر است`, 400);
  return n;
}
__name(invIntAmount, "invIntAmount");

function invDate(v, label, { required = true } = {}) {
  if (v === null || v === undefined || String(v).trim() === "") {
    if (!required) return null;
    throw httpError(`${label} الزامی است`, 400);
  }
  const s = invNormalizeDigits(String(v).trim());
  if (!isValidJalaliDate(s)) throw httpError(`${label} تاریخ شمسی معتبر نیست`, 400);
  return s;
}
__name(invDate, "invDate");

function invSlot(v) {
  const n = typeof v === "string" ? Number(invNormalizeDigits(v).trim()) : Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 3) throw httpError("شماره شریک باید ۱، ۲ یا ۳ باشد", 400);
  return n;
}
__name(invSlot, "invSlot");

function invText(v, maxLen, label, { required = false } = {}) {
  const s = String(v ?? "").trim();
  if (required && !s) throw httpError(`${label} الزامی است`, 400);
  if (s.length > maxLen) throw httpError(`${label} نباید بیشتر از ${maxLen} کاراکتر باشد`, 400);
  return s;
}
__name(invText, "invText");

function invSanitizeMeta(assetType, rawMeta) {
  if (rawMeta === null || rawMeta === undefined || rawMeta === "") return "{}";
  let obj = rawMeta;
  if (typeof rawMeta === "string") {
    try { obj = JSON.parse(rawMeta); } catch { throw httpError("ساختار مشخصات اختصاصی معتبر نیست", 400); }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    throw httpError("ساختار مشخصات اختصاصی باید یک شیء معتبر باشد", 400);
  }
  const allowed = new Set(INV_META_ALLOWLIST[assetType] || INV_META_ALLOWLIST.other);
  allowed.add("estimated_value");
  const clean = {};
  for (const key of allowed) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
    const val = obj[key];
    if (val === null || val === undefined || val === "") continue;
    if (key === "year") {
      const y = Number(invNormalizeDigits(String(val)).trim());
      if (!Number.isInteger(y) || !((y >= 1300 && y <= 1500) || (y >= 1900 && y <= 2100))) {
        throw httpError("سال ساخت معتبر نیست", 400);
      }
      clean.year = y;
    } else if (key === "mileage") {
      const km = Number(invNormalizeDigits(String(val)).replace(/[\s,\u066C]/g, "").trim());
      if (!Number.isInteger(km) || km < 0 || km > 10000000) throw httpError("کارکرد خودرو معتبر نیست", 400);
      clean.mileage = km;
    } else if (key === "estimated_value") {
      const ev = invIntAmount(val, "ارزش تخمینی فعلی", { allowZero: true, allowNull: true });
      if (ev !== null) clean.estimated_value = ev;
    } else if (key === "area_sqm") {
      const area = Number(invNormalizeDigits(String(val)).replace(/[\s,\u066C]/g, "").trim());
      if (!Number.isFinite(area) || area <= 0 || area > 100000000) throw httpError("متراژ زمین معتبر نیست", 400);
      clean.area_sqm = Math.round(area * 100) / 100;
    } else if (typeof val === "string") {
      const t = val.trim();
      if (t.length > 120) throw httpError(`مقدار فیلد ${key} بیش از حد طولانی است`, 400);
      if (t) clean[key] = t;
    } else if (typeof val === "number" && Number.isFinite(val)) {
      clean[key] = val;
    } else if (typeof val === "boolean") {
      clean[key] = val;
    } else {
      throw httpError(`مقدار فیلد ${key} معتبر نیست`, 400);
    }
  }
  if (Array.isArray(obj.custom_fields)) {
    if (obj.custom_fields.length > 10) throw httpError("حداکثر ۱۰ مشخصه سفارشی مجاز است", 400);
    const cf = [];
    for (const item of obj.custom_fields) {
      if (!item || typeof item !== "object" || Array.isArray(item)) throw httpError("ساختار مشخصه سفارشی معتبر نیست", 400);
      const label = String(item.label ?? "").trim();
      const value = String(item.value ?? "").trim();
      if (!label && !value) continue;
      if (!label || label.length > 80 || value.length > 120) {
        throw httpError("عنوان و مقدار مشخصه سفارشی معتبر نیست", 400);
      }
      cf.push({ label, value });
    }
    if (cf.length) clean.custom_fields = cf;
  }
  const serialized = JSON.stringify(clean);
  if (new TextEncoder().encode(serialized).byteLength > 4096) {
    throw httpError("حجم مشخصات اختصاصی بیش از ۴ کیلوبایت است", 400);
  }
  return serialized;
}
__name(invSanitizeMeta, "invSanitizeMeta");

function detectImageMagicBytes(bytes) {
  if (!bytes || bytes.length < 3) return null;
  if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return "image/jpeg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47 &&
    bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A
  ) return "image/png";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return "image/webp";
  return null;
}
__name(detectImageMagicBytes, "detectImageMagicBytes");

function invSplitProportional(netProfit, capitals) {
  if (!Array.isArray(capitals) || capitals.length !== 3) {
    throw httpError("آرایه سرمایه شرکا معتبر نیست", 400);
  }
  const totalC = capitals.reduce((acc, c) => acc + BigInt(Math.trunc(Number(c) || 0)), 0n);
  if (totalC <= 0n) throw httpError("سرمایه کل دارایی باید بیشتر از صفر باشد", 400);
  const pBig = BigInt(Math.trunc(Number(netProfit) || 0));
  const sign = pBig < 0n ? -1n : 1n;
  const absP = pBig < 0n ? -pBig : pBig;
  const items = capitals.map((c, idx) => {
    const ci = BigInt(Math.trunc(Number(c) || 0));
    if (ci <= 0n) return { idx, ci: 0n, base: 0n, rem: -1n };
    const num = absP * ci;
    return { idx, ci, base: num / totalC, rem: num % totalC };
  });
  const sumBase = items.reduce((acc, x) => acc + x.base, 0n);
  const leftover = Number(absP - sumBase);
  const active = items
    .filter((x) => x.ci > 0n)
    .sort((a, b) => (b.rem > a.rem ? 1 : b.rem < a.rem ? -1 : b.ci > a.ci ? 1 : b.ci < a.ci ? -1 : a.idx - b.idx));
  for (let i = 0; i < leftover; i++) active[i].base += 1n;
  return items.map((x) => (x.ci > 0n ? Number(sign * x.base) : 0));
}
__name(invSplitProportional, "invSplitProportional");

function computeInvestmentSaleSnapshot(salePrice, saleFees, capitals, poolExpenses) {
  const totalCapital = capitals[0] + capitals[1] + capitals[2];
  if (totalCapital <= 0) throw httpError("برای ثبت فروش، مجموع سرمایه شرکا باید بیشتر از صفر باشد", 400);
  const costBasis = totalCapital + poolExpenses;
  const netProceeds = salePrice - saleFees - poolExpenses;
  const netProfit = netProceeds - totalCapital;
  const profitShares = invSplitProportional(netProfit, capitals);
  const settlements = capitals.map((c, idx) => (c > 0 ? c + profitShares[idx] : 0));
  const sharesPct = capitals.map((c) => (c > 0 ? Math.round((c / totalCapital) * 10000) / 100 : 0));
  const roiPct = costBasis > 0 ? Math.round((netProfit / costBasis) * 10000) / 100 : 0;
  return {
    sale_price: salePrice,
    sale_fees: saleFees,
    pool_expenses: poolExpenses,
    total_capital: totalCapital,
    cost_basis: costBasis,
    net_proceeds: netProceeds,
    net_profit: netProfit,
    roi_pct: roiPct,
    capitals: [...capitals],
    shares_pct: sharesPct,
    profit_shares: profitShares,
    settlements
  };
}
__name(computeInvestmentSaleSnapshot, "computeInvestmentSaleSnapshot");

function computeInvestmentAssetSummary(asset, txns, expenses, photos) {
  const activeTxns = (txns || []).filter((t) => !t.deleted_at);
  const activeExpenses = (expenses || []).filter((e) => !e.deleted_at);
  const photoList = photos || [];
  const deposits = [0, 0, 0];
  const withdrawals = [0, 0, 0];
  const partnerExpenses = [0, 0, 0];
  let poolExpenses = 0;

  for (const t of activeTxns) {
    const idx = Number(t.partner_slot) - 1;
    if (idx < 0 || idx > 2) continue;
    const amt = Number(t.amount) || 0;
    if (t.kind === "deposit") deposits[idx] += amt;
    else if (t.kind === "withdrawal") withdrawals[idx] += amt;
  }
  for (const e of activeExpenses) {
    const amt = Number(e.amount) || 0;
    if (e.payer === "partner1") partnerExpenses[0] += amt;
    else if (e.payer === "partner2") partnerExpenses[1] += amt;
    else if (e.payer === "partner3") partnerExpenses[2] += amt;
    else poolExpenses += amt;
  }

  const capitals = [0, 1, 2].map((i) => deposits[i] + partnerExpenses[i] - withdrawals[i]);
  const totalCapital = capitals[0] + capitals[1] + capitals[2];
  const partnerExpensesTotal = partnerExpenses[0] + partnerExpenses[1] + partnerExpenses[2];
  const totalExpenses = poolExpenses + partnerExpensesTotal;
  const costBasis = totalCapital + poolExpenses;
  const sharesPct = capitals.map((c) => (totalCapital > 0 && c > 0 ? Math.round((c / totalCapital) * 10000) / 100 : 0));

  let saleSummary = null;
  if (asset.status === "sold") {
    if (asset.sale_snapshot_json) {
      try {
        saleSummary = JSON.parse(asset.sale_snapshot_json);
      } catch {
        saleSummary = null;
      }
    }
    if (!saleSummary && totalCapital > 0 && asset.sale_price != null) {
      saleSummary = computeInvestmentSaleSnapshot(
        Number(asset.sale_price) || 0,
        Number(asset.sale_fees) || 0,
        capitals,
        poolExpenses
      );
    }
  }

  const coverPhoto = photoList.find((ph) => Number(ph.is_cover) === 1) || photoList[0] || null;
  return {
    deposits,
    withdrawals,
    partner_expenses: partnerExpenses,
    capitals,
    total_capital: totalCapital,
    pool_expenses: poolExpenses,
    partner_expenses_total: partnerExpensesTotal,
    total_expenses: totalExpenses,
    cost_basis: costBasis,
    shares_pct: sharesPct,
    sale_summary: saleSummary,
    photo_count: photoList.length,
    cover_photo_id: coverPhoto ? coverPhoto.id : null
  };
}
__name(computeInvestmentAssetSummary, "computeInvestmentAssetSummary");

function computeInvestmentDashboard(enrichedAssets) {
  let engagedCapital = 0;
  let totalCostBasisActive = 0;
  let realizedProfit = 0;
  let activeCount = 0;
  let soldCount = 0;
  let archivedCount = 0;
  const perPartner = [1, 2, 3].map((slot) => ({
    partner_slot: slot,
    engaged_capital: 0,
    realized_profit: 0,
    settlement_total: 0,
    active_assets_count: 0,
    sold_assets_count: 0
  }));

  for (const a of enrichedAssets) {
    const s = a.summary;
    if (a.status === "active") {
      activeCount++;
      engagedCapital += s.total_capital;
      totalCostBasisActive += s.cost_basis;
      for (let i = 0; i < 3; i++) {
        if (s.capitals[i] > 0) {
          perPartner[i].engaged_capital += s.capitals[i];
          perPartner[i].active_assets_count++;
        }
      }
    } else if (a.status === "sold") {
      soldCount++;
      const ss = s.sale_summary;
      if (ss) {
        realizedProfit += ss.net_profit;
        for (let i = 0; i < 3; i++) {
          perPartner[i].realized_profit += ss.profit_shares[i] || 0;
          perPartner[i].settlement_total += ss.settlements[i] || 0;
          if ((ss.capitals && ss.capitals[i] > 0) || s.capitals[i] > 0) {
            perPartner[i].sold_assets_count++;
          }
        }
      }
    } else if (a.status === "archived") {
      archivedCount++;
    }
  }

  return {
    engaged_capital: engagedCapital,
    total_cost_basis_active: totalCostBasisActive,
    realized_profit: realizedProfit,
    active_count: activeCount,
    sold_count: soldCount,
    archived_count: archivedCount,
    total_count: enrichedAssets.length,
    per_partner: perPartner
  };
}
__name(computeInvestmentDashboard, "computeInvestmentDashboard");

async function loadInvestmentPartnerNames(env) {
  const rows = await all(env, "SELECT partner_slot, display_name FROM users WHERE partner_slot IS NOT NULL AND is_active=1");
  const names = { 1: "شریک ۱", 2: "شریک ۲", 3: "شریک ۳" };
  for (const r of rows) {
    const s = Number(r.partner_slot);
    if (s >= 1 && s <= 3 && r.display_name) names[s] = r.display_name;
  }
  return names;
}
__name(loadInvestmentPartnerNames, "loadInvestmentPartnerNames");

function formatInvestmentAssetRow(row, txns, expenses, photos) {
  let meta = {};
  try { meta = JSON.parse(row.meta_json || "{}"); } catch { meta = {}; }
  const formattedPhotos = (photos || []).map((ph) => ({
    id: ph.id,
    asset_id: ph.asset_id,
    mime_type: ph.mime_type,
    size_bytes: ph.size_bytes,
    caption: ph.caption || "",
    sort_order: Number(ph.sort_order) || 0,
    is_cover: Number(ph.is_cover) ? 1 : 0,
    created_at: ph.created_at,
    created_by: ph.created_by,
    url: "/api/investments/photos/" + encodeURIComponent(ph.id)
  }));
  const summary = computeInvestmentAssetSummary(row, txns, expenses, formattedPhotos);
  return {
    ...row,
    meta,
    txns: txns || [],
    expenses: expenses || [],
    photos: formattedPhotos,
    summary
  };
}
__name(formatInvestmentAssetRow, "formatInvestmentAssetRow");

async function loadSingleInvestmentAsset(env, assetId) {
  const asset = await env.DB.prepare("SELECT * FROM investment_assets WHERE id=? AND deleted_at IS NULL").bind(assetId).first();
  if (!asset) return null;
  const [txns, expenses, photos] = await Promise.all([
    all(env, "SELECT * FROM investment_asset_partner_txns WHERE asset_id=? AND deleted_at IS NULL ORDER BY txn_date DESC, created_at DESC", assetId),
    all(env, "SELECT * FROM investment_asset_expenses WHERE asset_id=? AND deleted_at IS NULL ORDER BY exp_date DESC, created_at DESC", assetId),
    all(env, "SELECT id,asset_id,mime_type,size_bytes,caption,sort_order,is_cover,created_at,created_by FROM investment_asset_photos WHERE asset_id=? ORDER BY sort_order ASC, created_at ASC", assetId)
  ]);
  return formatInvestmentAssetRow(asset, txns, expenses, photos);
}
__name(loadSingleInvestmentAsset, "loadSingleInvestmentAsset");

async function loadAllInvestmentAssets(env) {
  const [assets, txns, expenses, photos, partnerNames] = await Promise.all([
    all(env, "SELECT * FROM investment_assets WHERE deleted_at IS NULL ORDER BY created_at DESC"),
    all(env, "SELECT * FROM investment_asset_partner_txns WHERE deleted_at IS NULL ORDER BY txn_date DESC, created_at DESC"),
    all(env, "SELECT * FROM investment_asset_expenses WHERE deleted_at IS NULL ORDER BY exp_date DESC, created_at DESC"),
    all(env, "SELECT id,asset_id,mime_type,size_bytes,caption,sort_order,is_cover,created_at,created_by FROM investment_asset_photos ORDER BY sort_order ASC, created_at ASC"),
    loadInvestmentPartnerNames(env)
  ]);
  const txnsByAsset = new Map();
  for (const t of txns) {
    if (!txnsByAsset.has(t.asset_id)) txnsByAsset.set(t.asset_id, []);
    txnsByAsset.get(t.asset_id).push(t);
  }
  const expByAsset = new Map();
  for (const e of expenses) {
    if (!expByAsset.has(e.asset_id)) expByAsset.set(e.asset_id, []);
    expByAsset.get(e.asset_id).push(e);
  }
  const photoByAsset = new Map();
  for (const ph of photos) {
    if (!photoByAsset.has(ph.asset_id)) photoByAsset.set(ph.asset_id, []);
    photoByAsset.get(ph.asset_id).push(ph);
  }
  const enriched = assets.map((a) =>
    formatInvestmentAssetRow(a, txnsByAsset.get(a.id) || [], expByAsset.get(a.id) || [], photoByAsset.get(a.id) || [])
  );
  const dashboard = computeInvestmentDashboard(enriched);
  return { assets: enriched, dashboard, partnerNames };
}
__name(loadAllInvestmentAssets, "loadAllInvestmentAssets");


// ---------------------------------------------------------------------------
// Central Partner-Fund Engine (v81) — mirrors src/finance-allocation.js
// ---------------------------------------------------------------------------
var INV_LEDGER_TYPES = new Set(["contribution", "withdrawal", "reimbursable_expense", "reimbursable_repayment", "reversal"]);

function invToBigInt(v) {
  if (typeof v === "bigint") return v;
  const n = Number(v ?? 0);
  if (!Number.isFinite(n) || !Number.isInteger(n)) throw httpError("مبلغ باید عدد صحیح باشد", 400);
  return BigInt(n);
}
__name(invToBigInt, "invToBigInt");

function invFromBigInt(b) {
  return Number(typeof b === "bigint" ? b : BigInt(b));
}
__name(invFromBigInt, "invFromBigInt");

function invPartnerId(slot) {
  return "partner_" + Number(slot);
}
__name(invPartnerId, "invPartnerId");

function summarizePartnerCapital(ledgerEntries, asOfTimestamp = Infinity, partnerSlots = [1, 2, 3]) {
  const entries = Array.isArray(ledgerEntries) ? ledgerEntries : [];
  const cutoff = asOfTimestamp == null ? Infinity : Number(asOfTimestamp);
  const byId = new Map();
  for (const e of entries) if (e && e.id) byId.set(String(e.id), e);

  const buckets = new Map();
  for (const slot of partnerSlots) {
    buckets.set(Number(slot), {
      partner_slot: Number(slot),
      partner_id: invPartnerId(slot),
      total_contributions: 0n,
      total_withdrawals: 0n,
      reimbursable_expenses: 0n,
      reimbursable_repaid: 0n
    });
  }
  const apply = (slot, entryType, delta) => {
    const b = buckets.get(Number(slot));
    if (!b) return;
    if (entryType === "contribution") b.total_contributions += delta;
    else if (entryType === "withdrawal") b.total_withdrawals += delta;
    else if (entryType === "reimbursable_expense") b.reimbursable_expenses += delta;
    else if (entryType === "reimbursable_repayment") b.reimbursable_repaid += delta;
  };
  for (const e of entries) {
    if (!e) continue;
    const effAt = Number(e.effective_at ?? e.created_at ?? 0);
    if (effAt > cutoff) continue;
    const slot = Number(e.partner_slot);
    if (!buckets.has(slot)) continue;
    const amt = invToBigInt(e.amount ?? 0);
    if (amt <= 0n) continue;
    if (e.entry_type === "reversal") {
      const orig = e.reverses_entry_id ? byId.get(String(e.reverses_entry_id)) : null;
      const origType = orig ? orig.entry_type : null;
      if (origType) apply(slot, origType, -amt);
    } else {
      apply(slot, e.entry_type, amt);
    }
  }
  let totalNet = 0n, totalContrib = 0n, totalWith = 0n, totalReimb = 0n, totalPos = 0n;
  const raw = partnerSlots.map((slot) => {
    const b = buckets.get(Number(slot));
    const net = b.total_contributions - b.total_withdrawals;
    const reimb = b.reimbursable_expenses - b.reimbursable_repaid;
    totalContrib += b.total_contributions;
    totalWith += b.total_withdrawals;
    totalNet += net;
    totalReimb += reimb;
    if (net > 0n) totalPos += net;
    return {
      partner_slot: b.partner_slot,
      partner_id: b.partner_id,
      total_contributions: invFromBigInt(b.total_contributions),
      total_withdrawals: invFromBigInt(b.total_withdrawals),
      net_contribution: invFromBigInt(net),
      reimbursable_expenses: invFromBigInt(b.reimbursable_expenses),
      reimbursable_repaid: invFromBigInt(b.reimbursable_repaid),
      reimbursable_owed: invFromBigInt(reimb),
      _net: net
    };
  });
  const partners = raw.map((p) => {
    const share_pct = totalPos > 0n && p._net > 0n ? Number((p._net * 10000n) / totalPos) / 100 : 0;
    const { _net, ...rest } = p;
    return { ...rest, share_pct };
  });
  return {
    as_of: cutoff,
    partners,
    total_contributions: invFromBigInt(totalContrib),
    total_withdrawals: invFromBigInt(totalWith),
    total_net_capital: invFromBigInt(totalNet),
    total_positive_capital: invFromBigInt(totalPos),
    total_reimbursable_owed: invFromBigInt(totalReimb)
  };
}
__name(summarizePartnerCapital, "summarizePartnerCapital");

function allocateByCapital(totalAmount, partnerBalances) {
  const total = invToBigInt(totalAmount);
  const items = (Array.isArray(partnerBalances) ? partnerBalances : []).map((entry, idx) => {
    if (entry && typeof entry === "object") {
      const bal = invToBigInt(entry.balance ?? entry.net_contribution ?? 0);
      return { partner_slot: Number(entry.partner_slot ?? idx + 1), balance: bal > 0n ? bal : 0n };
    }
    const bal = invToBigInt(entry ?? 0);
    return { partner_slot: idx + 1, balance: bal > 0n ? bal : 0n };
  });
  const totalWeight = items.reduce((s, it) => s + it.balance, 0n);
  if (totalWeight <= 0n || total === 0n) {
    return {
      total: invFromBigInt(total),
      total_weight: invFromBigInt(totalWeight),
      unallocated: totalWeight <= 0n ? invFromBigInt(total) : 0,
      shares: items.map((it) => ({ partner_slot: it.partner_slot, balance: invFromBigInt(it.balance), share_pct: 0, amount: 0 }))
    };
  }
  const sign = total < 0n ? -1n : 1n;
  const absTotal = total < 0n ? -total : total;
  const work = items.map((it, idx) => {
    const num = absTotal * it.balance;
    return { idx, partner_slot: it.partner_slot, balance: it.balance, base: num / totalWeight, rem: num % totalWeight };
  });
  let leftover = absTotal - work.reduce((s, w) => s + w.base, 0n);
  const order = work.filter((w) => w.balance > 0n).slice().sort((a, b) => {
    if (a.rem !== b.rem) return a.rem > b.rem ? -1 : 1;
    if (a.balance !== b.balance) return a.balance > b.balance ? -1 : 1;
    return a.partner_slot - b.partner_slot;
  });
  for (let i = 0; leftover > 0n && i < order.length; i++) {
    order[i].base += 1n;
    leftover -= 1n;
  }
  return {
    total: invFromBigInt(total),
    total_weight: invFromBigInt(totalWeight),
    unallocated: 0,
    shares: work.map((w) => ({
      partner_slot: w.partner_slot,
      balance: invFromBigInt(w.balance),
      share_pct: w.balance > 0n ? Number((w.balance * 10000n) / totalWeight) / 100 : 0,
      amount: invFromBigInt(w.base === 0n ? 0n : sign * w.base)
    }))
  };
}
__name(allocateByCapital, "allocateByCapital");

function calculateSettlement({ ledgerEntries = [], realizedDeals = [], settlementPayments = [], unrealizedTotal = 0, partnerSlots = [1, 2, 3] } = {}) {
  const currentSummary = summarizePartnerCapital(ledgerEntries, Infinity, partnerSlots);
  const perPartner = new Map();
  for (const p of currentSummary.partners) {
    perPartner.set(p.partner_slot, {
      ...p,
      allocated_realized_pl: 0n,
      allocated_unrealized_pl: 0n,
      settled_to_partner: 0n,
      settled_from_partner: 0n,
      per_deal_allocations: []
    });
  }
  const dealAllocations = [];
  for (const deal of realizedDeals || []) {
    if (!deal) continue;
    const finalizedAt = Number(deal.finalized_at ?? deal.updated_at ?? Infinity);
    const snapAtDeal = summarizePartnerCapital(ledgerEntries, finalizedAt, partnerSlots);
    let basis = snapAtDeal.partners.map((p) => ({ partner_slot: p.partner_slot, balance: p.net_contribution }));
    let basisSource = "fund_ledger";
    if (snapAtDeal.total_positive_capital <= 0 && Array.isArray(deal.fallback_capitals)) {
      basis = partnerSlots.map((slot, i) => ({ partner_slot: slot, balance: Number(deal.fallback_capitals[i]) || 0 }));
      basisSource = "asset_capital";
    }
    const alloc = allocateByCapital(deal.net_profit ?? 0, basis);
    dealAllocations.push({
      deal_id: deal.id || null,
      title: deal.title || "",
      sale_date: deal.sale_date || null,
      finalized_at: finalizedAt,
      net_profit: invFromBigInt(invToBigInt(deal.net_profit ?? 0)),
      basis_source: basisSource,
      shares: alloc.shares
    });
    for (const sh of alloc.shares) {
      const rec = perPartner.get(sh.partner_slot);
      if (!rec) continue;
      rec.allocated_realized_pl += invToBigInt(sh.amount);
      rec.per_deal_allocations.push({
        deal_id: deal.id || null,
        title: deal.title || "",
        sale_date: deal.sale_date || null,
        finalized_at: finalizedAt,
        deal_net_profit: invFromBigInt(invToBigInt(deal.net_profit ?? 0)),
        balance_at_finalization: sh.balance,
        share_pct: sh.share_pct,
        allocated_pl: sh.amount
      });
    }
  }
  const unrealAlloc = allocateByCapital(
    unrealizedTotal ?? 0,
    currentSummary.partners.map((p) => ({ partner_slot: p.partner_slot, balance: p.net_contribution }))
  );
  for (const sh of unrealAlloc.shares) {
    const rec = perPartner.get(sh.partner_slot);
    if (rec) rec.allocated_unrealized_pl = invToBigInt(sh.amount);
  }
  for (const pay of settlementPayments || []) {
    if (!pay) continue;
    const rec = perPartner.get(Number(pay.partner_slot));
    if (!rec) continue;
    const amt = invToBigInt(pay.amount ?? 0);
    if (amt <= 0n) continue;
    if (pay.direction === "from_partner") rec.settled_from_partner += amt;
    else rec.settled_to_partner += amt;
  }
  let totalRealized = 0n, totalTo = 0n, totalFrom = 0n, totalBal = 0n;
  const partners = partnerSlots.map((slot) => {
    const rec = perPartner.get(Number(slot));
    const gross = invToBigInt(rec.net_contribution) + invToBigInt(rec.reimbursable_owed) + rec.allocated_realized_pl;
    const netSettled = rec.settled_to_partner - rec.settled_from_partner;
    const bal = gross - netSettled;
    totalRealized += rec.allocated_realized_pl;
    totalTo += rec.settled_to_partner;
    totalFrom += rec.settled_from_partner;
    totalBal += bal;
    return {
      partner_slot: rec.partner_slot,
      partner_id: rec.partner_id,
      total_contributions: rec.total_contributions,
      total_withdrawals: rec.total_withdrawals,
      net_contribution: rec.net_contribution,
      reimbursable_expenses: rec.reimbursable_expenses,
      reimbursable_repaid: rec.reimbursable_repaid,
      reimbursable_owed: rec.reimbursable_owed,
      share_pct: rec.share_pct,
      allocated_realized_pl: invFromBigInt(rec.allocated_realized_pl),
      allocated_unrealized_pl: invFromBigInt(rec.allocated_unrealized_pl),
      gross_entitlement: invFromBigInt(gross),
      settled_to_partner: invFromBigInt(rec.settled_to_partner),
      settled_from_partner: invFromBigInt(rec.settled_from_partner),
      net_settled: invFromBigInt(netSettled),
      settlement_balance: invFromBigInt(bal),
      per_deal_allocations: rec.per_deal_allocations
    };
  });
  return {
    capital_summary: currentSummary,
    partners,
    deal_allocations: dealAllocations,
    totals: {
      total_net_capital: currentSummary.total_net_capital,
      total_reimbursable_owed: currentSummary.total_reimbursable_owed,
      total_realized_pl: invFromBigInt(totalRealized),
      total_unrealized_pl: invFromBigInt(invToBigInt(unrealizedTotal ?? 0)),
      total_settled_to_partner: invFromBigInt(totalTo),
      total_settled_from_partner: invFromBigInt(totalFrom),
      total_settlement_balance: invFromBigInt(totalBal)
    }
  };
}
__name(calculateSettlement, "calculateSettlement");

function computeFundCashBalance({ capitalSummary, activeAssets = [], soldAssets = [], settlementPayments = [] } = {}) {
  let cash = invToBigInt(capitalSummary?.total_net_capital ?? 0);
  for (const p of capitalSummary?.partners || []) cash -= invToBigInt(p.reimbursable_repaid ?? 0);
  for (const a of activeAssets || []) {
    const purchase = invToBigInt(a.purchase_price ?? a.summary?.total_capital ?? 0);
    const poolExp = invToBigInt(a.summary?.pool_expenses ?? 0);
    cash -= purchase + poolExp;
  }
  for (const a of soldAssets || []) {
    const salePrice = invToBigInt(a.sale_price ?? a.summary?.sale_summary?.sale_price ?? 0);
    const saleFees = invToBigInt(a.sale_fees ?? a.summary?.sale_summary?.sale_fees ?? 0);
    const purchase = invToBigInt(a.purchase_price ?? a.summary?.total_capital ?? 0);
    const poolExp = invToBigInt(a.summary?.pool_expenses ?? 0);
    cash += (salePrice - saleFees) - (purchase + poolExp);
  }
  for (const pay of settlementPayments || []) {
    const amt = invToBigInt(pay.amount ?? 0);
    if (pay.direction === "from_partner") cash += amt;
    else cash -= amt;
  }
  return invFromBigInt(cash);
}
__name(computeFundCashBalance, "computeFundCashBalance");

function buildPartnerCapitalHistory(ledgerEntries, partnerSlot) {
  const slot = Number(partnerSlot);
  const byId = new Map();
  for (const e of ledgerEntries || []) if (e && e.id) byId.set(String(e.id), e);
  const relevant = (ledgerEntries || [])
    .filter((e) => e && Number(e.partner_slot) === slot)
    .slice()
    .sort((a, b) => Number(a.effective_at || 0) - Number(b.effective_at || 0) || Number(a.created_at || 0) - Number(b.created_at || 0));
  let running = 0n;
  const points = [];
  for (const e of relevant) {
    const amt = invToBigInt(e.amount ?? 0);
    let delta = 0n;
    if (e.entry_type === "contribution") delta = amt;
    else if (e.entry_type === "withdrawal") delta = -amt;
    else if (e.entry_type === "reversal") {
      const orig = e.reverses_entry_id ? byId.get(String(e.reverses_entry_id)) : null;
      if (orig?.entry_type === "contribution") delta = -amt;
      else if (orig?.entry_type === "withdrawal") delta = amt;
    } else continue;
    running += delta;
    points.push({
      id: e.id || null,
      date: e.effective_date || "",
      effective_at: Number(e.effective_at || 0),
      entry_type: e.entry_type,
      delta: invFromBigInt(delta),
      balance: invFromBigInt(running),
      note: e.note || ""
    });
  }
  return points;
}
__name(buildPartnerCapitalHistory, "buildPartnerCapitalHistory");

function buildFundTrendSeries({ ledgerEntries = [], assets = [], settlementPayments = [] } = {}) {
  const dateSet = new Set();
  for (const e of ledgerEntries) if (e?.effective_date) dateSet.add(String(e.effective_date));
  for (const a of assets) {
    if (a?.purchase_date) dateSet.add(String(a.purchase_date));
    if (a?.sale_date) dateSet.add(String(a.sale_date));
  }
  for (const p of settlementPayments) if (p?.payment_date) dateSet.add(String(p.payment_date));
  const dates = Array.from(dateSet).sort();
  if (!dates.length) return [];
  return dates.map((d) => {
    const le = ledgerEntries.filter((e) => String(e.effective_date || "") <= d);
    const cap = summarizePartnerCapital(le, Infinity);
    const activeAtDate = [];
    const soldAtDate = [];
    let assetsValue = 0n;
    for (const a of assets) {
      const pDate = String(a.purchase_date || "");
      if (pDate && pDate > d) continue;
      if (a.status === "sold" && a.sale_date && String(a.sale_date) <= d) {
        soldAtDate.push(a);
      } else if (a.status !== "archived") {
        activeAtDate.push(a);
        const estVal = a.meta?.estimated_value != null ? a.meta.estimated_value : (a.purchase_price ?? a.summary?.cost_basis ?? 0);
        assetsValue += invToBigInt(estVal);
      }
    }
    const pays = settlementPayments.filter((p) => String(p.payment_date || "") <= d);
    const fundCash = computeFundCashBalance({ capitalSummary: cap, activeAssets: activeAtDate, soldAssets: soldAtDate, settlementPayments: pays });
    return { date: d, net_capital: cap.total_net_capital, assets_value: invFromBigInt(assetsValue), fund_cash: fundCash };
  });
}
__name(buildFundTrendSeries, "buildFundTrendSeries");

async function ensureInvestmentPartnersAndMigrate(env) {
  const names = await loadInvestmentPartnerNames(env);
  const ts = now();
  for (const slot of [1, 2, 3]) {
    const pid = invPartnerId(slot);
    const displayName = names[slot] || ("شریک " + slot);
    const existing = await env.DB.prepare("SELECT id, display_name FROM investment_partners WHERE partner_slot=?").bind(slot).first();
    if (!existing) {
      await env.DB.prepare(
        "INSERT INTO investment_partners(id,partner_slot,display_name,is_active,created_at,updated_at) VALUES(?,?,?,1,?,?)"
      ).bind(pid, slot, displayName, ts, ts).run();
    } else if (existing.display_name !== displayName) {
      await env.DB.prepare("UPDATE investment_partners SET display_name=?, updated_at=? WHERE id=?").bind(displayName, ts, existing.id).run();
    }
  }
  // Idempotent migration of active (non-deleted) legacy asset partner txns into immutable ledger
  const liveAssets = await all(env, "SELECT id FROM investment_assets WHERE deleted_at IS NULL");
  const liveAssetIds = new Set(liveAssets.map((a) => a.id));
  if (!liveAssetIds.size) return;

  const existingKeysRows = await all(env, "SELECT idempotency_key FROM investment_contribution_ledger WHERE idempotency_key IS NOT NULL");
  const existingKeys = new Set(existingKeysRows.map((r) => String(r.idempotency_key)));

  const legacyTxns = await all(env, "SELECT * FROM investment_asset_partner_txns WHERE deleted_at IS NULL ORDER BY created_at ASC");
  for (const t of legacyTxns) {
    if (!liveAssetIds.has(t.asset_id)) continue;
    const key = "legacy-txn:" + t.id;
    if (existingKeys.has(key)) continue;
    const slot = Number(t.partner_slot);
    if (![1, 2, 3].includes(slot)) continue;
    const entryType = t.kind === "withdrawal" ? "withdrawal" : "contribution";
    const amt = Number(t.amount) || 0;
    if (amt <= 0) continue;
    const signed = entryType === "withdrawal" ? -amt : amt;
    await env.DB.prepare(
      `INSERT INTO investment_contribution_ledger(id,partner_id,partner_slot,entry_type,amount,signed_amount,effective_date,effective_at,asset_id,reverses_entry_id,idempotency_key,note,created_by,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,NULL,?,?,?,?)`
    ).bind(
      uid(), invPartnerId(slot), slot, entryType, amt, signed,
      t.txn_date || "1405-01-01", Number(t.created_at) || ts, t.asset_id,
      key, t.note || "انتقال خودکار از ثبت دارایی", t.created_by || "system", Number(t.created_at) || ts
    ).run();
    existingKeys.add(key);
  }

  const legacyExps = await all(env, "SELECT * FROM investment_asset_expenses WHERE deleted_at IS NULL ORDER BY created_at ASC");
  for (const ex of legacyExps) {
    if (!liveAssetIds.has(ex.asset_id)) continue;
    const m = /^partner([123])$/.exec(String(ex.payer || ""));
    if (!m) continue;
    const key = "legacy-exp:" + ex.id;
    if (existingKeys.has(key)) continue;
    const slot = Number(m[1]);
    const amt = Number(ex.amount) || 0;
    if (amt <= 0) continue;
    await env.DB.prepare(
      `INSERT INTO investment_contribution_ledger(id,partner_id,partner_slot,entry_type,amount,signed_amount,effective_date,effective_at,asset_id,reverses_entry_id,idempotency_key,note,created_by,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,NULL,?,?,?,?)`
    ).bind(
      uid(), invPartnerId(slot), slot, "reimbursable_expense", amt, amt,
      ex.exp_date || "1405-01-01", Number(ex.created_at) || ts, ex.asset_id,
      key, ex.description || ex.category || "هزینه قابل بازپرداخت منتقل‌شده", ex.created_by || "system", Number(ex.created_at) || ts
    ).run();
    existingKeys.add(key);
  }
}
__name(ensureInvestmentPartnersAndMigrate, "ensureInvestmentPartnersAndMigrate");

async function loadInvestmentFundData(env) {
  await ensureInvestmentAssetTables(env);
  const [assetsBundle, partnersRows, ledgerRows, settlementRows] = await Promise.all([
    loadAllInvestmentAssets(env),
    all(env, "SELECT * FROM investment_partners ORDER BY partner_slot ASC"),
    all(env, "SELECT * FROM investment_contribution_ledger ORDER BY effective_at ASC, created_at ASC"),
    all(env, "SELECT * FROM investment_settlement_payments ORDER BY effective_at ASC, created_at ASC")
  ]);

  const partnerNameMap = { ...assetsBundle.partner_names };
  for (const pr of partnersRows) {
    if (pr.display_name) partnerNameMap[Number(pr.partner_slot)] = pr.display_name;
  }

  const assetsById = new Map();
  const activeAssets = [];
  const soldAssets = [];
  let activeAssetsValue = 0n;
  let activeAssetsCost = 0n;
  let unrealizedPl = 0n;

  for (const a of assetsBundle.assets) {
    assetsById.set(a.id, a);
    if (a.status === "active") {
      activeAssets.push(a);
      const cost = invToBigInt(a.purchase_price != null ? a.purchase_price + (a.summary?.pool_expenses || 0) : (a.summary?.cost_basis || 0));
      const est = invToBigInt(a.meta?.estimated_value != null ? a.meta.estimated_value : invFromBigInt(cost));
      activeAssetsCost += cost;
      activeAssetsValue += est;
      unrealizedPl += (est - cost);
    } else if (a.status === "sold") {
      soldAssets.push(a);
    }
  }

  const realizedDeals = soldAssets.map((a) => {
    const ss = a.summary?.sale_summary;
    const netProfit = ss ? ss.net_profit : ((Number(a.sale_price) || 0) - (Number(a.sale_fees) || 0) - (Number(a.purchase_price) || 0) - (a.summary?.pool_expenses || 0));
    return {
      id: a.id,
      title: a.title,
      sale_date: a.sale_date,
      finalized_at: Number(a.updated_at || a.created_at || 0),
      net_profit: netProfit,
      fallback_capitals: a.summary?.capitals || [0, 0, 0]
    };
  });

  const settlement = calculateSettlement({
    ledgerEntries: ledgerRows,
    realizedDeals,
    settlementPayments: settlementRows,
    unrealizedTotal: invFromBigInt(unrealizedPl)
  });

  const fundCash = computeFundCashBalance({
    capitalSummary: settlement.capital_summary,
    activeAssets,
    soldAssets,
    settlementPayments: settlementRows
  });

  const partners = settlement.partners.map((p) => ({
    ...p,
    display_name: partnerNameMap[p.partner_slot] || ("شریک " + p.partner_slot)
  }));

  const reversedIds = new Set();
  for (const e of ledgerRows) if (e.entry_type === "reversal" && e.reverses_entry_id) reversedIds.add(String(e.reverses_entry_id));

  const enrichedLedger = ledgerRows.slice().reverse().map((e) => ({
    ...e,
    partner_name: partnerNameMap[Number(e.partner_slot)] || ("شریک " + e.partner_slot),
    asset_title: e.asset_id ? (assetsById.get(e.asset_id)?.title || null) : null,
    is_reversed: reversedIds.has(String(e.id))
  }));

  const enrichedSettlements = settlementRows.slice().reverse().map((p) => ({
    ...p,
    partner_name: partnerNameMap[Number(p.partner_slot)] || ("شریک " + p.partner_slot),
    asset_title: p.asset_id ? (assetsById.get(p.asset_id)?.title || null) : null
  }));

  // Combined recent transactions feed
  const recentTxns = [];
  for (const e of enrichedLedger) {
    recentTxns.push({
      id: e.id,
      source: "ledger",
      kind: e.entry_type,
      partner_slot: Number(e.partner_slot),
      partner_name: e.partner_name,
      amount: Number(e.amount),
      signed_amount: Number(e.signed_amount),
      date: e.effective_date,
      effective_at: Number(e.effective_at),
      asset_id: e.asset_id || null,
      asset_title: e.asset_title,
      note: e.note || "",
      is_reversed: e.is_reversed
    });
  }
  for (const p of enrichedSettlements) {
    recentTxns.push({
      id: p.id,
      source: "settlement",
      kind: p.direction === "from_partner" ? "settlement_from_partner" : "settlement_to_partner",
      partner_slot: Number(p.partner_slot),
      partner_name: p.partner_name,
      amount: Number(p.amount),
      signed_amount: p.direction === "from_partner" ? Number(p.amount) : -Number(p.amount),
      date: p.payment_date,
      effective_at: Number(p.effective_at),
      asset_id: p.asset_id || null,
      asset_title: p.asset_title,
      note: p.note || "",
      is_reversed: false
    });
  }
  for (const a of soldAssets) {
    const ss = a.summary?.sale_summary;
    recentTxns.push({
      id: "sale:" + a.id,
      source: "asset_sale",
      kind: "asset_sale",
      partner_slot: null,
      partner_name: "صندوق مشترک",
      amount: Number(a.sale_price || 0),
      signed_amount: ss ? Number(ss.net_profit) : 0,
      date: a.sale_date || "",
      effective_at: Number(a.updated_at || a.created_at || 0),
      asset_id: a.id,
      asset_title: a.title,
      note: "فروش دارایی" + (a.buyer ? " — " + a.buyer : ""),
      is_reversed: false
    });
  }
  recentTxns.sort((a, b) => Number(b.effective_at || 0) - Number(a.effective_at || 0));

  const trend = buildFundTrendSeries({
    ledgerEntries: ledgerRows,
    assets: assetsBundle.assets,
    settlementPayments: settlementRows
  });

  return {
    partner_names: partnerNameMap,
    partners,
    summary: {
      fund_cash: fundCash,
      realized_pl: settlement.totals.total_realized_pl,
      unrealized_pl: invFromBigInt(unrealizedPl),
      active_assets_value: invFromBigInt(activeAssetsValue),
      active_assets_cost: invFromBigInt(activeAssetsCost),
      total_contributed: settlement.capital_summary.total_contributions,
      total_withdrawn: settlement.capital_summary.total_withdrawals,
      total_net_capital: settlement.capital_summary.total_net_capital,
      total_reimbursable_owed: settlement.capital_summary.total_reimbursable_owed,
      total_settled_to_partner: settlement.totals.total_settled_to_partner,
      total_settled_from_partner: settlement.totals.total_settled_from_partner,
      total_settlement_balance: settlement.totals.total_settlement_balance,
      active_count: activeAssets.length,
      sold_count: soldAssets.length
    },
    trend,
    ledger: enrichedLedger,
    settlements: enrichedSettlements,
    recent_transactions: recentTxns.slice(0, 50),
    finalized_deals: settlement.deal_allocations,
    assets: assetsBundle.assets,
    dashboard: assetsBundle.dashboard
  };
}
__name(loadInvestmentFundData, "loadInvestmentFundData");

async function handleInvestmentsApi(request, env, url, user) {
  if (user.role !== "admin") {
    throw httpError("بخش مدیریت دارایی‌های سرمایه‌گذاری فعلاً فقط برای مدیر در دسترس است", 403, "ADMIN_ONLY");
  }
  // Promoted to stable in v80: admin-only, no preview channel required.
  if (request.method !== "GET" && request.method !== "HEAD") {
    requireSameOrigin(request, url, env);
  }
  await ensureInvestmentAssetTables(env);

  // GET /api/investments
  if (url.pathname === "/api/investments" && request.method === "GET") {
    const data = await loadAllInvestmentAssets(env);
    return invJson({ ok: true, ...data });
  }

  // GET /api/investments/fund
  if (url.pathname === "/api/investments/fund" && request.method === "GET") {
    const data = await loadInvestmentFundData(env);
    return invJson({ ok: true, ...data });
  }

  // GET /api/investments/report
  if (url.pathname === "/api/investments/report" && request.method === "GET") {
    const data = await loadInvestmentFundData(env);
    return invJson({
      ok: true,
      generated_at: now(),
      summary: data.summary,
      partners: data.partners,
      finalized_deals: data.finalized_deals,
      ledger_count: data.ledger.length,
      settlements_count: data.settlements.length
    });
  }

  // GET /api/investments/partners/:slot
  const mPartner = /^\/api\/investments\/partners\/([123])$/.exec(url.pathname);
  if (mPartner && request.method === "GET") {
    const slot = Number(mPartner[1]);
    const data = await loadInvestmentFundData(env);
    const partner = data.partners.find((p) => p.partner_slot === slot);
    if (!partner) throw httpError("شریک پیدا نشد", 404);
    const rawLedgerAsc = data.ledger.slice().reverse();
    const capitalHistory = buildPartnerCapitalHistory(rawLedgerAsc, slot);
    const partnerLedger = data.ledger.filter((e) => Number(e.partner_slot) === slot);
    const partnerSettlements = data.settlements.filter((s) => Number(s.partner_slot) === slot);
    const activeAssetShares = data.assets
      .filter((a) => a.status === "active")
      .map((a) => {
        const cost = Number(a.purchase_price != null ? a.purchase_price + (a.summary?.pool_expenses || 0) : (a.summary?.cost_basis || 0));
        const est = Number(a.meta?.estimated_value != null ? a.meta.estimated_value : cost);
        const assetUnreal = est - cost;
        const alloc = allocateByCapital(assetUnreal, data.partners.map((p) => ({ partner_slot: p.partner_slot, balance: p.net_contribution })));
        const myShare = alloc.shares.find((sh) => sh.partner_slot === slot) || { share_pct: 0, amount: 0 };
        return {
          asset_id: a.id,
          title: a.title,
          asset_type: a.asset_type,
          cost_basis: cost,
          estimated_value: est,
          unrealized_pl: assetUnreal,
          partner_share_pct: myShare.share_pct,
          partner_unrealized_pl: myShare.amount
        };
      });
    return invJson({
      ok: true,
      partner,
      all_partners: data.partners.map((p) => ({ partner_slot: p.partner_slot, display_name: p.display_name, share_pct: p.share_pct })),
      capital_history: capitalHistory,
      ledger: partnerLedger,
      deal_allocations: partner.per_deal_allocations,
      active_asset_shares: activeAssetShares,
      settlement_payments: partnerSettlements,
      fund_summary: data.summary
    });
  }

  // POST /api/investments/ledger (append-only; corrections via reversal only)
  if (url.pathname === "/api/investments/ledger" && request.method === "POST") {
    const body = await readJson(request);
    const entryType = String(body.entry_type || "").trim();
    if (!INV_LEDGER_TYPES.has(entryType)) throw httpError("نوع تراکنش دفترکل معتبر نیست", 400);

    const idemKey = body.idempotency_key ? String(body.idempotency_key).trim().slice(0, 120) : null;
    if (idemKey) {
      const existing = await env.DB.prepare("SELECT * FROM investment_contribution_ledger WHERE idempotency_key=?").bind(idemKey).first();
      if (existing) return invJson({ ok: true, idempotent: true, entry: existing });
    }

    const allLedger = await all(env, "SELECT * FROM investment_contribution_ledger ORDER BY effective_at ASC, created_at ASC");
    const capNow = summarizePartnerCapital(allLedger, Infinity);

    let slot, amount, signedAmount, reversesId = null, assetId = null;
    const effectiveDate = invDate(body.effective_date, "تاریخ تراکنش", { required: true });
    const note = invText(body.note, 500, "توضیحات");
    const ts = now();
    const effectiveAt = body.effective_at != null && Number.isFinite(Number(body.effective_at)) ? Math.floor(Number(body.effective_at)) : ts;

    if (entryType === "reversal") {
      reversesId = String(body.reverses_entry_id || "").trim();
      if (!reversesId) throw httpError("شناسه سند مرجع برای برگشت الزامی است", 400);
      const orig = allLedger.find((e) => e.id === reversesId);
      if (!orig) throw httpError("سند مرجع پیدا نشد", 404);
      if (orig.entry_type === "reversal") throw httpError("سند برگشتی را نمی‌توان دوباره برگشت زد", 400, "ALREADY_REVERSAL");
      const alreadyRev = allLedger.find((e) => e.entry_type === "reversal" && e.reverses_entry_id === reversesId);
      if (alreadyRev) throw httpError("این سند قبلاً برگشت خورده است", 409, "ALREADY_REVERSED");
      slot = Number(orig.partner_slot);
      amount = Number(orig.amount);
      signedAmount = -Number(orig.signed_amount);
      assetId = orig.asset_id || null;
      // Validate reversal doesn't produce negative net capital
      const pCap = capNow.partners.find((p) => p.partner_slot === slot);
      if (orig.entry_type === "contribution" && pCap && (pCap.net_contribution - amount) < 0) {
        throw httpError("برگشت این آورده باعث منفی شدن مانده خالص شریک می‌شود", 400, "NEGATIVE_BALANCE");
      }
    } else {
      slot = invSlot(body.partner_slot);
      amount = invIntAmount(body.amount, "مبلغ تراکنش", { allowZero: false });
      assetId = body.asset_id ? String(body.asset_id).trim() : null;
      const pCap = capNow.partners.find((p) => p.partner_slot === slot);
      if (entryType === "withdrawal") {
        if (!pCap || (pCap.net_contribution - amount) < 0) {
          throw httpError("مبلغ برداشت از مانده خالص آورده شریک بیشتر است", 400, "NEGATIVE_BALANCE");
        }
        signedAmount = -amount;
      } else if (entryType === "reimbursable_repayment") {
        if (!pCap || (pCap.reimbursable_owed - amount) < 0) {
          throw httpError("مبلغ بازپرداخت از مانده هزینه قابل بازپرداخت شریک بیشتر است", 400, "EXCESS_REPAYMENT");
        }
        signedAmount = -amount;
      } else {
        signedAmount = amount;
      }
    }

    const id = uid();
    await env.DB.prepare(
      `INSERT INTO investment_contribution_ledger(id,partner_id,partner_slot,entry_type,amount,signed_amount,effective_date,effective_at,asset_id,reverses_entry_id,idempotency_key,note,created_by,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(
      id, invPartnerId(slot), slot, entryType, amount, signedAmount,
      effectiveDate, effectiveAt, assetId, reversesId, idemKey, note, user.email, ts
    ).run();
    await event(env, user, "investment.ledger." + entryType, slot + ":" + amount).catch(() => {});
    const created = await env.DB.prepare("SELECT * FROM investment_contribution_ledger WHERE id=?").bind(id).first();
    return invJson({ ok: true, entry: created }, 201);
  }

  // POST /api/investments/settlements
  if (url.pathname === "/api/investments/settlements" && request.method === "POST") {
    const body = await readJson(request);
    const slot = invSlot(body.partner_slot);
    const direction = String(body.direction || "to_partner").trim();
    if (direction !== "to_partner" && direction !== "from_partner") {
      throw httpError("جهت تسویه باید پرداخت به شریک یا دریافت از شریک باشد", 400);
    }
    const amount = invIntAmount(body.amount, "مبلغ تسویه", { allowZero: false });
    const paymentDate = invDate(body.payment_date, "تاریخ تسویه", { required: true });
    const note = invText(body.note, 500, "توضیحات تسویه");
    const assetId = body.asset_id ? String(body.asset_id).trim() : null;
    const idemKey = body.idempotency_key ? String(body.idempotency_key).trim().slice(0, 120) : null;
    if (idemKey) {
      const existing = await env.DB.prepare("SELECT * FROM investment_settlement_payments WHERE idempotency_key=?").bind(idemKey).first();
      if (existing) return invJson({ ok: true, idempotent: true, payment: existing });
    }
    const ts = now();
    const effectiveAt = body.effective_at != null && Number.isFinite(Number(body.effective_at)) ? Math.floor(Number(body.effective_at)) : ts;
    const id = uid();
    await env.DB.prepare(
      `INSERT INTO investment_settlement_payments(id,partner_id,partner_slot,direction,amount,payment_date,effective_at,asset_id,idempotency_key,note,created_by,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(
      id, invPartnerId(slot), slot, direction, amount, paymentDate, effectiveAt, assetId, idemKey, note, user.email, ts
    ).run();
    await event(env, user, "investment.settlement." + direction, slot + ":" + amount).catch(() => {});
    const created = await env.DB.prepare("SELECT * FROM investment_settlement_payments WHERE id=?").bind(id).first();
    return invJson({ ok: true, payment: created }, 201);
  }


  // POST /api/investments
  if (url.pathname === "/api/investments" && request.method === "POST") {
    const body = await readJson(request);
    const title = invText(body.title, 120, "عنوان دارایی", { required: true });
    const assetType = String(body.asset_type || "other").trim().toLowerCase();
    if (!INV_ASSET_TYPES.has(assetType)) throw httpError("نوع دارایی معتبر نیست", 400);
    const status = String(body.status || "active").trim().toLowerCase();
    if (status !== "active" && status !== "archived") throw httpError("وضعیت اولیه دارایی فقط می‌تواند فعال یا آرشیو باشد", 400);
    const purchasePrice = invIntAmount(body.purchase_price, "قیمت خرید", { allowZero: true, allowNull: true });
    const purchaseDate = invDate(body.purchase_date, "تاریخ خرید", { required: false });
    const seller = invText(body.seller, 120, "فروشنده");
    const purchaseNote = invText(body.purchase_note, 1000, "توضیحات خرید");
    const note = invText(body.note, 1000, "یادداشت");
    const metaJson = invSanitizeMeta(assetType, body.meta !== undefined ? body.meta : body.meta_json);

    // Optional initial partner contributions created atomically with the asset
    const initialContribs = [];
    if (Array.isArray(body.contributions)) {
      if (body.contributions.length > 10) throw httpError("تعداد ردیف‌های آورده اولیه بیش از حد مجاز است", 400);
      for (const c of body.contributions) {
        if (!c || typeof c !== "object") throw httpError("ساختار آورده اولیه معتبر نیست", 400);
        const amt = invIntAmount(c.amount, "مبلغ آورده شریک", { allowZero: true });
        if (amt === 0) continue;
        const pSlot = invSlot(c.partner_slot);
        const txnDate = invDate(c.txn_date || purchaseDate, "تاریخ واریز شریک", { required: true });
        const cNote = invText(c.note, 500, "یادداشت واریز");
        initialContribs.push({ partner_slot: pSlot, amount: amt, txn_date: txnDate, txn_month: txnDate.slice(0, 7), note: cNote });
      }
    }

    const id = uid();
    const ts = now();
    const stmts = [
      env.DB.prepare(
        `INSERT INTO investment_assets(id,title,asset_type,status,purchase_price,purchase_date,seller,purchase_note,sale_price,sale_fees,sale_date,buyer,sale_note,sale_snapshot_json,settlement_status,meta_json,note,created_by,updated_by,created_at,updated_at,deleted_at)
         VALUES(?,?,?,?,?,?,?,?,NULL,0,NULL,'','',NULL,'none',?,?,?,?,?,?,NULL)`
      ).bind(id, title, assetType, status, purchasePrice, purchaseDate, seller, purchaseNote, metaJson, note, user.email, user.email, ts, ts)
    ];
    for (const c of initialContribs) {
      stmts.push(
        env.DB.prepare(
          `INSERT INTO investment_asset_partner_txns(id,asset_id,partner_slot,kind,amount,txn_date,txn_month,note,created_by,updated_by,created_at,updated_at,deleted_at)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,NULL)`
        ).bind(uid(), id, c.partner_slot, "deposit", c.amount, c.txn_date, c.txn_month, c.note, user.email, user.email, ts, ts)
      );
    }
    await env.DB.batch(stmts);
    await event(env, user, "investment.asset.create", id + ":" + title).catch(() => {});
    const created = await loadSingleInvestmentAsset(env, id);
    return invJson({ ok: true, asset: created }, 201);
  }

  // GET / DELETE /api/investments/photos/:photoId
  const mPhotoItem = /^\/api\/investments\/photos\/([^/]+)$/.exec(url.pathname);
  if (mPhotoItem) {
    const photoId = decodeURIComponent(mPhotoItem[1]);
    if (request.method === "GET") {
      const ph = await env.DB.prepare("SELECT id, asset_id, storage_type, r2_key, mime_type, data_base64 FROM investment_asset_photos WHERE id=?").bind(photoId).first();
      if (!ph) throw httpError("عکس پیدا نشد", 404);
      const photoHeaders = {
        "content-type": ph.mime_type || "image/jpeg",
        "cache-control": "private, no-store",
        "vary": "Cookie",
        "x-content-type-options": "nosniff"
      };
      if (ph.storage_type === "r2" && env.PHOTOS_R2 && ph.r2_key) {
        const obj = await env.PHOTOS_R2.get(ph.r2_key);
        if (!obj) throw httpError("عکس پیدا نشد", 404);
        return new Response(obj.body, { status: 200, headers: photoHeaders });
      }
      if (!ph.data_base64) throw httpError("عکس پیدا نشد", 404);
      const { bytes } = base64ToBytes(ph.data_base64);
      const verifiedMime = detectImageMagicBytes(bytes) || ph.mime_type || "image/jpeg";
      photoHeaders["content-type"] = verifiedMime;
      return new Response(bytes, { status: 200, headers: photoHeaders });
    }
    if (request.method === "DELETE") {
      const ph = await env.DB.prepare("SELECT id, asset_id, r2_key FROM investment_asset_photos WHERE id=?").bind(photoId).first();
      if (!ph) throw httpError("عکس پیدا نشد", 404);
      const asset = await env.DB.prepare("SELECT id, status FROM investment_assets WHERE id=? AND deleted_at IS NULL").bind(ph.asset_id).first();
      if (asset && asset.status === "sold") {
        throw httpError("دارایی فروخته‌شده قفل است؛ برای حذف عکس ابتدا فروش را لغو کنید", 409, "ASSET_SOLD_LOCKED");
      }
      if (ph.r2_key && env.PHOTOS_R2) await env.PHOTOS_R2.delete(ph.r2_key).catch(() => {});
      await env.DB.prepare("DELETE FROM investment_asset_photos WHERE id=?").bind(photoId).run();
      await event(env, user, "investment.photo.delete", ph.asset_id + ":" + photoId).catch(() => {});
      return invJson({ ok: true, id: photoId });
    }
    return invJson({ error: "روش مجاز نیست" }, 405);
  }

  // POST /api/investments/:id/txns
  const mTxns = /^\/api\/investments\/([^/]+)\/txns$/.exec(url.pathname);
  if (mTxns && request.method === "POST") {
    const assetId = decodeURIComponent(mTxns[1]);
    const current = await loadSingleInvestmentAsset(env, assetId);
    if (!current) throw httpError("دارایی پیدا نشد", 404);
    if (current.status === "sold") {
      throw httpError("دارایی فروخته‌شده قفل است؛ برای ثبت واریز یا برداشت ابتدا فروش را لغو کنید", 409, "ASSET_SOLD_LOCKED");
    }
    const body = await readJson(request);
    const partnerSlot = invSlot(body.partner_slot);
    const kind = String(body.kind || "").trim().toLowerCase();
    if (kind !== "deposit" && kind !== "withdrawal") throw httpError("نوع تراکنش باید واریز (deposit) یا برداشت (withdrawal) باشد", 400);
    const amount = invIntAmount(body.amount, "مبلغ تراکنش");
    const txnDate = invDate(body.txn_date, "تاریخ تراکنش", { required: true });
    const note = invText(body.note, 500, "یادداشت تراکنش");

    const curCap = current.summary.capitals[partnerSlot - 1];
    if (kind === "withdrawal" && amount > curCap) {
      throw httpError(`مبلغ برداشت از مانده سرمایه شریک (${curCap.toLocaleString("en-US")} تومان) بیشتر است`, 400, "NEGATIVE_CAPITAL");
    }
    const txnId = uid();
    const ts = now();
    await env.DB.prepare(
      `INSERT INTO investment_asset_partner_txns(id,asset_id,partner_slot,kind,amount,txn_date,txn_month,note,created_by,updated_by,created_at,updated_at,deleted_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,NULL)`
    ).bind(txnId, assetId, partnerSlot, kind, amount, txnDate, txnDate.slice(0, 7), note, user.email, user.email, ts, ts).run();
    await env.DB.prepare("UPDATE investment_assets SET updated_by=?, updated_at=? WHERE id=?").bind(user.email, ts, assetId).run();
    await event(env, user, "investment.txn.create", assetId + ":" + kind + ":" + partnerSlot + ":" + amount).catch(() => {});
    const updated = await loadSingleInvestmentAsset(env, assetId);
    return invJson({ ok: true, id: txnId, asset: updated }, 201);
  }

  // DELETE /api/investments/:id/txns/:txnId
  const mTxnDel = /^\/api\/investments\/([^/]+)\/txns\/([^/]+)$/.exec(url.pathname);
  if (mTxnDel && request.method === "DELETE") {
    const assetId = decodeURIComponent(mTxnDel[1]);
    const txnId = decodeURIComponent(mTxnDel[2]);
    const current = await loadSingleInvestmentAsset(env, assetId);
    if (!current) throw httpError("دارایی پیدا نشد", 404);
    if (current.status === "sold") {
      throw httpError("دارایی فروخته‌شده قفل است؛ برای حذف تراکنش ابتدا فروش را لغو کنید", 409, "ASSET_SOLD_LOCKED");
    }
    const txn = current.txns.find((t) => t.id === txnId);
    if (!txn) throw httpError("تراکنش پیدا نشد", 404);
    if (txn.kind === "deposit") {
      const idx = Number(txn.partner_slot) - 1;
      if (current.summary.capitals[idx] - Number(txn.amount) < 0) {
        throw httpError("حذف این واریز باعث منفی شدن سرمایه شریک می‌شود؛ ابتدا برداشت‌های مرتبط را حذف کنید", 400, "NEGATIVE_CAPITAL");
      }
    }
    const ts = now();
    await env.DB.prepare("UPDATE investment_asset_partner_txns SET deleted_at=?, updated_by=?, updated_at=? WHERE id=? AND asset_id=?").bind(ts, user.email, ts, txnId, assetId).run();
    await env.DB.prepare("UPDATE investment_assets SET updated_by=?, updated_at=? WHERE id=?").bind(user.email, ts, assetId).run();
    await event(env, user, "investment.txn.delete", assetId + ":" + txnId).catch(() => {});
    const updated = await loadSingleInvestmentAsset(env, assetId);
    return invJson({ ok: true, id: txnId, asset: updated });
  }

  // POST /api/investments/:id/expenses
  const mExp = /^\/api\/investments\/([^/]+)\/expenses$/.exec(url.pathname);
  if (mExp && request.method === "POST") {
    const assetId = decodeURIComponent(mExp[1]);
    const current = await loadSingleInvestmentAsset(env, assetId);
    if (!current) throw httpError("دارایی پیدا نشد", 404);
    if (current.status === "sold") {
      throw httpError("دارایی فروخته‌شده قفل است؛ برای ثبت هزینه ابتدا فروش را لغو کنید", 409, "ASSET_SOLD_LOCKED");
    }
    const body = await readJson(request);
    const amount = invIntAmount(body.amount, "مبلغ هزینه");
    const expDate = invDate(body.exp_date, "تاریخ هزینه", { required: true });
    const category = invText(body.category, 80, "دسته‌بندی هزینه");
    const description = invText(body.description, 300, "شرح هزینه");
    const payer = String(body.payer || "shared").trim().toLowerCase();
    if (!INV_PAYERS.has(payer)) throw httpError("پرداخت‌کننده هزینه معتبر نیست", 400);
    const receiptNote = invText(body.receipt_note, 200, "شماره فیش/رسید");
    const note = invText(body.note, 500, "یادداشت هزینه");
    const expId = uid();
    const ts = now();
    await env.DB.prepare(
      `INSERT INTO investment_asset_expenses(id,asset_id,category,amount,exp_date,exp_month,description,payer,receipt_note,note,created_by,updated_by,created_at,updated_at,deleted_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)`
    ).bind(expId, assetId, category, amount, expDate, expDate.slice(0, 7), description, payer, receiptNote, note, user.email, user.email, ts, ts).run();
    await env.DB.prepare("UPDATE investment_assets SET updated_by=?, updated_at=? WHERE id=?").bind(user.email, ts, assetId).run();
    await event(env, user, "investment.expense.create", assetId + ":" + payer + ":" + amount).catch(() => {});
    const updated = await loadSingleInvestmentAsset(env, assetId);
    return invJson({ ok: true, id: expId, asset: updated }, 201);
  }

  // DELETE /api/investments/:id/expenses/:expId
  const mExpDel = /^\/api\/investments\/([^/]+)\/expenses\/([^/]+)$/.exec(url.pathname);
  if (mExpDel && request.method === "DELETE") {
    const assetId = decodeURIComponent(mExpDel[1]);
    const expId = decodeURIComponent(mExpDel[2]);
    const current = await loadSingleInvestmentAsset(env, assetId);
    if (!current) throw httpError("دارایی پیدا نشد", 404);
    if (current.status === "sold") {
      throw httpError("دارایی فروخته‌شده قفل است؛ برای حذف هزینه ابتدا فروش را لغو کنید", 409, "ASSET_SOLD_LOCKED");
    }
    const exp = current.expenses.find((e) => e.id === expId);
    if (!exp) throw httpError("هزینه پیدا نشد", 404);
    if (exp.payer === "partner1" || exp.payer === "partner2" || exp.payer === "partner3") {
      const idx = Number(exp.payer.slice(7)) - 1;
      if (current.summary.capitals[idx] - Number(exp.amount) < 0) {
        throw httpError("حذف این هزینه شخصی باعث منفی شدن سرمایه شریک می‌شود", 400, "NEGATIVE_CAPITAL");
      }
    }
    const ts = now();
    await env.DB.prepare("UPDATE investment_asset_expenses SET deleted_at=?, updated_by=?, updated_at=? WHERE id=? AND asset_id=?").bind(ts, user.email, ts, expId, assetId).run();
    await env.DB.prepare("UPDATE investment_assets SET updated_by=?, updated_at=? WHERE id=?").bind(user.email, ts, assetId).run();
    await event(env, user, "investment.expense.delete", assetId + ":" + expId).catch(() => {});
    const updated = await loadSingleInvestmentAsset(env, assetId);
    return invJson({ ok: true, id: expId, asset: updated });
  }

  // POST /api/investments/:id/sell
  const mSell = /^\/api\/investments\/([^/]+)\/sell$/.exec(url.pathname);
  if (mSell && request.method === "POST") {
    const assetId = decodeURIComponent(mSell[1]);
    const current = await loadSingleInvestmentAsset(env, assetId);
    if (!current) throw httpError("دارایی پیدا نشد", 404);
    if (current.status !== "active") {
      throw httpError("فقط دارایی در وضعیت فعال قابل ثبت فروش است", 409, "ASSET_NOT_ACTIVE");
    }
    if (current.summary.total_capital <= 0) {
      throw httpError("برای ثبت فروش، مجموع سرمایه شرکا در این دارایی باید بیشتر از صفر باشد", 400, "ZERO_CAPITAL");
    }
    const body = await readJson(request);
    const salePrice = invIntAmount(body.sale_price, "قیمت فروش", { allowZero: true });
    const saleFees = invIntAmount(body.sale_fees ?? 0, "هزینه/کارمزد فروش", { allowZero: true });
    const saleDate = invDate(body.sale_date, "تاریخ فروش", { required: true });
    if (current.purchase_date && saleDate < current.purchase_date) {
      throw httpError("تاریخ فروش نمی‌تواند قبل از تاریخ خرید باشد", 400, "INVALID_SALE_DATE");
    }
    const buyer = invText(body.buyer, 120, "خریدار");
    const saleNote = invText(body.sale_note, 1000, "توضیحات فروش");
    const settlementStatus = String(body.settlement_status || "pending").trim().toLowerCase();
    if (!INV_SETTLEMENT_STATUSES.has(settlementStatus)) throw httpError("وضعیت تسویه معتبر نیست", 400);

    const saleSnapshot = computeInvestmentSaleSnapshot(
      salePrice,
      saleFees,
      current.summary.capitals,
      current.summary.pool_expenses
    );
    const ts = now();
    await env.DB.prepare(
      `UPDATE investment_assets
       SET status='sold', sale_price=?, sale_fees=?, sale_date=?, buyer=?, sale_note=?, sale_snapshot_json=?, settlement_status=?, updated_by=?, updated_at=?
       WHERE id=? AND deleted_at IS NULL`
    ).bind(salePrice, saleFees, saleDate, buyer, saleNote, JSON.stringify(saleSnapshot), settlementStatus, user.email, ts, assetId).run();
    await event(env, user, "investment.asset.sell", assetId + ":" + salePrice + ":" + saleSnapshot.net_profit).catch(() => {});
    const updated = await loadSingleInvestmentAsset(env, assetId);
    return invJson({ ok: true, asset: updated });
  }

  // POST /api/investments/:id/cancel-sale
  const mCancelSale = /^\/api\/investments\/([^/]+)\/cancel-sale$/.exec(url.pathname);
  if (mCancelSale && request.method === "POST") {
    const assetId = decodeURIComponent(mCancelSale[1]);
    const current = await loadSingleInvestmentAsset(env, assetId);
    if (!current) throw httpError("دارایی پیدا نشد", 404);
    if (current.status !== "sold") {
      throw httpError("این دارایی در وضعیت فروخته‌شده نیست", 409, "ASSET_NOT_SOLD");
    }
    const ts = now();
    await env.DB.prepare(
      `UPDATE investment_assets
       SET status='active', sale_price=NULL, sale_fees=0, sale_date=NULL, buyer='', sale_note='', sale_snapshot_json=NULL, settlement_status='none', updated_by=?, updated_at=?
       WHERE id=? AND deleted_at IS NULL`
    ).bind(user.email, ts, assetId).run();
    await event(env, user, "investment.asset.cancel_sale", assetId).catch(() => {});
    const updated = await loadSingleInvestmentAsset(env, assetId);
    return invJson({ ok: true, asset: updated });
  }

  // POST /api/investments/:id/photos
  const mPhotosPost = /^\/api\/investments\/([^/]+)\/photos$/.exec(url.pathname);
  if (mPhotosPost && request.method === "POST") {
    const assetId = decodeURIComponent(mPhotosPost[1]);
    const current = await loadSingleInvestmentAsset(env, assetId);
    if (!current) throw httpError("دارایی پیدا نشد", 404);
    if (current.status === "sold") {
      throw httpError("دارایی فروخته‌شده قفل است؛ برای افزودن عکس ابتدا فروش را لغو کنید", 409, "ASSET_SOLD_LOCKED");
    }
    if (current.photos.length >= INV_MAX_PHOTOS_PER_ASSET) {
      throw httpError(`حداکثر ${INV_MAX_PHOTOS_PER_ASSET} عکس برای هر دارایی مجاز است`, 400, "PHOTO_LIMIT_REACHED");
    }
    const body = await readJson(request, JSON_BODY_LARGE_LIMIT);
    let raw = String(body.dataBase64 || "").trim();
    const dataUrlMatch = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/is.exec(raw);
    if (dataUrlMatch) raw = dataUrlMatch[2];
    const { bytes, clean } = base64ToBytes(raw);
    if (!bytes.byteLength) throw httpError("فایل عکس خالی است", 400);
    if (bytes.byteLength > MAX_PHOTO_BYTES) {
      throw httpError("حجم عکس بیش از حد مجاز است (حداکثر ۹۵۰ کیلوبایت)", 413);
    }
    const verifiedMime = detectImageMagicBytes(bytes);
    if (!verifiedMime || !ALLOWED_PHOTO_MIMES.has(verifiedMime)) {
      throw httpError("محتوای فایل عکس معتبر نیست (فقط JPG، PNG یا WebP واقعی مجاز است)", 400, "INVALID_IMAGE_MAGIC");
    }
    const caption = invText(body.caption, 200, "توضیح عکس");
    const isCover = body.is_cover === true || body.is_cover === 1 || body.is_cover === "1" || current.photos.length === 0 ? 1 : 0;
    const sortOrder = current.photos.length;
    const id = uid();
    const tsIso = new Date().toISOString();
    let storageType = "d1";
    let r2Key = null;
    let dataBase64 = clean;
    if (env.PHOTOS_R2) {
      r2Key = "investments/" + assetId + "/" + id;
      await env.PHOTOS_R2.put(r2Key, bytes, { httpMetadata: { contentType: verifiedMime } });
      storageType = "r2";
      dataBase64 = null;
    }
    if (isCover === 1) {
      await env.DB.prepare("UPDATE investment_asset_photos SET is_cover=0 WHERE asset_id=? AND is_cover=1").bind(assetId).run();
    }
    await env.DB.prepare(
      `INSERT INTO investment_asset_photos(id,asset_id,storage_type,r2_key,mime_type,data_base64,size_bytes,caption,sort_order,is_cover,created_at,created_by)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(id, assetId, storageType, r2Key, verifiedMime, dataBase64, bytes.byteLength, caption, sortOrder, isCover, tsIso, user.email).run();
    await event(env, user, "investment.photo.upload", assetId + ":" + id).catch(() => {});
    return invJson({
      ok: true,
      photo: {
        id,
        asset_id: assetId,
        url: "/api/investments/photos/" + encodeURIComponent(id),
        mime_type: verifiedMime,
        size_bytes: bytes.byteLength,
        caption,
        sort_order: sortOrder,
        is_cover: isCover,
        created_at: tsIso
      }
    }, 201);
  }

  // GET / PUT / DELETE /api/investments/:id
  const mItem = /^\/api\/investments\/([^/]+)$/.exec(url.pathname);
  if (mItem) {
    const assetId = decodeURIComponent(mItem[1]);
    if (request.method === "GET") {
      const asset = await loadSingleInvestmentAsset(env, assetId);
      if (!asset) throw httpError("دارایی پیدا نشد", 404);
      const partnerNames = await loadInvestmentPartnerNames(env);
      return invJson({ ok: true, asset, partnerNames });
    }
    if (request.method === "PUT") {
      const current = await loadSingleInvestmentAsset(env, assetId);
      if (!current) throw httpError("دارایی پیدا نشد", 404);
      if (current.status === "sold") {
        throw httpError("دارایی فروخته‌شده قفل است؛ برای ویرایش ابتدا فروش را لغو کنید", 409, "ASSET_SOLD_LOCKED");
      }
      const body = await readJson(request);
      const title = body.title !== undefined ? invText(body.title, 120, "عنوان دارایی", { required: true }) : current.title;
      const assetType = body.asset_type !== undefined ? String(body.asset_type).trim().toLowerCase() : current.asset_type;
      if (!INV_ASSET_TYPES.has(assetType)) throw httpError("نوع دارایی معتبر نیست", 400);
      const status = body.status !== undefined ? String(body.status).trim().toLowerCase() : current.status;
      if (status !== "active" && status !== "archived") {
        throw httpError("برای تغییر به وضعیت فروخته‌شده از مسیر ثبت فروش استفاده کنید", 400);
      }
      const purchasePrice = body.purchase_price !== undefined
        ? invIntAmount(body.purchase_price, "قیمت خرید", { allowZero: true, allowNull: true })
        : current.purchase_price;
      const purchaseDate = body.purchase_date !== undefined
        ? invDate(body.purchase_date, "تاریخ خرید", { required: false })
        : current.purchase_date;
      const seller = body.seller !== undefined ? invText(body.seller, 120, "فروشنده") : current.seller;
      const purchaseNote = body.purchase_note !== undefined ? invText(body.purchase_note, 1000, "توضیحات خرید") : current.purchase_note;
      const note = body.note !== undefined ? invText(body.note, 1000, "یادداشت") : current.note;
      const metaJson = (body.meta !== undefined || body.meta_json !== undefined)
        ? invSanitizeMeta(assetType, body.meta !== undefined ? body.meta : body.meta_json)
        : (assetType !== current.asset_type ? invSanitizeMeta(assetType, current.meta) : current.meta_json);
      const ts = now();
      await env.DB.prepare(
        `UPDATE investment_assets
         SET title=?, asset_type=?, status=?, purchase_price=?, purchase_date=?, seller=?, purchase_note=?, meta_json=?, note=?, updated_by=?, updated_at=?
         WHERE id=? AND deleted_at IS NULL`
      ).bind(title, assetType, status, purchasePrice, purchaseDate, seller, purchaseNote, metaJson, note, user.email, ts, assetId).run();
      await event(env, user, "investment.asset.update", assetId + ":" + title).catch(() => {});
      const updated = await loadSingleInvestmentAsset(env, assetId);
      return invJson({ ok: true, asset: updated });
    }
    if (request.method === "DELETE") {
      const current = await loadSingleInvestmentAsset(env, assetId);
      if (!current) throw httpError("دارایی پیدا نشد", 404);
      if (current.status === "sold") {
        throw httpError("دارایی فروخته‌شده قفل است؛ برای حذف ابتدا فروش را لغو کنید", 409, "ASSET_SOLD_LOCKED");
      }
      const ts = now();
      await env.DB.prepare("UPDATE investment_assets SET deleted_at=?, updated_by=?, updated_at=? WHERE id=?").bind(ts, user.email, ts, assetId).run();
      await event(env, user, "investment.asset.delete", assetId).catch(() => {});
      return invJson({ ok: true, id: assetId });
    }
    return invJson({ error: "روش مجاز نیست" }, 405);
  }

  return invJson({ error: "مسیر پیدا نشد" }, 404);
}
__name(handleInvestmentsApi, "handleInvestmentsApi");

// ---------------------------------------------------------------------------
// Owner-Only Personal Ledger (v82) — Strictly Isolated from Shared Company Data
// ---------------------------------------------------------------------------
var PERSONAL_ASSET_PREFIX = "/__personal/";
var PERSONAL_HEADERS = {
  "cache-control": "private, no-store",
  "vary": "Cookie",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer"
};
var PERSONAL_ENTRY_KINDS = new Set(["receivable", "debt", "received", "paid"]);
var personalTablesReady = new WeakSet();

function personalJson(data, status = 200) {
  return json(data, status, PERSONAL_HEADERS);
}
__name(personalJson, "personalJson");

function requirePrimaryOwnerAdmin(user, env) {
  if (!user || user.role !== "admin" || !isPrimaryOwner(user, env)) {
    throw httpError("این بخش فقط برای مدیر اصلی در دسترس است", 403, "PRIMARY_OWNER_ONLY");
  }
}
__name(requirePrimaryOwnerAdmin, "requirePrimaryOwnerAdmin");

async function ensurePersonalLedgerTables(env) {
  if (!env || !env.DB) return;
  if (personalTablesReady.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS personal_people (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL UNIQUE,
      note TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted_at INTEGER
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_personal_people_norm ON personal_people(normalized_name)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS personal_entries (
      id TEXT PRIMARY KEY,
      person_id TEXT NOT NULL REFERENCES personal_people(id),
      kind TEXT NOT NULL CHECK(kind IN ('receivable','debt','received','paid')),
      amount INTEGER NOT NULL CHECK(amount > 0),
      entry_date TEXT NOT NULL,
      due_date TEXT,
      note TEXT NOT NULL DEFAULT '',
      idempotency_key TEXT UNIQUE,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted_at INTEGER
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_personal_entries_person ON personal_entries(person_id, deleted_at, entry_date)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_personal_entries_date ON personal_entries(entry_date, deleted_at)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_personal_entries_due ON personal_entries(due_date, deleted_at)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS personal_entry_history (
      id TEXT PRIMARY KEY,
      entry_id TEXT NOT NULL,
      person_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('create','update','delete','restore')),
      before_json TEXT,
      after_json TEXT,
      created_at INTEGER NOT NULL
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_personal_history_entry ON personal_entry_history(entry_id, created_at)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_personal_history_person ON personal_entry_history(person_id, created_at)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS personal_backups (
      id TEXT PRIMARY KEY,
      reason TEXT NOT NULL DEFAULT 'auto',
      payload TEXT NOT NULL,
      people_count INTEGER NOT NULL DEFAULT 0,
      entries_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_personal_backups_created ON personal_backups(created_at DESC)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS finance_accounts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL CHECK(kind IN ('bank','cash','wallet')),
      opening_balance INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted_at INTEGER
    )`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS finance_categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('income','expense')),
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted_at INTEGER
    )`),
    env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_finance_categories_norm ON finance_categories(kind, normalized_name)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS finance_transactions (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK(kind IN ('income','expense','transfer','opening','receivable','debt','received','paid')),
      amount INTEGER NOT NULL CHECK(amount >= 0),
      tx_date TEXT NOT NULL,
      account_id TEXT,
      to_account_id TEXT,
      category_id TEXT,
      person_id TEXT,
      personal_entry_id TEXT,
      note TEXT NOT NULL DEFAULT '',
      idempotency_key TEXT UNIQUE,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted_at INTEGER
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_finance_tx_date ON finance_transactions(tx_date, deleted_at)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_finance_tx_entry ON finance_transactions(personal_entry_id)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_finance_tx_account ON finance_transactions(account_id, deleted_at)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS finance_journal_entries (
      id TEXT PRIMARY KEY,
      transaction_id TEXT NOT NULL,
      entry_date TEXT NOT NULL,
      memo TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('posted','reversal')),
      reverses_id TEXT,
      created_at INTEGER NOT NULL
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_finance_je_tx ON finance_journal_entries(transaction_id, created_at)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS finance_journal_lines (
      id TEXT PRIMARY KEY,
      journal_entry_id TEXT NOT NULL,
      ledger TEXT NOT NULL CHECK(ledger IN ('account','person','income','expense','equity','clearing')),
      account_id TEXT,
      person_id TEXT,
      category_id TEXT,
      debit INTEGER NOT NULL DEFAULT 0 CHECK(debit >= 0),
      credit INTEGER NOT NULL DEFAULT 0 CHECK(credit >= 0),
      created_at INTEGER NOT NULL
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_finance_jl_je ON finance_journal_lines(journal_entry_id)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_finance_jl_account ON finance_journal_lines(account_id)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_finance_jl_person ON finance_journal_lines(person_id)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS personal_portfolio_assets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL UNIQUE,
      asset_kind TEXT NOT NULL CHECK(asset_kind IN ('gold','usd','fund','other')),
      unit_label TEXT NOT NULL DEFAULT 'واحد',
      quantity REAL NOT NULL DEFAULT 0,
      cost_basis INTEGER NOT NULL DEFAULT 0 CHECK(cost_basis >= 0),
      current_value INTEGER NOT NULL DEFAULT 0 CHECK(current_value >= 0),
      note TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted_at INTEGER
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_ppa_kind ON personal_portfolio_assets(asset_kind, deleted_at)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS personal_portfolio_txns (
      id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('buy','sell','revalue')),
      amount INTEGER NOT NULL CHECK(amount >= 0),
      quantity REAL NOT NULL DEFAULT 0,
      tx_date TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      idempotency_key TEXT UNIQUE,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted_at INTEGER
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_ppt_asset ON personal_portfolio_txns(asset_id, deleted_at, tx_date)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_ppt_date ON personal_portfolio_txns(tx_date, deleted_at)")
  ]);

  try {
    await env.DB.prepare("ALTER TABLE personal_entries ADD COLUMN account_id TEXT").run();
  } catch {}
  await seedFinanceCategories(env);
  await backfillPersonalEntryJournals(env);
  personalTablesReady.add(env.DB);
}
__name(ensurePersonalLedgerTables, "ensurePersonalLedgerTables");

function plCleanName(raw) {
  return String(raw ?? "")
    .replace(/\u064A/g, "\u06CC")
    .replace(/\u0643/g, "\u06A9")
    .replace(/\u200C+/g, "\u200C")
    .replace(/[\u00A0\s]+/g, " ")
    .trim();
}
__name(plCleanName, "plCleanName");

function plNormalizeName(raw) {
  return plCleanName(raw)
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06F0))
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/\u200C/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
__name(plNormalizeName, "plNormalizeName");

function plToFa(s) {
  return String(s ?? "").replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]);
}
__name(plToFa, "plToFa");

function plFmtToman(n) {
  const b = typeof n === "bigint" ? n : BigInt(Math.trunc(Number(n) || 0));
  const neg = b < 0n;
  const abs = neg ? -b : b;
  const grouped = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u066C");
  return (neg ? "\u2212" : "") + plToFa(grouped);
}
__name(plFmtToman, "plFmtToman");

function plEntryDelta(kind, amount) {
  const amt = BigInt(Number(amount));
  if (kind === "receivable" || kind === "paid") return amt;
  if (kind === "debt" || kind === "received") return -amt;
  throw httpError("نوع تراکنش معتبر نیست", 400);
}
__name(plEntryDelta, "plEntryDelta");

function plStatusText(personName, balance) {
  const b = BigInt(Math.trunc(Number(balance) || 0));
  const name = plCleanName(personName) || "طرف حساب";
  if (b > 0n) return plFmtToman(b) + " تومان از " + name + " طلب دارم";
  if (b < 0n) return plFmtToman(-b) + " تومان به " + name + " بدهکارم";
  return "حسابم با " + name + " تسویه است";
}
__name(plStatusText, "plStatusText");

function plTodayJalali() {
  try {
    const parts = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
      timeZone: "Asia/Tehran",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(new Date());
    const y = invNormalizeDigits(parts.find((p) => p.type === "year")?.value || "1405");
    const m = invNormalizeDigits(parts.find((p) => p.type === "month")?.value || "01").padStart(2, "0");
    const d = invNormalizeDigits(parts.find((p) => p.type === "day")?.value || "01").padStart(2, "0");
    return y + "-" + m + "-" + d;
  } catch {
    return "1405-10-09";
  }
}
__name(plTodayJalali, "plTodayJalali");

function plEscapeCsv(value) {
  let s = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}
__name(plEscapeCsv, "plEscapeCsv");

function plCurrentOpenCycle(sortedEntries) {
  let bal = 0n;
  let start = 0;
  const list = sortedEntries || [];
  for (let i = 0; i < list.length; i++) {
    const prev = bal;
    bal += plEntryDelta(list[i].kind, BigInt(Number(list[i].amount) || 0));
    if (prev !== 0n && bal === 0n) start = i + 1;
    else if (prev !== 0n && bal !== 0n && (prev > 0n) !== (bal > 0n)) start = i;
  }
  return list.slice(start);
}
__name(plCurrentOpenCycle, "plCurrentOpenCycle");

function plSettlementWarning(kind, amount, balanceBefore, personName) {
  const amt = BigInt(Math.trunc(Number(amount) || 0));
  const bal = BigInt(Math.trunc(Number(balanceBefore) || 0));
  const name = plCleanName(personName) || "طرف حساب";
  if (kind === "received") {
    if (bal <= 0n) return "از " + name + " طلبی ندارید؛ ثبت «پول گرفتم» باعث می‌شود به " + name + " بدهکار شوید.";
    if (amt > bal) return "مبلغ «پول گرفتم» از طلب شما (" + plFmtToman(bal) + " تومان) بیشتر است و مانده برعکس می‌شود.";
    return null;
  }
  if (kind === "paid") {
    if (bal >= 0n) return "به " + name + " بدهی ندارید؛ ثبت «پول دادم» باعث می‌شود از " + name + " طلبکار شوید.";
    if (amt > -bal) return "مبلغ «پول دادم» از بدهی شما (" + plFmtToman(-bal) + " تومان) بیشتر است و مانده برعکس می‌شود.";
    return null;
  }
  return null;
}
__name(plSettlementWarning, "plSettlementWarning");

function plComputeSummary(people, entries, todayJalali) {
  const activePeople = (people || []).filter((p) => p && !p.deleted_at);
  const activeEntries = (entries || []).filter((e) => e && !e.deleted_at);
  const byPerson = new Map();
  for (const p of activePeople) byPerson.set(p.id, []);
  for (const e of activeEntries) {
    const list = byPerson.get(e.person_id);
    if (list) list.push(e);
  }
  const summaries = activePeople.map((p) => {
    const list = (byPerson.get(p.id) || []).slice().sort((a, b) =>
      String(a.entry_date || "").localeCompare(String(b.entry_date || "")) ||
      Number(a.created_at || 0) - Number(b.created_at || 0)
    );
    let bal = 0n, totRec = 0n, totDebt = 0n, totRcvd = 0n, totPaid = 0n;
    const withBal = list.map((e) => {
      const amt = BigInt(Number(e.amount) || 0);
      const d = plEntryDelta(e.kind, amt);
      bal += d;
      if (e.kind === "receivable") totRec += amt;
      else if (e.kind === "debt") totDebt += amt;
      else if (e.kind === "received") totRcvd += amt;
      else if (e.kind === "paid") totPaid += amt;
      return { ...e, delta: Number(d), running_balance: Number(bal) };
    });
    let nextDue = null, isOverdue = false;
    if (bal !== 0n) {
      const dues = plCurrentOpenCycle(list)
        .filter((e) => e.due_date && ((bal > 0n && e.kind === "receivable") || (bal < 0n && e.kind === "debt")))
        .map((e) => String(e.due_date))
        .sort();
      if (dues.length) {
        nextDue = dues[0];
        if (todayJalali && nextDue < todayJalali) isOverdue = true;
      }
    }
    const balNum = Number(bal);
    return {
      id: p.id,
      name: p.name,
      normalized_name: p.normalized_name,
      note: p.note || "",
      balance: balNum,
      direction: balNum > 0 ? "receivable" : (balNum < 0 ? "debt" : "settled"),
      status_text: plStatusText(p.name, balNum),
      total_receivable: Number(totRec),
      total_debt: Number(totDebt),
      total_received: Number(totRcvd),
      total_paid: Number(totPaid),
      entry_count: list.length,
      last_entry_date: list.length ? list[list.length - 1].entry_date : null,
      next_due_date: nextDue,
      is_overdue: isOverdue,
      entries: withBal.reverse()
    };
  });
  summaries.sort((a, b) => {
    if (a.is_overdue !== b.is_overdue) return a.is_overdue ? -1 : 1;
    if (a.is_overdue && b.is_overdue) return String(a.next_due_date).localeCompare(String(b.next_due_date));
    const aDue = a.balance !== 0 && !!a.next_due_date;
    const bDue = b.balance !== 0 && !!b.next_due_date;
    if (aDue !== bDue) return aDue ? -1 : 1;
    if (aDue && bDue) return String(a.next_due_date).localeCompare(String(b.next_due_date));
    const aOpen = a.balance !== 0, bOpen = b.balance !== 0;
    if (aOpen !== bOpen) return aOpen ? -1 : 1;
    return Math.abs(b.balance) - Math.abs(a.balance) || a.name.localeCompare(b.name, "fa");
  });
  let totalReceivables = 0n, totalDebts = 0n;
  for (const s of summaries) {
    if (s.balance > 0) totalReceivables += BigInt(s.balance);
    else if (s.balance < 0) totalDebts += BigInt(-s.balance);
  }
  const overdue = summaries.filter((s) => s.is_overdue);
  return {
    today: todayJalali,
    totals: {
      total_receivables: Number(totalReceivables),
      total_debts: Number(totalDebts),
      net_balance: Number(totalReceivables - totalDebts),
      people_count: summaries.length,
      open_count: summaries.filter((s) => s.balance !== 0).length,
      overdue_count: overdue.length
    },
    people: summaries,
    overdue
  };
}
__name(plComputeSummary, "plComputeSummary");

async function createPersonalPrivateSnapshot(env, reason = "auto") {
  await ensurePersonalLedgerTables(env);
  const [people, entries, history, fAccounts, fCategories, fTxs, fJournal, fLines, pAssets, pTxns] = await Promise.all([
    all(env, "SELECT * FROM personal_people ORDER BY created_at ASC"),
    all(env, "SELECT * FROM personal_entries ORDER BY created_at ASC"),
    all(env, "SELECT * FROM personal_entry_history ORDER BY created_at ASC"),
    all(env, "SELECT * FROM finance_accounts ORDER BY created_at ASC"),
    all(env, "SELECT * FROM finance_categories ORDER BY created_at ASC"),
    all(env, "SELECT * FROM finance_transactions ORDER BY created_at ASC"),
    all(env, "SELECT * FROM finance_journal_entries ORDER BY created_at ASC"),
    all(env, "SELECT * FROM finance_journal_lines ORDER BY created_at ASC"),
    all(env, "SELECT * FROM personal_portfolio_assets ORDER BY created_at ASC"),
    all(env, "SELECT * FROM personal_portfolio_txns ORDER BY created_at ASC")
  ]);
  const ts = now();
  const payloadObj = {
    schema: "rasin-personal-ledger-v2",
    created_at: ts,
    reason,
    data: {
      personal_people: people, personal_entries: entries, personal_entry_history: history,
      finance_accounts: fAccounts, finance_categories: fCategories, finance_transactions: fTxs,
      finance_journal_entries: fJournal, finance_journal_lines: fLines,
      personal_portfolio_assets: pAssets, personal_portfolio_txns: pTxns
    }
  };
  const payload = JSON.stringify(payloadObj);
  const id = uid();
  await env.DB.prepare(
    "INSERT INTO personal_backups(id,reason,payload,people_count,entries_count,created_at) VALUES(?,?,?,?,?,?)"
  ).bind(id, reason, payload, people.filter((p) => !p.deleted_at).length, entries.filter((e) => !e.deleted_at).length, ts).run();
  // Prune to keep latest 15 private snapshots
  const oldRows = await all(env, "SELECT id FROM personal_backups ORDER BY created_at DESC");
  for (const r of oldRows.slice(15)) {
    await env.DB.prepare("DELETE FROM personal_backups WHERE id=?").bind(r.id).run();
  }
  // Optional private KV copy under an isolated prefix never listed by /api/backups
  if (env.BACKUP_KV && typeof env.BACKUP_KV.put === "function") {
    try {
      await env.BACKUP_KV.put("personal-owner-only:latest", payload);
    } catch {}
  }
  return { id, created_at: ts, reason, people_count: people.filter((p) => !p.deleted_at).length, entries_count: entries.filter((e) => !e.deleted_at).length };
}
__name(createPersonalPrivateSnapshot, "createPersonalPrivateSnapshot");

async function resolveOrCreatePersonalPerson(env, { personId, personName }) {
  const ts = now();
  if (personId) {
    const p = await env.DB.prepare("SELECT * FROM personal_people WHERE id=? AND deleted_at IS NULL").bind(String(personId)).first();
    if (!p) throw httpError("شخص انتخاب‌شده پیدا نشد", 404);
    return p;
  }
  const clean = plCleanName(personName);
  if (!clean || clean.length > 80) throw httpError("نام طرف حساب الزامی است (حداکثر ۸۰ کاراکتر)", 400);
  const norm = plNormalizeName(clean);
  if (!norm) throw httpError("نام طرف حساب معتبر نیست", 400);
  const existing = await env.DB.prepare("SELECT * FROM personal_people WHERE normalized_name=?").bind(norm).first();
  if (existing) {
    if (existing.deleted_at) {
      await env.DB.prepare("UPDATE personal_people SET deleted_at=NULL, name=?, updated_at=? WHERE id=?").bind(clean, ts, existing.id).run();
      return { ...existing, name: clean, deleted_at: null, updated_at: ts };
    }
    return existing;
  }
  const id = uid();
  await env.DB.prepare(
    "INSERT INTO personal_people(id,name,normalized_name,note,created_at,updated_at,deleted_at) VALUES(?,?,?,'',?,?,NULL)"
  ).bind(id, clean, norm, ts, ts).run();
  return { id, name: clean, normalized_name: norm, note: "", created_at: ts, updated_at: ts, deleted_at: null };
}
__name(resolveOrCreatePersonalPerson, "resolveOrCreatePersonalPerson");


// ---------------------------------------------------------------------------
// Owner-only personal finance: accounts, categories, transactions, double-entry
// journal. All routes live under /api/personal/* behind requirePrimaryOwnerAdmin.
//
// Accounting assumptions (integer toman):
//  - Each finance account is an asset ledger; balance = opening + debits - credits.
//  - Each person has one sub-ledger; balance = debits - credits (positive = طلب).
//  - receivable (طلبکار شدم / قرض دادم): Dr person, Cr account (or clearing).
//  - debt (بدهکار شدم / قرض گرفتم):      Dr account (or clearing), Cr person.
//  - received (پول گرفتم / پس گرفتن طلب): Dr account (or clearing), Cr person.
//  - paid (پول دادم / پرداخت بدهی):       Dr person, Cr account (or clearing).
//  - income: Dr account, Cr income category. expense: Dr expense category, Cr account.
//  - transfer: Dr destination account, Cr source account.
//  - opening balance: Dr account, Cr equity (reversed if negative).
//  - Entries without an account post against a "clearing" ledger, so cash is untouched.
//  - Lending is not an expense and borrowing is not income.
//  - Edits/deletes never mutate posted lines: the active posting is reversed and
//    a new posting is added when needed.
// ---------------------------------------------------------------------------
var FINANCE_TX_KINDS = new Set(["income", "expense", "transfer"]);
var FINANCE_ACCOUNT_KINDS = new Set(["bank", "cash", "wallet"]);
var FINANCE_DEFAULT_CATEGORIES = [
  ["income", "حقوق"], ["income", "فروش"], ["income", "سود"], ["income", "هدیه"], ["income", "سایر درآمد"],
  ["expense", "خوراک"], ["expense", "حمل‌ونقل"], ["expense", "مسکن"], ["expense", "قبوض"],
  ["expense", "درمان"], ["expense", "خرید"], ["expense", "سایر هزینه"]
];

async function seedFinanceCategories(env) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM finance_categories").first();
  if (row && Number(row.n) > 0) return;
  const ts = now();
  const stmts = FINANCE_DEFAULT_CATEGORIES.map(([kind, name]) =>
    env.DB.prepare("INSERT OR IGNORE INTO finance_categories(id,name,normalized_name,kind,is_default,created_at,updated_at,deleted_at) VALUES(?,?,?,?,1,?,?,NULL)")
      .bind(uid(), name, plNormalizeName(name), kind, ts, ts)
  );
  await env.DB.batch(stmts);
}
__name(seedFinanceCategories, "seedFinanceCategories");

function finLine(ledger, debit, credit, refs = {}) {
  return {
    ledger,
    debit: Number(debit) || 0,
    credit: Number(credit) || 0,
    account_id: refs.account_id || null,
    person_id: refs.person_id || null,
    category_id: refs.category_id || null
  };
}
__name(finLine, "finLine");

function finAssertBalanced(lines) {
  let d = 0n, c = 0n;
  if (!Array.isArray(lines) || lines.length < 2) throw httpError("سند حسابداری باید حداقل دو سطر داشته باشد", 500);
  for (const l of lines) {
    const dl = Number(l.debit) || 0, cl = Number(l.credit) || 0;
    if (!Number.isSafeInteger(dl) || !Number.isSafeInteger(cl) || dl < 0 || cl < 0) throw httpError("سطر سند حسابداری نامعتبر است", 500);
    if (dl > 0 && cl > 0) throw httpError("سطر سند نمی‌تواند هم‌زمان بدهکار و بستانکار باشد", 500);
    d += BigInt(dl);
    c += BigInt(cl);
  }
  if (d !== c) throw httpError("سند حسابداری متوازن نیست (جمع بدهکار با جمع بستانکار برابر نیست)", 500, "JOURNAL_UNBALANCED");
  return true;
}
__name(finAssertBalanced, "finAssertBalanced");

function finSignedLines(debitRef, creditRef, amount) {
  const amt = Math.abs(Number(amount) || 0);
  if (Number(amount) >= 0) return [finLine(debitRef.ledger, amt, 0, debitRef), finLine(creditRef.ledger, 0, amt, creditRef)];
  return [finLine(creditRef.ledger, amt, 0, creditRef), finLine(debitRef.ledger, 0, amt, debitRef)];
}
__name(finSignedLines, "finSignedLines");

function finBuildLines(tx) {
  const amt = Number(tx.amount) || 0;
  const acct = tx.account_id ? { ledger: "account", account_id: tx.account_id } : { ledger: "clearing" };
  const person = { ledger: "person", person_id: tx.person_id };
  switch (tx.kind) {
    case "opening":
      return finSignedLines({ ledger: "account", account_id: tx.account_id }, { ledger: "equity" }, amt);
    case "income":
      return [finLine("account", amt, 0, { account_id: tx.account_id }), finLine("income", 0, amt, { category_id: tx.category_id })];
    case "expense":
      return [finLine("expense", amt, 0, { category_id: tx.category_id }), finLine("account", 0, amt, { account_id: tx.account_id })];
    case "transfer":
      return [finLine("account", amt, 0, { account_id: tx.to_account_id }), finLine("account", 0, amt, { account_id: tx.account_id })];
    case "receivable":
    case "paid":
      return [finLine("person", amt, 0, person), finLine(acct.ledger, 0, amt, acct)];
    case "debt":
    case "received":
      return [finLine(acct.ledger, amt, 0, acct), finLine("person", 0, amt, person)];
    default:
      throw httpError("نوع تراکنش مالی معتبر نیست", 400);
  }
}
__name(finBuildLines, "finBuildLines");

function finPostStatements(env, tx, ts) {
  const lines = finBuildLines(tx);
  if (tx.kind === "opening" && Number(tx.amount) === 0) return [];
  finAssertBalanced(lines);
  const jeId = uid();
  const stmts = [
    env.DB.prepare("INSERT INTO finance_journal_entries(id,transaction_id,entry_date,memo,status,reverses_id,created_at) VALUES(?,?,?,?,'posted',NULL,?)")
      .bind(jeId, tx.id, tx.tx_date, tx.note || "", ts)
  ];
  for (const l of lines) {
    stmts.push(env.DB.prepare("INSERT INTO finance_journal_lines(id,journal_entry_id,ledger,account_id,person_id,category_id,debit,credit,created_at) VALUES(?,?,?,?,?,?,?,?,?)")
      .bind(uid(), jeId, l.ledger, l.account_id, l.person_id, l.category_id, l.debit, l.credit, ts));
  }
  return stmts;
}
__name(finPostStatements, "finPostStatements");

async function finActivePostings(env, txId) {
  const jes = await all(env, "SELECT * FROM finance_journal_entries WHERE transaction_id=? ORDER BY created_at ASC", txId);
  const reversed = new Set(jes.filter((j) => j.status === "reversal" && j.reverses_id).map((j) => j.reverses_id));
  return jes.filter((j) => j.status === "posted" && !reversed.has(j.id));
}
__name(finActivePostings, "finActivePostings");

async function finReverseStatements(env, txId, ts) {
  const active = await finActivePostings(env, txId);
  const stmts = [];
  for (const je of active) {
    const lines = await all(env, "SELECT * FROM finance_journal_lines WHERE journal_entry_id=?", je.id);
    const revId = uid();
    stmts.push(env.DB.prepare("INSERT INTO finance_journal_entries(id,transaction_id,entry_date,memo,status,reverses_id,created_at) VALUES(?,?,?,?,'reversal',?,?)")
      .bind(revId, txId, je.entry_date, "برگشت سند", je.id, ts));
    for (const l of lines) {
      stmts.push(env.DB.prepare("INSERT INTO finance_journal_lines(id,journal_entry_id,ledger,account_id,person_id,category_id,debit,credit,created_at) VALUES(?,?,?,?,?,?,?,?,?)")
        .bind(uid(), revId, l.ledger, l.account_id ?? null, l.person_id ?? null, l.category_id ?? null, Number(l.credit) || 0, Number(l.debit) || 0, ts));
    }
  }
  return stmts;
}
__name(finReverseStatements, "finReverseStatements");

async function backfillPersonalEntryJournals(env) {
  const missing = await all(env, "SELECT e.* FROM personal_entries e WHERE NOT EXISTS (SELECT 1 FROM finance_transactions t WHERE t.personal_entry_id = e.id)");
  if (!missing.length) return;
  for (const e of missing) {
    const ts = Number(e.created_at) || now();
    const tx = {
      id: uid(), kind: e.kind, amount: Number(e.amount), tx_date: e.entry_date,
      account_id: e.account_id || null, person_id: e.person_id, personal_entry_id: e.id, note: e.note || ""
    };
    const stmts = [
      env.DB.prepare("INSERT INTO finance_transactions(id,kind,amount,tx_date,account_id,to_account_id,category_id,person_id,personal_entry_id,note,idempotency_key,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,NULL,NULL,?,?,?,NULL,?,?,?)")
        .bind(tx.id, tx.kind, tx.amount, tx.tx_date, tx.account_id, tx.person_id, tx.personal_entry_id, tx.note, ts, Number(e.updated_at) || ts, e.deleted_at ?? null)
    ];
    if (!e.deleted_at) stmts.push(...finPostStatements(env, tx, ts));
    await env.DB.batch(stmts);
  }
}
__name(backfillPersonalEntryJournals, "backfillPersonalEntryJournals");

async function finRequireAccount(env, id, label = "حساب") {
  if (!id) throw httpError(label + " انتخاب نشده است", 400);
  const a = await env.DB.prepare("SELECT * FROM finance_accounts WHERE id=? AND deleted_at IS NULL").bind(String(id)).first();
  if (!a) throw httpError(label + " پیدا نشد", 404);
  return a;
}
__name(finRequireAccount, "finRequireAccount");

async function finOptionalAccountId(env, id) {
  if (id === undefined || id === null || id === "") return null;
  const a = await finRequireAccount(env, id);
  return a.id;
}
__name(finOptionalAccountId, "finOptionalAccountId");

async function finRequireCategory(env, id, kind) {
  if (!id) throw httpError("دسته‌بندی انتخاب نشده است", 400);
  const c = await env.DB.prepare("SELECT * FROM finance_categories WHERE id=? AND deleted_at IS NULL").bind(String(id)).first();
  if (!c) throw httpError("دسته‌بندی پیدا نشد", 404);
  if (c.kind !== kind) throw httpError("دسته‌بندی با نوع تراکنش هم‌خوان نیست", 400);
  return c;
}
__name(finRequireCategory, "finRequireCategory");

function finSignedOpening(v) {
  if (v === undefined || v === null || v === "") return 0;
  let raw = typeof v === "string" ? invNormalizeDigits(v).trim() : v;
  let neg = false;
  if (typeof raw === "string" && /^[-\u2212]/.test(raw)) { neg = true; raw = raw.slice(1); }
  if (typeof raw === "number" && raw < 0) { neg = true; raw = -raw; }
  const n = invIntAmount(raw, "مانده اولیه", { allowZero: true });
  return neg ? -n : n;
}
__name(finSignedOpening, "finSignedOpening");

async function finPersonBalanceBefore(env, personId, excludeEntryId) {
  if (!personId) return 0;
  const rows = await all(env, "SELECT id, kind, amount FROM personal_entries WHERE person_id=? AND deleted_at IS NULL", personId);
  let bal = 0n;
  for (const r of rows) {
    if (excludeEntryId && r.id === excludeEntryId) continue;
    bal += plEntryDelta(r.kind, BigInt(Number(r.amount) || 0));
  }
  return Number(bal);
}
__name(finPersonBalanceBefore, "finPersonBalanceBefore");

async function finLoadAll(env) {
  const [accounts, categories, txs, lines] = await Promise.all([
    all(env, "SELECT * FROM finance_accounts ORDER BY created_at ASC"),
    all(env, "SELECT * FROM finance_categories ORDER BY kind ASC, created_at ASC"),
    all(env, "SELECT * FROM finance_transactions ORDER BY tx_date DESC, created_at DESC"),
    all(env, "SELECT l.*, j.transaction_id, j.status AS je_status FROM finance_journal_lines l JOIN finance_journal_entries j ON j.id = l.journal_entry_id")
  ]);
  return { accounts, categories, txs, lines };
}
__name(finLoadAll, "finLoadAll");

function finAccountBalances(accounts, lines) {
  const map = new Map();
  for (const a of accounts) map.set(a.id, 0n);
  for (const l of lines) {
    if (l.ledger !== "account" || !l.account_id || !map.has(l.account_id)) continue;
    map.set(l.account_id, map.get(l.account_id) + BigInt(Number(l.debit) || 0) - BigInt(Number(l.credit) || 0));
  }
  return map;
}
__name(finAccountBalances, "finAccountBalances");

function finPersonJournalBalances(lines) {
  const map = new Map();
  for (const l of lines) {
    if (l.ledger !== "person" || !l.person_id) continue;
    map.set(l.person_id, (map.get(l.person_id) || 0n) + BigInt(Number(l.debit) || 0) - BigInt(Number(l.credit) || 0));
  }
  return map;
}
__name(finPersonJournalBalances, "finPersonJournalBalances");

function finJournalBalanced(lines) {
  const byJe = new Map();
  for (const l of lines) {
    const cur = byJe.get(l.journal_entry_id) || [0n, 0n];
    cur[0] += BigInt(Number(l.debit) || 0);
    cur[1] += BigInt(Number(l.credit) || 0);
    byJe.set(l.journal_entry_id, cur);
  }
  for (const [d, c] of byJe.values()) if (d !== c) return false;
  return true;
}
__name(finJournalBalanced, "finJournalBalanced");

function finMonthShift(ym, delta) {
  let y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) + delta;
  while (m <= 0) { m += 12; y -= 1; }
  while (m > 12) { m -= 12; y += 1; }
  return String(y).padStart(4, "0") + "-" + String(m).padStart(2, "0");
}
__name(finMonthShift, "finMonthShift");

function finBuildDashboard({ accounts, categories, txs, lines, people, entries, today, months }) {
  const n = Math.max(1, Math.min(12, Number(months) || 6));
  const curYm = String(today).slice(0, 7);
  const acctBal = finAccountBalances(accounts, lines);
  const activeAccounts = accounts.filter((a) => !a.deleted_at).map((a) => ({
    id: a.id, name: a.name, kind: a.kind, opening_balance: Number(a.opening_balance) || 0,
    balance: Number(acctBal.get(a.id) || 0n), note: a.note || ""
  }));
  const accountsTotal = activeAccounts.reduce((s, a) => s + BigInt(a.balance), 0n);
  const summary = plComputeSummary(people, entries, today);
  const receivables = BigInt(summary.totals.total_receivables);
  const debts = BigInt(summary.totals.total_debts);
  const netWorth = accountsTotal + receivables - debts;

  const catById = new Map(categories.map((c) => [c.id, c]));
  const activeTx = txs.filter((t) => !t.deleted_at);
  const trend = [];
  for (let i = n - 1; i >= 0; i--) {
    const ym = finMonthShift(curYm, -i);
    let inc = 0n, exp = 0n;
    for (const t of activeTx) {
      if (String(t.tx_date || "").slice(0, 7) !== ym) continue;
      if (t.kind === "income") inc += BigInt(Number(t.amount) || 0);
      else if (t.kind === "expense") exp += BigInt(Number(t.amount) || 0);
    }
    trend.push({ month: ym, income: Number(inc), expense: Number(exp) });
  }
  const cur = trend[trend.length - 1] || { income: 0, expense: 0 };
  const prev = trend.length > 1 ? trend[trend.length - 2] : { income: 0, expense: 0 };
  const savings = cur.income - cur.expense;
  const savingsRate = cur.income > 0 ? Math.round((savings / cur.income) * 1000) / 10 : null;

  const byCat = new Map();
  let expTotal = 0n;
  for (const t of activeTx) {
    if (t.kind !== "expense" || String(t.tx_date || "").slice(0, 7) !== curYm) continue;
    const key = t.category_id || "";
    byCat.set(key, (byCat.get(key) || 0n) + BigInt(Number(t.amount) || 0));
    expTotal += BigInt(Number(t.amount) || 0);
  }
  const expenseByCategory = [...byCat.entries()].map(([id, amt]) => ({
    category_id: id || null,
    name: catById.get(id)?.name || "بدون دسته",
    amount: Number(amt),
    pct: expTotal > 0n ? Math.round(Number(amt * 1000n / expTotal)) / 10 : 0
  })).sort((a, b) => b.amount - a.amount);

  const positiveTotal = activeAccounts.reduce((s, a) => s + (a.balance > 0 ? BigInt(a.balance) : 0n), 0n);
  const distribution = activeAccounts.map((a) => ({
    id: a.id, name: a.name, kind: a.kind, balance: a.balance,
    pct: positiveTotal > 0n && a.balance > 0 ? Math.round(Number(BigInt(a.balance) * 1000n / positiveTotal)) / 10 : 0
  })).sort((a, b) => b.balance - a.balance);

  // Repayment progress per open person: settled portion of the current cycle's gross.
  const peopleProgress = summary.people.filter((p) => p.balance !== 0).map((p) => {
    const gross = p.balance > 0 ? p.total_receivable + p.total_paid : p.total_debt + p.total_received;
    const settled = p.balance > 0 ? p.total_received : p.total_paid;
    const pct = gross > 0 ? Math.max(0, Math.min(100, Math.round((settled / gross) * 100))) : 0;
    return { id: p.id, name: p.name, balance: p.balance, status_text: p.status_text, is_overdue: p.is_overdue, next_due_date: p.next_due_date, progress_pct: pct };
  });

  const personName = new Map(people.map((p) => [p.id, p.name]));
  const acctName = new Map(accounts.map((a) => [a.id, a.name]));
  const recent = activeTx.filter((t) => t.kind !== "opening").slice(0, 12).map((t) => ({
    id: t.id, kind: t.kind, amount: Number(t.amount), tx_date: t.tx_date,
    account_id: t.account_id, account_name: acctName.get(t.account_id) || null,
    to_account_id: t.to_account_id, to_account_name: acctName.get(t.to_account_id) || null,
    category_id: t.category_id, category_name: catById.get(t.category_id)?.name || null,
    person_id: t.person_id, person_name: personName.get(t.person_id) || null,
    personal_entry_id: t.personal_entry_id || null, note: t.note || ""
  }));

  const personJournal = finPersonJournalBalances(lines);
  let reconciled = finJournalBalanced(lines);
  for (const p of summary.people) {
    if (Number(personJournal.get(p.id) || 0n) !== Number(p.balance)) reconciled = false;
  }

  return {
    today,
    months: n,
    kpi: {
      net_worth: Number(netWorth),
      accounts_total: Number(accountsTotal),
      receivables: Number(receivables),
      debts: Number(debts),
      month_income: cur.income,
      month_expense: cur.expense,
      prev_month_income: prev.income,
      prev_month_expense: prev.expense,
      savings,
      savings_rate: savingsRate,
      overdue_count: summary.totals.overdue_count
    },
    trend,
    expense_by_category: expenseByCategory,
    expense_total: Number(expTotal),
    account_distribution: distribution,
    accounts: activeAccounts,
    categories: categories.filter((c) => !c.deleted_at).map((c) => ({ id: c.id, name: c.name, kind: c.kind, is_default: Number(c.is_default) || 0 })),
    people_progress: peopleProgress,
    recent,
    reconciled
  };
}
__name(finBuildDashboard, "finBuildDashboard");

async function handlePersonalApi(request, env, url, user) {
  requirePrimaryOwnerAdmin(user, env);
  if (request.method !== "GET" && request.method !== "HEAD") {
    requireSameOrigin(request, url, env);
  }
  await ensurePersonalLedgerTables(env);
  const todayJalali = plTodayJalali();

  // GET /api/personal/summary
  if (url.pathname === "/api/personal/summary" && request.method === "GET") {
    const [people, entries, backups] = await Promise.all([
      all(env, "SELECT * FROM personal_people WHERE deleted_at IS NULL ORDER BY name ASC"),
      all(env, "SELECT * FROM personal_entries WHERE deleted_at IS NULL ORDER BY entry_date DESC, created_at DESC"),
      all(env, "SELECT id, reason, people_count, entries_count, created_at FROM personal_backups ORDER BY created_at DESC")
    ]);
    const peopleMap = new Map(people.map((p) => [p.id, p]));
    const summary = plComputeSummary(people, entries, todayJalali);
    const recentEntries = entries.slice(0, 100).map((e) => ({
      ...e,
      person_name: peopleMap.get(e.person_id)?.name || ""
    }));
    return personalJson({
      ok: true,
      ...summary,
      recent_entries: recentEntries,
      latest_backup: backups[0] || null
    });
  }

  // POST /api/personal/people
  if (url.pathname === "/api/personal/people" && request.method === "POST") {
    const body = await readJson(request);
    const clean = plCleanName(body.name);
    if (!clean || clean.length > 80) throw httpError("نام شخص معتبر نیست (۱ تا ۸۰ کاراکتر)", 400);
    const norm = plNormalizeName(clean);
    const clash = await env.DB.prepare("SELECT id FROM personal_people WHERE normalized_name=? AND deleted_at IS NULL").bind(norm).first();
    if (clash) throw httpError("شخصی با این نام قبلاً ثبت شده است", 409, "DUPLICATE_PERSON");
    const note = invText(body.note, 500, "یادداشت");
    const ts = now();
    const gone = await env.DB.prepare("SELECT * FROM personal_people WHERE normalized_name=? AND deleted_at IS NOT NULL").bind(norm).first();
    if (gone) {
      await env.DB.prepare("UPDATE personal_people SET deleted_at=NULL, name=?, note=?, updated_at=? WHERE id=?").bind(clean, note, ts, gone.id).run();
      const restored = await env.DB.prepare("SELECT * FROM personal_people WHERE id=?").bind(gone.id).first();
      return personalJson({ ok: true, person: restored, restored: true }, 201);
    }
    const id = uid();
    await env.DB.prepare(
      "INSERT INTO personal_people(id,name,normalized_name,note,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,NULL)"
    ).bind(id, clean, norm, note, ts, ts).run();
    const created = await env.DB.prepare("SELECT * FROM personal_people WHERE id=?").bind(id).first();
    return personalJson({ ok: true, person: created }, 201);
  }

  // GET / PUT / DELETE /api/personal/people/:id
  const mPerson = /^\/api\/personal\/people\/([^/]+)$/.exec(url.pathname);
  if (mPerson) {
    const pid = decodeURIComponent(mPerson[1]);
    if (request.method === "GET") {
      const person = await env.DB.prepare("SELECT * FROM personal_people WHERE id=? AND deleted_at IS NULL").bind(pid).first();
      if (!person) throw httpError("شخص پیدا نشد", 404);
      const [entries, history] = await Promise.all([
        all(env, "SELECT * FROM personal_entries WHERE person_id=? AND deleted_at IS NULL ORDER BY entry_date ASC, created_at ASC", pid),
        all(env, "SELECT * FROM personal_entry_history WHERE person_id=? ORDER BY created_at DESC", pid)
      ]);
      const sum = plComputeSummary([person], entries, todayJalali);
      return personalJson({ ok: true, person: sum.people[0], history: history.slice(0, 50) });
    }
    if (request.method === "PUT") {
      const person = await env.DB.prepare("SELECT * FROM personal_people WHERE id=? AND deleted_at IS NULL").bind(pid).first();
      if (!person) throw httpError("شخص پیدا نشد", 404);
      const body = await readJson(request);
      const clean = plCleanName(body.name);
      if (!clean || clean.length > 80) throw httpError("نام شخص معتبر نیست", 400);
      const norm = plNormalizeName(clean);
      const clash = await env.DB.prepare("SELECT id FROM personal_people WHERE normalized_name=? AND id<>? AND deleted_at IS NULL").bind(norm, pid).first();
      if (clash) throw httpError("شخص دیگری با این نام ثبت شده است", 409, "DUPLICATE_PERSON");
      const note = body.note !== undefined ? invText(body.note, 500, "یادداشت") : (person.note || "");
      const ts = now();
      await env.DB.prepare("UPDATE personal_people SET name=?, normalized_name=?, note=?, updated_at=? WHERE id=?").bind(clean, norm, note, ts, pid).run();
      const updated = await env.DB.prepare("SELECT * FROM personal_people WHERE id=?").bind(pid).first();
      return personalJson({ ok: true, person: updated });
    }
    if (request.method === "DELETE") {
      const person = await env.DB.prepare("SELECT * FROM personal_people WHERE id=? AND deleted_at IS NULL").bind(pid).first();
      if (!person) throw httpError("شخص پیدا نشد", 404);
      const used = await env.DB.prepare("SELECT id FROM personal_entries WHERE person_id=? AND deleted_at IS NULL LIMIT 1").bind(pid).first();
      if (used) throw httpError("این شخص ثبت دارد و حذف نمی‌شود؛ ابتدا ثبت‌های آن را حذف کنید", 409, "PERSON_IN_USE");
      const ts = now();
      await env.DB.prepare("UPDATE personal_people SET deleted_at=?, updated_at=? WHERE id=?").bind(ts, ts, pid).run();
      await createPersonalPrivateSnapshot(env, "auto").catch(() => {});
      return personalJson({ ok: true, id: pid });
    }
    return personalJson({ error: "روش مجاز نیست" }, 405);
  }

  // POST /api/personal/entries
  if (url.pathname === "/api/personal/entries" && request.method === "POST") {
    const body = await readJson(request);
    const idemKey = body.idempotency_key ? String(body.idempotency_key).trim().slice(0, 120) : null;
    if (idemKey) {
      const dup = await env.DB.prepare("SELECT * FROM personal_entries WHERE idempotency_key=?").bind(idemKey).first();
      if (dup) {
        const personDup = await env.DB.prepare("SELECT * FROM personal_people WHERE id=?").bind(dup.person_id).first();
        return personalJson({ ok: true, idempotent: true, entry: dup, person: personDup });
      }
    }
    const kind = String(body.kind || "").trim();
    if (!PERSONAL_ENTRY_KINDS.has(kind)) throw httpError("نوع ثبت باید طلبکار شدم، بدهکار شدم، پول گرفتم یا پول دادم باشد", 400);
    const amount = invIntAmount(body.amount, "مبلغ", { allowZero: false });
    const entryDate = invDate(body.entry_date || todayJalali, "تاریخ", { required: true });
    const dueDate = body.due_date ? invDate(body.due_date, "تاریخ سررسید", { required: false }) : null;
    const note = invText(body.note, 600, "توضیحات");
    const accountId = await finOptionalAccountId(env, body.account_id);
    // Resolve the person WITHOUT creating it yet when a confirmation is required.
    let person = null;
    if (body.person_id) {
      person = await resolveOrCreatePersonalPerson(env, { personId: body.person_id });
    } else {
      const cleanNm = plCleanName(body.person_name);
      if (!cleanNm || cleanNm.length > 80) throw httpError("نام طرف حساب الزامی است (حداکثر ۸۰ کاراکتر)", 400);
      person = await env.DB.prepare("SELECT * FROM personal_people WHERE normalized_name=? AND deleted_at IS NULL").bind(plNormalizeName(cleanNm)).first();
    }
    const before = person ? await finPersonBalanceBefore(env, person.id, null) : 0;
    const warning = plSettlementWarning(kind, amount, before, person ? person.name : body.person_name);
    if (warning && body.confirm_unusual !== true) {
      return personalJson({ error: warning, code: "CONFIRM_REQUIRED", warning, balance_before: before }, 409);
    }
    if (!person) person = await resolveOrCreatePersonalPerson(env, { personName: body.person_name });
    const id = uid();
    const ts = now();
    const tx = { id: uid(), kind, amount, tx_date: entryDate, account_id: accountId, person_id: person.id, personal_entry_id: id, note };
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO personal_entries(id,person_id,kind,amount,entry_date,due_date,note,idempotency_key,created_at,updated_at,deleted_at,account_id) VALUES(?,?,?,?,?,?,?,?,?,?,NULL,?)"
      ).bind(id, person.id, kind, amount, entryDate, dueDate, note, idemKey, ts, ts, accountId),
      env.DB.prepare(
        "INSERT INTO finance_transactions(id,kind,amount,tx_date,account_id,to_account_id,category_id,person_id,personal_entry_id,note,idempotency_key,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,NULL,NULL,?,?,?,NULL,?,?,NULL)"
      ).bind(tx.id, kind, amount, entryDate, accountId, person.id, id, note, ts, ts),
      ...finPostStatements(env, tx, ts)
    ]);
    const created = await env.DB.prepare("SELECT * FROM personal_entries WHERE id=?").bind(id).first();
    await env.DB.prepare(
      "INSERT INTO personal_entry_history(id,entry_id,person_id,action,before_json,after_json,created_at) VALUES(?,?,?,'create',NULL,?,?)"
    ).bind(uid(), id, person.id, JSON.stringify(created), ts).run();
    await createPersonalPrivateSnapshot(env, "auto").catch(() => {});
    return personalJson({ ok: true, entry: created, person }, 201);
  }

  // PUT / DELETE /api/personal/entries/:id
  const mEntry = /^\/api\/personal\/entries\/([^/]+)$/.exec(url.pathname);
  if (mEntry) {
    const eid = decodeURIComponent(mEntry[1]);
    const current = await env.DB.prepare("SELECT * FROM personal_entries WHERE id=? AND deleted_at IS NULL").bind(eid).first();
    if (!current) throw httpError("ردیف پیدا نشد", 404);
    const ts = now();
    if (request.method === "PUT") {
      const body = await readJson(request);
      const kind = body.kind !== undefined ? String(body.kind).trim() : current.kind;
      if (!PERSONAL_ENTRY_KINDS.has(kind)) throw httpError("نوع ثبت معتبر نیست", 400);
      const amount = body.amount !== undefined ? invIntAmount(body.amount, "مبلغ", { allowZero: false }) : Number(current.amount);
      const entryDate = body.entry_date !== undefined ? invDate(body.entry_date, "تاریخ", { required: true }) : current.entry_date;
      const dueDate = body.due_date !== undefined ? (body.due_date ? invDate(body.due_date, "تاریخ سررسید", { required: false }) : null) : current.due_date;
      const note = body.note !== undefined ? invText(body.note, 600, "توضیحات") : current.note;
      let personId = current.person_id;
      if (body.person_id || body.person_name) {
        const resolved = await resolveOrCreatePersonalPerson(env, { personId: body.person_id, personName: body.person_name });
        personId = resolved.id;
      }
      const accountId = body.account_id !== undefined ? await finOptionalAccountId(env, body.account_id) : (current.account_id || null);
      const beforeEdit = await finPersonBalanceBefore(env, personId, eid);
      const editPerson = await env.DB.prepare("SELECT name FROM personal_people WHERE id=?").bind(personId).first();
      const editWarn = plSettlementWarning(kind, amount, beforeEdit, editPerson ? editPerson.name : "");
      if (editWarn && body.confirm_unusual !== true) {
        return personalJson({ error: editWarn, code: "CONFIRM_REQUIRED", warning: editWarn, balance_before: beforeEdit }, 409);
      }
      const linked = await env.DB.prepare("SELECT * FROM finance_transactions WHERE personal_entry_id=?").bind(eid).first();
      const editStmts = [
        env.DB.prepare(
          "UPDATE personal_entries SET person_id=?, kind=?, amount=?, entry_date=?, due_date=?, note=?, updated_at=?, account_id=? WHERE id=?"
        ).bind(personId, kind, amount, entryDate, dueDate, note, ts, accountId, eid)
      ];
      const txId = linked ? linked.id : uid();
      if (linked) {
        editStmts.push(...await finReverseStatements(env, txId, ts));
        editStmts.push(env.DB.prepare("UPDATE finance_transactions SET kind=?, amount=?, tx_date=?, account_id=?, person_id=?, note=?, updated_at=?, deleted_at=NULL WHERE id=?")
          .bind(kind, amount, entryDate, accountId, personId, note, ts, txId));
      } else {
        editStmts.push(env.DB.prepare("INSERT INTO finance_transactions(id,kind,amount,tx_date,account_id,to_account_id,category_id,person_id,personal_entry_id,note,idempotency_key,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,NULL,NULL,?,?,?,NULL,?,?,NULL)")
          .bind(txId, kind, amount, entryDate, accountId, personId, eid, note, ts, ts));
      }
      editStmts.push(...finPostStatements(env, { id: txId, kind, amount, tx_date: entryDate, account_id: accountId, person_id: personId, note }, ts));
      await env.DB.batch(editStmts);
      const updated = await env.DB.prepare("SELECT * FROM personal_entries WHERE id=?").bind(eid).first();
      await env.DB.prepare(
        "INSERT INTO personal_entry_history(id,entry_id,person_id,action,before_json,after_json,created_at) VALUES(?,?,?,'update',?,?,?)"
      ).bind(uid(), eid, personId, JSON.stringify(current), JSON.stringify(updated), ts).run();
      await createPersonalPrivateSnapshot(env, "auto").catch(() => {});
      return personalJson({ ok: true, entry: updated });
    }
    if (request.method === "DELETE") {
      const linkedDel = await env.DB.prepare("SELECT * FROM finance_transactions WHERE personal_entry_id=?").bind(eid).first();
      const delStmts = [env.DB.prepare("UPDATE personal_entries SET deleted_at=?, updated_at=? WHERE id=?").bind(ts, ts, eid)];
      if (linkedDel) {
        delStmts.push(...await finReverseStatements(env, linkedDel.id, ts));
        delStmts.push(env.DB.prepare("UPDATE finance_transactions SET deleted_at=?, updated_at=? WHERE id=?").bind(ts, ts, linkedDel.id));
      }
      delStmts.push(env.DB.prepare(
        "INSERT INTO personal_entry_history(id,entry_id,person_id,action,before_json,after_json,created_at) VALUES(?,?,?,'delete',?,NULL,?)"
      ).bind(uid(), eid, current.person_id, JSON.stringify(current), ts));
      await env.DB.batch(delStmts);
      await createPersonalPrivateSnapshot(env, "auto").catch(() => {});
      return personalJson({ ok: true, id: eid });
    }
    return personalJson({ error: "روش مجاز نیست" }, 405);
  }

  // GET /api/personal/report & /api/personal/report.csv
  if ((url.pathname === "/api/personal/report" || url.pathname === "/api/personal/report.csv") && request.method === "GET") {
    const fromDate = url.searchParams.get("from") ? invDate(url.searchParams.get("from"), "از تاریخ", { required: false }) : "";
    const toDate = url.searchParams.get("to") ? invDate(url.searchParams.get("to"), "تا تاریخ", { required: false }) : "";
    const personId = String(url.searchParams.get("person_id") || "").trim();
    const [people, entries] = await Promise.all([
      all(env, "SELECT * FROM personal_people WHERE deleted_at IS NULL"),
      all(env, "SELECT * FROM personal_entries WHERE deleted_at IS NULL ORDER BY entry_date DESC, created_at DESC")
    ]);
    const peopleById = new Map(people.map((p) => [p.id, p]));
    const filtered = entries.filter((e) => {
      if (!peopleById.has(e.person_id)) return false;
      if (personId && e.person_id !== personId) return false;
      if (fromDate && String(e.entry_date || "") < fromDate) return false;
      if (toDate && String(e.entry_date || "") > toDate) return false;
      return true;
    });
    let received = 0n, paid = 0n, newRec = 0n, newDebt = 0n;
    for (const e of filtered) {
      const a = BigInt(Number(e.amount) || 0);
      if (e.kind === "received") received += a;
      else if (e.kind === "paid") paid += a;
      else if (e.kind === "receivable") newRec += a;
      else if (e.kind === "debt") newDebt += a;
    }
    const full = plComputeSummary(people, entries, todayJalali);
    const enriched = filtered.map((e) => ({ ...e, person_name: peopleById.get(e.person_id)?.name || "" }));

    if (url.pathname === "/api/personal/report.csv") {
      const kindLabels = { receivable: "طلبکار شدم", debt: "بدهکار شدم", received: "پول گرفتم", paid: "پول دادم" };
      const lines = [
        ["تاریخ", "طرف حساب", "نوع", "مبلغ (تومان)", "سررسید", "توضیحات"].map(plEscapeCsv).join(",")
      ];
      for (const e of enriched) {
        lines.push([
          e.entry_date || "",
          e.person_name || "",
          kindLabels[e.kind] || e.kind,
          String(e.amount || 0),
          e.due_date || "",
          e.note || ""
        ].map(plEscapeCsv).join(","));
      }
      return new Response("\uFEFF" + lines.join("\r\n"), {
        status: 200,
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="personal-ledger-report.csv"',
          ...PERSONAL_HEADERS
        }
      });
    }

    return personalJson({
      ok: true,
      filters: { from: fromDate || null, to: toDate || null, person_id: personId || null },
      period: {
        received: Number(received),
        paid: Number(paid),
        net_cashflow: Number(received - paid),
        new_receivables: Number(newRec),
        new_debts: Number(newDebt),
        entry_count: enriched.length
      },
      totals: full.totals,
      overdue: full.overdue,
      people: personId ? full.people.filter((p) => p.id === personId) : full.people,
      entries: enriched
    });
  }

  // GET /api/personal/backups (list private snapshots)
  if (url.pathname === "/api/personal/backups" && request.method === "GET") {
    const rows = await all(env, "SELECT id, reason, people_count, entries_count, created_at FROM personal_backups ORDER BY created_at DESC");
    return personalJson({ ok: true, backups: rows });
  }

  // GET /api/personal/backup (download manual JSON backup + store manual snapshot)
  if (url.pathname === "/api/personal/backup" && request.method === "GET") {
    const snap = await createPersonalPrivateSnapshot(env, "manual");
    const row = await env.DB.prepare("SELECT payload FROM personal_backups WHERE id=?").bind(snap.id).first();
    return new Response(row.payload, {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": 'attachment; filename="personal-ledger-backup-' + snap.created_at + '.json"',
        ...PERSONAL_HEADERS
      }
    });
  }

  // POST /api/personal/restore (owner-only isolated restore; NEVER touches shared tables)
  if (url.pathname === "/api/personal/restore" && request.method === "POST") {
    const body = await readJson(request, JSON_BODY_LARGE_LIMIT);
    let parsed = null;
    if (body && body.backup_id) {
      const b = await env.DB.prepare("SELECT payload FROM personal_backups WHERE id=?").bind(String(body.backup_id)).first();
      if (!b) throw httpError("نسخه پشتیبان خصوصی پیدا نشد", 404);
      parsed = JSON.parse(b.payload);
    } else if (body && typeof body.payload === "string") {
      try { parsed = JSON.parse(body.payload); } catch { throw httpError("فایل پشتیبان معتبر نیست", 400); }
    } else if (body && body.data) {
      parsed = body;
    }
    const d = parsed && parsed.data;
    if (!d || (parsed.schema !== "rasin-personal-ledger-v1" && parsed.schema !== "rasin-personal-ledger-v2" && parsed.schema !== "rasin-personal-ledger-v3") || !Array.isArray(d.personal_people) || !Array.isArray(d.personal_entries)) {
      throw httpError("ساختار فایل پشتیبان حساب شخصی معتبر نیست", 400);
    }
    await createPersonalPrivateSnapshot(env, "pre-restore").catch(() => {});
    const stmts = [
      env.DB.prepare("DELETE FROM personal_entry_history"),
      env.DB.prepare("DELETE FROM personal_entries"),
      env.DB.prepare("DELETE FROM personal_people"),
      env.DB.prepare("DELETE FROM finance_journal_lines"),
      env.DB.prepare("DELETE FROM finance_journal_entries"),
      env.DB.prepare("DELETE FROM finance_transactions"),
      env.DB.prepare("DELETE FROM finance_categories"),
      env.DB.prepare("DELETE FROM finance_accounts"),
      env.DB.prepare("DELETE FROM personal_portfolio_txns"),
      env.DB.prepare("DELETE FROM personal_portfolio_assets")
    ];
    for (const p of d.personal_people) {
      stmts.push(
        env.DB.prepare(
          "INSERT INTO personal_people(id,name,normalized_name,note,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?)"
        ).bind(String(p.id), String(p.name), String(p.normalized_name || plNormalizeName(p.name)), String(p.note || ""), Number(p.created_at) || now(), Number(p.updated_at) || now(), p.deleted_at ?? null)
      );
    }
    for (const e of d.personal_entries) {
      stmts.push(
        env.DB.prepare(
          "INSERT INTO personal_entries(id,person_id,kind,amount,entry_date,due_date,note,idempotency_key,created_at,updated_at,deleted_at,account_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)"
        ).bind(String(e.id), String(e.person_id), String(e.kind), Number(e.amount), String(e.entry_date), e.due_date ?? null, String(e.note || ""), e.idempotency_key ?? null, Number(e.created_at) || now(), Number(e.updated_at) || now(), e.deleted_at ?? null, e.account_id ?? null)
      );
    }
    for (const h of (Array.isArray(d.personal_entry_history) ? d.personal_entry_history : [])) {
      stmts.push(
        env.DB.prepare(
          "INSERT INTO personal_entry_history(id,entry_id,person_id,action,before_json,after_json,created_at) VALUES(?,?,?,?,?,?,?)"
        ).bind(String(h.id), String(h.entry_id), String(h.person_id), String(h.action), h.before_json ?? null, h.after_json ?? null, Number(h.created_at) || now())
      );
    }
    const arr = (v) => (Array.isArray(v) ? v : []);
    for (const a of arr(d.finance_accounts)) {
      stmts.push(env.DB.prepare("INSERT INTO finance_accounts(id,name,normalized_name,kind,opening_balance,note,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?,?,?)")
        .bind(String(a.id), String(a.name), String(a.normalized_name || plNormalizeName(a.name)), FINANCE_ACCOUNT_KINDS.has(a.kind) ? a.kind : "cash", Number(a.opening_balance) || 0, String(a.note || ""), Number(a.created_at) || now(), Number(a.updated_at) || now(), a.deleted_at ?? null));
    }
    for (const c of arr(d.finance_categories)) {
      stmts.push(env.DB.prepare("INSERT INTO finance_categories(id,name,normalized_name,kind,is_default,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?,?)")
        .bind(String(c.id), String(c.name), String(c.normalized_name || plNormalizeName(c.name)), c.kind === "income" ? "income" : "expense", Number(c.is_default) || 0, Number(c.created_at) || now(), Number(c.updated_at) || now(), c.deleted_at ?? null));
    }
    for (const t of arr(d.finance_transactions)) {
      stmts.push(env.DB.prepare("INSERT INTO finance_transactions(id,kind,amount,tx_date,account_id,to_account_id,category_id,person_id,personal_entry_id,note,idempotency_key,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(String(t.id), String(t.kind), Number(t.amount) || 0, String(t.tx_date), t.account_id ?? null, t.to_account_id ?? null, t.category_id ?? null, t.person_id ?? null, t.personal_entry_id ?? null, String(t.note || ""), t.idempotency_key ?? null, Number(t.created_at) || now(), Number(t.updated_at) || now(), t.deleted_at ?? null));
    }
    for (const j of arr(d.finance_journal_entries)) {
      stmts.push(env.DB.prepare("INSERT INTO finance_journal_entries(id,transaction_id,entry_date,memo,status,reverses_id,created_at) VALUES(?,?,?,?,?,?,?)")
        .bind(String(j.id), String(j.transaction_id), String(j.entry_date), String(j.memo || ""), j.status === "reversal" ? "reversal" : "posted", j.reverses_id ?? null, Number(j.created_at) || now()));
    }
    for (const l of arr(d.finance_journal_lines)) {
      stmts.push(env.DB.prepare("INSERT INTO finance_journal_lines(id,journal_entry_id,ledger,account_id,person_id,category_id,debit,credit,created_at) VALUES(?,?,?,?,?,?,?,?,?)")
        .bind(String(l.id), String(l.journal_entry_id), String(l.ledger), l.account_id ?? null, l.person_id ?? null, l.category_id ?? null, Number(l.debit) || 0, Number(l.credit) || 0, Number(l.created_at) || now()));
    }
    for (const pa of arr(d.personal_portfolio_assets)) {
      stmts.push(env.DB.prepare("INSERT INTO personal_portfolio_assets(id,name,normalized_name,asset_kind,unit_label,quantity,cost_basis,current_value,note,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(String(pa.id), String(pa.name), String(pa.normalized_name || plNormalizeName(pa.name)), ["gold","usd","fund","other"].includes(pa.asset_kind) ? pa.asset_kind : "other", String(pa.unit_label || "واحد"), Number(pa.quantity) || 0, Math.max(0, Math.round(Number(pa.cost_basis) || 0)), Math.max(0, Math.round(Number(pa.current_value) || 0)), String(pa.note || ""), Number(pa.created_at) || now(), Number(pa.updated_at) || now(), pa.deleted_at ?? null));
    }
    for (const pt of arr(d.personal_portfolio_txns)) {
      stmts.push(env.DB.prepare("INSERT INTO personal_portfolio_txns(id,asset_id,kind,amount,quantity,tx_date,note,idempotency_key,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
        .bind(String(pt.id), String(pt.asset_id), ["buy","sell","revalue"].includes(pt.kind) ? pt.kind : "buy", Math.max(0, Math.round(Number(pt.amount) || 0)), Number(pt.quantity) || 0, String(pt.tx_date), String(pt.note || ""), pt.idempotency_key ?? null, Number(pt.created_at) || now(), Number(pt.updated_at) || now(), pt.deleted_at ?? null));
    }
    await env.DB.batch(stmts);
    // v1 backups carry no journal: rebuild postings from the restored entries.
    personalTablesReady.delete(env.DB);
    await ensurePersonalLedgerTables(env);
    return personalJson({
      ok: true,
      restored_people: d.personal_people.length,
      restored_entries: d.personal_entries.length
    });
  }

  // ---- Personal finance (owner-only) ----
  const PORTFOLIO_KIND_LABELS = { gold: "طلا", usd: "دلار", fund: "صندوق", other: "سایر" };
  function buildPersonalPortfolioSummary(assets, txns) {
    const activeAssets = assets.filter((a) => !a.deleted_at);
    const activeTxns = txns.filter((t) => !t.deleted_at);
    const byAssetTx = new Map();
    for (const t of activeTxns) {
      if (!byAssetTx.has(t.asset_id)) byAssetTx.set(t.asset_id, []);
      byAssetTx.get(t.asset_id).push(t);
    }
    const assetNameMap = new Map(assets.map((a) => [a.id, a.name]));
    const assetKindMap = new Map(assets.map((a) => [a.id, a.asset_kind]));
    let totalValue = 0, totalCost = 0;
    const kindSums = new Map();
    const enrichedAssets = activeAssets.map((a) => {
      const val = Math.max(0, Math.round(Number(a.current_value) || 0));
      const cost = Math.max(0, Math.round(Number(a.cost_basis) || 0));
      const profit = val - cost;
      const changePct = cost > 0 ? Math.round((profit / cost) * 1000) / 10 : (val > 0 ? 100 : 0);
      totalValue += val;
      totalCost += cost;
      kindSums.set(a.asset_kind, (kindSums.get(a.asset_kind) || 0) + val);
      const tList = (byAssetTx.get(a.id) || []).slice().sort((x, y) => String(x.tx_date).localeCompare(String(y.tx_date)) || (x.created_at - y.created_at));
      let running = 0;
      const pts = [];
      for (const tx of tList) {
        if (tx.kind === "buy") running += Number(tx.amount) || 0;
        else if (tx.kind === "sell") running = Math.max(0, running - (Number(tx.amount) || 0));
        else if (tx.kind === "revalue") running = Number(tx.amount) || 0;
        pts.push(running);
      }
      if (!pts.length) pts.push(cost || val, val);
      else if (pts[pts.length - 1] !== val) pts.push(val);
      return {
        ...a,
        current_value: val,
        cost_basis: cost,
        profit,
        change_pct: changePct,
        kind_label: PORTFOLIO_KIND_LABELS[a.asset_kind] || a.asset_kind,
        sparkline: pts.slice(-8)
      };
    }).sort((a, b) => b.current_value - a.current_value);
    const totalProfit = totalValue - totalCost;
    const growthPct = totalCost > 0 ? Math.round((totalProfit / totalCost) * 1000) / 10 : 0;
    const mix = ["gold", "usd", "fund", "other"]
      .map((k) => {
        const value = kindSums.get(k) || 0;
        const pct = totalValue > 0 ? Math.round((value / totalValue) * 100) : 0;
        return { kind: k, label: PORTFOLIO_KIND_LABELS[k], value, pct };
      })
      .filter((m) => m.value > 0 || (m.kind !== "other" && enrichedAssets.length === 0));
    const sortedTxAsc = activeTxns.slice().sort((x, y) => String(x.tx_date).localeCompare(String(y.tx_date)) || (x.created_at - y.created_at));
    const assetState = new Map();
    const trend = [];
    for (const tx of sortedTxAsc) {
      let cur = assetState.get(tx.asset_id) || 0;
      if (tx.kind === "buy") cur += Number(tx.amount) || 0;
      else if (tx.kind === "sell") cur = Math.max(0, cur - (Number(tx.amount) || 0));
      else if (tx.kind === "revalue") cur = Number(tx.amount) || 0;
      assetState.set(tx.asset_id, cur);
      let snap = 0;
      for (const v of assetState.values()) snap += v;
      trend.push({ date: tx.tx_date, value: snap });
    }
    if (!trend.length && totalValue > 0) trend.push({ date: todayJalali, value: totalValue });
    else if (trend.length && trend[trend.length - 1].value !== totalValue) trend.push({ date: todayJalali, value: totalValue });
    const recentTxns = activeTxns
      .slice()
      .sort((x, y) => String(y.tx_date).localeCompare(String(x.tx_date)) || (y.created_at - x.created_at))
      .slice(0, 40)
      .map((t) => ({
        ...t,
        asset_name: assetNameMap.get(t.asset_id) || "دارایی",
        asset_kind: assetKindMap.get(t.asset_id) || "other"
      }));
    return {
      total_value: totalValue,
      total_cost: totalCost,
      total_profit: totalProfit,
      growth_pct: growthPct,
      mix,
      assets: enrichedAssets,
      transactions: recentTxns,
      trend: trend.slice(-16)
    };
  }
  async function loadPersonalPortfolio(env) {
    const [assets, txns] = await Promise.all([
      all(env, "SELECT * FROM personal_portfolio_assets ORDER BY created_at ASC"),
      all(env, "SELECT * FROM personal_portfolio_txns ORDER BY tx_date ASC, created_at ASC")
    ]);
    return buildPersonalPortfolioSummary(assets, txns);
  }
  async function recomputePortfolioAssetFromTxns(env, assetId) {
    const txns = await all(env, "SELECT * FROM personal_portfolio_txns WHERE asset_id=? AND deleted_at IS NULL ORDER BY tx_date ASC, created_at ASC", assetId);
    let cost = 0, val = 0, qty = 0;
    for (const tx of txns) {
      const amt = Math.max(0, Math.round(Number(tx.amount) || 0));
      const q = Number(tx.quantity) || 0;
      if (tx.kind === "buy") {
        cost += amt;
        val += amt;
        qty += q;
      } else if (tx.kind === "sell") {
        const ratio = val > 0 ? Math.max(0, (val - amt) / val) : 0;
        cost = val > 0 ? Math.round(cost * ratio) : Math.max(0, cost - amt);
        val = Math.max(0, val - amt);
        qty = Math.max(0, qty - q);
      } else if (tx.kind === "revalue") {
        val = amt;
      }
    }
    const ts = now();
    await env.DB.prepare("UPDATE personal_portfolio_assets SET cost_basis=?, current_value=?, quantity=?, updated_at=? WHERE id=?")
      .bind(cost, val, qty, ts, assetId).run();
  }

  if (url.pathname === "/api/personal/dashboard" && request.method === "GET") {
    const data = await finLoadAll(env);
    const [people, entries, portfolio] = await Promise.all([
      all(env, "SELECT * FROM personal_people WHERE deleted_at IS NULL"),
      all(env, "SELECT * FROM personal_entries WHERE deleted_at IS NULL"),
      loadPersonalPortfolio(env)
    ]);
    const months = Number(url.searchParams.get("months") || 6);
    const dash = finBuildDashboard({ ...data, people, entries, today: todayJalali, months });
    dash.portfolio = portfolio;
    if (dash.kpi && portfolio.total_value > 0) {
      dash.kpi.portfolio_value = portfolio.total_value;
      dash.kpi.portfolio_profit = portfolio.total_profit;
      dash.kpi.net_worth = (Number(dash.kpi.net_worth) || 0) + portfolio.total_value;
    } else if (dash.kpi) {
      dash.kpi.portfolio_value = 0;
      dash.kpi.portfolio_profit = 0;
    }
    return personalJson({ ok: true, ...dash });
  }

  // ---- Owner-only Personal Portfolio (سرمایه‌گذاری من — isolated from partner fund) ----
  if (url.pathname === "/api/personal/portfolio" && request.method === "GET") {
    const portfolio = await loadPersonalPortfolio(env);
    return personalJson({ ok: true, ...portfolio });
  }

  if (url.pathname === "/api/personal/portfolio/assets" && request.method === "POST") {
    const body = await readJson(request);
    const name = plCleanName(body && body.name);
    if (!name || name.length > 80) throw httpError("نام دارایی معتبر نیست", 400);
    const assetKind = ["gold", "usd", "fund", "other"].includes(body && body.asset_kind) ? body.asset_kind : "other";
    const norm = plNormalizeName(name);
    const currentValue = Math.max(0, Math.round(Number(body && body.current_value) || 0));
    const costBasis = Math.max(0, Math.round(Number(body && body.cost_basis) || currentValue));
    const quantity = Math.max(0, Number(body && body.quantity) || 0);
    const unitLabel = String(body && body.unit_label || "واحد").trim().slice(0, 24) || "واحد";
    const note = String(body && body.note || "").trim().slice(0, 300);
    const existing = await env.DB.prepare("SELECT * FROM personal_portfolio_assets WHERE normalized_name=?").bind(norm).first();
    const ts = now();
    if (existing && !existing.deleted_at) throw httpError("این دارایی قبلاً ثبت شده است", 409);
    let id;
    if (existing && existing.deleted_at) {
      id = existing.id;
      await env.DB.prepare("UPDATE personal_portfolio_assets SET name=?, asset_kind=?, unit_label=?, quantity=?, cost_basis=?, current_value=?, note=?, updated_at=?, deleted_at=NULL WHERE id=?")
        .bind(name, assetKind, unitLabel, quantity, costBasis, currentValue, note, ts, id).run();
    } else {
      id = uid();
      await env.DB.prepare("INSERT INTO personal_portfolio_assets(id,name,normalized_name,asset_kind,unit_label,quantity,cost_basis,current_value,note,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,NULL)")
        .bind(id, name, norm, assetKind, unitLabel, quantity, costBasis, currentValue, note, ts, ts).run();
    }
    const portfolio = await loadPersonalPortfolio(env);
    return personalJson({ ok: true, id, ...portfolio }, 201);
  }

  const pfAssetMatch = url.pathname.match(/^\/api\/personal\/portfolio\/assets\/([^/]+)$/);
  if (pfAssetMatch) {
    const aid = decodeURIComponent(pfAssetMatch[1]);
    const existing = await env.DB.prepare("SELECT * FROM personal_portfolio_assets WHERE id=? AND deleted_at IS NULL").bind(aid).first();
    if (!existing) throw httpError("دارایی پیدا نشد", 404);
    if (request.method === "PUT") {
      const body = await readJson(request);
      const name = body && body.name != null ? plCleanName(body.name) : existing.name;
      if (!name || name.length > 80) throw httpError("نام دارایی معتبر نیست", 400);
      const norm = plNormalizeName(name);
      const dup = await env.DB.prepare("SELECT id FROM personal_portfolio_assets WHERE normalized_name=? AND id<>? AND deleted_at IS NULL").bind(norm, aid).first();
      if (dup) throw httpError("دارایی با این نام قبلاً وجود دارد", 409);
      const assetKind = body && ["gold", "usd", "fund", "other"].includes(body.asset_kind) ? body.asset_kind : existing.asset_kind;
      const currentValue = body && body.current_value != null ? Math.max(0, Math.round(Number(body.current_value) || 0)) : existing.current_value;
      const costBasis = body && body.cost_basis != null ? Math.max(0, Math.round(Number(body.cost_basis) || 0)) : existing.cost_basis;
      const note = body && body.note != null ? String(body.note).trim().slice(0, 300) : existing.note;
      const ts = now();
      const stmts = [
        env.DB.prepare("UPDATE personal_portfolio_assets SET name=?, normalized_name=?, asset_kind=?, cost_basis=?, current_value=?, note=?, updated_at=? WHERE id=?")
          .bind(name, norm, assetKind, costBasis, currentValue, note, ts, aid)
      ];
      if (body && body.current_value != null && currentValue !== existing.current_value) {
        stmts.push(
          env.DB.prepare("INSERT INTO personal_portfolio_txns(id,asset_id,kind,amount,quantity,tx_date,note,idempotency_key,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?,?,?,?,NULL)")
            .bind(uid(), aid, "revalue", currentValue, 0, todayJalali, "به‌روزرسانی ارزش روز", null, ts, ts)
        );
      }
      await env.DB.batch(stmts);
      const portfolio = await loadPersonalPortfolio(env);
      return personalJson({ ok: true, ...portfolio });
    }
    if (request.method === "DELETE") {
      const ts = now();
      await env.DB.batch([
        env.DB.prepare("UPDATE personal_portfolio_assets SET deleted_at=?, updated_at=? WHERE id=?").bind(ts, ts, aid),
        env.DB.prepare("UPDATE personal_portfolio_txns SET deleted_at=?, updated_at=? WHERE asset_id=? AND deleted_at IS NULL").bind(ts, ts, aid)
      ]);
      const portfolio = await loadPersonalPortfolio(env);
      return personalJson({ ok: true, ...portfolio });
    }
  }

  if (url.pathname === "/api/personal/portfolio/txns" && request.method === "POST") {
    const body = await readJson(request);
    const kind = body && ["buy", "sell", "revalue"].includes(body.kind) ? body.kind : null;
    if (!kind) throw httpError("نوع تراکنش معتبر نیست", 400);
    const amount = Math.round(Number(body && body.amount));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e14) throw httpError("مبلغ باید عدد صحیح مثبت باشد", 400);
    const txDate = String(body && body.tx_date || todayJalali).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(txDate)) throw httpError("تاریخ شمسی معتبر نیست", 400);
    const quantity = Math.max(0, Number(body && body.quantity) || 0);
    const note = String(body && body.note || "").trim().slice(0, 300);
    const idemKey = body && body.idempotency_key ? String(body.idempotency_key).trim().slice(0, 120) : null;
    if (idemKey) {
      const dup = await env.DB.prepare("SELECT * FROM personal_portfolio_txns WHERE idempotency_key=?").bind(idemKey).first();
      if (dup) {
        const portfolio = await loadPersonalPortfolio(env);
        return personalJson({ ok: true, duplicate: true, txn: dup, ...portfolio });
      }
    }
    const ts = now();
    let assetId = body && body.asset_id ? String(body.asset_id).trim() : "";
    let asset = assetId ? await env.DB.prepare("SELECT * FROM personal_portfolio_assets WHERE id=? AND deleted_at IS NULL").bind(assetId).first() : null;
    if (!asset) {
      const assetKind = ["gold", "usd", "fund", "other"].includes(body && body.asset_kind) ? body.asset_kind : "gold";
      const assetName = plCleanName((body && body.asset_name) || PORTFOLIO_KIND_LABELS[assetKind] || "طلا");
      const norm = plNormalizeName(assetName);
      asset = await env.DB.prepare("SELECT * FROM personal_portfolio_assets WHERE normalized_name=?").bind(norm).first();
      if (asset && asset.deleted_at) {
        await env.DB.prepare("UPDATE personal_portfolio_assets SET deleted_at=NULL, asset_kind=?, updated_at=? WHERE id=?").bind(assetKind, ts, asset.id).run();
        assetId = asset.id;
      } else if (asset) {
        assetId = asset.id;
      } else {
        assetId = uid();
        await env.DB.prepare("INSERT INTO personal_portfolio_assets(id,name,normalized_name,asset_kind,unit_label,quantity,cost_basis,current_value,note,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,NULL)")
          .bind(assetId, assetName, norm, assetKind, "واحد", 0, 0, 0, "", ts, ts).run();
      }
    }
    const txId = uid();
    await env.DB.prepare("INSERT INTO personal_portfolio_txns(id,asset_id,kind,amount,quantity,tx_date,note,idempotency_key,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?,?,?,?,NULL)")
      .bind(txId, assetId, kind, amount, quantity, txDate, note, idemKey, ts, ts).run();
    await recomputePortfolioAssetFromTxns(env, assetId);
    const portfolio = await loadPersonalPortfolio(env);
    return personalJson({ ok: true, id: txId, asset_id: assetId, ...portfolio }, 201);
  }

  const pfTxnMatch = url.pathname.match(/^\/api\/personal\/portfolio\/txns\/([^/]+)$/);
  if (pfTxnMatch && request.method === "DELETE") {
    const tid = decodeURIComponent(pfTxnMatch[1]);
    const existing = await env.DB.prepare("SELECT * FROM personal_portfolio_txns WHERE id=? AND deleted_at IS NULL").bind(tid).first();
    if (!existing) throw httpError("تراکنش پیدا نشد", 404);
    const ts = now();
    await env.DB.prepare("UPDATE personal_portfolio_txns SET deleted_at=?, updated_at=? WHERE id=?").bind(ts, ts, tid).run();
    await recomputePortfolioAssetFromTxns(env, existing.asset_id);
    const portfolio = await loadPersonalPortfolio(env);
    return personalJson({ ok: true, ...portfolio });
  }

  if (url.pathname === "/api/personal/accounts" && request.method === "GET") {
    const data = await finLoadAll(env);
    const bal = finAccountBalances(data.accounts, data.lines);
    return personalJson({ ok: true, accounts: data.accounts.filter((a) => !a.deleted_at).map((a) => ({ ...a, balance: Number(bal.get(a.id) || 0n) })) });
  }

  if (url.pathname === "/api/personal/accounts" && request.method === "POST") {
    const body = await readJson(request);
    const clean = plCleanName(body.name);
    if (!clean || clean.length > 60) throw httpError("نام حساب معتبر نیست (۱ تا ۶۰ کاراکتر)", 400);
    const kind = FINANCE_ACCOUNT_KINDS.has(body.kind) ? body.kind : "cash";
    const norm = plNormalizeName(clean);
    const clash = await env.DB.prepare("SELECT id FROM finance_accounts WHERE normalized_name=? AND deleted_at IS NULL").bind(norm).first();
    if (clash) throw httpError("حسابی با این نام قبلاً ثبت شده است", 409, "DUPLICATE_ACCOUNT");
    const opening = finSignedOpening(body.opening_balance);
    const note = invText(body.note, 300, "یادداشت");
    const ts = now();
    const id = uid();
    const existing = await env.DB.prepare("SELECT id FROM finance_accounts WHERE normalized_name=?").bind(norm).first();
    const stmts = [];
    const accId = existing ? existing.id : id;
    if (existing) {
      stmts.push(env.DB.prepare("UPDATE finance_accounts SET deleted_at=NULL, name=?, kind=?, opening_balance=?, note=?, updated_at=? WHERE id=?").bind(clean, kind, opening, note, ts, accId));
    } else {
      stmts.push(env.DB.prepare("INSERT INTO finance_accounts(id,name,normalized_name,kind,opening_balance,note,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?,?,NULL)").bind(accId, clean, norm, kind, opening, note, ts, ts));
    }
    const tx = { id: uid(), kind: "opening", amount: opening, tx_date: todayJalali, account_id: accId, note: "مانده اولیه" };
    stmts.push(env.DB.prepare("INSERT INTO finance_transactions(id,kind,amount,tx_date,account_id,to_account_id,category_id,person_id,personal_entry_id,note,idempotency_key,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,NULL,NULL,NULL,NULL,?,NULL,?,?,NULL)")
      .bind(tx.id, "opening", Math.abs(opening), tx.tx_date, accId, tx.note, ts, ts));
    stmts.push(...finPostStatements(env, tx, ts));
    await env.DB.batch(stmts);
    await createPersonalPrivateSnapshot(env, "auto").catch(() => {});
    const created = await env.DB.prepare("SELECT * FROM finance_accounts WHERE id=?").bind(accId).first();
    return personalJson({ ok: true, account: { ...created, balance: opening } }, 201);
  }

  const mAcc = /^\/api\/personal\/accounts\/([^/]+)$/.exec(url.pathname);
  if (mAcc) {
    const aid = decodeURIComponent(mAcc[1]);
    const acc = await env.DB.prepare("SELECT * FROM finance_accounts WHERE id=? AND deleted_at IS NULL").bind(aid).first();
    if (!acc) throw httpError("حساب پیدا نشد", 404);
    if (request.method === "PUT") {
      const body = await readJson(request);
      const clean = body.name !== undefined ? plCleanName(body.name) : acc.name;
      if (!clean || clean.length > 60) throw httpError("نام حساب معتبر نیست", 400);
      const norm = plNormalizeName(clean);
      const clash = await env.DB.prepare("SELECT id FROM finance_accounts WHERE normalized_name=? AND id<>? AND deleted_at IS NULL").bind(norm, aid).first();
      if (clash) throw httpError("حساب دیگری با این نام ثبت شده است", 409, "DUPLICATE_ACCOUNT");
      const kind = body.kind !== undefined ? (FINANCE_ACCOUNT_KINDS.has(body.kind) ? body.kind : acc.kind) : acc.kind;
      const note = body.note !== undefined ? invText(body.note, 300, "یادداشت") : (acc.note || "");
      const ts = now();
      const stmts = [env.DB.prepare("UPDATE finance_accounts SET name=?, normalized_name=?, kind=?, note=?, updated_at=? WHERE id=?").bind(clean, norm, kind, note, ts, aid)];
      if (body.opening_balance !== undefined) {
        const opening = finSignedOpening(body.opening_balance);
        const openTx = await env.DB.prepare("SELECT * FROM finance_transactions WHERE kind='opening' AND account_id=? AND deleted_at IS NULL").bind(aid).first();
        stmts.push(env.DB.prepare("UPDATE finance_accounts SET opening_balance=? WHERE id=?").bind(opening, aid));
        if (openTx) {
          stmts.push(...await finReverseStatements(env, openTx.id, ts));
          stmts.push(env.DB.prepare("UPDATE finance_transactions SET amount=?, updated_at=? WHERE id=?").bind(Math.abs(opening), ts, openTx.id));
          stmts.push(...finPostStatements(env, { id: openTx.id, kind: "opening", amount: opening, tx_date: openTx.tx_date, account_id: aid, note: "مانده اولیه" }, ts));
        } else {
          const tx = { id: uid(), kind: "opening", amount: opening, tx_date: todayJalali, account_id: aid, note: "مانده اولیه" };
          stmts.push(env.DB.prepare("INSERT INTO finance_transactions(id,kind,amount,tx_date,account_id,to_account_id,category_id,person_id,personal_entry_id,note,idempotency_key,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,NULL,NULL,NULL,NULL,?,NULL,?,?,NULL)")
            .bind(tx.id, "opening", Math.abs(opening), tx.tx_date, aid, tx.note, ts, ts));
          stmts.push(...finPostStatements(env, tx, ts));
        }
      }
      await env.DB.batch(stmts);
      await createPersonalPrivateSnapshot(env, "auto").catch(() => {});
      return personalJson({ ok: true });
    }
    if (request.method === "DELETE") {
      const used = await env.DB.prepare("SELECT id FROM finance_transactions WHERE (account_id=? OR to_account_id=?) AND kind<>'opening' AND deleted_at IS NULL LIMIT 1").bind(aid, aid).first();
      if (used) throw httpError("این حساب تراکنش دارد و حذف نمی‌شود؛ ابتدا تراکنش‌های آن را حذف کنید", 409, "ACCOUNT_IN_USE");
      const ts = now();
      const stmts = [env.DB.prepare("UPDATE finance_accounts SET deleted_at=?, updated_at=? WHERE id=?").bind(ts, ts, aid)];
      const openTx = await env.DB.prepare("SELECT * FROM finance_transactions WHERE kind='opening' AND account_id=? AND deleted_at IS NULL").bind(aid).first();
      if (openTx) {
        stmts.push(...await finReverseStatements(env, openTx.id, ts));
        stmts.push(env.DB.prepare("UPDATE finance_transactions SET deleted_at=?, updated_at=? WHERE id=?").bind(ts, ts, openTx.id));
      }
      await env.DB.batch(stmts);
      await createPersonalPrivateSnapshot(env, "auto").catch(() => {});
      return personalJson({ ok: true });
    }
    return personalJson({ error: "روش مجاز نیست" }, 405);
  }

  if (url.pathname === "/api/personal/categories" && request.method === "GET") {
    const rows = await all(env, "SELECT id, name, kind, is_default FROM finance_categories WHERE deleted_at IS NULL ORDER BY kind ASC, created_at ASC");
    return personalJson({ ok: true, categories: rows });
  }

  if (url.pathname === "/api/personal/categories" && request.method === "POST") {
    const body = await readJson(request);
    const clean = plCleanName(body.name);
    if (!clean || clean.length > 40) throw httpError("نام دسته‌بندی معتبر نیست (۱ تا ۴۰ کاراکتر)", 400);
    const kind = body.kind === "income" ? "income" : (body.kind === "expense" ? "expense" : null);
    if (!kind) throw httpError("نوع دسته‌بندی باید درآمد یا هزینه باشد", 400);
    const norm = plNormalizeName(clean);
    const clash = await env.DB.prepare("SELECT * FROM finance_categories WHERE kind=? AND normalized_name=?").bind(kind, norm).first();
    const ts = now();
    if (clash && !clash.deleted_at) throw httpError("این دسته‌بندی قبلاً ثبت شده است", 409, "DUPLICATE_CATEGORY");
    if (clash) {
      await env.DB.prepare("UPDATE finance_categories SET deleted_at=NULL, name=?, updated_at=? WHERE id=?").bind(clean, ts, clash.id).run();
      return personalJson({ ok: true, category: { ...clash, name: clean, deleted_at: null } }, 201);
    }
    const id = uid();
    await env.DB.prepare("INSERT INTO finance_categories(id,name,normalized_name,kind,is_default,created_at,updated_at,deleted_at) VALUES(?,?,?,?,0,?,?,NULL)").bind(id, clean, norm, kind, ts, ts).run();
    return personalJson({ ok: true, category: { id, name: clean, kind, is_default: 0 } }, 201);
  }

  const mCat = /^\/api\/personal\/categories\/([^/]+)$/.exec(url.pathname);
  if (mCat) {
    const cid = decodeURIComponent(mCat[1]);
    const cat = await env.DB.prepare("SELECT * FROM finance_categories WHERE id=? AND deleted_at IS NULL").bind(cid).first();
    if (!cat) throw httpError("دسته‌بندی پیدا نشد", 404);
    if (request.method === "PUT") {
      const body = await readJson(request);
      const clean = plCleanName(body.name);
      if (!clean || clean.length > 40) throw httpError("نام دسته‌بندی معتبر نیست", 400);
      const norm = plNormalizeName(clean);
      const clash = await env.DB.prepare("SELECT id FROM finance_categories WHERE kind=? AND normalized_name=? AND id<>? AND deleted_at IS NULL").bind(cat.kind, norm, cid).first();
      if (clash) throw httpError("دسته‌بندی دیگری با این نام ثبت شده است", 409, "DUPLICATE_CATEGORY");
      await env.DB.prepare("UPDATE finance_categories SET name=?, normalized_name=?, updated_at=? WHERE id=?").bind(clean, norm, now(), cid).run();
      return personalJson({ ok: true });
    }
    if (request.method === "DELETE") {
      await env.DB.prepare("UPDATE finance_categories SET deleted_at=?, updated_at=? WHERE id=?").bind(now(), now(), cid).run();
      return personalJson({ ok: true });
    }
    return personalJson({ error: "روش مجاز نیست" }, 405);
  }

  if (url.pathname === "/api/personal/finance" && request.method === "GET") {
    const data = await finLoadAll(env);
    const people = await all(env, "SELECT id, name FROM personal_people");
    const pn = new Map(people.map((x) => [x.id, x.name]));
    const an = new Map(data.accounts.map((x) => [x.id, x.name]));
    const cn = new Map(data.categories.map((x) => [x.id, x.name]));
    const kind = String(url.searchParams.get("kind") || "");
    const rows = data.txs.filter((t) => !t.deleted_at && t.kind !== "opening" && (!kind || t.kind === kind)).slice(0, 300).map((t) => ({
      ...t,
      account_name: an.get(t.account_id) || null,
      to_account_name: an.get(t.to_account_id) || null,
      category_name: cn.get(t.category_id) || null,
      person_name: pn.get(t.person_id) || null
    }));
    return personalJson({ ok: true, transactions: rows });
  }

  if (url.pathname === "/api/personal/finance" && request.method === "POST") {
    const body = await readJson(request);
    const idemKey = body.idempotency_key ? String(body.idempotency_key).trim().slice(0, 120) : null;
    if (idemKey) {
      const dup = await env.DB.prepare("SELECT * FROM finance_transactions WHERE idempotency_key=?").bind(idemKey).first();
      if (dup) return personalJson({ ok: true, idempotent: true, transaction: dup });
    }
    const kind = String(body.kind || "");
    if (!FINANCE_TX_KINDS.has(kind)) throw httpError("نوع تراکنش باید درآمد، هزینه یا انتقال باشد", 400);
    const amount = invIntAmount(body.amount, "مبلغ", { allowZero: false });
    const txDate = invDate(body.tx_date || todayJalali, "تاریخ", { required: true });
    const note = invText(body.note, 600, "توضیحات");
    const acc = await finRequireAccount(env, body.account_id, kind === "transfer" ? "حساب مبدأ" : "حساب");
    let toId = null, catId = null;
    if (kind === "transfer") {
      const to = await finRequireAccount(env, body.to_account_id, "حساب مقصد");
      if (to.id === acc.id) throw httpError("حساب مبدأ و مقصد نباید یکی باشند", 400);
      toId = to.id;
    } else {
      catId = (await finRequireCategory(env, body.category_id, kind)).id;
    }
    const ts = now();
    const tx = { id: uid(), kind, amount, tx_date: txDate, account_id: acc.id, to_account_id: toId, category_id: catId, note };
    await env.DB.batch([
      env.DB.prepare("INSERT INTO finance_transactions(id,kind,amount,tx_date,account_id,to_account_id,category_id,person_id,personal_entry_id,note,idempotency_key,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?,NULL,NULL,?,?,?,?,NULL)")
        .bind(tx.id, kind, amount, txDate, acc.id, toId, catId, note, idemKey, ts, ts),
      ...finPostStatements(env, tx, ts)
    ]);
    await createPersonalPrivateSnapshot(env, "auto").catch(() => {});
    return personalJson({ ok: true, transaction: tx }, 201);
  }

  const mFin = /^\/api\/personal\/finance\/([^/]+)$/.exec(url.pathname);
  if (mFin) {
    const fid = decodeURIComponent(mFin[1]);
    const cur = await env.DB.prepare("SELECT * FROM finance_transactions WHERE id=? AND deleted_at IS NULL").bind(fid).first();
    if (!cur) throw httpError("تراکنش پیدا نشد", 404);
    if (cur.personal_entry_id || cur.kind === "opening") throw httpError("این تراکنش از بخش اشخاص یا مانده اولیه مدیریت می‌شود", 409, "MANAGED_ELSEWHERE");
    const ts = now();
    if (request.method === "PUT") {
      const body = await readJson(request);
      const kind = body.kind !== undefined ? String(body.kind) : cur.kind;
      if (!FINANCE_TX_KINDS.has(kind)) throw httpError("نوع تراکنش معتبر نیست", 400);
      const amount = body.amount !== undefined ? invIntAmount(body.amount, "مبلغ", { allowZero: false }) : Number(cur.amount);
      const txDate = body.tx_date !== undefined ? invDate(body.tx_date, "تاریخ", { required: true }) : cur.tx_date;
      const note = body.note !== undefined ? invText(body.note, 600, "توضیحات") : cur.note;
      const acc = await finRequireAccount(env, body.account_id !== undefined ? body.account_id : cur.account_id, "حساب");
      let toId = null, catId = null;
      if (kind === "transfer") {
        const to = await finRequireAccount(env, body.to_account_id !== undefined ? body.to_account_id : cur.to_account_id, "حساب مقصد");
        if (to.id === acc.id) throw httpError("حساب مبدأ و مقصد نباید یکی باشند", 400);
        toId = to.id;
      } else {
        catId = (await finRequireCategory(env, body.category_id !== undefined ? body.category_id : cur.category_id, kind)).id;
      }
      const stmts = await finReverseStatements(env, fid, ts);
      stmts.push(env.DB.prepare("UPDATE finance_transactions SET kind=?, amount=?, tx_date=?, account_id=?, to_account_id=?, category_id=?, note=?, updated_at=? WHERE id=?")
        .bind(kind, amount, txDate, acc.id, toId, catId, note, ts, fid));
      stmts.push(...finPostStatements(env, { id: fid, kind, amount, tx_date: txDate, account_id: acc.id, to_account_id: toId, category_id: catId, note }, ts));
      await env.DB.batch(stmts);
      await createPersonalPrivateSnapshot(env, "auto").catch(() => {});
      return personalJson({ ok: true });
    }
    if (request.method === "DELETE") {
      const stmts = await finReverseStatements(env, fid, ts);
      stmts.push(env.DB.prepare("UPDATE finance_transactions SET deleted_at=?, updated_at=? WHERE id=?").bind(ts, ts, fid));
      await env.DB.batch(stmts);
      await createPersonalPrivateSnapshot(env, "auto").catch(() => {});
      return personalJson({ ok: true });
    }
    return personalJson({ error: "روش مجاز نیست" }, 405);
  }

  // Monthly income/expense by category
  if (url.pathname === "/api/personal/category-report" && request.method === "GET") {
    const month = String(url.searchParams.get("month") || todayJalali.slice(0, 7));
    if (!/^\d{4}-\d{2}$/.test(month)) throw httpError("ماه معتبر نیست", 400);
    const data = await finLoadAll(env);
    const cn = new Map(data.categories.map((c) => [c.id, c.name]));
    const agg = { income: new Map(), expense: new Map() };
    for (const t of data.txs) {
      if (t.deleted_at || (t.kind !== "income" && t.kind !== "expense")) continue;
      if (String(t.tx_date || "").slice(0, 7) !== month) continue;
      const m = agg[t.kind];
      const k = t.category_id || "";
      m.set(k, (m.get(k) || 0) + (Number(t.amount) || 0));
    }
    const toList = (m) => [...m.entries()].map(([id, amount]) => ({ category_id: id || null, name: cn.get(id) || "بدون دسته", amount })).sort((a, b) => b.amount - a.amount);
    const income = toList(agg.income), expense = toList(agg.expense);
    const ti = income.reduce((a, b) => a + b.amount, 0), te = expense.reduce((a, b) => a + b.amount, 0);
    return personalJson({ ok: true, month, income, expense, total_income: ti, total_expense: te, savings: ti - te });
  }

  return personalJson({ error: "مسیر پیدا نشد" }, 404);
}
__name(handlePersonalApi, "handlePersonalApi");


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
// Preview channel storage: one row per session that turned the preview channel on.
// A row only counts while that session is an active admin session, so a
// non-admin account can never reach the preview shell or its files.
// Preview opt-ins from before stable v80 no longer apply. Keep the old rows
// without deleting data; an admin can still explicitly enable future previews.
var PREVIEW_V80_CUTOFF = 1798600033623;
let previewTableReady = false;
async function ensurePreviewSessionsTable(env) {
  if (previewTableReady) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS preview_sessions (session_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, enabled_at INTEGER NOT NULL)").run();
  previewTableReady = true;
}
__name(ensurePreviewSessionsTable, "ensurePreviewSessionsTable");
// Single indexed lookup: which preview session does this request carry?
// Returns null for anonymous requests, other users, other sessions of the same
// admin account and non-admin accounts. Never throws.
async function previewContext(request, env) {
  try {
    const token = parseCookies(request.headers.get("cookie"))[SESSION_COOKIE];
    if (!token) return null;
    await ensurePreviewSessionsTable(env);
    const sessionId = await sha256Base64Url(token);
    const row = await env.DB.prepare(`SELECT p.session_id AS preview_session, p.enabled_at AS preview_enabled_at, u.id AS user_id, u.role, u.is_active, u.must_change_password, s.expires_at, s.last_seen_at
      FROM preview_sessions p JOIN sessions s ON s.id=p.session_id JOIN users u ON u.id=s.user_id
      WHERE p.session_id=?`).bind(sessionId).first();
    const t = now();
    if (!row || !(Number(row.preview_enabled_at) > PREVIEW_V80_CUTOFF) || !row.is_active || row.role !== "admin" || row.must_change_password || row.expires_at <= t || (t - row.last_seen_at) > SESSION_IDLE_MS) return null;
    return { userId: row.user_id, sessionId };
  } catch {
    return null;
  }
}
__name(previewContext, "previewContext");
// What the app is told about the channel: admins may toggle it, everyone else
// only ever hears "stable" (no preview version is leaked to normal users).
async function previewStateFor(env, user, sessionId) {
  if (!user || user.role !== "admin") return { available: false, enabled: false, channel: "stable" };
  let enabled = false;
  if (sessionId) {
    try {
      await ensurePreviewSessionsTable(env);
      const previewRow = await env.DB.prepare("SELECT session_id, enabled_at FROM preview_sessions WHERE session_id=?").bind(sessionId).first();
      enabled = !!(previewRow && Number(previewRow.enabled_at) > PREVIEW_V80_CUTOFF);
    } catch {
      enabled = false;
    }
  }
  return { available: true, enabled, channel: enabled ? "preview" : "stable", version: enabled ? PREVIEW_VERSION : "94", stableVersion: "94", previewVersion: PREVIEW_VERSION };
}
__name(previewStateFor, "previewStateFor");
// Injected only into HTML served to an admin preview session: the preview
// bootstrap (early channel/palette attributes), overlay stylesheet + script and
// the preview version the page compares against. Base shell assets (?v=79) are
// requested with the preview version too so every preview deploy reaches the
// admin session fresh without changing the stable shell for anyone else.
function injectPreviewShell(html) {
  let out = String(html).replace(/\?v=94\b/g, "?v=" + PREVIEW_VERSION);
  // Inline guard: if a cached preview shell is shown after this session left the
  // preview channel, /__preview/preview.js is 403 and cannot recover the page.
  // This inline check asks the server and, when the session is back on stable,
  // drops the shell cache and reloads from the network (?t=).
  const guard = '<script>(function(){try{fetch("/api/app-version",{cache:"no-store",credentials:"same-origin",headers:{"x-box-app":"1"}}).then(function(r){return r.json()}).then(function(d){if(!d||d.channel==="preview")return;var go=function(){var u=new URL(location.href);u.searchParams.set("t",String(Date.now()));location.replace(u.toString())};if(window.caches&&caches.keys){caches.keys().then(function(ks){return Promise.all(ks.filter(function(k){return k.indexOf("box-shell-")===0}).map(function(k){return caches.delete(k)}))}).then(go,go)}else go()}).catch(function(){})}catch(e){}})();<\/script>';
  const tags = '<meta name="rasin-channel" content="preview"><meta name="rasin-preview-version" content="' + PREVIEW_VERSION + '"><script src="/__preview/preview-init.js?v=' + PREVIEW_VERSION + '"></script><link rel="stylesheet" href="/__preview/preview.css?v=' + PREVIEW_VERSION + '"><script src="/__preview/preview.js?v=' + PREVIEW_VERSION + '" defer></script><link rel="stylesheet" href="/__preview/investments.css?v=' + PREVIEW_VERSION + '"><script src="/__preview/investments.js?v=' + PREVIEW_VERSION + '" defer></script>' + guard;
  return out.includes("</head>") ? out.replace("</head>", tags + "</head>") : tags + out;
}
__name(injectPreviewShell, "injectPreviewShell");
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
let backupHealthTableReady = false;
async function ensureBackupHealthTable(env) {
  if (backupHealthTableReady) return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS backup_health (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    last_snapshot_at INTEGER,
    last_snapshot_kind TEXT,
    last_snapshot_status TEXT,
    last_snapshot_size INTEGER,
    last_snapshot_error TEXT,
    updated_at INTEGER
  )`).run();
  backupHealthTableReady = true;
}
__name(ensureBackupHealthTable, "ensureBackupHealthTable");
async function recordBackupHealth(env, fields) {
  try {
    await ensureBackupHealthTable(env);
    const prev = await env.DB.prepare("SELECT * FROM backup_health WHERE id=1").first().catch(() => null);
    const row = { ...(prev || {}), ...fields };
    await env.DB.prepare(`INSERT INTO backup_health(id,last_snapshot_at,last_snapshot_kind,last_snapshot_status,last_snapshot_size,last_snapshot_error,updated_at)
      VALUES(1,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET last_snapshot_at=excluded.last_snapshot_at,last_snapshot_kind=excluded.last_snapshot_kind,last_snapshot_status=excluded.last_snapshot_status,last_snapshot_size=excluded.last_snapshot_size,last_snapshot_error=excluded.last_snapshot_error,updated_at=excluded.updated_at`)
      .bind(row.last_snapshot_at ?? null, row.last_snapshot_kind ?? null, row.last_snapshot_status ?? null,
        row.last_snapshot_size ?? null, row.last_snapshot_error ? String(row.last_snapshot_error).slice(0, 500) : null, row.updated_at ?? null).run();
  } catch (e) {
    console.error("backup health record failed", e && e.message);
  }
}
__name(recordBackupHealth, "recordBackupHealth");
async function getBackupHealth(env) {
  let row = null;
  try {
    await ensureBackupHealthTable(env);
    row = await env.DB.prepare("SELECT * FROM backup_health WHERE id=1").first();
  } catch (e) {
    console.error("backup health read failed", e && e.message);
  }
  return {
    last_snapshot_at: row?.last_snapshot_at ?? null,
    last_snapshot_kind: row?.last_snapshot_kind ?? null,
    last_status: row?.last_snapshot_status || "never_run",
    last_size: row?.last_snapshot_size ?? null,
    last_error: row?.last_snapshot_error ?? null,
    updated_at: row?.updated_at ?? null
  };
}
__name(getBackupHealth, "getBackupHealth");
async function snapshot(env, kind = "auto") {
  if (kind === "auto") {
    const latest = await env.DB.prepare("SELECT created_at FROM backups WHERE kind='auto' ORDER BY created_at DESC LIMIT 1").first();
    if (latest && now() - Number(latest.created_at) < AUTO_BACKUP_THROTTLE_MS) {
      return null;
    }
  }
  await ensureSupportTicketsTable(env);
  await ensureProjectPartsTable(env);
  await ensureInvestmentAssetTables(env);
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
      const photos = await all(env, "SELECT id,column_id,storage_type,r2_key,mime_type,data_base64,size_bytes,created_at,created_by,idempotency_key FROM column_photos ORDER BY created_at ASC");
      const baseLen = JSON.stringify({ version: 1, created_at: ts, data }).length;
      const photosLen = JSON.stringify(photos).length;
      if (baseLen + photosLen <= BACKUP_PAYLOAD_MAX_CHARS) {
        data.column_photos = photos;
        photosIncluded = true;
      } else {
        console.error("manual backup: column_photos omitted, payload would exceed D1 row limit", baseLen + photosLen);
      }
      await ensureInvestmentAssetTables(env);
      const invPhotos = await all(env, "SELECT id,asset_id,storage_type,r2_key,mime_type,data_base64,size_bytes,caption,sort_order,is_cover,created_at,created_by FROM investment_asset_photos ORDER BY sort_order ASC, created_at ASC");
      const curLen = JSON.stringify({ version: 1, created_at: ts, data }).length;
      const invPhotosLen = JSON.stringify(invPhotos).length;
      if (curLen + invPhotosLen <= BACKUP_PAYLOAD_MAX_CHARS) {
        data.investment_asset_photos = invPhotos;
      } else {
        console.error("manual backup: investment_asset_photos omitted, payload would exceed D1 row limit", curLen + invPhotosLen);
      }
    } catch (e) {
      console.error("manual backup: column_photos not included", e && e.message);
    }
  }
  const omittedPhotoTables = ["column_photos", "investment_asset_photos"].filter((t) => kind === "manual" && !Array.isArray(data[t]));
  const buildPayload = () => JSON.stringify(kind === "manual" ? { version: 1, created_at: ts, photos_included: photosIncluded, photo_tables_omitted: omittedPhotoTables, data } : { version: 1, created_at: ts, data });
  let payload = buildPayload();
  let payloadBytes = new TextEncoder().encode(payload).byteLength;
  const strippedPhotoTables = [];
  if (payloadBytes > BACKUP_PAYLOAD_MAX_CHARS) {
    for (const t of ["investment_asset_photos", "column_photos"]) {
      if (!Array.isArray(data[t]) || !data[t].length) continue;
      delete data[t];
      strippedPhotoTables.push(t);
      if (t === "column_photos") photosIncluded = false;
      if (!omittedPhotoTables.includes(t)) omittedPhotoTables.push(t);
      payload = buildPayload();
      payloadBytes = new TextEncoder().encode(payload).byteLength;
      if (payloadBytes <= BACKUP_PAYLOAD_MAX_CHARS) break;
    }
  }
  if (payloadBytes > BACKUP_PAYLOAD_MAX_CHARS) {
    const tooLargeMsg = "حجم داده از سقف پشتیبان داخلی D1 رد شده است (" + payloadBytes + " بایت)؛ پشتیبان بیرونی KV را بررسی کنید";
    await recordBackupHealth(env, { last_snapshot_at: ts, last_snapshot_kind: kind, last_snapshot_status: "too_large", last_snapshot_size: payloadBytes, last_snapshot_error: tooLargeMsg, updated_at: ts });
    console.error("backup snapshot skipped: payload too large", kind, payloadBytes);
    if (kind === "auto") return null;
    throw httpError(tooLargeMsg, 413, "BACKUP_TOO_LARGE");
  }
  await env.DB.prepare("INSERT INTO backups(id,kind,label,payload,created_at) VALUES(?,?,?,?,?)").bind(uid(), kind, (/* @__PURE__ */ new Date(ts)).toISOString(), payload, ts).run();
  await recordBackupHealth(env, { last_snapshot_at: ts, last_snapshot_kind: kind, last_snapshot_status: strippedPhotoTables.length ? "ok_without_photos" : "ok", last_snapshot_size: payloadBytes, last_snapshot_error: strippedPhotoTables.length ? "عکس‌های پشتیبان داخلی به‌علت سقف حجم حذف شدند: " + strippedPhotoTables.join(",") : null, updated_at: ts });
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
    photo_blob_backend: typeof photoBlobBackend === "function" ? photoBlobBackend(env) : "kv",
    photo_blob_r2_bound: typeof backupBlobR2Bound === "function" ? backupBlobR2Bound(env) : false,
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
async function sha256HexBytes(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(sha256HexBytes, "sha256HexBytes");
var PHOTO_BLOB_PREFIX = "photos/sha256/";
// --- Photo-blob storage backend (R2 migration preparation, item 11) ---
// Default is the current behaviour: blobs live in BACKUP_KV. R2 becomes the
// write/read backend ONLY when env.PHOTO_BLOB_BACKEND === "r2" AND the
// BACKUP_PHOTOS_R2 binding is actually bound; a missing binding always
// falls back to KV, so deploying this code without R2 changes nothing.
// In "r2" mode reads are dual: R2 first, then the KV copy, for the whole
// transition window until every KV blob has been copied and verified.
// See BACKUP_R2_MIGRATION.md. No blob is ever removed by these helpers.
var PHOTO_BLOB_BACKEND_KV = "kv";
var PHOTO_BLOB_BACKEND_R2 = "r2";
function photoBlobBackend(env) {
  const raw = String((env && env.PHOTO_BLOB_BACKEND) || PHOTO_BLOB_BACKEND_KV).trim().toLowerCase();
  if (raw !== PHOTO_BLOB_BACKEND_R2) return PHOTO_BLOB_BACKEND_KV;
  return backupBlobR2Bound(env) ? PHOTO_BLOB_BACKEND_R2 : PHOTO_BLOB_BACKEND_KV;
}
__name(photoBlobBackend, "photoBlobBackend");
function backupBlobR2Bound(env) {
  return !!(env && env.BACKUP_PHOTOS_R2 && typeof env.BACKUP_PHOTOS_R2.get === "function" && typeof env.BACKUP_PHOTOS_R2.put === "function");
}
__name(backupBlobR2Bound, "backupBlobR2Bound");
async function getPhotoBlobBytes(env, key) {
  if (photoBlobBackend(env) === PHOTO_BLOB_BACKEND_R2) {
    const obj = await env.BACKUP_PHOTOS_R2.get(key);
    if (obj) return new Uint8Array(await obj.arrayBuffer());
    if (!env.BACKUP_KV) return null;
    const existing = await env.BACKUP_KV.get(key, { type: "arrayBuffer" });
    return existing ? new Uint8Array(existing) : null;
  }
  if (!env.BACKUP_KV) throw new Error("ذخیره بلاب عکس پشتیبان در دسترس نیست: بایندینگ BACKUP_KV لازم است");
  const existing = await env.BACKUP_KV.get(key, { type: "arrayBuffer" });
  return existing ? new Uint8Array(existing) : null;
}
__name(getPhotoBlobBytes, "getPhotoBlobBytes");
async function putPhotoBlobBytes(env, key, bytes) {
  if (photoBlobBackend(env) === PHOTO_BLOB_BACKEND_R2) {
    await env.BACKUP_PHOTOS_R2.put(key, bytes);
    return;
  }
  await env.BACKUP_KV.put(key, bytes);
}
__name(putPhotoBlobBytes, "putPhotoBlobBytes");
// External payload v4: photo binaries are stored ONCE in the blob store as immutable
// content-addressed blobs (photos/sha256/<sha256-of-binary>) and payload rows
// carry only blob_key/blob_sha256/blob_bytes. Daily (30 retained) and monthly
// (12 retained) payloads therefore no longer repeat the whole photo corpus.
// At ~4 new photos/day (each <=850 KiB per client compression target, server
// cap 950 KiB) the old full-copy payloads multiplied the corpus ~42x in KV
// and would fill a 1 GiB free KV in weeks; separated blobs take that space
// once. Blobs are never pruned by pruneExternalBackups (different prefix);
// a blob whose D1 photo row was deleted becomes an orphan until a future GC.
async function separatePhotoBlobs(env, photoLists) {
  if (!env.BACKUP_KV && photoBlobBackend(env) !== PHOTO_BLOB_BACKEND_R2) throw new Error("ذخیره بلاب عکس پشتیبان در دسترس نیست: بایندینگ BACKUP_KV لازم است");
  const bySha = new Map();
  let withData = 0, withoutData = 0;
  for (const list of photoLists) {
    for (const row of list || []) {
      if (!row || !row.data_base64) {
        if (row) { row.blob_sha256 = null; row.blob_key = null; row.blob_bytes = 0; }
        withoutData++;
        continue;
      }
      const { bytes } = base64ToBytes(row.data_base64);
      const sha = await sha256HexBytes(bytes);
      if (!bySha.has(sha)) bySha.set(sha, bytes);
      row.blob_sha256 = sha;
      row.blob_key = PHOTO_BLOB_PREFIX + sha;
      row.blob_bytes = bytes.byteLength;
      delete row.data_base64;
      withData++;
    }
  }
  let newBlobs = 0, newBlobBytes = 0;
  for (const [sha, bytes] of bySha) {
    const key = PHOTO_BLOB_PREFIX + sha;
    const existing = await getPhotoBlobBytes(env, key);
    if (!existing) { await putPhotoBlobBytes(env, key, bytes); newBlobs++; newBlobBytes += bytes.byteLength; }
  }
  let blobBytes = 0;
  for (const bytes of bySha.values()) blobBytes += bytes.byteLength;
  return { unique_blobs: bySha.size, blob_bytes: blobBytes, new_blobs: newBlobs, new_blob_bytes: newBlobBytes, photo_rows_with_data: withData, photo_rows_without_data: withoutData };
}
__name(separatePhotoBlobs, "separatePhotoBlobs");
async function buildExternalBackupPayload(env, ts) {
  await Promise.all([ensureSupportTicketsTable(env), ensureProjectPartsTable(env), ensureInvestmentAssetTables(env), ensureUsernameColumn(env), ensurePinColumns(env), ensureLastSeenColumn(env), ensureColumnPhotosTable(env), ensurePersonalLedgerTables(env)]);
  // Full business dump. Sessions, login attempts, idempotency keys and the
  // in-D1 backups table itself are deliberately excluded (secrets/bloat).
  // User rows carry only safe columns: credential columns NEVER leave D1 in
  // the external payload (a leaked KV dump must not hand over password/PIN
  // hashes; a 5-digit PIN has only 100k options). After a disaster restore,
  // the primary PIN is reset with scripts/restore-external-backup.mjs.
  const tables = [...TABLES, ...OPTIONAL_BACKUP_TABLES, ...PERSONAL_BACKUP_TABLES, "events"];
  const data = {};
  const rows = await Promise.all(tables.map((t) => t === "users" ? all(env, "SELECT id,email,username,display_name,role,partner_slot,is_active,must_change_password,last_seen_at,created_at,updated_at FROM users") : all(env, `SELECT * FROM ${t}`)));
  tables.forEach((t, i) => { data[t] = rows[i]; });
  const credentialKey = /(_hash|_salt|_token|secret|password_(hash|salt|iterations|updated_at)|pin_(hash|salt|iterations|updated_at))/i;
  data.users = (data.users || []).map((u) => Object.fromEntries(Object.entries(u).filter(([k]) => !credentialKey.test(k))));
  const photos = await all(env, "SELECT id,column_id,storage_type,r2_key,mime_type,data_base64,size_bytes,created_at,created_by,idempotency_key FROM column_photos ORDER BY created_at ASC");
  for (const ph of photos) {
    if (!ph.data_base64 && ph.r2_key && env.PHOTOS_R2) {
      const obj = await env.PHOTOS_R2.get(ph.r2_key);
      if (obj) ph.data_base64 = bytesToBase64(new Uint8Array(await obj.arrayBuffer()));
    }
  }
  data.column_photos = photos;
  const invPhotos = await all(env, "SELECT id,asset_id,storage_type,r2_key,mime_type,data_base64,size_bytes,caption,sort_order,is_cover,created_at,created_by FROM investment_asset_photos ORDER BY sort_order ASC, created_at ASC");
  for (const ph of invPhotos) {
    if (!ph.data_base64 && ph.r2_key && env.PHOTOS_R2) {
      const obj = await env.PHOTOS_R2.get(ph.r2_key);
      if (obj) ph.data_base64 = bytesToBase64(new Uint8Array(await obj.arrayBuffer()));
    }
  }
  data.investment_asset_photos = invPhotos;
  const photoStats = await separatePhotoBlobs(env, [photos, invPhotos]);
  const counts = Object.fromEntries(Object.entries(data).map(([t, r]) => [t, r.length]));
  const payload = JSON.stringify({ version: 4, kind: "external-kv", created_at: ts, photos_included: true, photos_separated: true, credentials_excluded: true, photo_blob_stats: photoStats, counts, data });
  return { payload, photoStats };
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
  const storedText = new TextDecoder().decode(raw);
  let parsed = null;
  try { parsed = JSON.parse(storedText); } catch { parsed = null; }
  if (!parsed || !parsed.photos_separated || !parsed.data || typeof parsed.data !== "object") return { manifest, payload: storedText };
  // v4 separated payload: inline the photo blobs so Settings downloads stay
  // a complete self-contained JSON, and blob bookkeeping columns (not D1
  // columns) never leak into a downloaded payload.
  for (const t of ["column_photos", "investment_asset_photos"]) {
    const rows = parsed.data[t];
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const blobKey = row.blob_key;
      const blobSha = row.blob_sha256;
      delete row.blob_sha256; delete row.blob_key; delete row.blob_bytes;
      if (row.data_base64 || !blobKey) continue;
      const bytes = await getPhotoBlobBytes(env, blobKey);
      if (!bytes) throw new Error("بلاب عکس پشتیبان پیدا نشد: " + blobKey);
      if (blobSha) {
        const sha = await sha256HexBytes(bytes);
        if (sha !== blobSha) throw new Error("هش بلاب عکس با بار پشتیبان نمی‌خواند: " + blobKey);
      }
      row.data_base64 = bytesToBase64(bytes);
    }
  }
  return { manifest, payload: JSON.stringify(parsed) };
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
    const built = await buildExternalBackupPayload(env, ts);
    const payload = built.payload;
    // last_size stays the LOGICAL full-backup size (metadata payload plus
    // the deduplicated photo corpus it references) so Settings monitoring
    // does not suddenly show a tiny metadata-only payload size.
    const size = new TextEncoder().encode(payload).byteLength + built.photoStats.blob_bytes;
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
    return { ok: true, enabled: true, key, monthly_key: monthlyKey, size, sha256, photo_blobs: built.photoStats };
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
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS notification_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_user_id TEXT,
    audience TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    url TEXT,
    tag TEXT,
    created_at INTEGER NOT NULL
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
// Native APK notifications: the same events are recorded here and the
// Android shell polls /api/notifications with the user's own session cookie
// (no Firebase, no third-party service, no extra account or token).
async function recordNotificationEvent(env, payload, filter = {}) {
  try {
    if (filter.onlyUserId) return;
    await ensurePushTables(env);
    const audience = filter.onlyPrimaryOwner ? "primary" : "others";
    await env.DB.prepare(`INSERT INTO notification_events(actor_user_id,audience,title,body,url,tag,created_at)
      VALUES(?,?,?,?,?,?,?)`).bind(
      filter.excludeUserId || null, audience,
      String(payload.title || "رصین سازه").slice(0, 120),
      String(payload.body || "").slice(0, 300),
      String(payload.url || "/").slice(0, 200),
      String(payload.tag || "rasin").slice(0, 64), now()).run();
    await env.DB.prepare("DELETE FROM notification_events WHERE created_at < ?").bind(now() - 30 * 86400000).run().catch(() => {});
  } catch (e) { console.error("notification event record failed", e && e.message); }
}
__name(recordNotificationEvent, "recordNotificationEvent");
async function listNotificationEvents(env, user, after) {
  await ensurePushTables(env);
  const latest = await env.DB.prepare("SELECT COALESCE(MAX(id),0) n FROM notification_events").first();
  const latestId = Number(latest && latest.n || 0);
  const afterId = Number(after);
  if (!Number.isFinite(afterId) || afterId <= 0) return { events: [], latestId };
  const primary = isPrimaryOwner(user, env) ? 1 : 0;
  const rows = (await env.DB.prepare(`SELECT id,title,body,url,tag,created_at FROM notification_events
    WHERE id > ? AND ((audience='others' AND COALESCE(actor_user_id,'') <> ?)
      OR (audience='primary' AND ? = 1) OR audience = ?)
    ORDER BY id ASC LIMIT 20`).bind(afterId, user.id, primary, "user:" + user.id).all()).results || [];
  return { events: rows, latestId };
}
__name(listNotificationEvents, "listNotificationEvents");
// Send to subscriptions selected by filter: {excludeUserId} (everyone else),
// {onlyUserId} (test), {onlyPrimaryOwner:true} (backup failure). Disabled
// preferences and inactive users are skipped in SQL; expired subscriptions
// (404/410, or 403 after a key rotation) are deleted. Never throws.
async function sendPushNotification(env, payload, filter = {}) {
  const result = { sent: 0, removed: 0, failed: 0, skipped: 0 };
  await recordNotificationEvent(env, payload, filter);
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
async function getStateRaw(env, user, sessionId = null) {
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
    all(env, "SELECT ic.* FROM invoice_columns ic JOIN invoices i ON i.id=ic.invoice_id WHERE i.deleted_at IS NULL"),
    isPrimaryOwner(user, env) ? all(env, "SELECT id,kind,label,created_at,length(payload) AS size FROM backups ORDER BY created_at DESC LIMIT 30") : Promise.resolve([]),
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
  const backupHealth = isPrimaryOwner(user, env) ? await getBackupHealth(env) : void 0;
  const push = await getPushStatus(env, user);
  const previewChannel = await previewStateFor(env, user, sessionId);
  return {
    me: publicUser(user, env),
    // last_seen_at goes ONLY to the primary owner (not every admin, not
    // regular users); it is stripped from everyone else's payload.
    users: user.role === "admin" ? users.map((u) => { const { last_seen_at, ...rest } = u; return { ...rest, ...(isPrimaryOwner(user, env) ? { last_seen_at: last_seen_at ?? null } : {}), active_sessions: activeSessions[u.id] || 0, is_primary: isPrimaryOwner(u, env) ? 1 : 0 }; }) : users.map((u) => { const { last_seen_at, ...rest } = u; return { ...rest, email: "", phone: null }; }),
    ...(user.role === "admin" ? { activeSessions } : {}),
    projects,
    archivedProjects: await all(env, "SELECT * FROM projects WHERE archived<>0 ORDER BY created_at DESC"),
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
    ...(backupHealth ? { backupHealth } : {}),
    push,
    previewChannel,
    events,
    summary: { totalAmount: total, totalGrams: columns.reduce((s, c) => s + c.weight_grams, 0), shares: splitShares(total) }
  };
}
__name(getStateRaw, "getStateRaw");
async function getState(env, user, sessionId = null) {
  const state = await getStateRaw(env, user, sessionId);
  return user && user.column_only ? restrictStateForColumnOnly(state) : state;
}
__name(getState, "getState");
// --- State delta (item 9): opt-in `GET /api/state?delta=1&since=<ms>&limit=<n>`.
// The default /api/state response is unchanged; clients without a cursor keep
// using the full load. Only tables whose writes always stamp updated_at and
// whose deletes are soft tombstones (deleted_at retained on the row) are
// served as changed/deleted deltas: box_columns, company_payments,
// partner_payouts, expenses, attendance, daily_notes, invoices.
// Everything else is returned in `full` on every delta response because a
// delta for it would be incomplete: users (role-shaped payload), projects /
// archivedProjects (split lists), phases & priorities & project_parts &
// column_photos (hard DELETEs, no tombstones), invoice_columns (no
// updated_at/deleted_at), backups & events (capped recency lists).
// A backup.restore wholesale-replaces tables, so any restore event after
// `since` forces a full fallback instead of a delta. When a changed/deleted
// list exceeds `limit`, the route falls back to the full response too.
var STATE_DELTA_TABLES = [
  { key: "columns", table: "box_columns", order: "work_date DESC,created_at DESC" },
  { key: "payments", table: "company_payments", order: "pay_date DESC,created_at DESC" },
  { key: "payouts", table: "partner_payouts", order: "pay_date DESC,created_at DESC" },
  { key: "expenses", table: "expenses", order: "exp_date DESC,created_at DESC" },
  { key: "attendance", table: "attendance", order: "att_date DESC" },
  { key: "notes", table: "daily_notes", order: "note_date DESC,created_at DESC" },
  { key: "invoices", table: "invoices", order: "created_at DESC" }
];
function parseStateSince(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n);
}
__name(parseStateSince, "parseStateSince");
function parseStateDeltaLimit(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 500;
  return Math.min(2000, Math.max(1, Math.floor(n)));
}
__name(parseStateDeltaLimit, "parseStateDeltaLimit");
async function getStateDelta(env, user, sessionId, since, limit) {
  const serverTime = now();
  if (since > serverTime) return null;
  const restored = await env.DB.prepare("SELECT id FROM events WHERE action='backup.restore' AND created_at>? LIMIT 1").bind(since).first();
  if (restored) return null;
  const changed = {};
  const deleted = {};
  for (const t of STATE_DELTA_TABLES) {
    const rows = await all(env, `SELECT * FROM ${t.table} WHERE deleted_at IS NULL AND updated_at>? ORDER BY ${t.order} LIMIT ${limit + 1}`, since);
    if (rows.length > limit) return null;
    changed[t.key] = rows;
    const delRows = await all(env, `SELECT id FROM ${t.table} WHERE deleted_at IS NOT NULL AND deleted_at>? ORDER BY deleted_at ASC LIMIT ${limit + 1}`, since);
    if (delRows.length > limit) return null;
    deleted[t.key] = delRows.map((r) => r.id);
  }
  const fullState = await getState(env, user, sessionId);
  const columnPhotos = await all(env, "SELECT id, column_id, mime_type, size_bytes, created_at FROM column_photos ORDER BY created_at ASC");
  return {
    ok: true,
    delta: true,
    since,
    serverTime,
    limit,
    me: fullState.me,
    users: fullState.users,
    ...(fullState.activeSessions ? { activeSessions: fullState.activeSessions } : {}),
    full: {
      projects: fullState.projects,
      archivedProjects: fullState.archivedProjects,
      project_parts: fullState.project_parts,
      phases: fullState.phases,
      priorities: fullState.priorities,
      invoiceColumns: fullState.invoiceColumns,
      backups: fullState.backups,
      events: fullState.events,
      columnPhotos
    },
    changed,
    deleted,
    ...(fullState.externalBackup ? { externalBackup: fullState.externalBackup } : {}),
    ...(fullState.backupHealth ? { backupHealth: fullState.backupHealth } : {}),
    push: fullState.push,
    previewChannel: fullState.previewChannel,
    summary: fullState.summary
  };
}
__name(getStateDelta, "getStateDelta");
async function tryStateDelta(requestUrl, env, user, sessionId) {
  if (requestUrl.searchParams.get("delta") !== "1") return null;
  const since = parseStateSince(requestUrl.searchParams.get("since"));
  if (since === null) return null;
  const limit = parseStateDeltaLimit(requestUrl.searchParams.get("limit"));
  const delta = await getStateDelta(env, user, sessionId, since, limit).catch(() => null);
  if (delta) return delta;
  const full = await getState(env, user, sessionId);
  return { ...full, deltaFallback: true, serverTime: now() };
}
__name(tryStateDelta, "tryStateDelta");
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
  if (user && user.column_only) {
    if (!COLUMN_ONLY_ACTIONS.has(type)) throw httpError("دسترسی این حساب فقط ثبت و ویرایش ستون است", 403, "COLUMN_ONLY");
    requireRole(user, ["admin", "editor", "viewer"]);
  } else if (!EDITOR_ACTIONS.has(type)) requireRole(user, ["admin"]);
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
    case "payment.delete": {
      if (!p.id) throw Object.assign(new Error("دریافتی معتبر نیست"), { status: 400 });
      const existing = await env.DB.prepare("SELECT id FROM company_payments WHERE id=? AND deleted_at IS NULL").bind(p.id).first();
      if (!existing) throw Object.assign(new Error("این دریافتی پیدا نشد یا قبلاً حذف شده است"), { status: 404 });
      await run("UPDATE company_payments SET deleted_at=?, updated_at=? WHERE id=? AND deleted_at IS NULL", t, t, p.id);
      return {};
    }
    case "payout.create": {
      const d = date(p.pay_date);
      await run("INSERT INTO partner_payouts(id,partner_slot,kind,amount,pay_date,pay_month,note,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)", uid(), slot(p.partner_slot), p.kind === "advance" ? "advance" : "payout", positive(p.amount, "\u0645\u0628\u0644\u063A"), d, monthOf(d), p.note || "", user.email, t, t);
      return {};
    }
    case "payout.update": {
      const d = date(p.pay_date);
      await run('UPDATE partner_payouts SET partner_slot=?,kind=?,amount=?,pay_date=?,pay_month=?,note=?,updated_at=? WHERE id=? AND deleted_at IS NULL', slot(p.partner_slot), p.kind==='advance'?'advance':'payout', positive(p.amount,'مبلغ'), d, monthOf(d), p.note||'', t, p.id);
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
      if (isPrimaryOwner(target, env) && !isPrimaryOwner(user, env))
        throw httpError("فقط مدیر اصلی می‌تواند اطلاعات حساب مدیر اصلی را ویرایش کند", 403);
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
      if (nextRole !== target.role) {
        await ensureColumnEditorTable(env);
        await run("DELETE FROM column_editor_accounts WHERE user_id=?", p.id);
      }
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
    case "backup.create": {
      if (!isPrimaryOwner(user, env)) throw httpError("فقط مدیر اصلی می‌تواند پشتیبان داخلی بگیرد", 403, "PRIMARY_OWNER_ONLY");
      await snapshot(env, "manual");
      return {};
    }
    case "backup.externalRun":
    case "backup.r2Run": {
      if (!isPrimaryOwner(user, env)) throw httpError("فقط مدیر اصلی می‌تواند پشتیبان بیرونی را اجرا کند", 403);
      const result = await runExternalBackup(env, "manual");
      if (!result.ok) throw httpError(result.error, result.enabled ? 502 : 409);
      return result;
    }
    case "backup.restore": {
      if (!isPrimaryOwner(user, env)) throw httpError("فقط مدیر اصلی می‌تواند بازیابی کند", 403, "PRIMARY_OWNER_ONLY");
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
      const restoreInvAssets = Array.isArray(data.investment_assets);
      const restoreInvPhotos = Array.isArray(data.investment_asset_photos);
      if (restoreInvPhotos) {
        await ensureInvestmentAssetTables(env);
        restoreTables.push("investment_asset_photos");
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
      const primaryOwnerRow = isPrimaryOwner(user, env)
        ? null
        : await env.DB.prepare("SELECT id FROM users WHERE lower(email)=?").bind(adminEmail(env)).first();
      const deleteStmts = [
        sessionId
          ? (primaryOwnerRow
              ? env.DB.prepare("DELETE FROM sessions WHERE id<>? AND user_id<>?").bind(sessionId, primaryOwnerRow.id)
              : env.DB.prepare("DELETE FROM sessions WHERE id<>?").bind(sessionId))
          : (primaryOwnerRow
              ? env.DB.prepare("DELETE FROM sessions WHERE user_id<>?").bind(primaryOwnerRow.id)
              : env.DB.prepare("DELETE FROM sessions"))
      ];
      for (const table of [...restoreTables].reverse()) {
        deleteStmts.push(env.DB.prepare(`DELETE FROM ${table}`));
      }
      const allRestoreStmts = [...deleteStmts, ...insertStmts];
      // Validate capacity BEFORE taking a pre-restore snapshot so a rejected restore cannot prune backups.
      if (allRestoreStmts.length > 4000) throw httpError('پشتیبان برای بازیابی اتمیک بسیار بزرگ است', 400);
      await ensureSupportTicketsTable(env);
      await ensureProjectPartsTable(env);
      await ensureInvestmentAssetTables(env);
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
      if (restoreInvAssets && !restoreInvPhotos) {
        await ensureInvestmentAssetTables(env);
        await env.DB.prepare("DELETE FROM investment_asset_photos WHERE asset_id NOT IN (SELECT id FROM investment_assets)").run();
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
// Rasin Sazeh Android APK 3.4 (native offline sync for a killed WebView),
// embedded like ICON_PNGS and served by the Worker at /rasin-saze.apk.
// Built with android/build.sh (aapt2 + javac + d8 + apksigner) from the
// android/ sources in this repo; keep the bytes below in sync with
// release-manifest.json's /rasin-saze.apk entry.
var APK_3_4_B64 =
  "UEsDBAAAAAAIAAAAIQAUQzB70QUAAAQSAAATAAAAQW5kcm9pZE1hbmlmZXN0LnhtbJ1XS28bVRQ+YzuJQ+y8GsizaWmeTRrHpSmk" +
  "BaomblBd8rDstEgsoI7tBKuJbexxQhESFcoaseySRReoG7pCrPkFLFmw6LJSu2aBUOG7Z85krseeakpGn+fOued853GfCVKYQv1E" +
  "Bo3RcSfRB+T8RQyn3Q2MAbPAErAO3AW+Bh4BvwFPgb+BAdhdA3aAb4AfgMfA78A/QH+AaBkoAQ+BX4CnwEtgPEh0E0gBnwImcAw8" +
  "BB4DfwKzIfgGHgF/AdfbiA6BJ8BLYLsd3MB3wE/AM+B6B9FnQBU4Bn4FXgBInwaAaWAVyANtZNIXVKADQH3tU5Z20N7HV4iKlKMy" +
  "lbhdQo+l9QZV8K7iq0g1PEXRCUP6FfrK6DPRzkPWBas6+1DSIlpF9NTQc4r2IMnC0qTb3Jdqwao0oxLFLmR7lACXstoTnihblCgD" +
  "f/foDnM4MXXRYYMkgd88Z+Hu2TzJ7xQdMWMe8iPwluHZpCQkFc5l44SjF19ZcKhYTM8IsqjmPnOtop2DTh1Mql5V6H6JryK3rHrV" +
  "uNeuYo3S+FWj0Yco6syksyTYi6q2+sX4QlrjyiSgWeDoTB4Xk7a53rtcxxx0O/Fdhr7KNHky0n3cOgB3kRlaZzXsQ8uudUmrbB5t" +
  "VbM1jqjKmZiin+b87FGNIc8yHhPyArQK0LJGTPHEwG6xKo6PJIoUZ3SIr7xoKp4NaKjxXBFfhzwP7/NKj/G4m8KdgbQErVtg2RE/" +
  "mxxDUaqWPYk2hd999qr8BOgi7xVBugSbJR7JNLRr7PksmLPYPwqYu0TtDVmreZBtiqyD53ie8ynyzBh0SWK8DqpoHfG7AElOqwnR" +
  "ZJNFUZsrsYYoVLW38GzT56jsFmqWwr63hu81ugGukdfi2kCtk6gcIfNX21kVLWAFqfl+H5J12N6GbYJuwncaHDNNHK32nxjsEnjW" +
  "UOsMstjk6D9BLmn6GN8ZfK1wPkQTPhlXOYsbsL4FnlVmUTHdgTzBTMM+mRLwvcG2K7Aa9WmlvG+zlZUN0ZRPyxTizfBobvKoJrFG" +
  "khyFam9BmgHbeZ9saXhX+SaR+Ro4Xz1X1I6ndrB914pRM9093s5+E8OKK2NXyPG6qkNS4nlV4b1y3IdWjNeoWpGVpn1gDqvFxFOh" +
  "q7SIpwYG69xTazTWVAfL2yIz38O7yvvSYtOqjDbM5wWJwBSvYeYv8e6h7E1e2RXZv7N8bhANca1UXXa5Kgeob5158h476uvYOOda" +
  "uEVdrDOocXft4BOkyno5toycnCoLnInyW2dLoh6tz+te4GjU+JwgemCEuX64jRkGEACCQDvQCwwBo8AZIBJAGxgD5oEK8AD4Hvg5" +
  "aBjPQ4bxArjQZhhVoAZca1e0vaiT2puJ/sXf23jH1TfkTzS5+nuHz84B6pA7YJzvOVY/rkm9YZF1Aaetq1TwtMgGNL1zIntT7pBK" +
  "b0z6L+EdE1lMZEsuW9W+rMm6Jd51Hhcn3vcl3oAWb6dmNySyqIs/KDVxcykfy5KfLb8qPgzNR5B3DSuH8xqf287mi/jgmxa+aY0v" +
  "4sEX9cE3K3yzGl/Ug6/bB9+c8M1pfN0efD0++OaFb17j62nBt867oyO/0mLMFd854bPnXo8z5v2k+XBzKR9/yFy15RfER6fmgxw+" +
  "pBL8VskM3pMtv+P2umrQC7BetxaLesf51tws62uwDbFtvyuPON/IHL2A+HhLkxmwVXmZfPdw8joreYVctRuWHIZF1tYitrAj6/sx" +
  "ZOlFNFmv1HKSz2fH50Xxaf/Zc2Ra0znjMUcmJa5JbfzcdjbfjCZf8OCbEr4pjc9tZ8vdOdhydz2V/7syn235svgPuvyPiv9RkYXE" +
  "v5LNtKi9Pm/d/LbfuA+/I+Jj5H/4jbfwq9bkZU3+nseaHBQfgx7zyp4vyz7myxUf82VC/E1o8bvtbPmyx/i687LX0Yea/F2PdTQk" +
  "/oc8ahrn/3sINyhLb1FkHa662LG4fdpy914VdJ3x9llueJz9/wFQSwMEAAAAAAAAAAAhAHaBsn2QCQAAkAkAACIAAgByZXMvbWlw" +
  "bWFwLW1kcGktdjQvaWNfbGF1bmNoZXIucG5nAACJUE5HDQoaCgAAAA1JSERSAAAAMAAAADAIAwAAAGDcCbUAAAMAUExURfb19erj" +
  "1ufZwczMzODCkL6+vbi5ua+vrt6LKceGNaelpaKhn52bmpaTkouHhYOHi916GcJ4ItBjDL1eEqV0RqhkLJpaIIZaNHt5eHFtbXJn" +
  "ZGhmZ3dfTnVZR2NgYGJaWsNNAKFPEalBBKEzAIxRHHxMLYM+DIIvCmZRQ2BJQFNTVFJMTVlCOVswFGcoClMnC0hISkZGRkhFR0tA" +
  "Pj8/QD47O0M0LjY2OD8yMUArIzIwMDEpKisrLCopKycmJ3gdAWIaAlceBVkWAUwfCU0YAlAXAUoVAU0RAT0jFzgcC0AVAzcWBkIS" +
  "ADUSA0AQADkRATMRAickJCkhHSAgISkcFx4dHh0dHhwcHRwcHBscHBsbGycYESsUDCkRBiIYFB0XFCETDRoaGhkZGRgZGRgYGBcY" +
  "GBoXFBcXFxYWFxUWFhkUEhUTEhMUFRMTFBITExISExISEhESEhEREhEREREQEBARERAQERAQEBAQDw8QEQ8QEA8QDw4QEUIOADMM" +
  "ADAOATALACwOASkOAysMACoHACYNAyULASMKACYIACIIACQFAB0MBh0KAx8JABwJAhcMCBYKBhcJAx4IABoIARcIAxwHABkGABcG" +
  "ABUHAxYGABUGABQHAxEODQ8PEA8PDw8ODg4PDw4ODw4ODg0OEA0ODgwOEA0NDg0NDQwNDQwMDBEKBw8HAxEGAg0GAhIFABAFAA8F" +
  "AQ4FAg4FAQ4FAA0FAQwFAg8EAQ0EAQwEAQwEAAsNDQsLDAsLCwoLCwoKCwoKCgkJCQkJCAgICQgICAkHBAcHCAcHBwcHBgoGBQYG" +
  "BwYGBgYGBQoFAgcFBAUFBgUFBQUFBAQFBQsEAQoEAAkEAgYEAwQEBQQEBAQEAwMEBBYCAA4BAAoDAAsCAQkDAQkDAAgDAAgBAAcD" +
  "AQcCAAYCAAYAAAUDAgUCAgUCAAQCAQQCAAQBAAUAAAMDBAMDAwMDAQMCAgMCAAMBAAIDAgICAgICAAECAQIBAQIBAAEBAgEBAQEB" +
  "AAIAAAEAAAABAAAAACrW7c4AAAZLSURBVHjajZZ5PJR5HMcfKxI16yjlFhZhqTSRYyI5klCxIlc6SCklTTt2c5VzRc6lNUlaKQ3N" +
  "KnotW63dqSb1lKMnR0uZLUtN4ak0U/Ps75nnGcbr5bXb94/n/Ly/x+94vg/EpMcdiI3ZuztqR+SOiG1BgYEBAQGBW7YEBgWBw5Zv" +
  "AoK2RURERkZGxRw4eJgODBID+3Bg+7bI2Mrm3zkwgvDFhsBczo2WqtioHRE7o2JiSaC8PCH+YGzM7p076RwUm9FQDiMqcm9sHJ3O" +
  "PHIEKqfT4+Ni9+5mIjOKRcQJOYMDjHIGE6REPxy3f1/rzM6Fwk/kFecAABLoYoB+MH5m9xNjIyNDIxNkkHI6M4FRAVUxGIwZ9cI/" +
  "xkba2vsHB3nPheIH3UDPrICqmYw4zrSsBeAgEAiEFy42FhaGnMjOyyOr4cYnMCuhqsrDNdJ6IG8VO/jEazwRkunpklLYd+k29uI9" +
  "eNTCqMABBn+a/lGEoyPNf/+ti429xzc4m1i6rS/Mbfv0Bk+LX1FZCf3MbJ6WeiXNwdHBjmpjZ78p2MrSUN/AxGr9qc5/iJctFXgN" +
  "XCk5x8aGtnGzo50NdQXV2uIrdQUFZQNnz+y2F8RruKIKqq5EpfLZYWZmZr5s2YoVVCrV2nShyixolpplYi2PHFq0uho63yxdwPal" +
  "tkv09LS0tHTNloMIc2Z9McvAOaV9SDJ9zQC4MTWg77CIpUZqRuoLF+poamhoaM6nLFBVM3Fh9V24TUpaz0M1kyWIRG+xXUtVDN2d" +
  "LY3V1Reammtpulgam1j5Fl7pJGvAuDVQDTylfz4GAIPvk7KysnytjI3Mbdd5fG21vuDUJZHEKQIARKIf5Q38vWu5ir67T2LiiTpW" +
  "r7G2zVYPD4+TJ2t5byUEvwZqJqdNNDb0tONJGADWeB9NSi/K6THStgv18/P7sbafNyQUTQHEqIomhgY72L1h5gr6a7yOpqblpBcZ" +
  "aTvsCfPzY4Xk1Y4MkwRaA10nAOHwYEdDXU/4EgB4J6WmpqdlqWs7HtoVFlrwQ/ZxniQptIUEQICBa/VlxVsB4O6TlJGalnxssbbj" +
  "6ejo0LSC0rqOweF3YgK9Dt0QiAOM8vobWAX5Wy0UDL4/muG1NtE3abEOrXLPnuiUnCLWtYEhIoRgEgAZscuKMrdaqxge9XF19fJy" +
  "c1fT2cg89G10cnp+6S99vNHpwFsA1JcVZAbb4RPn5u3muma1qs7G04e+i/ZNyymp7+CNCiXAe/HuHeZ1sFkFOeGOC1QNndY4AcOB" +
  "KvpZHChl95MRQA2t74mUeH811ZUV59IsVJSVVfUNVzs5qZluPs88F70hLb8MB8QR0FaoFSWL7muoKy3J86fZms6fA7aBvomahf+v" +
  "Z85F+6YXsxoHeGMiErj5ehJgFaWlpoSEh9qv1Jk/f46y2ir/386crSkpYV1tfzZE7Ag8Ap+ch/6m+tKcVF8fL+8NwX6rbK1NV9pv" +
  "bjlza7Cprr6xf4jICHw1SQCEGGxns4rzUxJ9vFxd3TyDQ/1pNps5XYNNbPbVPt6wkFxLHIiDSNZSW0Nt4fGezNREH0+3tV4+qdmh" +
  "P410XmlgX77Y+ew1ufheAYDcD6LX2EvMxZhi0ZOWkZF1LDExOTmzpL7v2uWLfRj2cXI/TAHj2CLZjZus5fWehAf7rfTI7/VcnB1+" +
  "Mi/3Kdam53CzmgRgDnSH2KJ8zExeV1ZDUdG6dp7tPA3KR81Vp/SUsLmblusqKcpTFmFE5lwudIdoIwi2SH6ZjNZcRSUKNFdGkZIr" +
  "4/fBVkYLoshBs5fJLZpHAOgdLsT9U3wpEMQqympozKbJyc+Tp8iFbpLJxawh2S/llJTkZc0oJPDqzn0I5k59+fxlqeTVyxeKMrKQ" +
  "LssqBb8zl6EJxHnAMAzBMJeYCQEfBV7Gn3fd67rX2TXykWpmj60ztuJ3oajkU4TeBwBolbBU/8NEQpFQODExNgruXks3ASIAAJCH" +
  "8OOZGhC/GwXzPyGl58OgIwMAgeE32GcYCj8EYogPDshd9DP13QAAHR/E4P+fng8/wl0jEAqIxwB58J9BUEScD/ingFCcAAh8F0EF" +
  "M6sFQC72jyshwQcCwfN6iPBRFBVIGbgF/yj46BDycRTCH44DBOnuRvAhFtsDgIuHj5BKfm+AHv0XxPFnyfNAGncAAAAASUVORK5C" +
  "YIJQSwMEAAAAAAAAAAAhAMGiAO+YEwAAmBMAAC0AAQByZXMvbWlwbWFwLW1kcGktdjQvaWNfbGF1bmNoZXJfZm9yZWdyb3VuZC5w" +
  "bmcAiVBORw0KGgoAAAANSUhEUgAAAGwAAABsCAMAAAC4uKf/AAADAFBMVEX///////j9/f329eno5dne2M3Uy7nrp0Wuraz3kA3y" +
  "hBHKjCi+gTHldQ2+cSSSjoyKhYSOfGqoby94b2XUXgapXx68RgSnQwqNWTeOQQ9pX1pfXV1zUURnST5oPSlVUlFTTkxOSkhUREFM" +
  "Q0JEQ0NPOzZEOzg8PD04NzekLwCQJQB/JgNtLxBxJARuHQBaLxhYJQ5cHQNZGABOFwE8MCxCKiAzLy0wMDEuKys9IxUvIh1FFgI3" +
  "FworKywpKSonJiYpIBwhICAdHh4lGxcdHBsbGxsaGhoZGRkYGRkjFhIdFxQaFhQYGBkYGBgYGBYYFhUXGBgXFxcXFBMWFhYVFRUU" +
  "FBRJEQBCEQA+EAA3EQE1DwE3DAAwEAIwDgAtDgAwDQAvDAAuCwApEAYjEAkpDQEpDAAlDAInCwAkCwAiCwImCQAiCgAhCQAXEhET" +
  "ExQSExMSEhMSEhISERIREhIRERIREREdDAUeCQATDw0WCgUeCAAcCAAdBwAbCAAZBwAZBgAXBwEXBgAVBgASBwMSBgEQEREQEBEQ" +
  "EBAQEA8PEBEPEBAPEA8OEBEQDxAPDxAPDw8PDw4PDg8ODxAODw8ODw4ODg8ODg4NDxENDg4NDQ4NDQ0MDQ0MDAwLDAwLCwsKCwsO" +
  "CAUKCgoJCgoJCQoJCQkJCQgJCAkICQgICAgHCAgOBwMLBgQHBwgHBwcHBwYHBgYGBwcGBgcGBgYGBgUFBgYYBQASBQARBQAQBQAP" +
  "BQEOBQIOBQEOBQANBQEKBQIGBQQFBQYFBQUFBQQEBQUcAQASAwAOBAEPAgANBAEMBAELBAELBAALAgAKBAEKBAAKAwEJAwEJAwAJ" +
  "AQAIAwAHAwEIAgAHAgEHAgAGAgEGAgAHAQAFBAQEBAUEBAQEBAMEAwIFAgIFAgAEAgEEAgAFAQAEAQAFAAADBAQDAwQDAwMDAwIC" +
  "AwMDAgICAgMCAgIDAgACAgABAgEBAgADAQACAQECAQACAAABAQIBAQEBAQABAAAAAgAAAQEAAQAAAAEAAABynl1eAAAQU0lEQVR4" +
  "2u3aeVxT6bkH8JTdhWVkDYgsso3gguxhk6KsYqWyKyKbIAQGFEJZBxDB4h24Ha4pIFKpTMto02o6CsiAE0G2YRHBYtQMzSDaONOg" +
  "RLgJd+jp8ybRJMphmJn7uZ/7h6/AB4Wc7/k973Pec06OhC/+DwfhHfYOe4e9w/5XsOqqioqK7KzMjIzQ0PTQAweCg4KDg3x99/r5" +
  "+fr6+OzZs3v3z98c8E+7d+/x9Q3aHxTkB78eHHzgQEh65omsrPLycthaRXkFHlaJrBOZGR+kh4aEgBW0P9jX19fPD0nC4ePjG+Qb" +
  "BGM/bBztgc8e2IHde3x8/YL2+u2HVwQFHwgJzcwEDKTTiMPDqgHLPnECJQs5IMT2+/ns8QkOPVHd0ExjsDhcPn8Rkww+n8th0Vsu" +
  "NlCzQ4N9ffZCIYRYBkQDrFqorZCs4lRWVmZmejoECw7au9c3KLSWxsFWMTi0+g+C/SAdYB9kCLGKijOQDherqj5TUQ6VzEhHyfb6" +
  "hTawVuEsLYm/edQQ6rdfmCwrG6TK6urTFdW4WOWZ0xWnTkGLpMOc7U9v5mM/YCCS/8eM4JB0KCNgYFUDuFIZxVhoSGgTf5mtfe/4" +
  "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" +
  "AwEJAwEJAwAKAgAIBAIIAwAHBAIIAgAHAgAGAgAHAAAFBAMEBAUEBAQFAwEDBAMDAwQDAwMDAwEFAgIFAgAEAgEEAgADAgEDAgAF" +
  "AQAEAQAFAAADAQADAAACAwICAgICAgABAgECAQECAQABAQEBAQACAAABAAAAAQAAAACdSw/tAAAFSUlEQVR42mM4hgXU1tTU1oII" +
  "LHIM6AL7Dh5//Pg5GDw+fvTggrn4NfzHBnBrwKL4H7oWBvzqf//+i6aDAZ/yn58+fHj14SeKFgac6n8f+PR+z8Ub9+7df/IbSQcD" +
  "hvp/v4DEr1+/fm/denbVqtzpk6ZOg4ijaECoByrffxDE+Hv/7PTcibHRuatu7tr7/+UPqB0MGOofNfn4VFR3Htp69nRuQrChZXTC" +
  "mimH/779DXUVuob/vX7ePt6eTi6uXimZVpbaGlqGVhmzbr2Ge5wBVf1BV1ffikofTxcnB0d7c31dblZhreDotj0v4VHIgKz+1/8m" +
  "U1NTMxsbBwcnJ0d7I1lRVgZWccvCjfchQfv/K6YGazcTYzUlJSVVU1ugDdyszKzawbkXX/2FpxIGJPX/vv9vstOV0JWRlVVRVFBQ" +
  "UJSUlBaXMIzecG3WXqiS/cga/v379r/ZWlQnMthST0ZG1shMSTHK0sDQKnvVnqtQP/w/CtRwHKH+yWegBq3EwsWLF2dZGeiauaVF" +
  "WVjFTl+z6x/M0MezGY49hql/d//2A6AGjcjk/MJlp0+f01N2T4+KipoxdeP9bzAdz4EankM1fHp19/LNRltR9ZCkgsKJyyae0lX2" +
  "rE9JSVuz6cb9V7//ITR8haj/+erelR3nGm2F1YPiCkr7J084qavs3dFYn74+b8qm92+gOr7OZpgP0fD7zb2ru7ecbjDhAmooLC3t" +
  "L1sso+zT1dxYv2LSpLb7MEd9nQvVALTg9oVt61YDNQD9UFxeWlaySFPZp6e9vWHC8rVbrtx78x2s4+t8hgW/wBa8u39j9+YVSxvM" +
  "hbUSCxbHheVnFWiq+PV2draWTF6++cLtVxArfsE1vAH6YN2yJen2otoFyeHhcXERkRIqFb1d3a1F/UvX7rx2/x2qhm9ADduAGlrc" +
  "QREXkRQRHhIgBtbQkV0+efW2K/ff/YZp+AHOvW/uX96xYcXSNh9pEZ2gkICAwEB/MaPUvq6+jqyyyWt33IDaAPTD/h8QJ92/fn7L" +
  "utVTfM1FhUXENXT8AwIkjKpm9wI1lE9eB9IAtuHrfob9X6GevrZ7y9rV06p93YykeLi4RNT9Jcxr5oA0TFy5+ezt+5/+QTUsfAHX" +
  "sHl5f2lJXku9l7ORJA+3sIRH9bzevtkrV28+c/H2K0iOAGqAJA1gPNw4v23t5NKc5Lj4hIw0Dzd7E2ev6rm9R+6d37Lt7I1XEBf9" +
  "/3oQlpZ+v7t3ccf6lUtLCpNjwsIjYjMb6ipcqw8+vHd+x44zl+6/+Q1NSwdhqRVoxeHdG1dNOLUEaElMWFhccumk+p4PV/fs3rF9" +
  "69UnL6CJ79lBeH749+L/x/+heoLmp8rKyxeXF2YXFS05te3ShU2bLv3//weeHw7Cc9yX//IsqSn2HGqX2jLTnaOWnovVnNSyZtq0" +
  "B/8Pq3kvnA3VcByeRZ//N+VQZVHg5bXfJOAmIC/4R9FjjRrff/5UW1U+Xg5Buf+P4VkUouPxfzkOGyYlfl4+QUZ+Jl7BaUwpv9wY" +
  "lRgE2Rg4bdjlBCAakIqZX786eVkU5Dl92TkEOATZ61KYpv23Z2ATYufj42AzFYRqeIZW8lWzOEFZH1/yMrIxqp62KgHxzJh8f31F" +
  "Kvmgdjz/CjTly5OHR+4cvnXn/R9HU6//sXpWz098/Tr76H/UshVRln39/+/3v9+/f/789A7Ie4FcCaBowFJf/X7+9Csw/n+iqcdS" +
  "A+EEhOo4HLU1wzEidRBZT2M2BlBaAr+wq/71FXdb4/nXr19/IQEg9/lj/K2Z4yBw4vFjYJvmMYj5GE0eAOFXnPqtrZxpAAAAAElF" +
  "TkSuQmCCUEsDBAAAAAAAAAAAIQAd8j8eYw8AAGMPAAAiAAIAcmVzL21pcG1hcC1oZHBpLXY0L2ljX2xhdW5jaGVyLnBuZwAAiVBO" +
  "Rw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAADAFBMVEX////+///9/fr39u3p6OLq0KLMy8rJuqfulh6vrq2cmZj5iwfd" +
  "hya6gjyGg4PndQ60ezfRZAq+VAqmdDegazqaYiSZVil7d3ZwbWxxYlthX15+UjhlUUxVVFRPTE2qQgeJPQqfLQCIKQRrRzRvOhBy" +
  "LwttIwVWR0lYQT1KRkdKQD1TNy1IODRSKhVVIwtBQUQ/Pj4/PTw7ODc3ODk8MjA2Mi8zMzUvLy83LCguKysrKyw5JBsuJiMoKSon" +
  "JiYlIyMhIiN2HQBoHAFfHAFWGwFWFgBLHAdNFwFLEwBEEwA8GgouGhFAEwAyFAg/EAA3EAAzDwEvEAQlHx0fHyAeHh4mHBcfGxoa" +
  "GxsZGRkYGBgXGBgoFAseFhMkEAgYFxgXFxcZFBIWFxcWFhYVFRUUFBQUExMSExMVEhISEhMSEhIREhITERERERIREREQERESEA8Q" +
  "EBEQEBAQEA8PEBMPEBAPEA8OEBIQDxAPDxAPDw8QDw4ODxAODw8ODw44DQAyDQAvDgAvDAAsDQApDQAqCgAmDQImCwAiDAMkCgAh" +
  "CgAiCQAiBgAdCwMeCAAdCAAcCAAZDAYTCwcYCAIaBwAZBwEWBwEcBQAXBgAWBgAUBQASBQATBAAODg8ODg4ODg0NDg8NDg4NDQ4N" +
  "DQ0MDQ0MDAwLDAwLCwwLCwsKCwsPCAUKCgoQBgMMBwQRBQAQBQEPBQEOBQIOBQEOBQANBQEKBQIQBAAOBAANBAENAwAMBAEMAwAL" +
  "BAEKBAEKAwEJCQkICAgIBwYHBwgHBwcHBwYGBwcHBgYGBgcGBgYGBgUFBgYHBQQFBQUFBQQEBQUEBQQJBAAFBAMEBAUEBAQEBAMD" +
  "BAMJAwIJAwAIAwAGAwEEAwMDAwQDAwMDAwICAwIXAQALAQAIAgAHAgEHAgAHAQAGAgEGAgAGAQAFAgIFAgAEAgEEAgAEAQAFAAAD" +
  "AgMCAgMCAgIDAgEDAgACAgADAQEDAQACAQECAQACAAABAgABAQEBAQABAAAAAQEAAQAAAAIAAABDmyfyAAAMHklEQVR42p2YCVhT" +
  "VxbHXwOmAsomCIIsoiggm4IgIqCiKIiICxgMFBRRoUJJByuZUpYgIcgWioAgTCOlooBQhq0Iok0dUo0WTS1oY4WhTZuBdlKdNJrQ" +
  "9M15L2QRtVrPly/bu/eX///cc+57Lwg1jUJJPpJ4OOHAgfj9sVGxsSRSFIlE2rNnNxa7du9SBv559x4SaW9UFAx7K3Z//IHEpCPJ" +
  "lFQKFgiAkpOTMFA8Btq7F6fsIUXBwITDicnJ+DAYkwgj9gGDhEVsbFTUvmkQhfIuDqJQUpKPJCUeBEH7AETaE5VwZoDDE6HPiynR" +
  "t5wB1sF9UaSovfBLBxOTpn8IU0SlUjBSQvz+/bGk2OQBPvrS4A+k7iPtw0C4Iuq7lGMKUEpy0uGE+PjY/Swe+orB+zh+34HDiUdS" +
  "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" +
  "1O2bNzEWny+VSl/0b8IjEUZRFA9uCuI7kQiBKRjqPvb5Dk8VqpF8ZeCLC/7h2G3FsW+Vh4CDgXDOfczhHd4dCJ6i2L/Ce4iLryeX" +
  "d+sr3q0bPI34mq+O74D0f5VjT8OguRzSAAAAAElFTkSuQmCCUEsDBAAAAAAAAAAAIQBGLHffSSIAAEkiAAAtAAIAcmVzL21pcG1h" +
  "cC1oZHBpLXY0L2ljX2xhdW5jaGVyX2ZvcmVncm91bmQucG5nAACJUE5HDQoaCgAAAA1JSERSAAAAogAAAKIIAwAAAPUs5ikAAAMA" +
  "UExURf////38+PDu5+LYvuC+grm3t+yiGeiUHNuHINt1F6OgnpuFbalwPXZxb9lVA7RaHrlBA5RXMJJCEW1eWG9SRG1IOWw7JVVT" +
  "UlFNTE5IRk5BPUFBQk06NEI6ODw7PDg3N58wAY8rAn8oA28nCG0dAFkvHFglD1sbAlkXAE8WAD4yLTMzMz0pIC8vMC0pJ0EeD0YX" +
  "AkQUADAfFzEXDSkpKiYmJiQiIiIdHB0dHRwcHSMZFRsaGhkZGRgZGRgYGRgYGBgYFxcYGCEWERkVExcXFxYWFxYTExUVFhQVFRMU" +
  "FBMTFEwQAEIPAD0RAD0OADcQAjcQADcNADEPAS8OAC8NADAMACwLACcPBSkMACUMASgLACULACMLASkJACYJACMKACIKACEJACAJ" +
  "ACEIABYREBISExISEhISERIRERESEhEREhEREREQER4MBR4JAB4IABwIABYLBxoIABYIAxwHABoHABkHABgHABcGABYGABQGARIG" +
  "ARARERAQERAQEBAQDw8QEQ8QEA8QDw4QEhAPEA8PEA8PDxAPDg8ODA4PEA4PDw4PDg4ODw4ODg0ODw0ODg0ODQ8NCw0NDg0NDQ0N" +
  "Cw0MCwwNDQwMDAsMDA0KCQsLDAsLCwsLCgsKCQoLCwoKCgoKCQkKCgoJCQkJCQkJCAgJCA4GAwgICAcIBwcHCAcHBwcHBgcGBgYH" +
  "BwYGBwYGBgYGBQUGBhYFABIFABEFABAFAQ8FAA4FAw4FAQ0FAQ4FAAoFAgUFBgUFBQUFBAQFBQQFBBcDAA8DAA4EAA0EAQ0EAA0C" +
  "AAwEAQwEAAsEAQsCAAoEAQoEAAkEAAoDAQoDAAkDAAkBAAgEAQgDAAcDAAYDAAgCAAcCAAYCAQYCAAcBAAUEBAQEBQQEBAQEAwQD" +
  "AgUCAQUCAAQCAgQCAAUBAAQBAAQAAAMEBAMDBAMDAwIDAwIDAgMCAgICAwICAgMCAAICAAECAQECAAMBAAIBAQIBAAIAAAEBAgEB" +
  "AQEBAAEAAAACAAABAQABAAAAAQAAAOkPpywAAB8ESURBVHja7ZwJWFRnlvcLCKIgsq8qCAjILhSgjdsIatwQcQHEBUQxblCyb4KN" +
  "E+huAvK1dIsJPTJpHE3TURJZGrVBLUAEZBMUCy0NAbQrdgPKFFNFmtw5570FSFUpV5P0M9/zcAzFWvf91f9/znnf995bYf31/3yw" +
  "phCnEKcQpxCnEKcQpxCnEKcQ/w8hpqenpkAcPXL48IHQ0ND1a9evX7929erVq1asglixfOnS5cuXLVu2dOmSJUuX/IKOxYvpx9fj" +
  "F6/HkqVLl64gsYwcBmL16g/Xrjtw4MDhw4ePJCcfwTFh4OSUFAaIaQTxyIFDhwBx/fp169at/RAQV6xYuRIQYaylhBBjHFF+TERc" +
  "uWL58uVLAXElHAsRP1wbeuDAIWCE4WDI9BREPMpUxSNHjkgQ1wPhhygiHncFjQhioIqj44Oey1cQYVbjwPiCaL3hN7+gUZcsXbYS" +
  "yJYvA9JV/0aOBX+5LpSoCIhHYdCPU0i8K2LoqIjkpcMoAEgEXL5qbWhKTl5BYQVf0NcnElGyIRL1CQQVRRfzc7NSDqz7cNUy1H/5" +
  "ylX4SlesWPWaimBvGmh44p0Qjx+BXDwUegAZCeLqFcuRcQUos3xdWl4hv496t+jjF+alrFsFrw0VplX8cH1oKDJKEvEkU0Q6FwHy" +
  "8GF4kWD1WuLdiuUg4rKlq5Pz+e8IR43AP4mw/IK0tSvB85WIuBYRDx0+coR2ODUdZTzBCDEtPR1e0PHkI4fB7FHEVStXLl2dcvFd" +
  "xZMj5xdpq5etXE2XC4ooQUxNR8QT6ZMjZhLE9JQjx49PRFy2Nlfwo/loPQV561Zi00HEw4cIYjrGyZMAOjliRlpqKmZuMjKi0evW" +
  "YkmvXJsveg+iH97wc9Hn61evXbtuXMWTBDH9RCozFenUOIIqHjiAXQci9w0O/3PkNXVkvpT50fjvROfWIyHm4nFw+WRqSho8QmUz" +
  "R0xOPk4aDzbvtalvLJERGSARxQiRovhZMLuE0iKic/CRyhAx5XXEQ+D0unzqJw4JacEhWsRkYEtGIVPS0j5hkIvpEhWhe0O5HDq0" +
  "7kDRj6ERi0VijGE5/lMVx0OPH8dpLzU1Ne3kCZAxI4uR0ZJkxM4IKqb/iDoeFgsHB4XwgY9CsSxlX/ah48Rn6CJQpPCZAWIWqJic" +
  "nDI6w4TmiN7fTgTspeNZL8EUy2Ru7vFUoiHMaqlQ1hmfMEFMB0SUHpLx+KEz70s4MgK69ff29HR1dZGPnh6glKPkZ8dTU5EPgxni" +
  "aTIDYgKnHD9+OPu9CQFwsLene/D+/fvtEB337/O6AFIolGb84exxlDAFAQGRgdE5mRnk7xHxSMb7zne/xQTs4XVdj+A1t7Y2N7e0" +
  "tLS1td/n9QoHZcwW5aZm4JR7Ij2NIWJ2RgYRHdeZgvftKfs9hD1dvPaOWv/62qrSOyQ6m+/1Xr8AjCNSfbUvOwOn3BRIyIwsJog5" +
  "WemjiEWMO5zUT4TUfs/h9vbm+ojbVfVhTtyoEm7Zbc/S5mqXC1g00s+roLsIpiJTxHRi9KH892vKI5RY+C3lGdFZW93qH8ZNjPT3" +
  "d7oVy/V3qu90cRq6D0UjUzMFyQQwPYMpYkZ6Gs5GnzAvFdEE46DX9PI6I2pr6v39i2NjODE+Tk5sjhOnKjGstbm9q79/kCAOD48/" +
  "PycV8IiIjHIxC2RE5SveCfC1vYFY2Nt1v60+icsNs4/m7A0K9PGx2mblE5+QyK1pamm/Pzwsli4ZfgYdWdkMEE9nZ2dhm0rJYw6Y" +
  "uzpfTGOOwHfiQUJYU5pU7O+0Kyhg63Yfbytvqz27jrGjqmpqmzsj9l//+wglioh4zaaCdIKYzUxFYISiZjjvgXgV7nYODq7uH34+" +
  "Qr4XiYeHkZBbnBC7l73Hz8fbwsLC2crKL5C95UpSWWkS2z7iqXCYEl24PmEmBMBPQMRPGCFmISKjWvkB+uZqBwc3NzdXBzs7wLwI" +
  "P/z204j2zpqy4vjIWwE+fpudrbW1LRZYWC/0dnLaFVdaFXFhaEi2OVL/hbWCDjIxGlIWMpeJiC9/oHJcEdDNFcLBztTE1MF93fkL" +
  "np7+3MS4yGCn3VYLF1qYa5tpm2tbWFkvtHS6leDE7mnoIpPM8MQFRRbUCvjHADEHCLM+STk3eXMRvaSK3EwdXEmA1YBoampiYmrn" +
  "usjDM+pW7N59llo2VtbaZvPmaWprzze3trDazbb3v9Pa09XdP1Ywo8t2Kj8dRWSMmHGy4q19emRkRIQe2zm4ubqOMtrZIR+Czp1r" +
  "a2vPZm/x1tcHDTU1Z2lqaJqZmWNG7iiuiYjo7u2XqWmqgkbMmBzxDDH67UuwEVImaa6u7u7uwOgmyUUQ0Q7NNrWznTsHQl/fysLc" +
  "THPGLPinCUJqWyzcvc3fnx1x3TOsV86yDAs1M4NR687KOnlx0kJ+tBiq2M3NnchICB2ADYyGABkJob6WlpbGjOkq06apzJqloWFu" +
  "s8lC24r97Fl7W8/gsMwxC7OwJzObXcDnyc44iPhGOrMd3BYvdh+3GS02MZlNCBFRT0sPGGdM/wBimsqMWfPmW9tY+XD82VFdXYOD" +
  "QzLHFABhdvb/Y2B0zuns9MmW2iLK3dBAXV1dx9AOMREQEnE2HSYmBFFvphYRUeUDJUVFpQ9UZmlqW9j4BnLC/JO6umDhKHvUz8Dp" +
  "nBwmiDnZ6fmTzigOhoBkoAOY6oZ2kJF2o4AYgGhsrKenp6U1E1z+QJHFUlScNkNDW9saEKNaH/C65DRGirqYkXOGCWIuIhZNiug6" +
  "e7aR0WxTgqmmBnKa2JmOEprMNjZ+HVGBxVKgVbS22RLLrW4CRDm5SFVkMUM8mwvNe7K+/ZJyNQJGQ6PZhoZAZKCuCqFuMNtU4vbc" +
  "ORJGGlEBjdacZ25hZekUVXWn5T4gylFRcPoMI8S83Jys37295YyMDKCKhrMdTUFEAwMDQyNj4zFMpDSmZdRFxA+UlLBgZmhqm1v7" +
  "7olOqqkniHJUFIGDObnMEPPftmDFeEG5GhgauOzW1tLTMzbUgTA0NJ47jgm5aKSnq6s7c+bMD0BAaDoq07XnW1n5BMeWlNXxenu7" +
  "hoblHLsgKyeXCeLZM1mFb9dwREyr6Kk1bcb06dO1gFMXKHX1QEwjHQmmkTEwaqkpfaAxawbELCiWjb5Wu4pLk5IuRNynxPJOTlzM" +
  "zj3LSMXcrIq3AgJi/7DbbCMDl+kz5pmZaSPmTMTU1dXR1QXTJZhqurrKSroWZhoaMP9pa9tY6FvuiS0uu9N0PcLJ6VuxvPMnOWcZ" +
  "IYLTgrcTjoi/BcTZBnMA0dx6wYYF5hqIqUEwQU4DYzAdMJWVVC0XWprDzKcJix0Lb299q5Kya/UtPVSn/3V5hxd8xgjxXN5nZwfe" +
  "KuGrge5vhqCiAVFF03yBjbPzxo2AiWrO1NLXRzUNjCDmqqntsLe0hHka1mLaVlaWWzh7E6M6W3i1fxG/4Rxz3mef5TFCfNP5WEL4" +
  "Stjf333/GSDq6COi9YaNmzf7+Pj4+m5aYKGtQTzXn2NsYGRoaDDHxd7SyspK3xworTZasjlxXH92E68hSjwov93m5zFDzP38LRq+" +
  "6u/u7u5qf+Y220RHXwURbTb5+m7fvs1v27Yt+/bt3khjaluCkgbGLvZWTk5W+hZWFvpOflbsKwklrWzPwa5h4RtkLMjLY4CYn5db" +
  "8GZCIQLyeO2d7rPn6uipTEPEjZt9twFiQIBffGR4OIdgTteYA13J2AXCyQmVtHKKdmIXJ13rfNbS1T04MjIiF/Hi2Twm5XIu9+Kb" +
  "EIWDXV0AyOO1dboh4rRpmmbzbZy9iYoBAdsSEuLiIo+FB+/ZvWC6vpGRwVwPgghh6cS+5c++XcZl4+w3MPIGxku5eZ8xqugi+YSv" +
  "YHtMCNtbGjrdIRdpxAXO3pu3byMqImJsZGRM9I5NGjMR0XORh4uli4u9k6Ul+0oxO6y+kx0xxOt/9eoNjEW5TIwGxIo3NOzB7m5e" +
  "R0dHW0tLQ6tExVmACPXiu2W7n5/ftngkjImMiQn21ZhpCIheiIhSAmJxYqJn/dXGhvtdXTSjvMaYyzAXH8knhELp6uh40NTSUldb" +
  "L8lFQLS2cd4EiKDjNqJh9LHo6F2bZkgQveztEdHFhV2VlNRc/pe2dh4PGeXLyM/NO8sAMT+XLw9RPNjfzeN1tDQ1NtZVX709ijhv" +
  "FBFk3AaAkccgOLs2zpipSxA97V1GEblh5XeSStuRsVv4vVxEAaMJMD8/TyCXcBBKuaO1GQhrasqq3Ixoo2F6QURfRNwOcOGccKjq" +
  "HRumz9QzMpy7f5GHl4fHIkT04HIjIprLk+62dPB43b3yK4YZ4rm8vD65xYzNpq2x8W5tTVVpEhdV1CKIUC8bNwHi7t3bEW/fvr17" +
  "9wUQRAPT/R4eXp4eixYRxNJSdj23qbO5BRC7B8XwsmWnl88YqSgPUSwhbAEJq2pKS5K4bia2Y4gbCGLgni179+3bFwKIQQELpqPR" +
  "pvuXeEF4QLh4lCS1si0TG/zrm2Fj0I0nGWVl7GM0AYLRIjk2QzHz2toa71ZXVZUB4hX32XMmIvrtBsRgEkE7tyKisaHpiX/zWuPl" +
  "5emJkFcSuSGWYUNO7Gd1HZ1gtVBOVYv+wAwxXyQrIs4pHW33GqpBw+KS4jhANH4dEZpOYKDPruAgiJ1BgYioZ2xk9yuvNYjohYxX" +
  "4uKK/cNaEy1LWh508PDiwYhYetUIk/QfJkf8XBpxPBHvNdaWXysrKU6Mj41fNHdURVIu2wniTgTcuTMwcAsx2tDu115r9qPViBgT" +
  "GRcf6V/W6sQeamjjdfX2wzQofdpEVHDu3Hshooj3sVTqrlZdA5fjoT+7GI8jEp8RMSAQIgCmGR9ENDQ0/fWaj/avIYye7GhOTGx8" +
  "WGJVlH9bYwt0nv7+V+JX0oh/ZIKYn/9HGZ+JiC1QzOVQKsXx2J9djCVGj6Vi4G6fADr8tvnMR0Qju99/9NFBgujlwd4XHh0dE5+Q" +
  "VFp/525jGzTH/gFgHJFe6uQzUbFAxud+QHwA1VxeAzYnxEVGczhjKgIi8Xn37t3efgRw69Yt3ohojIgHD+zfT9xmBwWHc6Jj4xNL" +
  "ym7XNbaB1d0wx0jLWHCOAWKBNKIYfQYRWyATq0ohEWMiOeH7XObO0dUic7TEZ0D0Bf22bQXCccSjhw8eXLNmPzCy9wSFhKPXxaXc" +
  "O40t2BzlIea/H6Kka9dVl6OIsZHR0KBdsOmo4Epnw0YkhJ6z28J621bUcPNm5/l0Rf/uYOjRgx+tQUh24M7gvZxjkXEJJWVVdY0w" +
  "x3R1D3wv3XYYlYsUImxVSD13gM/V10qRkMMJDw7yMEVE3LtsoEXc52xmtsDZGVZmW7b4LEQV58x1+PVHocnJRw6A2WvYfoFBwSFg" +
  "dUJxadWduy0POtHp798nFwvyz09AfCUmqdhGfE7CWuGEh+wKcjG11aURydSyZ/t8M+tNvpu9nTfY2Cx0XjhfBYwGxNDDyWnJR48e" +
  "RMSAPYQxvriEW1NHpph+oVhKRoa5eF5KxYFegth852o5NJyYaBBx1x4XE1tdPdheQSr6+vrtXmA233e7NwlnmwXW880Q0djht6Gh" +
  "R5PTUj4+evBD9vaAgJ1BeznRcVdKyqpBRpKM0rPg+5QLGk1Pfs13arhYLNGckKCdezzsCOK8+eDz7k3m5jbbN2/y3rjR2dnGBhHn" +
  "0SoCIsr48dHQ9eztWwMgHcOPxULfKa9FRFiT4Sz40yHera3mYlOUIDra6unDVn/+Bl9f8NjXF+RzRpdtFgChOSDqzUHEw4c/TktO" +
  "PnpwPXvLVpAxOORYHCBWSRAHoHmP/OhyeYXbUh60xbvVV0lBx4DROwM9HB2N5xDEBWbmG3y9NxL5MKyt5wPiNEAEo9eDiICYfDSU" +
  "vXnr1gCJimXVdRLEV1Jd5/0qeoCscjoa7169do007mMcQPR0oxHNzYASAsWjYz4QmmlOIyr+/gDYnAaQhw9JITZKEL8Xv3u5XJQx" +
  "egCWOV0dbQ21V8vLihPiY2FpHRREI6rMmqVpPt+a4M3HoD+NIjrmHkj+ZdrHaZnAyN4MTu/cy4lEo6vvNrZ0EkSphQQIxADxj1IV" +
  "LcSVGJR0Q91V0rrjYo5xOHs93d3nzNGepjJLU3OemflozKfDHI3WB6P/cPh42qn0U6cyPx5DjI5NpI3G3i18NXGSHi7I/y8GiAUX" +
  "J6x06NYNiE11IGNpSSI0b9ijeLm7O+pYaUybNm3GLMSEMDMzG4XEctEHo/9wJC3z9KlTpzPT/h0Q/dDoyDhEhNbNuw/bA+HE3cFw" +
  "QcFFBogXpRDJBAjLiKaGWigYYIyPj42JQURbHT0tjelAqQKYNOgopBki2jr+R8ovATH7VNrH/06rGBweHZdYwq2929RBdjBSiCIY" +
  "fXLEL6QRhTi7IGJTXXX1tRKwOiE+/gogujna6qqrzdR6DZOmpBEtbW0d/zM1LRPiN78kKgYEBmG1FHOr7jS1doxuYN4LsW+i0QOI" +
  "CFt8NLqqJCkBo3i/GyA6Otrb6s3EIJR4GW0WQEJSIqK9resfM7JPn87MPPUbREQROTG4Giu/09za0fEQr77IIDLJxYvnJyIKxYDY" +
  "iSJiSSclXomNjom9kuTl7uYGkPb29pZ6WjPVkFKFFhMLaJ6Klr29g+v5zNM5pzNPnfrNLwExYAcQxsEq4lpNbUPTKOLEHSCMzgSx" +
  "QCCFOIDncpqaGmAxBkudyPAQ2OmFx0ZFeC0ikLa2lpb6QKkmERM7kSZBdPvPzNO5pzNPnwYV/QOwJ8ZfKeaWVd2pa2jn3QejpaY/" +
  "RGSkYsFTqfUiQSQVDYjx0Ti5BGzdui1w37Gw/UvcEXLOHEt9QinBVJkxTd/e0cENr1IA4pnTyVlJCbHx8QmJxSWlXGg59zoegoiD" +
  "0jeQ/Z1RLhb+qeAJJVvSHQ+a6+oAMSkh5lhIUEDAFli4+mze7rcnPMxrESpJLu7qaY1SajvZOjq4n88+k5uZfeZM6rmHzVUlxUnF" +
  "JSWlZdW1dXfbeV1dci4ECi5+8QUDxMKCiaedcMXYC2va5rt1teB0Ulw0TIABW5GRLL58dweFeUooMfR01NR0LNn2jo527udPQbVk" +
  "Z2Z9OdjRWFtVWoqENbUoIiB2y15NFXxRWMgE8WKFzCa1F9c6d4mMsJBAqwO24QYAVjcLFy50BsxdYbD2gZg7d469va2xgbGjo6sd" +
  "qpiTmZb3tBe7ahUwlpaVX63FTISm2C97xptfyATxkjQiuZkTZWy5W1tbVlqaCOvufUGg4yijDYaz9zagdHd0QE57RxdHRwcHO/fP" +
  "s89mpxcKv2mH6bO2HDwoqwKbm+51dHV3w2Jx+P0QQcUiSnaDheuxOhimtLQ4DmbAkKBA2I0SryWMsB/w3r4nbD9iOkDHxJti3AvO" +
  "ZOY+HXrYDg5UV5dXVZVfLb9W29RCbB6Qc43tMVMVZRDJNP2wo6UONoFJMAOCjiFBOwJIQiLjKCRS7ouMWLPYDW9FcLBbXJB6fqin" +
  "HQlrq8sxrl6909RI14r4e9lToDA6A8SiwsI/S9/3DAUDiLwHMFIVpHxiXOyx8L1BpPXQQo5Twg7Qb1980q9WuTmYmi4peDT08GH7" +
  "PQlhDXxAw2nrAMJuefcnU0WXipggAqPMSR36/GIHGQoZI4+Fc3b5+wcGjELSmFg6zt7em7cGcq6U/nbJ4nxx78OO9nuNUGfg8LVy" +
  "UiqNsIDo6u0nhNInxi4XMkK8dEkakZw0wW0gygjpWFLVWX+Fw+Xe2glCQmkjJd2AMODrLbDADuLc4sKqsLGhAReaJKqB8C4h7Op+" +
  "JU9E0aWiywwR+yi5J0Fh0XihrramtN5fQ0O72EjHOGZXEJ6q8/NDTOQEui3At9UPdnuBO0Jii2Guq8O5nRBWo4bQb+jltrzLlJdg" +
  "cCYV/edCeefjYUnW3d5DXairK+10goVspxJLuX5XeEgwbAcD6fNhGH546ikwgLMzcCcsDuNK0d2rV2tq0GRoNy3tXTz6hJPci72F" +
  "zHLxcmGh3AsvA4OV1HkT6vrVq63+2toW9coKqvVhnHCADMYTn3sCITchdu7cGbTjltUWDhCGxyaVldGVDBLWNjU1X4fo6up/w2VK" +
  "fiGzii66VCh7+Qo2k+JKykuZpU49uFBdT1HPuMosQIyMDgsDzpC9e4M5t27twvPIQcE7Yi1UNHaF7Ao7FptYUpoUdQEIa4GwoY5c" +
  "KP+mW/jkhdzryRWFhcwQiwq/lFXxlfgJ5arEYrFUTzx7sEhZ2XEIEDvD4iK5nVxQ6wqH46GjHh0cEhISvGsHF/ZdW2K49XGRCaVJ" +
  "8HpQwusNLdc7KQd1dSOq/w2XeiloJoVfMms6MvUC7fuJyF2RpajIYim5D7uzWIaUEkuVioriGqsbJXLVlNSHdFiKnjHhnJCY2zGc" +
  "29pOxdFzVdU6o5JaHNXVL9TXNvYMXR/6raoCvkjqhLKyHSV7470Ixr5cNDniZUSUUy8v+pRZirN/oQyMn+5XVFBHxOGoKBSztRMe" +
  "hhwVWHO4YeFXbNXDoo/dvhJWr8pSqi2NogD9mwtCdSVVarESi7xIgxeKLB2KL6egwcIiZrlYKOfplB1LwYAS/reaAiioCDkJWE8j" +
  "ojqVFdRbgUb12wgllk5r2LHbyizlxMjI2LBOHQVFj+oIgbqCct+n/1BlKf9KiaWgvu4EPI9SgpcoOwafKSJUdKHsFeknlAFLkaKe" +
  "UgLEQ5MBharvjEJBipXwa6ilzrDbtgrwKTIhIarVmMUyosopgKN4+NfoAhwJv0dMWcSKoqLLjIy+jIwyBSegjFCDk6vUFVgGEkRF" +
  "w0XuaiyW8nodBQXFuS7A/iysUw1SsiopqSSpFZxXsltkgL9bYqjAUmApmlC/yzdRZKnJRxQRQmaIl+Uko4haR+7xw4cjfYioDoMq" +
  "YPqzFPFRAX5j2xkBaancGlVWVpZU74I/VmSxJI94c5uSEvytgptILqIA+IqYqPhV0eVLf/qTrNMCyHsSCobUE1TihBI9Ovmkig/K" +
  "Dy+UIuKziPLyC0lN7gr0E5TGKOnnG1DggposIh8zsahickRICJgoZZ2GgpmtqqysrOpAUQYKkIADWer4rcl1dWVVQ8pIVVl1f9Nf" +
  "LgyD/17UnTt3qiB5FfAJOn/GvzP4SB2/gSe4UpQ75rM0oqiCaMgEseJr0LFQzj1Zo41MTRnMWjI8uk/swYcL+NBZW38B/Gcpm3h9" +
  "+qmXkaKCIvmbbqnj6KiCoq4yfVFQ9HVR0dfMEIHx0iV5d7YJBH19fRf70FR16onw2y+v37t3/d5DnHc78KGhra2h/ffoqyJJWpbq" +
  "P7/4IeJTKuL508qbL28+f9H3sk9QJFAm7Vumc/O//roCB2eECIxFRW961xWUtqKyEfWCfgOd5L6dh3jnCSwEeR0NQ25Ko1mn/Om9" +
  "p/4ztJ2mW1D95MoALm/4oLOiWtH/SGdSXxEhrKhgjvjojTcIPsmiqBcj5FI/Uvb08F6PBuo/dFShdDFBexsoi2kqGtNUIsavPIuo" +
  "9SY58lY5l//KFJEvYbz8ljev9Qno22KE5I2S3SBmD6iJ/3i8znvPcDXTiw/f9Hb/oG31SMNKPDDx5I1AphpFFaPBAPFmxdcYRRWT" +
  "vY2J7GmEQrFwAN/QCXrC3hjfkPjNl/e+Ger95qvK7v6BAfEP+CbpCReARAI5KzH+uyDCHxPEosnfAzgipkOIMdgPMTjYj7j45QDw" +
  "4T2tsAcQTv7u+DHCSiaIN8hrgSY6PPmbOsc4hbiTlcSgUDwab7p/TToejSE+YoJIGP8KMjJ/oyImJmJKRB3HG2H2/DGbYXRGiHzJ" +
  "M756t7d7jhGNiBmzTbT5MQxdyRBR4nbF+7/x+F0Cq7mSKMhnriLGY9T9X4KIpj1+D8SbRMYn/wJCwbjLzBAFo4i01YJ/CeGNGxU3" +
  "JOM+YYAoGNPxJiTIVz83498rCCJmFnw8f85/F0Ri9ldFPy+j4BE2EImEAMjIaIxxRBDy6c/qMnYPHEsAfIj4hCGigP9kvGa+4v9c" +
  "vUeEefj4MUF8Lnl4yhRxVElSNJWVfT8LYR8twePH/NdCMDli33dSkHiYIr74ZzG54vEN7Ido8XMaUPBuiJKUrESzK35qIfvIjExP" +
  "y8/pD3pQBoh9feOI5LXRTbzoUd9P6jG9aBhr2E8EfxO8A+I4o0RIUthFXz36+/BPCQguj6fh38ZGZIj4OqTgyZiSMNn894/me0lP" +
  "eGQ+eXxjrEok8eIFM8QXfa9nJJHyxtiKTtD3/j1I1CfgV/yVTkD+eCE/HyX8DgafHFHUJ4kXUow3Km/Qi6YKmBCA85/vBPcDHFcw" +
  "vkHhj1ksGBNQ8N0LAUNEkWgMc4LZyFmJMz6fUPJBCsE/8K9eikj884fX35wsGj0MeYUAVFEJz4P2cPMGv1LKXUnQYzJAhPifly/7" +
  "BsjRRyGfj5kylj3jkowqQ+c/Lv0eVVaO/74S/xt79lgNSwMKvvvuH++AOCrii1G/n+McDy3ob2MrDFJB+IAsN2lE/o3HKDGf/4j/" +
  "xrjxmKaTInzR9w+6CBgggmu0hCQdJYxP+DTi83FCoLtZeZNeaFTehAIdF5eelPDLypvkR0Bc+doz5SgIg7z47sULZohT/6PNKcQp" +
  "xCnEKcQpxCnEKcQpxCnE/78Q/xeuGaOvIVOzdAAAAABJRU5ErkJgglBLAwQAAAAAAAAAACEALZ9zJWcNAABnDQAAKAABAHJlcy9t" +
  "aXBtYXAtaGRwaS12NC9pY19sYXVuY2hlcl9yb3VuZC5wbmcAiVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAADAFBM" +
  "VEX////+///9/fn4+PPw7uPn1rfPzczQwaa9vb3ooUGwr66enJr1jxDvhhDEhDSXiHzndg+3ezbXZgnCVAerdzagdT6lbDifZCGf" +
  "WCqAfn98eHd1cXB4Z1ZoZWSAVjxmWVRaWFhTT1CxQgWeRAqOQw2fLQCIMAhtSjxvPxxvMwxyKQhXSUtURklaQ0BLSUtLQ0NUPTdK" +
  "PDdRMSFWJw9BQkRBPz4/PT1AOjc7OTg4OTo6NTI5Mi80NDUyMjI6LSo8Jx0uLi4vKCYrKy0pKSooJycoJSQkJCWDHwB0HgFtHgFi" +
  "HwRjHAFhGQBTHwlUGwJTGQFUFQBMFQBEHQw6HQtCFwRGEwBCEwA9EwJCEAA9EAA4DwA3DAAuHxgoIBwsGRAvEwcpEwk0DwAxDgAu" +
  "DgApDwUzDQAvDAAwCwAtDQArDQAsCwApDAAnDAEoCwAmCwAhIiIfHx8iHh4dHyAiGxgbGRkjFA8dFhQZFRMVFRUUExIhEAkZDwsT" +
  "EhITEA8RERIREBAQEBAQDw8OEBIPDw8ODg8NDg4kDQMjCwEkCgAjCgAiCgAgCwMcCwQgCQAcCQIXCwYUCQUPDAoMDAwLCwsKCwsK" +
  "CgoJCQklBwAfCAAeCAAdCAAcCAAbBgAaCAEaBwAYBwAYBgAWBwEWBgATCAQTBgEUBQASBQARBwMRBQAQBQEQBQAOBwQLCAUPBQEO" +
  "BQIOBQEOBQANBQEMBQEKBQIICAcHCAcHBwcHBwYGBwcIBQQGBgcGBgYGBQQFBgYFBQYFBQUFBQQEBQQgAwAYAgASAwAPBAAOBAAP" +
  "AwANBAENBAAMBAEMAgALBAELBAAKBAEKBAAKAwAKAAAJBAAJAwIJAwAIAwAHAwEIAgAHAgEHAgAIAAAFBAMFAwEEBAQEBAIEAwIG" +
  "AgEGAgAFAgIFAgAEAgEEAgAFAQAEAQADBAIDAwQDAwMDAwEDAgECAgMCAgICAgEDAgACAgABAgADAQEDAQACAQICAQABAQEBAQAC" +
  "AAABAAEBAAAAAQEAAQAAAAIAAADAeqg1AAAKIklEQVR42qXYB1xT+R0A8CdgyhBlKQLHFriIjAgiSwyyBWQoMowyZQpoGQJ6HB6C" +
  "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" +
  "r6SX85EW15EnqJJ5jouK43oXuXcu31wCwF0alHlknmU3mlkniVg7fnx7cm9ucWFcYF5eelM+aFJMWFNSVU9Ov0MCnEIMnzMCjC0E" +
  "dEoyeToSeSsIeiQBWkpGWUQ9S0lJTENAXDsrTDo0YikPTygWQ0NDQT8/Qjs5Ojs8QDUyNjU2MjIzLy8wOSwmOSUdLS0uLickKior" +
  "KCgpJyUlIyMkcR8BaR0BXRwCWBcAThsEThcBTRMARxMBPR0PLh0VOhUFQBIAOREBPRAANhAAMg8BIx8dHR0eIxoXHBwcGhobGRkZ" +
  "JRcRJREJHBcUHBMOGBgYFxgYFxcYFxQRFhYXFRYWFRUVFRQTExQVExMUEhMTFBIREhITEhISERISExEQERESEREREBERERAREBAR" +
  "EBAQEBAPDxASDxAQDhASDxAPEQ8PDw8QDw8PDw8ODg8QDg8PDg8ODQ8ROg0AMgwALw4ALwsALA0AKgwAKwoAJw0CJgsAJgoAIgwD" +
  "IwoAIQoAIgkAIgcAHgoCHggAHAgAFwsFGAgBHQcAGgcAGQcAFgcBGgUAFwYAFQYAFQQAEwYBEwUAEgUAEwQADw4PDg4PDg4ODQ4Q" +
  "DQ4ODQ0ODQ0NDgwJDA0NDAwMCwwMDgsKCwsLCwoLCgsLCgoLCgoKEAcCDQcEEQUAEAUBDwUBDgUCDgUBDgUADwQBDQUBDQQBDQQA" +
  "DAUBDAQBCwQBCwQACgQBCwMACQkJCAgICAcHBwcIBwcHBwcGBgcHCAYFBgYHBgYGBgYFBQYGBwUEBQUHBQUFBQUEBAUECQQABgQD" +
  "BAQFBAQEBAQDAwQECQMBCQMACAMABgMCBwMABAMCAwMEAwMDAwMCAgMCEAEACAIABwIBBwIABwEABgIBBgIABgEABQIABQEABAIB" +
  "BAIABAEAAwICAgIDAgICAwIAAgIAAwEBAwEAAgEBAgEAAgAAAQIAAQECAQEBAQEAAQAAAAIAAAEBAAEAAAABAAAAq2pVOgAAEu9J" +
  "REFUeNqtmglcU3e2x++wKMiAWksQJCAgm7KJgOyrgCDgAlFrcUFFAeE9XkumTJVFAoiyCMimQ4oU/PAsm0VkD0wzatSJoFFBbVop" +
  "LYZCG3xpYAIzzH3nfxNqbnBpOz2aGELy+/5/55z///7vvWL0pASI2Jjow4ejDkRF7YuM3AOxO1wWO3bs2I5i61b0eBnbZbEjPHz3" +
  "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" +
  "srFL/5cEAOYJ/KeIcJd76xZP+FvlUf5l+ZGJIsBLBF9Wa+59/otfVQyJEOWed7+/n0fS/+oHTEImEP/ro186EfnCXwKRgLhs6Zyv" +
  "7MP54X8tFGISieQnecZD4iN3pRDZWH4kPiCU/Bw//UP2+ac/LwP9MHgUX74cK/E1BPiHFCD8WgZ4+HOT9c+v6rLol/179+WQZRnh" +
  "SuUfvpT/Co2fAExLx8f/ihgV0WEyBIyKe7e/XybNky28BPhV8YBPCuHX8Ef4/9ZCdz3zydw2AAAAAElFTkSuQmCCUEsDBAAAAAAA" +
  "AAAAIQC6Z6AoVTUAAFU1AAAuAAAAcmVzL21pcG1hcC14aGRwaS12NC9pY19sYXVuY2hlcl9mb3JlZ3JvdW5kLnBuZ4lQTkcNChoK" +
  "AAAADUlIRFIAAADYAAAA2AgDAAAAvv7d3wAAAwBQTFRF/////v78+vr59PHl6tec4sVu864t9JYasK2pq5Jz7nEJwXgwm3JRdG5s" +
  "x1QLt0ACkFItkTwQcVdNb09CXVNPZkY3azkiU1BPUUpJSkZFS0E+QUFCTDozQTo4PDw9OTk5NjU2li0BgCcDcSgJbh0AWSwZWx4F" +
  "WxgAUBcAQTAqNDAvPCgfLzAxLSwtLSgnSBwJRhUBRRMBMyEYNBgLKCgpJiUlIyEhHh4fJBwYHR0dHBwdGxsbIxkVGxkZGRkZGBkZ" +
  "GBgZGBgYGBgXFxgYIBYRGRYTFxYWFhYWFRUWFBUVFBQUExMUEhMTTBAAQBAAPBAAORAANRABNw0AMQ8BMQ4ALQ4ALw0ALwwALgkA" +
  "KA4DKgwAJwwBKAsAJAsAKAoAIwoAIQoAIwkAIAkAFhEQEhITEhISEhIREhERERISERESEREREREQERARHgsFHgkAHggAHAgAFgoG" +
  "GwgAFggDHAcAGgcAGAcAGAYAFwcAFgYAFQYAEwYBEQYBEBEREBAREBAQEBAPDxEQDxARDxAQDhARDxAPDw8QEA8PDw8PDw8ODg8Q" +
  "Dg8PDQ8QDg8ODg4PDg4ODg4NDQ4ODg0ODQ0ODQ0NDQ0MDgsKDA0NDAwMDAsLCwwMCwsMCwsLCwsKCgsLDQkHCgoLCgoKCgoJCgkI" +
  "CQkJCAkICAgICAgHDgYDBwcIBwcHBwcGBwYGBgcHBgYHBgYGBgYFBQYGFgUAEgUAEQUAEAUADwUBDgUCDgUBDQUBDgUACgUCBQUG" +
  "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" +
  "3y+fv5vgn98pv96nc3DpCdz+Gzv/nn+9nr/+E1t8ogNMLMiiAAAAAElFTkSuQmCCUEsDBAAAAAAAAAAAIQARL+SoKigAACooAAAk" +
  "AAIAcmVzL21pcG1hcC14eGhkcGktdjQvaWNfbGF1bmNoZXIucG5nAACJUE5HDQoaCgAAAA1JSERSAAAAkAAAAJAIAwAAANCYEooA" +
  "AAMAUExURf////7/////9v7+/vz8+PPz8/Hs1tjX1uvIb/ezKbqzpumjLu2UHL6TS5iWld5+H91oCqh9R6VmMt1WAblSDphYNJZO" +
  "JHh1dW5gWXFWSllVVHZLOF1MRVBLS0xHRrM+Ao88DpguAYkqAnM+KXQvD3ojAW8gAVlANk0/OkZDQkY9OVozI0g0LFkmEEolFUBA" +
  "Qj89Pj06OTg4OTc1NDkwLDAxMi4tLjMqJisrKzkiFy4iHCcoKCUlJSEgIGgbAF0ZAFIZAVEUAEcXA0UTAUQQAC8bEjgTBDsRADUQ" +
  "ATkOADMPADAOAC0OACMaFh0dHRwcHBsaGxkaGhkZGRgYGRgYGBcYGB0WExcXFx4RDBYWFxUVFhYSERQUFRMTFBMSEhISExISEhIS" +
  "ERESEhMREREREhEREREREBARERIQEBAQERAQEBAQDw8QEQ8QEA4QEg8QDxEPDw8PEA8PDw8ODQ4PDw4PDg4ODw4ODg4ODQ0PEQ0O" +
  "DjsMADEMAC0NAC0KACsNACkMACkKACYMASYLACQLACUKACIMAiMKACEKACIJACIHAB0LBB4JAR4IABwIABwHABYKBhgIARkHABcH" +
  "ARkGABcGABYGABQGABQFAA8MCg0NDg0NDQ0NDA0MCwwMDAwLCwsMDAsLDAsLCwsLCgoLCw8IBQoKCgoIBxEGARIFABEFABAGARAF" +
  "AQ8FAQ4FAQ4FAA0FAQsFAhAEAA4EAA0EAQ0DAAwEAQwEAAwDAAsEAQoEAAoDAAkJCQgICAgHBQcHCAcHBwcHBgYHBwcGBQYGBwYG" +
  "BgYGBQUGBgcFBAUFBgUFBQUFBAQFBQQFBAkEAAYEAwQEBQQEBAQEAwMEBAkDAQkDAAgDAAcDAAUDAgMDBAMDAwMDAgIDAxABAAgC" +
  "AAcCAQcCAAcAAAYCAQYCAAYBAAUCAQUCAAUBAAMCAgQCAAMCAAQBAAMBAQMBAAMAAAICAwICAgECAgICAAECAQECAAIBAgIBAAEB" +
  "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" +
  "Pz9APDo7OTY2MzQ2NTAwNisnLS0uKikqNyQcNB8VKicmKx8aJSUlIB8fHR0daBoAXBgAUhkBURQASBcBRRMAQxEAPBIBLxYLOBAA" +
  "Nw8AMQ8ANQ4ALQ4AIRkWHBsaGhsbGRkZGRcWGBkZGBgZGBgYGBgXGBcYFxgYFxcYFhcXHhURIBELFxYVFxIRFRUWFBMSExQVExMU" +
  "ExISEhITEhISERISEhIQEhERERESEREREREQEBERERAQEBAREBAQEBAPDxARDxAQDxAPEA8PDw8QDw8PDw8ODw4NDg8QDg8PDg4P" +
  "Dg8ODg4ODg4NDQ4OOQwAMAwALA0ALQoAKgwAKAwAKAsAKQkAJQsAJQoAIgwCIwoAIQoAIQkAHwkAIAgAHQoCHQgAHAgAGwgAHAcA" +
  "FwkDGQcAFwcAGQUAFwYAFgYAFQUAFAUAEgUAFAQADwwLDQ0ODQ0NDQ0MDQwLDAwMDAsLCwwMCwsMCwsLCwsKCgsLDggFCgoKEQYB" +
  "EQUAEAUBDwUBDgYCDgUCDgUBDgUADQUBCwUBEAQADgQADQQBDQQADQMADAQBDAMACwQBCgQACgMACQkJCAgICAcHBwcIBwcHBwcG" +
  "BgcHCAYGBgYHBgYGBgYFBQYGBwUEBQUGBQUFBQUEBAUFBAUECQQABQQEBAQFBAQEBAQDAwQECQMACAMABwMABgMABAMBAwMEAwMD" +
  "AwMCAgMCDwEACAIABwIABwAABgIBBgIABgEABQIBBQIABQEAAwICBAIAAwIABAEAAwEBAwEABAAAAgIDAgICAQICAgIAAQIBAQIA" +
  "AgEBAgEAAQECAQEBAQEAAQAAAAIAAAEBAAEAAAABAAAAmQM9gQAAO3xJREFUeNrNvQlAk1fW/5+/YgUpLgiIQkVcUHZRwaUqCKjY" +
  "qtV5XdBW68qraKnSKZZBEVFEZAdRsNphWkYIYBFZZJ/SVloLikQBbRRQKBb4w6QMZZJUzO+cc5+EYJO4TPtOr1sASc7nnu9Z7n3u" +
  "E3gHfH33cGO3186dO7du3QJj86ZNmzbDeHvD2xs2bFj7P2vZWL16BYzVq1a9BWPF8hXLl6+APzhef+4x4H/jE6xYsWo1DPxr1YrV" +
  "axVj3YYNb7/99ubNW7Zu3bptJw6vXd670FAf+O0Df+2Gxzzf/fv3cwBo/84tDGAzAmza9Dbav27t6rVr1pD9q/D1VrxF9uNYLh+v" +
  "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" +
  "8AA+CMLwhAwXYMQRhitj+AD37//GfTMS0rnclpbhi3gfABgPGxoaG1taRD5PU+x48+YN/oeWlpbGf/+noeHf76XgPQHu338A42fy" +
  "4fsGMhrJaAGstwb9cmPDz98/eHu8589/bwAY72iiB3n154eokX6h4ecHDfAXvvIQPmn4d0PD+//wkQCgDdHQAPIePhSohy8avkfF" +
  "P6OBaNv83NAzfga8kfnBIwUg8KaG73HmUeL3OME4HnwvVP19L8DI/dCRBKApvn8IDiIYD0EzsUfDvx82PATzgGFG+Of9f33Jz68i" +
  "HO+IAAAAAElFTkSuQmCCUEsDBAAAAAAIAAAAIQA6tzFs3AAAAMABAAAlAAAAcmVzL21pcG1hcC1hbnlkcGktdjI2L2ljX2xhdW5j" +
  "aGVyLnhtbIVQTWsCMRB9Y7QGP6CHHgQ96kXQQPFQvPS3xN2oi7pZsmt7rH/Dmz/Ff1YnkrXLQvGFx2ReZt4wEZC4EkAY4QLgBQGs" +
  "LfCHLnPInDDfmZ9MKWOnv/Vqb9Dv61hnRfJlZklkU7TbOo2dTWJ0Oisd7TbOHlOfrK0zIZlOt0WRLZXKo6056HweWuaRPSid7ZQz" +
  "uSptTiTR45lnIgK9YsD3BvOX4WPL56yPK7oHr4E3PiV8zQdHUakRoYZCTStE/ybvP0E/Isys95V+zYrefOJHaDz86n2itlu5A/2z" +
  "8w1QSwMEAAAAAAgAAAAhADq3MWzcAAAAwAEAACsAAAByZXMvbWlwbWFwLWFueWRwaS12MjYvaWNfbGF1bmNoZXJfcm91bmQueG1s" +
  "hVBNawIxEH1jtAY/oIceBD3qRdBA8VC89LfE3aiLulmya3usf8ObP8V/VieStctC8YXHZF5m3jARkLgSQBjhAuAFAawt8Icuc8ic" +
  "MN+Zn0wpY6e/9Wpv0O/rWGdF8mVmSWRTtNs6jZ1NYnQ6Kx3tNs4eU5+srTMhmU63RZEtlcqjrTnofB5a5pE9KJ3tlDO5Km1OJNHj" +
  "mWciAr1iwPcG85fhY8vnrI8rugevgTc+JXzNB0dRqRGhhkJNK0T/Ju8/QT8izKz3lX7Nit584kdoPPzqfaK2W7kD/bPzDVBLAwQA" +
  "AAAACAAAACEAXDH2BKgAAAAsAQAAHgAAAHJlcy94bWwvbmF0aXZlX3N5bmNfYmFja3VwLnhtbG2OwQrCMBBEJ01tK70I9SDi0aMF" +
  "D579Av9BYppiMaYFU1Hw4J/rLqQo4oRhwzD7WIkMKwEILPAAkCCIsg0+GpML8py8Jm+5m1TtWTUOaWpu2vaVQRzXjTUoirq3tjwo" +
  "feq7UrfOG+eR50755mr2l7vTVO2UPzL7KTK6AojEBEue5FeQpP+U3iDu7GjGXx0ROlHocIbAIa4ceKOwxxlPSazZH9aQ/97xBlBL" +
  "AwQAAAAACAAAACEAzd8MkucAAAAwAgAAIgAAAHJlcy94bWwvbmF0aXZlX3N5bmNfZXh0cmFjdGlvbi54bWytkL1qwzAUhY9/YgUS" +
  "cIYGOnQsdDJ0LXTKnC0PEFTphoq6crDlkG55mL5nc5VK1Jhk6xEfFx0OlyNlmOI5BRI84BvgW1ACvOJPJfPEvDArZs1sGMnM56pu" +
  "el29SfXR77FcaulkRUfXSuVMY6u2r6lDWWo6GEUV+7bbUYui0M2nNBZC0FHVvSbk+c7UhNnMSmcOtO2+rGJzL907Tsn00i9NFnj0" +
  "k/kJ4rq44xMVM9kggysZ/458kMlDJg0Z7/kdk9+/ySbBEzyL4PmZ8a77K7uiP+4R+xUDP73RT/xjP3Gj37hH9Md/fAZQSwMEAAAA" +
  "AAAAAAAhAPkqk80MCwAADAsAAA4ABQByZXNvdXJjZXMuYXJzYwAAAAAAAgAMAAwLAAABAAAAAQAcAJgDAAATAAAAAAAAAAABAABo" +
  "AAAAAAAAAAAAAAAoAAAAVgAAAHsAAACrAAAA1gAAAPsAAAArAQAAVgEAAHwBAACtAQAA2QEAAAACAAAyAgAAXwIAAIcCAAC6AgAA" +
  "6AIAAAkDAAAlJXJlcy9taXBtYXAtYW55ZHBpLXYyNi9pY19sYXVuY2hlci54bWwAKytyZXMvbWlwbWFwLWFueWRwaS12MjYvaWNf" +
  "bGF1bmNoZXJfcm91bmQueG1sACIicmVzL21pcG1hcC1oZHBpLXY0L2ljX2xhdW5jaGVyLnBuZwAtLXJlcy9taXBtYXAtaGRwaS12" +
  "NC9pY19sYXVuY2hlcl9mb3JlZ3JvdW5kLnBuZwAoKHJlcy9taXBtYXAtaGRwaS12NC9pY19sYXVuY2hlcl9yb3VuZC5wbmcAIiJy" +
  "ZXMvbWlwbWFwLW1kcGktdjQvaWNfbGF1bmNoZXIucG5nAC0tcmVzL21pcG1hcC1tZHBpLXY0L2ljX2xhdW5jaGVyX2ZvcmVncm91" +
  "bmQucG5nACgocmVzL21pcG1hcC1tZHBpLXY0L2ljX2xhdW5jaGVyX3JvdW5kLnBuZwAjI3Jlcy9taXBtYXAteGhkcGktdjQvaWNf" +
  "bGF1bmNoZXIucG5nAC4ucmVzL21pcG1hcC14aGRwaS12NC9pY19sYXVuY2hlcl9mb3JlZ3JvdW5kLnBuZwApKXJlcy9taXBtYXAt" +
  "eGhkcGktdjQvaWNfbGF1bmNoZXJfcm91bmQucG5nACQkcmVzL21pcG1hcC14eGhkcGktdjQvaWNfbGF1bmNoZXIucG5nAC8vcmVz" +
  "L21pcG1hcC14eGhkcGktdjQvaWNfbGF1bmNoZXJfZm9yZWdyb3VuZC5wbmcAKipyZXMvbWlwbWFwLXh4aGRwaS12NC9pY19sYXVu" +
  "Y2hlcl9yb3VuZC5wbmcAJSVyZXMvbWlwbWFwLXh4eGhkcGktdjQvaWNfbGF1bmNoZXIucG5nADAwcmVzL21pcG1hcC14eHhoZHBp" +
  "LXY0L2ljX2xhdW5jaGVyX2ZvcmVncm91bmQucG5nACsrcmVzL21pcG1hcC14eHhoZHBpLXY0L2ljX2xhdW5jaGVyX3JvdW5kLnBu" +
  "ZwAeHnJlcy94bWwvbmF0aXZlX3N5bmNfYmFja3VwLnhtbAAiInJlcy94bWwvbmF0aXZlX3N5bmNfZXh0cmFjdGlvbi54bWwAAAAA" +
  "AiABaAcAAH8AAABjAG8AbQAuAGIAbwB4AGMAbwBsAHUAbQBuAC4AYQBwAHAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAEAAAAAAACEAQAAAAAAAAAAAAABABwAZAAAAAQAAAAA" +
  "AAAAAAAAACwAAAAAAAAAAAAAAA4AAAAeAAAALAAAAAUAYwBvAGwAbwByAAAABgBtAGkAcABtAGEAcAAAAAUAcwB0AHkAbABlAAAA" +
  "AwB4AG0AbAAAAAAAAQAcAMgAAAAHAAAAAAAAAAABAAA4AAAAAAAAAAAAAAAZAAAAJwAAAEAAAABUAAAAXwAAAHQAAAAWFmljX2xh" +
  "dW5jaGVyX2JhY2tncm91bmQACwtpY19sYXVuY2hlcgAWFmljX2xhdW5jaGVyX2ZvcmVncm91bmQAERFpY19sYXVuY2hlcl9yb3Vu" +
  "ZAAICEFwcFRoZW1lABISbmF0aXZlX3N5bmNfYmFja3VwABYWbmF0aXZlX3N5bmNfZXh0cmFjdGlvbgAAAAACAhAAFAAAAAEAAAAB" +
  "AAAAAAAAAAECVABoAAAAAQAAAAEAAABYAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAIAAAAAAAAAAgAAB0YFhb/AgIQABwAAAACAAAAAwAAAAAFAAAAAQAAAAUAAAECVACQAAAAAgAA" +
  "AAMAAABgAAAAQAAAAAAAAAAAAAAAAACgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAQAAAAIAAAAAgAAAABAAAACAAAAwUAAAAIAAAAAgAAAAgAAAMGAAAACAAAAAMAAAAIAAADBwAAAAECVACQAAAAAgAAAAMAAABg" +
  "AAAAQAAAAAAAAAAAAAAAAADwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAA" +
  "IAAAAAgAAAABAAAACAAAAwIAAAAIAAAAAgAAAAgAAAMDAAAACAAAAAMAAAAIAAADBAAAAAECVACQAAAAAgAAAAMAAABgAAAAQAAA" +
  "AAAAAAAAAAAAAABAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAIAAAAAgA" +
  "AAABAAAACAAAAwgAAAAIAAAAAgAAAAgAAAMJAAAACAAAAAMAAAAIAAADCgAAAAECVACQAAAAAgAAAAMAAABgAAAAQAAAAAAAAAAA" +
  "AAAAAADgAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAIAAAAAgAAAABAAAA" +
  "CAAAAwsAAAAIAAAAAgAAAAgAAAMMAAAACAAAAAMAAAAIAAADDQAAAAECVACQAAAAAgAAAAMAAABgAAAAQAAAAAAAAAAAAAAAAACA" +
  "AgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAIAAAAAgAAAABAAAACAAAAw4A" +
  "AAAIAAAAAgAAAAgAAAMPAAAACAAAAAMAAAAIAAADEAAAAAECVACAAAAAAgAAAAMAAABgAAAAQAAAAAAAAAAAAAAAAAD+/wAAAAAA" +
  "AAAAGgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/////EAAAAAgAAAABAAAACAAAAwAAAAAIAAAA" +
  "AwAAAAgAAAMBAAAAAgIQABQAAAADAAAAAQAAAAAAAAABAlQAjAAAAAMAAAABAAAAWAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAABAAQAAABBAgMBAwAAAFQAAQEIAAAd/////1EE" +
  "AQEIAAAdJxgR/1IEAQEIAAAdJxgR/wICEAAYAAAABAAAAAIAAAAAAAAAAAAAAAECVAB8AAAABAAAAAIAAABcAAAAQAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAACAAAAAUAAAAIAAAD" +
  "EQAAAAgAAAAGAAAACAAAAxIAAABQSwMEFAAAAAgAEESfXTS28EKGTwAA1J4AAAsAHABjbGFzc2VzLmRleFVUCQADIBM2ayATNmt1" +
  "eAsAAQToAwAABOgDAACdvQl8nFX1Pn7uO1sy2SaTrtM2maZpGwpJ042mbVKapilNkzQhSVtIaNJJMmmGJjOTmUmTlqUFS1OgYhUs" +
  "SKtWoWwii1QFREWLioiKiJgC+gVFQUVFREVF/T3n3vtO3iyI/3/6eebc5dz93HPPXWbaFRxylyxbSfaPtLzY9q2L/7P50JKyb37c" +
  "/+Z9fwuJa//0sdef/xRRlIiGti33kv6zI+wWQ4VfCTzjJnoC9Il0olKmU4kOCGA6EZx0YB7R6SEi/wKitl1EO4EosB+4BhgGrgdu" +
  "BD4NfBV4DngL8PYQnQ/UATuBfuAG4G7gW8B3gR8CzwE/B14Hfgu8BYxcRvQK8BrwR+DvgG030TQgH1gDVAMXAUFgH3AQOAocB+4E" +
  "HgQeBr4MPA58A/gO8APgZeD/gF8CbwBvAf8G0nqJZgCLgHJgHbABqAbqgEZgG9AKdAC7gF4gBgwBB4DDwIeBjwL3AM8Cf+R8+4jK" +
  "gDZgH/BJ4AngZwCFiWYBZcClwD7gLuAZ4PdAagR1AuqAMHAdcDvwQ+AdIAsDWgLUAG3APuAjwD3AM8CvgH8Ac/uJKoAu4HrgfuAp" +
  "4A0gJUZUBASADwF3At8DfgPY4kTzgDXADuBa4B7g+8CfgOkJ9BcQAD4E3A38GPgnkDtAVAn0AR8HvgA8C/weSNlDlAdUAj3AYeBz" +
  "wNPArwEaRJ2BJUAt0AdcB5wEvgw8D7wJ/BuYATk9F1gPNAM9wFXAx4DPA98AfgK8CUzfS7QCqALagcuBk8DXgJ8ArwP/ArL2od3A" +
  "CqAG6AAGgOuATwOPAM8ALwGvAm8AbwH2yzGeQBGwGdgOBIEYsB84BpwATgGPAI8DZ4CfAr8Efg38Fvgj8BfgHwBdgXyBVCALmA7M" +
  "BvKBQmAxsBJYC2wEtgDbgFagHegAuoHdQARIAPuA/cA1wCHgeuBTwMPAU8CPgV8AvwH+CvwTSIHi8AKLgDJgA9AE7AVOAI8ALwL/" +
  "AQquItoEdALXAw8BjwLfAn4MvAP8EzD2E2UAs4H5wLlAJbAZuBjoAS4HPgTcDNwBPAB8GXgGeAH4I/BvwHGAKB2YBiwCNgONwKVA" +
  "EOgDhoCDwE3A/cBjwPeBs8AvgLeAd4G0q4lygJlAPlAKbAC2AM1ABDgIfBg4BpwCPg+cBr4JvAD8HPg18CfgP0D2NZBVwA+UAGuA" +
  "TUAz0AbsBq4ErgeOAZ8B7gUeA74DPAu8CPwW+BvwH8D9IehrYB6wElgH1AJbgTagGxgErgaOAseBe4DHgG8BzwFvAO8C7oNoMzAL" +
  "mAesBC4ANgItQCcQA/YBh4CPAJ8C7gDuBR4CfgS8Dcy5Fv0PXAF8EfgN8Fcg8xDRAmAVUA5sALYCQSAM7AOuAW4ETgL3AKeBJ4Hv" +
  "Ay8CvwXeAv4FpA0TeYBpwHxgMVAJ1AA7gd1AArgCuBb4CHAL8BngHuBLwHeAHwMvAa8CfwEchyHrwAJgLbABaASCQB9wHXAcuBc4" +
  "DXwdeBb4GfBr4J+A8zrUC1gIVAJ1QAcwAFwNHAE+BnwWeBB4DPgW8DTwQ+CnwK+Ad4B/ASnXIz8gF5gPLAM2As1AK9AJ9AF7gIPA" +
  "bcA9wBPA08CPgLPAz4E3gLeBvwPOG9BWYDowDygCVgBrgSqgHmgE2oBuIAEMAyeAzwKfA74InAF+DPwaeAdwHMHcBnKBQmAFcAGw" +
  "CdgOtAOXAUPAEeDjwEngQeBrwLeB7wEvAj8Hfgn8BngXSPkwZBWYA8wHioBVwCagCegCDgC3AJ8DHgN+ALwK/Bmw3Ug0BSgASoFN" +
  "wG5gCLgRuB14Anga+AnwO+A9YO5HiIqBamAb0AX0A1cDNwF3AV8Hvg/8FHgFeAdIOUrkA5YDq4FaYAfQBcSBG4BPAw8D3wfOAq8B" +
  "bwJ/Bt4DMj8KfQTMBc4BSoELgE3AVqAD6AXiwFXAQeB64GPAp4DbgXuB08ATwHeAZ4EfAz8FXgF+Ayz+GOw3YDVQBWwGWoEeYA/w" +
  "YeCjwM3AsptgzwBPAxtvhvwB1wBPAbaPIy1wBPgacBb4OzD1GNZ1YANwHpa3ZUAtUAdsAeqBBuAioBFoApqBrcA2YDtwMXAJ0AK0" +
  "ApcCO4A2oB3YCQSADqAT6AKCQDcAE5VgalIIgHlJMP8IZhppc4xgVkk7GaYRwQQimDkEc4ZgthCbJjAjCCYCYbknvTxLmxrLGe1n" +
  "2xmAuieoZ4JaJahDguojqCuCaiGoBsJ0Jkw9wjQhiDNBJAniRRAVwlAThoHQvYRuJXQlodsI3UW3ALcCnwBuA44DJ4BPAjDx6dPA" +
  "SeAzwGeB24E7gFPAncBdwN3APcC9wOeA+4DPA/cDDwAPAg8BXwAeBk4DXwS+BHwZeAR4FHgM+ArwOPBV4GvA10ntK14E/gj8DXgX" +
  "+DvwD+CfpMbc/CvS9I7OUfd9cC/W7tNwl2j343Av0e6nLOHPW9K+YnG/AXexdr9lyfNdCw8LBsuf0N7l2p2C8BXa7YG7HNQGzIC7" +
  "Qrs5/yrt5jw53AH4Nb/Tws/uQou7xOJm/hrtLoW7jMvX9akE0oB1Os90necF2l0L9zrtbtb5pFvyydD5cNocnZbDp+hwds+wuGda" +
  "+Gdq/irtvlTXeaZu+3rtfqtzlKfLws99slm7e3W5Pp3/eu3mtBu0m/t5s3b36rJmkZKH9drN/NWgs4GE5snV9eH883T+Vdp9UPOw" +
  "+4jFbY4dtrl0c5fKn90ndD0X6nyYn+X1Dp2W5eY+zbPUwrNM82wkJTen4d6k457Q/E0W/ibdLtP9rOa52DIWLdrNY92ux5rDd1rG" +
  "aCeNythOSz90aJ612j2ieTos5Xbock33Kxb3G3oc2f2WJfxdK0/nKA+P9YVmucHR8PTgKP8Ui3t2UNW/k0bluVO3sUK7Of8a7Tbl" +
  "+TJL/0Qt7rilbxOWNiYsdU7oPE13QVClHbD054ClPwcs+QzQqMyz25R5dp8XHOVZHlS6b4/O8yXt5jxf1u4y8PxMuzfA/XPtbrC4" +
  "L4b7/7R7J9yvaHcv3L/X7oQlnOv5S+2+AuGvafcRi/tmi5v16q+1m/XqG9p9Ajy/MfOE+7fa/Ygl7VNwv67dz1rq8DLcr2r3a5Zw" +
  "lrFkPS3uNy0871jcN3eOut+zhNu7R93p3aP1n9I92id+C0+hxV3SPVr/Uks4z1kzfJ2FZ5PF3WBxX2xJu9MS3mMJj1rChyzhRyxl" +
  "HbDwHLbwHLW437Xw32oJP2HpH5ZJk+ckeH6l3Xdb8j9tCX/cEs5z9nfmmCL8Te0esfC8YSn3LWtauP9g9qdlTHk9/YXp3jXKn75r" +
  "lGeKxT3b4i7YNSo/5+1S9sMgqb+3tJvn0Z+0m+fR29q9fNeom+fCOyYPwv+s3ZssPDwWpttvcb9rcXPf/kW7ey3hPMfNPBt2KR0y" +
  "pOtZod0X71Luy3UbmecKzeMHngfyoQkXgK4EncP9CG3daWAfo+lqTddAM3UZnIdJOyhusL5S8WvhX0SKnktK5z+t6fc0fUbT70va" +
  "RHMF0zzKl/Q8ukjSRfR7SZfRPoN18nqZ/wWUSQmD29NBPqHa1WawLuyQaynrxPM1/YGmP9T0WU1/QmzLdMh1lek5mq7WdI2kgr6t" +
  "/U8R2wVVsvwNuvwqhM8lRQtJ6d/ztX+lpqWartKU8+E1+WNCrU8f1fQmTW8Wap1mG4Ltiq8JRb8ueF1Gfxq8N9hNPyXeC8ToBVAD" +
  "u4dZku6mbwnl/7ak++k72v+UpFfQ09r/PUnD9Kz2/0jzPyfYfrxK5mejbLILRVcZTD1UKWkWbQC1w5q7ULCNqcp3kJdmCrYb+6Xf" +
  "iRVI0Rk0W4ZPpxKD6VRaJuk0Wq7pCklzqFbSKVQHmordA6dPxa6iFH43dkIrBNNeOiPYDp1J2wTbl32SLx29Nlv6Z9MSg+ksqpJ0" +
  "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" +
  "uRPS79Zn9N5phYY4X54ju++S43wq0+e+Vbt4xGfKGo/Y7aLwLuiOVIx8Kn8q3cF3CbxP26p0SH9Y78V4Hf9Oh7o35V60SYmrltTc" +
  "M/uM10Vs3Saa5+G4DfIEI/lms8O8H5xPrVj3x94PCnqhQ92l+GgB9o/N6+ejlAyeF7MzjOZK9k0X1jL5tlK9spIv6dbNp+bKBeiR" +
  "HFEiFsKWVDlMlzOK00iKNMbYNOtVGr9+g6f1w/62eak0el/8eod5RuIYc0Zivtl7s0PtbXeS+aorQ77kCvsXs4WlTqBtXtjV/Bp5" +
  "NN8/d5h7Z1VPH22Ue+fNeu/s0HPw3Q7zDter7+1go8p6V0JWdc9YbnMXTLjNVbeIG2C5pokldustItfHtMtcnWqvreuT7Gs1JrrH" +
  "9cjyLeHE93bThPUdnqdzsjMzlNGp9lLvd2p2rT41M206zmN2J8nfs1B97KMVHvMt7zfMczNoO7c8q8TqRfyi8XrDu9RnsxnRdbOo" +
  "ZK5PHMX6OVu+9pkjb6+5ptzHhfo3PbjdGbIH7xG8d+CzIc/SNHvyNs95o7zNU+fYPzNPefXd2E8o3xmifJc643Vh9n5EnuUPQ0+H" +
  "SzaLCx2gnjp9wtkGa41vUvlWJ8/ZQzmuW1fzbeoeeZu6h3wudVsKF11l+FzqttTp4lfcPtdz2sd3nXxCnuN6ipZGVcvNM+Z810WU" +
  "n3IJf1NCltKRyjuXVaInNerPQ63CnrlcF9TeKc+dd1Lh38IeP9ujzoHkTQPvYZyow71SEzmb01CDuqT2XWLYjXJjNXqjlF9PJe8Y" +
  "lyTvGPltSuGCEachrg7Jc3/k0nlPWurBY77UbsPn/ri8TbzJnZ7qc/uEL01ptdvTYIWm9Ru+9KnS/3A6tEzTTNF3jzyxfWYJuezl" +
  "kCFzxEzZZ+3jGTalHusaqRZBz/H3ciD1CxE6qG3R38o5ztL/G0F/EMm3Cs2d5u9vfdCpbFXyVPZafSo73Tj5FZRaMo/fPtv5lVkB" +
  "5hSfw85XdMy5LL9pc0j57uhUv03Dr0ENOcfVd6U88PFbk9liLcpaTn4xVdDysH898UvBrHHvsvi9/4vQUOvI45yKAepfl0dLd6Y7" +
  "zVmz3ONGbhhPgVlRkoPcCp3sj/q98nR0qjD2h/0z1feX/DNIfhPIPx0753R7PvG3EfjmJ+zPpgb5tsgnY8L+afw9Ujvf+09VIZ4p" +
  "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" +
  "9x+K38DgY1VKOg01LwtrHVN3Iai746CHchK2WFq15zHMw1KxVdd05V8p/QkAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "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" +
  "AoIBAQDtvTZVa8KmiR3ZLzJLMOuomppd2l4MlyQ2giIejiSSNLIJa+bBmq2/sxtzgzhvENKgGnC94tHORKjzVTGCsa3DvasnIIdu" +
  "EEhda9hlCsLhXmnYCNgyxnTTO4q+bETsdlX+IwtDpwgKlqJlYgSHw/df5tahf+82zheR8+wIKnpW6cxtw95Spp1J2isM3grb7dVK" +
  "q2U64Kace5QkfwppvlOxnzOQ7vNOPNdXAmo9JaiQ8hYkfMBbxUrNHeP7qJKfNEMuTDL/xtrpIrx9NJ8QTDDA7X2ZarVQF4pbJ5qG" +
  "qvOSDyTr3C079ZZqSwfUnI3OxcnEYT3lfeXW6zKwCao2R7yJAgMBAAFOBAAAAAAAAHdlckIAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD4DwAAAAAAAEFQSyBTaWcgQmxvY2sgNDJQSwECAAAAAAAACAAAACEAFEMwe9EFAAAE" +
  "EgAAEwAAAAAAAAAAAAAAAAAAAAAAQW5kcm9pZE1hbmlmZXN0LnhtbFBLAQIAAAAAAAAAAAAAIQB2gbJ9kAkAAJAJAAAiAAAAAAAA" +
  "AAAAAAAAAAIGAAByZXMvbWlwbWFwLW1kcGktdjQvaWNfbGF1bmNoZXIucG5nUEsBAgAAAAAAAAAAAAAhAMGiAO+YEwAAmBMAAC0A" +
  "AAAAAAAAAAAAAAAA1A8AAHJlcy9taXBtYXAtbWRwaS12NC9pY19sYXVuY2hlcl9mb3JlZ3JvdW5kLnBuZ1BLAQIAAAAAAAAAAAAA" +
  "IQDJ9sgZjggAAI4IAAAoAAAAAAAAAAAAAAAAALgjAAByZXMvbWlwbWFwLW1kcGktdjQvaWNfbGF1bmNoZXJfcm91bmQucG5nUEsB" +
  "AgAAAAAAAAAAAAAhAB3yPx5jDwAAYw8AACIAAAAAAAAAAAAAAAAAjiwAAHJlcy9taXBtYXAtaGRwaS12NC9pY19sYXVuY2hlci5w" +
  "bmdQSwECAAAAAAAAAAAAACEARix330kiAABJIgAALQAAAAAAAAAAAAAAAAAzPAAAcmVzL21pcG1hcC1oZHBpLXY0L2ljX2xhdW5j" +
  "aGVyX2ZvcmVncm91bmQucG5nUEsBAgAAAAAAAAAAAAAhAC2fcyVnDQAAZw0AACgAAAAAAAAAAAAAAAAAyV4AAHJlcy9taXBtYXAt" +
  "aGRwaS12NC9pY19sYXVuY2hlcl9yb3VuZC5wbmdQSwECAAAAAAAAAAAAACEAwkEHbDQWAAA0FgAAIwAAAAAAAAAAAAAAAAB3bAAA" +
  "cmVzL21pcG1hcC14aGRwaS12NC9pY19sYXVuY2hlci5wbmdQSwECAAAAAAAAAAAAACEAumegKFU1AABVNQAALgAAAAAAAAAAAAAA" +
  "AADsggAAcmVzL21pcG1hcC14aGRwaS12NC9pY19sYXVuY2hlcl9mb3JlZ3JvdW5kLnBuZ1BLAQIAAAAAAAAAAAAAIQAz4RIwRBMA" +
  "AEQTAAApAAAAAAAAAAAAAAAAAI24AAByZXMvbWlwbWFwLXhoZHBpLXY0L2ljX2xhdW5jaGVyX3JvdW5kLnBuZ1BLAQIAAAAAAAAA" +
  "AAAAIQARL+SoKigAACooAAAkAAAAAAAAAAAAAAAAABjMAAByZXMvbWlwbWFwLXh4aGRwaS12NC9pY19sYXVuY2hlci5wbmdQSwEC" +
  "AAAAAAAAAAAAACEAGv5mv8ZmAADGZgAALwAAAAAAAAAAAAAAAACG9AAAcmVzL21pcG1hcC14eGhkcGktdjQvaWNfbGF1bmNoZXJf" +
  "Zm9yZWdyb3VuZC5wbmdQSwECAAAAAAAAAAAAACEAA3WouF0iAABdIgAAKgAAAAAAAAAAAAAAAACaWwEAcmVzL21pcG1hcC14eGhk" +
  "cGktdjQvaWNfbGF1bmNoZXJfcm91bmQucG5nUEsBAgAAAAAAAAAAAAAhAJLPNO7BPgAAwT4AACUAAAAAAAAAAAAAAAAAQX4BAHJl" +
  "cy9taXBtYXAteHh4aGRwaS12NC9pY19sYXVuY2hlci5wbmdQSwECAAAAAAAAAAAAACEA6rAKj76oAAC+qAAAMAAAAAAAAAAAAAAA" +
  "AABFvQEAcmVzL21pcG1hcC14eHhoZHBpLXY0L2ljX2xhdW5jaGVyX2ZvcmVncm91bmQucG5nUEsBAgAAAAAAAAAAAAAhAALxNW1M" +
  "NgAATDYAACsAAAAAAAAAAAAAAAAAUmYCAHJlcy9taXBtYXAteHh4aGRwaS12NC9pY19sYXVuY2hlcl9yb3VuZC5wbmdQSwECAAAA" +
  "AAAACAAAACEAOrcxbNwAAADAAQAAJQAAAAAAAAAAAAAAAADonAIAcmVzL21pcG1hcC1hbnlkcGktdjI2L2ljX2xhdW5jaGVyLnht" +
  "bFBLAQIAAAAAAAAIAAAAIQA6tzFs3AAAAMABAAArAAAAAAAAAAAAAAAAAAeeAgByZXMvbWlwbWFwLWFueWRwaS12MjYvaWNfbGF1" +
  "bmNoZXJfcm91bmQueG1sUEsBAgAAAAAAAAgAAAAhAFwx9gSoAAAALAEAAB4AAAAAAAAAAAAAAAAALJ8CAHJlcy94bWwvbmF0aXZl" +
  "X3N5bmNfYmFja3VwLnhtbFBLAQIAAAAAAAAIAAAAIQDN3wyS5wAAADACAAAiAAAAAAAAAAAAAAAAABCgAgByZXMveG1sL25hdGl2" +
  "ZV9zeW5jX2V4dHJhY3Rpb24ueG1sUEsBAgAAAAAAAAAAAAAhAPkqk80MCwAADAsAAA4AAAAAAAAAAAAAAAAAN6ECAHJlc291cmNl" +
  "cy5hcnNjUEsBAh4DFAAAAAgAEESfXTS28EKGTwAA1J4AAAsAGAAAAAAAAAAAAKSBdKwCAGNsYXNzZXMuZGV4VVQFAAMgEzZrdXgL" +
  "AAEE6AMAAAToAwAAUEsBAhQAFAAACAgAEESfXWztA41IBAAA6QkAABQAAAAAAAAAAAAAAAAAP/wCAE1FVEEtSU5GL0FORFJPSURE" +
  "LlNGUEsBAhQAFAAACAgAEESfXQfhxrwxBAAA3QQAABUAAAAAAAAAAAAAAAAAuQADAE1FVEEtSU5GL0FORFJPSURELlJTQVBLAQIU" +
  "ABQAAAgIABBEn12IeBIQ0QMAAGoJAAAUAAAAAAAAAAAAAAAAAB0FAwBNRVRBLUlORi9NQU5JRkVTVC5NRlBLBQYAAAAAGQAZAPQH" +
  "AAAAIAMAAAA=";
var worker_default = {
  async scheduled(controller, env, ctx) {
    const task = runExternalBackup(env, "cron");
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(task);
    else await task;
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // Canonicalize percent-encoded / dot-segment paths that target the owner-only
    // personal ledger so encoded variants cannot bypass the owner check below.
    {
      let decodedPath = url.pathname;
      for (let i = 0; i < 3; i++) {
        try {
          const next = decodeURIComponent(decodedPath);
          if (next === decodedPath) break;
          decodedPath = next;
        } catch {
          break;
        }
      }
      decodedPath = decodedPath.replace(/\\/g, "/").replace(/\/{2,}/g, "/");
      const segs = [];
      for (const seg of decodedPath.split("/")) {
        if (seg === "." || seg === "") { if (seg === "" && segs.length === 0) segs.push(""); continue; }
        if (seg === "..") { if (segs.length > 1) segs.pop(); continue; }
        segs.push(seg);
      }
      const canon = segs.join("/") || "/";
      const lower = canon.toLowerCase();
      if (lower === "/__personal" || lower.startsWith("/__personal/") || lower === "/api/personal" || lower.startsWith("/api/personal/")) {
        const target = lower === "/__personal" ? "/__personal/" : lower;
        if (target !== url.pathname) {
          url.pathname = target;
          request = new Request(url.toString(), request);
        }
      }
    }
    if (!url.pathname.startsWith("/api/")) {
      if (url.pathname === "/rasin-saze.apk") {
        const bin = atob(APK_3_4_B64);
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
      // Preview channel files live under /__preview/ and are served ONLY to an
      // admin session that turned the preview channel on; every other request
      // for them is rejected right here by the Worker.
      // Owner-only personal ledger bundle under /__personal/: served ONLY to the
      // authenticated primary owner admin session (never preview channel, no badge).
      if (url.pathname.startsWith(PERSONAL_ASSET_PREFIX)) {
        let pOwner = null;
        try {
          const su = await sessionUser(request, env);
          if (su && su.user && su.user.role === "admin" && isPrimaryOwner(su.user, env)) pOwner = su.user;
        } catch {}
        if (!pOwner) {
          return json({ error: "فایل حساب شخصی فقط برای مدیر اصلی در دسترس است", code: "PRIMARY_OWNER_ONLY" }, 403, PERSONAL_HEADERS);
        }
        const pRes = await env.ASSETS.fetch(request);
        if (!pRes.ok) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", ...PERSONAL_HEADERS } });
        const ph = new Headers(pRes.headers);
        ph.set("cache-control", "private, no-store");
        ph.set("vary", "Cookie");
        if (url.pathname.endsWith(".js") || url.pathname.endsWith(".mjs")) ph.set("content-type", "application/javascript; charset=utf-8");
        else if (url.pathname.endsWith(".css")) ph.set("content-type", "text/css; charset=utf-8");
        ph.delete("content-length");
        ph.set("x-content-type-options", "nosniff");
        ph.set("referrer-policy", "no-referrer");
        ph.set("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; frame-ancestors 'none';");
        return new Response(pRes.body, { status: pRes.status, headers: ph });
      }
      if (url.pathname.startsWith(PREVIEW_ASSET_PREFIX)) {
        const pv = await previewContext(request, env);
        if (!pv) return json({ error: "فایل آزمایشی فقط برای نشست مدیر با کانال آزمایشی روشن در دسترس است" }, 403, { "cache-control": "private, no-store", "vary": "Cookie", "x-rasin-channel": "preview" });
        const pvRes = await env.ASSETS.fetch(request);
        if (!pvRes.ok) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
        const ph = new Headers(pvRes.headers);
        ph.set("cache-control", "private, no-store");
        ph.set("vary", "Cookie");
        ph.set("x-rasin-channel", "preview");
        if (url.pathname.endsWith(".js") || url.pathname.endsWith(".mjs")) ph.set("content-type", "application/javascript; charset=utf-8");
        else if (url.pathname.endsWith(".css")) ph.set("content-type", "text/css; charset=utf-8");
        ph.delete("content-length");
        ph.set("x-content-type-options", "nosniff");
        ph.set("referrer-policy", "no-referrer");
        ph.set("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; frame-ancestors 'none';");
        return new Response(pvRes.body, { status: pvRes.status, headers: ph });
      }
      // Only HTML navigations need the per-session channel check; static assets
      // stay shared so normal users never touch the preview code path.
      const wantsHtml = url.pathname === "/" || url.pathname.endsWith("/") || url.pathname.endsWith(".html") || !/\.[a-z0-9]+$/i.test(url.pathname);
      const previewSession = wantsHtml ? await previewContext(request, env) : null;
      const res = await env.ASSETS.fetch(request);
      const h = new Headers(res.headers);
      if (url.searchParams.has("v") && /\.(js|css|svg|webmanifest)$/.test(url.pathname))
        h.set("cache-control", "public, max-age=31536000, immutable");
      else if (url.pathname === "/sw.js" || url.pathname === "/" || url.pathname.endsWith(".html"))
        h.set("cache-control", "no-cache");
      // HTML is session-specific once the preview channel exists: shared caches
      // must key it by cookie so a preview shell can never be reused for someone else.
      if (wantsHtml) h.set("vary", "Cookie");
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
      let body = res.body;
      if (previewSession && res.status === 200 && request.method === "GET") {
        // This HTML is personal: it carries the preview overlay tags and the
        // preview version, so it must never be shared or cached by others.
        const html = await res.text();
        body = injectPreviewShell(html);
        h.set("content-type", "text/html; charset=utf-8");
        h.set("cache-control", "private, no-store");
        h.set("vary", "Cookie");
        h.set("x-rasin-channel", "preview");
        h.delete("content-length");
        h.delete("etag");
      }
      h.set("x-content-type-options", "nosniff");
      h.set("referrer-policy", "no-referrer");
      h.set("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; frame-ancestors 'none';");
      return new Response(body, { status: res.status, headers: h });
    }
    try {
      if (url.pathname === "/api/app-version" && request.method === "GET") {
        // Public, cache-free shell version so the page (including the APK
        // WebView, where service-worker updates may not fire) can show the
        // in-app update banner when a newer deploy is live. The preview version
        // is returned ONLY to the admin session that turned the preview channel
        // on; everyone else always gets the stable version.
        const pv = await previewContext(request, env);
        if (pv) return json({ version: PREVIEW_VERSION, channel: "preview", apkUrl: "/rasin-saze.apk", apkVersion: "3.4" });
        return json({ version: "94", apkUrl: "/rasin-saze.apk", apkVersion: "3.4", channel: "stable" });
      }
      if (url.pathname === "/api/auth/status" && request.method === "GET") {
        const needsSetup = await setupRequired(env);
        let me = null;
        try {
          me = publicUser((await sessionUser(request, env, { allowMustChange: true })).user, env);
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
        return json({ ok: true, me: publicUser(await markColumnOnly(env, user2), env) }, 200, { "set-cookie": sessionCookie(token) });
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
        return json({ ok: true, me: publicUser(await markColumnOnly(env, user2), env) }, 200, { "set-cookie": sessionCookie(token) });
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
        return json({ ok: true, me: publicUser(await markColumnOnly(env, user2), env) }, 200, { "set-cookie": sessionCookie(token) });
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
        return json({ ok: true, me: publicUser(await markColumnOnly(env, fresh), env) });
      }
      if (url.pathname === "/api/auth/admin-set-pin" && request.method === "POST") {
        requireSameOrigin(request, url, env);
        await ensurePinColumns(env);
        const { user: actor } = await sessionUser(request, env);
        requireRole(actor, ["admin"]);
        if (actor.column_only) throw httpError("دسترسی این حساب فقط ثبت و ویرایش ستون است", 403, "COLUMN_ONLY");
        const body = await readJson(request);
        const target = await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(String(body.userId || "")).first();
        if (!target) throw httpError("کاربر پیدا نشد", 404);
        if (isPrimaryOwner(target, env) && target.id !== actor.id)
          throw httpError("پین مدیر اصلی را فقط خودش می‌تواند تغییر دهد", 403);
        if (!isPrimaryOwner(actor, env) && target.id !== actor.id)
          throw httpError("فقط مدیر اصلی می‌تواند برای کاربران دیگر پین تنظیم کند", 403);
        const pin = validatePin(body.pin);
        await setUserPin(env, target.id, pin);
        await event(env, actor, "auth.adminPinSet", target.email);
        return json({ ok: true });
      }
      if (url.pathname === "/api/auth/logout" && request.method === "POST") {
        requireSameOrigin(request, url, env);
        try {
          const { user: user2, sessionId } = await sessionUser(request, env, { allowMustChange: true });
          if (sessionId) {
            await env.DB.prepare("DELETE FROM sessions WHERE id=?").bind(sessionId).run();
            await ensurePreviewSessionsTable(env).then(() => env.DB.prepare("DELETE FROM preview_sessions WHERE session_id=?").bind(sessionId).run()).catch(() => {
            });
          }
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
        const hashed = await hashPassword(next, PASSWORD_ITERATIONS, { username: user2.username, email: user2.email, role: user2.role });
        const t = now();
        await env.DB.batch([
          env.DB.prepare(`UPDATE users SET password_hash=?,password_salt=?,password_iterations=?,password_updated_at=?,must_change_password=0,updated_at=? WHERE id=?`).bind(hashed.password_hash, hashed.password_salt, hashed.password_iterations, t, t, user2.id),
          ...sessionId ? [env.DB.prepare("DELETE FROM sessions WHERE user_id=? AND id<>?").bind(user2.id, sessionId)] : []
        ]);
        await clearLoginFailures(env, pwKey);
        await event(env, user2, "auth.changePassword", "");
        return json({ ok: true });
      }
      if (url.pathname === "/api/preview-channel" && request.method === "POST") {
        // Admin-only switch for the preview channel. It is stored per SESSION
        // (not per account), so only the device that flipped it gets the preview
        // shell; every other user and session keeps the stable version.
        requireSameOrigin(request, url, env);
        const { user: actor, sessionId: previewSid } = await sessionUser(request, env);
        if (actor.role !== "admin") throw httpError("کانال نسخه آزمایشی فقط برای مدیر در دسترس است", 403, "ADMIN_ONLY");
        if (!previewSid) throw httpError("برای کانال آزمایشی باید با نشست وارد شده باشید", 403, "SESSION_REQUIRED");
        await ensurePreviewSessionsTable(env);
        const body = await readJson(request);
        const enabled = body.enabled === true || body.enabled === 1 || body.enabled === "1";
        if (enabled) {
          await env.DB.prepare("INSERT INTO preview_sessions(session_id,user_id,enabled_at) VALUES(?,?,?) ON CONFLICT(session_id) DO UPDATE SET user_id=excluded.user_id,enabled_at=excluded.enabled_at").bind(previewSid, actor.id, now()).run();
        } else {
          await env.DB.prepare("DELETE FROM preview_sessions WHERE session_id=?").bind(previewSid).run();
        }
        await event(env, actor, enabled ? "preview.channel.on" : "preview.channel.off", "").catch(() => {
        });
        return json({ ok: true, preview: { available: true, enabled, channel: enabled ? "preview" : "stable", version: enabled ? PREVIEW_VERSION : "94", stableVersion: "94", previewVersion: PREVIEW_VERSION } });
      }
      const { user, sessionId } = await sessionUser(request, env);
      const email = user.email;
      const columnOnly = !!user.column_only;
      if (columnOnly && !columnOnlyApiAllowed(request.method, url.pathname)) {
        throw httpError("دسترسی این حساب فقط ثبت و ویرایش ستون است", 403, "COLUMN_ONLY");
      }
      if (url.pathname === "/api/state" && request.method === "GET") {
        const deltaState = await tryStateDelta(url, env, user, sessionId);
        if (deltaState) return json(columnOnly && deltaState.delta ? restrictStateForColumnOnly(deltaState) : deltaState);
      }
      if (url.pathname === "/api/state" && request.method === "GET") return json(await getState(env, user, sessionId));
      if (url.pathname === "/api/investments" || url.pathname.startsWith("/api/investments/")) {
        return await handleInvestmentsApi(request, env, url, user);
      }
      if (url.pathname === "/api/personal" || url.pathname.startsWith("/api/personal/")) {
        return await handlePersonalApi(request, env, url, user);
      }
      if (url.pathname === "/api/notifications" && request.method === "GET") {
        requireRole(user, ["admin", "editor", "viewer"]);
        return json({ ok: true, ...(await listNotificationEvents(env, user, url.searchParams.get("after"))) });
      }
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
        if (user && user.column_only) requireRole(user, ["admin", "editor", "viewer"]);
        else requireRole(user, ["admin", "editor"]);
        await ensureColumnPhotosTable(env);
        const columnId = decodeURIComponent(mColPhotoPost[1]);
        const col = await env.DB.prepare("SELECT id FROM box_columns WHERE id=? AND deleted_at IS NULL").bind(columnId).first();
        if (!col) throw httpError("ستون پیدا نشد", 404);
        const headerKey = normalizePhotoIdempotencyKey(request.headers.get("idempotency-key"));
        const headerExisting = await columnPhotoByIdempotencyKey(env, headerKey, columnId);
        if (headerExisting) return json({ ok: true, idempotent: true, photo: columnPhotoFromRow(headerExisting) });
        const body = await readJson(request, JSON_BODY_LARGE_LIMIT);
        const idemKey = headerKey || normalizePhotoIdempotencyKey(body.idempotencyKey) || normalizePhotoIdempotencyKey(body.idempotency_key);
        const existingPhoto = await columnPhotoByIdempotencyKey(env, idemKey, columnId);
        if (existingPhoto) return json({ ok: true, idempotent: true, photo: columnPhotoFromRow(existingPhoto) });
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
        const verifiedMime = detectImageMagicBytes(bytes);
        if (!verifiedMime || !ALLOWED_PHOTO_MIMES.has(verifiedMime)) throw httpError("محتوای فایل عکس معتبر نیست (فقط JPG، PNG یا WebP واقعی مجاز است)", 400, "INVALID_IMAGE_MAGIC");
        mimeType = verifiedMime;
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
        try {
          await env.DB.prepare(
            "INSERT INTO column_photos(id,column_id,storage_type,r2_key,mime_type,data_base64,size_bytes,created_at,created_by,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?,?)"
          ).bind(id, columnId, storageType, r2Key, mimeType, dataBase64, bytes.byteLength, ts, user.email, idemKey).run();
        } catch (e) {
          if (r2Key && env.PHOTOS_R2) await env.PHOTOS_R2.delete(r2Key).catch(() => {});
          if (idemKey && /unique/i.test(String(e?.message || ""))) {
            const raced = await columnPhotoByIdempotencyKey(env, idemKey, columnId);
            if (raced) return json({ ok: true, idempotent: true, photo: columnPhotoFromRow(raced) });
          }
          throw e;
        }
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
          headers: { "content-type": detectImageMagicBytes(bytes) || ph.mime_type || "image/jpeg", "cache-control": "no-store", "x-content-type-options": "nosniff" }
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
        const tickets = (r.results || []).map((tk) => { const pub = { ...tk }; delete pub.idempotency_key; return pub; });
        return json({ ok: true, tickets });
      }
      if (url.pathname === "/api/support/tickets" && request.method === "POST") {
        requireSameOrigin(request, url, env);
        await ensureSupportTicketsTable(env);
        const body = await readJson(request);
        const { subject, message, category } = validateSupportTicketInput(body);
        const idemKey = normalizePhotoIdempotencyKey(body.idempotencyKey || body.idempotency_key || request.headers.get("idempotency-key"));
        if (idemKey) {
          const existingTicket = await env.DB.prepare("SELECT * FROM support_tickets WHERE user_id=? AND idempotency_key=?").bind(user.id, idemKey).first();
          if (existingTicket) {
            const pubExisting = { ...existingTicket }; delete pubExisting.idempotency_key;
            return json({ ok: true, idempotent: true, ticket: pubExisting });
          }
        }
        const ts = new Date().toISOString();
        let r;
        try {
          r = await env.DB.prepare(
            "INSERT INTO support_tickets(user_id,user_name,user_email,category,subject,message,status,admin_reply,replied_by,created_at,updated_at,idempotency_key) VALUES(?,?,?,?,?,?,'open','','',?,?,?)"
          ).bind(user.id, user.display_name || user.email, user.email, category, subject, message, ts, ts, idemKey).run();
        } catch (e) {
          if (idemKey && /unique/i.test(String(e?.message || ""))) {
            const raced = await env.DB.prepare("SELECT * FROM support_tickets WHERE user_id=? AND idempotency_key=?").bind(user.id, idemKey).first();
            if (raced) {
              const pubRaced = { ...raced }; delete pubRaced.idempotency_key;
              return json({ ok: true, idempotent: true, ticket: pubRaced });
            }
          }
          throw e;
        }
        const ticketRow = await env.DB.prepare("SELECT * FROM support_tickets WHERE id=?").bind(r.meta?.last_row_id).first();
        const ticket = ticketRow ? { ...ticketRow } : ticketRow;
        if (ticket) delete ticket.idempotency_key;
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
      if (url.pathname === "/api/backups/external/download") {
        if (!isPrimaryOwner(user, env)) throw httpError("فقط مدیر اصلی می‌تواند پشتیبان بیرونی را دانلود کند", 403, "PRIMARY_OWNER_ONLY");
        const key = url.searchParams.get("key") || (await getExternalBackupStatus(env)).last_key;
        if (!key) return json({ error: "هنوز پشتیبان بیرونی موفقی ثبت نشده است" }, 409);
        if (!/^(daily|monthly)\/backup-/.test(key)) return json({ error: "کلید پشتیبان نامعتبر است" }, 400);
        const { payload } = await readExternalBackup(env, key);
        return new Response(payload, { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="external-backup.json"`, "cache-control": "no-store", "x-content-type-options": "nosniff" } });
      }
      if (url.pathname.startsWith("/api/backups/") && url.pathname.endsWith("/download")) {
        requireRole(user, ["admin"]);
        if (!isPrimaryOwner(user, env)) throw httpError("فقط مدیر اصلی می‌تواند پشتیبان داخلی را دانلود کند", 403, "PRIMARY_OWNER_ONLY");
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
                return json({ error: "\u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0642\u0628\u0644\u06CC \u0647\u0646\u0648\u0632 \u062F\u0631 \u062D\u0627\u0644 \u0627\u0646\u062C\u0627\u0645 \u0627\u0633\u062A\u061B \u0686\u0646\u062F \u0644\u062D\u0638\u0647 \u0628\u0639\u062F \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F", code: "IDEMPOTENCY_PENDING" }, 409)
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
      const errHeaders = {
        ...(e.code === "AUTH_REQUIRED" ? { "set-cookie": clearSessionCookie() } : {}),
        ...(url.pathname === "/api/investments" || url.pathname.startsWith("/api/investments/") ? INV_HEADERS : {}),
        ...(url.pathname === "/api/personal" || url.pathname.startsWith("/api/personal/") ? PERSONAL_HEADERS : {})
      };
      return json({ error: e.message || "\u062E\u0637\u0627\u06CC \u0633\u0631\u0648\u0631", code: e.code || null, ...extra }, errStatus, errHeaders);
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
    // Never downgrade a personal preview response (private, no-store) to the
    // shared no-cache header for the stable shell.
    if ((pathname === "/sw.js" || pathname === "/" || pathname === "/index.html") && !/private|no-store/i.test(headers.get("cache-control") || "")) {
      headers.set("cache-control", "no-cache");
    }
    return new Response(secured.body, { status: secured.status, statusText: secured.statusText, headers });
  }
};

export {
  worker_secure as default
};
