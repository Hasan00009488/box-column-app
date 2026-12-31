// Dry-run garbage-collection report for external-backup photo blobs.
//
// LOCAL FILES ONLY: reads backup payload JSON files (separated v4 or
// assembled downloads) plus an optional local directory of blob files
// named by their SHA-256, applies the same retention windows as the
// nightly prune (daily: last 30 Tehran dates, monthly: last 12 months),
// and reports which blobs no retained payload references. It removes
// nothing, contacts no service, and is safe to run any time.
//
// Retention is selected from the payload filename date each run:
//   backup-YYYY-MM-DD.json[.gz]  -> daily payload
//   backup-YYYY-MM.json[.gz]     -> monthly payload
// Files whose names carry no date are treated as retained (conservative:
// an unknown payload always protects its blobs).
//
// Usage:
//   node scripts/gc-photo-blobs-dry-run.mjs --payloads-dir <dir> [--blobs-dir <dir>] [--today YYYY-MM-DD]
//     [--daily-keep 30] [--monthly-keep 12] [--json-out <file>]
//   node scripts/gc-photo-blobs-dry-run.mjs --payload <file> [--payload <file> ...] ...
//
// Output: one JSON report on stdout. Exit code 0 means the report was built;
// nothing on disk or in any service is changed either way.

import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const DEFAULT_DAILY_KEEP_DAYS = 30;
export const DEFAULT_MONTHLY_KEEP_MONTHS = 12;
const SHA256_RE = /^[0-9a-f]{64}$/;

export function sha256HexOfBytes(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function blobShaFromRow(row) {
  if (!row || typeof row !== 'object') return null;
  const sha = String(row.blob_sha256 || '').toLowerCase();
  if (SHA256_RE.test(sha)) return sha;
  const keyMatch = /photos\/sha256\/([0-9a-f]{64})$/.exec(String(row.blob_key || ''));
  if (keyMatch) return keyMatch[1];
  if (typeof row.data_base64 === 'string' && row.data_base64) {
    return sha256HexOfBytes(Buffer.from(row.data_base64.replace(/\s+/g, ''), 'base64'));
  }
  return null;
}

function payloadData(parsed) {
  if (parsed && typeof parsed === 'object' && parsed.data && typeof parsed.data === 'object') return parsed.data;
  return parsed && typeof parsed === 'object' ? parsed : {};
}

function payloadName(item) {
  if (!item || typeof item !== 'object') return '(unnamed)';
  return item.name || item.file || '(unnamed)';
}

// payloads: [{ name, parsed }] or bare parsed payload objects.
export function collectReferencedBlobShas(payloads) {
  const refs = new Set();
  for (const item of payloads || []) {
    const parsed = item && item.parsed && typeof item.parsed === 'object' ? item.parsed : item;
    const data = payloadData(parsed);
    for (const table of ['column_photos', 'investment_asset_photos']) {
      const rows = Array.isArray(data[table]) ? data[table] : [];
      for (const row of rows) {
        const sha = blobShaFromRow(row);
        if (sha) refs.add(sha);
      }
    }
  }
  return refs;
}

export function addDays(dateStr, delta) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function addMonths(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

function dailyDateOf(name) {
  const m = /backup-(\d{4}-\d{2}-\d{2})/.exec(name || '');
  return m ? m[1] : null;
}

function monthlyMonthOf(name) {
  if (dailyDateOf(name)) return null;
  const m = /backup-(\d{4}-\d{2})/.exec(name || '');
  return m ? m[1] : null;
}

// payloads: [{ name, parsed }]. today: YYYY-MM-DD (caller supplies the
// Tehran date; the CLI defaults to the current UTC date when omitted).
export function selectRetainedPayloads(payloads, {
  today,
  dailyKeepDays = DEFAULT_DAILY_KEEP_DAYS,
  monthlyKeepMonths = DEFAULT_MONTHLY_KEEP_MONTHS,
} = {}) {
  const dailyCutoff = addDays(today, -(dailyKeepDays - 1));
  const monthlyCutoff = addMonths(today.slice(0, 7), -(monthlyKeepMonths - 1));
  const retained = [];
  const expired = [];
  const undated = [];
  for (const item of payloads || []) {
    const name = payloadName(item);
    const date = dailyDateOf(name);
    const month = monthlyMonthOf(name);
    if (date) (date >= dailyCutoff ? retained : expired).push(item);
    else if (month) (month >= monthlyCutoff ? retained : expired).push(item);
    else { retained.push(item); undated.push(item); }
  }
  return { retained, expired, undated, dailyCutoff, monthlyCutoff };
}

// blobs: [{ sha256, size }] present in the local blob inventory (optional).
export function buildGcReport({
  payloads = [],
  blobs = [],
  today = new Date().toISOString().slice(0, 10),
  dailyKeepDays = DEFAULT_DAILY_KEEP_DAYS,
  monthlyKeepMonths = DEFAULT_MONTHLY_KEEP_MONTHS,
} = {}) {
  const { retained, expired, undated, dailyCutoff, monthlyCutoff } =
    selectRetainedPayloads(payloads, { today, dailyKeepDays, monthlyKeepMonths });
  const referenced = collectReferencedBlobShas(retained);
  const present = new Map();
  for (const b of blobs || []) {
    const sha = String((b && b.sha256) || '').toLowerCase();
    if (SHA256_RE.test(sha)) present.set(sha, typeof b.size === 'number' ? b.size : null);
  }
  const orphans = [...present.entries()]
    .filter(([sha]) => !referenced.has(sha))
    .map(([sha256, size]) => ({ sha256, size }))
    .sort((a, b) => (a.sha256 < b.sha256 ? -1 : 1));
  const orphanBytes = orphans.reduce((sum, o) => sum + (o.size || 0), 0);
  const missing = blobs && blobs.length > 0
    ? [...referenced].filter((sha) => !present.has(sha)).sort()
    : [];
  return {
    mode: 'dry-run',
    removes_nothing: true,
    today,
    daily_keep_days: dailyKeepDays,
    daily_cutoff: dailyCutoff,
    monthly_keep_months: monthlyKeepMonths,
    monthly_cutoff: monthlyCutoff,
    retained_payloads: retained.map(payloadName),
    expired_payloads: expired.map(payloadName),
    undated_retained_payloads: undated.map(payloadName),
    referenced_blob_count: referenced.size,
    referenced_blobs: [...referenced].sort(),
    blobs_supplied: !!(blobs && blobs.length > 0),
    present_blob_count: present.size,
    orphan_blobs: orphans,
    orphan_count: orphans.length,
    orphan_bytes: orphanBytes,
    missing_referenced_blobs: missing,
  };
}

function parseArgs(argv) {
  const out = {
    payloads: [], payloadsDir: null, blobsDir: null, today: null,
    dailyKeepDays: DEFAULT_DAILY_KEEP_DAYS, monthlyKeepMonths: DEFAULT_MONTHLY_KEEP_MONTHS,
    jsonOut: null, help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`missing value for ${arg}`);
      return argv[++i];
    };
    if (arg === '--payload') out.payloads.push(next());
    else if (arg === '--payloads-dir') out.payloadsDir = next();
    else if (arg === '--blobs-dir') out.blobsDir = next();
    else if (arg === '--today') out.today = next();
    else if (arg === '--daily-keep') out.dailyKeepDays = Number(next());
    else if (arg === '--monthly-keep') out.monthlyKeepMonths = Number(next());
    else if (arg === '--json-out') out.jsonOut = next();
    else if (arg === '--help' || arg === '-h') out.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return out;
}

function readPayloadFile(file) {
  const buf = readFileSync(file);
  const json = file.endsWith('.gz') ? gunzipSync(buf) : buf;
  return { name: path.basename(file), parsed: JSON.parse(json.toString('utf8')) };
}

function listBlobDir(dir) {
  if (!dir) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && SHA256_RE.test(e.name.toLowerCase()))
    .map((e) => ({ sha256: e.name.toLowerCase(), size: statSync(path.join(dir, e.name)).size }));
}

function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log('usage: node scripts/gc-photo-blobs-dry-run.mjs --payloads-dir <dir> [--payload <file> ...] [--blobs-dir <dir>] [--today YYYY-MM-DD] [--daily-keep 30] [--monthly-keep 12] [--json-out <file>]');
    return 0;
  }
  if (!Number.isInteger(args.dailyKeepDays) || args.dailyKeepDays < 1) throw new Error('--daily-keep must be a positive integer');
  if (!Number.isInteger(args.monthlyKeepMonths) || args.monthlyKeepMonths < 1) throw new Error('--monthly-keep must be a positive integer');
  if (args.today !== null && !/^\d{4}-\d{2}-\d{2}$/.test(args.today)) throw new Error('--today must be YYYY-MM-DD');
  const files = [...args.payloads];
  if (args.payloadsDir) {
    const names = readdirSync(args.payloadsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && /\.json(\.gz)?$/.test(e.name))
      .map((e) => e.name)
      .sort();
    for (const name of names) files.push(path.join(args.payloadsDir, name));
  }
  if (files.length === 0) throw new Error('give at least one --payload <file> or --payloads-dir <dir>');
  const payloads = files.map(readPayloadFile);
  const report = buildGcReport({
    payloads,
    blobs: listBlobDir(args.blobsDir),
    today: args.today || undefined,
    dailyKeepDays: args.dailyKeepDays,
    monthlyKeepMonths: args.monthlyKeepMonths,
  });
  if (args.jsonOut) writeFileSync(args.jsonOut, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(String((e && e.message) || e));
    process.exitCode = 1;
  }
}
