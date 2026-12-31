#!/usr/bin/env node
// Disaster-recovery tool for the external Workers KV backup.
// See BACKUP_RECOVERY.md for the full runbook.
//
// Inputs (choose one):
//   --payload <file.json[.gz]>     payload downloaded from the app
//                                  (Settings -> download latest external backup)
//                                  or reassembled by hand from KV chunks.
//   --dir <export-dir>             directory holding manifest.json + part-0000..
//                                  exported from KV with `wrangler kv key get --path`.
// Optional:
//   --manifest <manifest.json>     verify a payload file against its KV manifest.
//   --photos-dir <dir>             v4 separated payloads: directory holding one
//                                  file per photo blob, named by its sha256
//                                  (exported from KV photos/sha256/<sha256>).
//                                  With --dir it defaults to <dir>/photos when
//                                  that exists. The assembled payload from
//                                  Settings -> download needs no photos dir.
//   --out <restore.sql>            write replace-SQL for an EMPTY target database.
//                                  Requires --replace-empty-target.
//   --primary-email <email>        primary-owner email (wrangler ADMIN_EMAIL).
//   --pin-env <ENV_VAR>            read a new 5-digit primary PIN from this env var
//                                  and emit an UPDATE setting it (PBKDF2, same
//                                  format the Worker uses). Never pass PINs as CLI args.
//   --password-env <ENV_VAR>       same for a new primary password.
//   --verify-only                  verify hash/shape/counts without writing SQL.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash, randomBytes, pbkdf2Sync } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const CREDENTIAL_KEY_RE = /(_hash|_salt|_token|secret|password_(hash|salt|iterations|updated_at)|pin_(hash|salt|iterations|updated_at))/i;
export const PIN_ITERATIONS = 100000;

export function stripCredentials(data) {
  const cleaned = structuredClone(data || {});
  const removedKeys = new Set();
  let removedCount = 0;
  if (Array.isArray(cleaned.users)) {
    cleaned.users = cleaned.users.map((row) => {
      if (!row || typeof row !== 'object') return row;
      const out = {};
      for (const [k, v] of Object.entries(row)) {
        if (CREDENTIAL_KEY_RE.test(k)) { removedKeys.add(k); removedCount += 1; continue; }
        out[k] = v;
      }
      return out;
    });
  }
  return { data: cleaned, strippedCount: removedCount, strippedKeys: [...removedKeys] };
}

export function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function verifyExternalPayload(payloadText, manifest) {
  if (manifest && manifest.sha256) {
    const actual = sha256Hex(Buffer.from(payloadText, 'utf8'));
    if (actual !== manifest.sha256) {
      throw new Error(`SHA-256 mismatch: manifest=${manifest.sha256} actual=${actual}`);
    }
  }
  let parsed;
  try { parsed = JSON.parse(payloadText); } catch (e) { throw new Error('payload is not valid JSON: ' + e.message); }
  if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
    throw new Error('payload has no data object');
  }
  return parsed;
}

export async function assembleExternalBackupDir(dir) {
  const manifestPath = path.join(dir, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (!Number.isInteger(manifest.chunks) || manifest.chunks < 1) throw new Error('manifest.chunks is invalid');
  const parts = [];
  for (let i = 0; i < manifest.chunks; i++) {
    const name = 'part-' + String(i).padStart(4, '0');
    const p = path.join(dir, name);
    if (!existsSync(p)) throw new Error('missing chunk: ' + name);
    parts.push(await readFile(p));
  }
  let stored = Buffer.concat(parts);
  if (manifest.encoding === 'gzip') stored = gunzipSync(stored);
  const payloadText = stored.toString('utf8');
  const parsed = verifyExternalPayload(payloadText, manifest);
  return { manifest, payloadText, parsed };
}

// v4 payloads store each photo binary once as a KV blob
// (photos/sha256/<sha256>) and payload rows carry only blob_key/blob_sha256.
// Resolve them back to data_base64 (the D1 column) from exported blob files,
// verifying each blob's SHA-256. Rows without data keep no blob fields.
export async function resolveSeparatedPhotos(parsed, photosDir) {
  const out = structuredClone(parsed);
  const photoTables = ['column_photos', 'investment_asset_photos'];
  const needs = [];
  if (out && out.data && typeof out.data === 'object') {
    for (const t of photoTables) {
      const rows = out.data[t];
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        if (row && typeof row === 'object' && !row.data_base64 && row.blob_key) needs.push({ t, row });
      }
    }
  }
  if (!needs.length) return { parsed: out, resolved: 0 };
  if (!photosDir) {
    throw new Error(`payload stores ${needs.length} photo blob(s) separately (v${out.version}); give --photos-dir <dir with one file per blob_sha256> or use the assembled payload downloaded from Settings`);
  }
  let resolved = 0;
  for (const { t, row } of needs) {
    const sha = row.blob_sha256 || String(row.blob_key).split('/').pop();
    const p = path.join(photosDir, String(sha));
    if (!existsSync(p)) throw new Error(`missing photo blob ${sha} for ${t} row ${row.id || '?'} in ${p}`);
    const buf = await readFile(p);
    const actual = sha256Hex(buf);
    if (row.blob_sha256 && actual !== row.blob_sha256) {
      throw new Error(`photo blob SHA-256 mismatch for ${t} row ${row.id || '?'}: expected ${row.blob_sha256} actual ${actual}`);
    }
    row.data_base64 = buf.toString('base64');
    resolved += 1;
  }
  for (const t of photoTables) {
    for (const row of out.data[t] || []) {
      if (row && typeof row === 'object') { delete row.blob_sha256; delete row.blob_key; delete row.blob_bytes; }
    }
  }
  return { parsed: out, resolved };
}

export function sqlValue(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'string') return "'" + v.replace(/'/g, "''") + "'";
  return "'" + JSON.stringify(v).replace(/'/g, "''") + "'";
}

export function validatePinLocal(pin) {
  const p = String(pin ?? '').trim();
  if (!/^\d{5}$/.test(p)) throw new Error('PIN must be exactly 5 digits');
  if (/^(.)\1{4}$/.test(p)) throw new Error('PIN must not repeat one digit');
  let asc = true;
  for (let i = 1; i < p.length; i++) if (Number(p[i]) - Number(p[i - 1]) !== 1) asc = false;
  if (asc) throw new Error('PIN must not be an ascending digit run');
  return p;
}

function b64url(buf) { return Buffer.from(buf).toString('base64url'); }

export function hashPinSync(pin, iterations = PIN_ITERATIONS) {
  const salt = randomBytes(16);
  const hash = pbkdf2Sync('pin:' + validatePinLocal(pin), salt, iterations, 32, 'sha256');
  return { pin_hash: b64url(hash), pin_salt: b64url(salt), pin_iterations: iterations };
}

export function hashPasswordSync(password, iterations = PIN_ITERATIONS) {
  const pw = String(password ?? '');
  if (pw.length < 10 || pw.length > 128) throw new Error('primary password must be 10..128 chars');
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(pw, salt, iterations, 32, 'sha256');
  return { password_hash: b64url(hash), password_salt: b64url(salt), password_iterations: iterations };
}

export function buildRestoreSql(parsed, opts = {}) {
  if (!opts.replaceConfirmed) {
    throw new Error('refusing to build replace SQL without replaceConfirmed (--replace-empty-target): the SQL deletes all rows in the target tables');
  }
  if (!parsed || typeof parsed !== 'object' || !parsed.data) throw new Error('payload.data missing');
  const { data, strippedCount, strippedKeys } = stripCredentials(parsed.data);
  for (const [t, rows] of Object.entries(data)) {
    if (!Array.isArray(rows) || (t !== 'column_photos' && t !== 'investment_asset_photos')) continue;
    for (const row of rows) {
      if (row && typeof row === 'object' && row.blob_key && !row.data_base64) {
        throw new Error(`unresolved separated photo blob in ${t} row ${row.id || '?'}: resolve with --photos-dir or use the assembled Settings download payload`);
      }
    }
  }
  const tables = Object.keys(data).filter((t) => Array.isArray(data[t]));
  const counts = Object.fromEntries(tables.map((t) => [t, data[t].length]));
  const lines = [];
  lines.push('-- Restore generated by scripts/restore-external-backup.mjs');
  lines.push(`-- payload kind=${parsed.kind || ''} version=${parsed.version ?? ''} created_at=${parsed.created_at ?? ''}`);
  lines.push(`-- credentials stripped from users rows: ${strippedCount} field(s)${strippedKeys.length ? ' (' + strippedKeys.join(',') + ')' : ''}`);
  lines.push('-- WARNING: this SQL deletes existing rows in the listed tables. Run only on a fresh/empty target database.');
  lines.push('PRAGMA foreign_keys=OFF;');
  lines.push('BEGIN TRANSACTION;');
  for (const t of [...tables].reverse()) lines.push(`DELETE FROM "${t}";`);
  for (const t of tables) {
    const rows = data[t];
    if (!rows.length) continue;
    const cols = [];
    for (const r of rows) for (const k of Object.keys(r || {})) if (!cols.includes(k) && k !== 'blob_key' && k !== 'blob_sha256' && k !== 'blob_bytes') cols.push(k);
    if (!cols.length) continue;
    const colSql = cols.map((c) => '"' + c + '"').join(',');
    for (const r of rows) {
      const vals = cols.map((c) => sqlValue(r ? r[c] : null)).join(',');
      lines.push(`INSERT INTO "${t}" (${colSql}) VALUES (${vals});`);
    }
  }
  let primaryUpdated = false;
  if (opts.primaryPin || opts.primaryPassword) {
    const email = String(opts.primaryEmail || '').trim().toLowerCase();
    if (!email) throw new Error('--primary-email is required with --pin-env/--password-env');
    const users = data.users || [];
    const found = users.some((u) => String(u.email || '').trim().toLowerCase() === email);
    if (!found && !opts.allowMissingPrimary) {
      throw new Error(`primary user ${email} not found in payload users; refusing to guess`);
    }
    if (found) {
      const sets = [];
      const ts = Number(opts.now ?? parsed.created_at ?? Date.now());
      if (opts.primaryPin) {
        const h = hashPinSync(opts.primaryPin);
        sets.push(`pin_hash=${sqlValue(h.pin_hash)}`, `pin_salt=${sqlValue(h.pin_salt)}`, `pin_iterations=${h.pin_iterations}`, `pin_updated_at=${ts}`);
      }
      if (opts.primaryPassword) {
        const h = hashPasswordSync(opts.primaryPassword);
        sets.push(`password_hash=${sqlValue(h.password_hash)}`, `password_salt=${sqlValue(h.password_salt)}`, `password_iterations=${h.password_iterations}`, `password_updated_at=${ts}`);
      }
      sets.push('must_change_password=0', `updated_at=${ts}`);
      lines.push(`UPDATE users SET ${sets.join(',')} WHERE lower(email)=lower(${sqlValue(email)});`);
      primaryUpdated = true;
    }
  }
  lines.push('COMMIT;');
  for (const t of tables) lines.push(`-- VERIFY SELECT count(*) FROM "${t}"; -- expected ${counts[t]}`);
  return { sql: lines.join('\n') + '\n', counts, strippedCount, strippedKeys, primaryUpdated };
}

async function loadParsed({ payloadPath, dir, manifestPath, photosDir }) {
  if (dir) {
    const { manifest, parsed } = await assembleExternalBackupDir(dir);
    const resolvedPhotosDir = photosDir || (existsSync(path.join(dir, 'photos')) ? path.join(dir, 'photos') : null);
    const resolved = await resolveSeparatedPhotos(parsed, resolvedPhotosDir);
    return { parsed: resolved.parsed, manifest, sha256: manifest.sha256 || null, photoBlobsResolved: resolved.resolved };
  }
  if (!payloadPath) throw new Error('give --payload <file> or --dir <export-dir>');
  let buf = await readFile(payloadPath);
  if (payloadPath.endsWith('.gz')) buf = gunzipSync(buf);
  const text = buf.toString('utf8');
  let manifest = null;
  if (manifestPath) manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const parsedRaw = verifyExternalPayload(text, manifest);
  const resolved = await resolveSeparatedPhotos(parsedRaw, photosDir || null);
  return { parsed: resolved.parsed, manifest, sha256: manifest?.sha256 || sha256Hex(buf), photoBlobsResolved: resolved.resolved };
}
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--replace-empty-target') out.replaceEmptyTarget = true;
    else if (a === '--verify-only') out.verifyOnly = true;
    else if (a === '--allow-missing-primary') out.allowMissingPrimary = true;
    else if (a.startsWith('--') && i + 1 < argv.length) { out[a.slice(2).replaceAll('-', '_')] = argv[++i]; }
    else throw new Error('unknown or incomplete argument: ' + a);
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { parsed, sha256, photoBlobsResolved } = await loadParsed({ payloadPath: args.payload, dir: args.dir, manifestPath: args.manifest, photosDir: args.photos_dir });
  const { data, strippedCount, strippedKeys } = stripCredentials(parsed.data);
  const counts = Object.fromEntries(Object.entries(data).map(([t, r]) => [t, Array.isArray(r) ? r.length : -1]));
  const summary = {
    ok: true,
    kind: parsed.kind || null,
    version: parsed.version ?? null,
    created_at: parsed.created_at ?? null,
    credentials_excluded_in_payload: parsed.credentials_excluded === true,
    credentials_stripped_now: strippedCount,
    photos_separated_in_payload: parsed.photos_separated === true,
    photo_blobs_resolved: photoBlobsResolved || 0,
    credential_keys_stripped: strippedKeys,
    sha256: sha256 || null,
    counts,
  };
  const primaryPin = args.pin_env ? process.env[args.pin_env] : undefined;
  const primaryPassword = args.password_env ? process.env[args.password_env] : undefined;
  if (args.pin_env && !primaryPin) throw new Error(`env var ${args.pin_env} is empty`);
  if (args.password_env && !primaryPassword) throw new Error(`env var ${args.password_env} is empty`);
  if (args.out && !args.verify_only) {
    const built = buildRestoreSql(parsed, {
      replaceConfirmed: args.replaceEmptyTarget === true,
      primaryEmail: args.primary_email,
      primaryPin,
      primaryPassword,
      allowMissingPrimary: args.allowMissingPrimary === true,
    });
    await writeFile(args.out, built.sql, 'utf8');
    summary.sql_out = args.out;
    summary.primary_updated = built.primaryUpdated;
  }
  console.log(JSON.stringify(summary, null, 2));
}

const isMain = (() => {
  try { return process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href; }
  catch { return false; }
})();
if (isMain) {
  main().catch((e) => { console.error('ERROR:', e && e.message); process.exit(2); });
}
