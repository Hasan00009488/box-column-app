// Deterministic, offline bundle builder for the Cloudflare Worker.
//
// Canonical text sources (edit these, never the generated file):
//   src/lib.js         shared pure helpers
//   src/auth.js        password/PIN hashing, password policy, session cookies
//   src/worker-main.js HTTP routing and the D1/KV data layer
//
// Output: src/worker.generated.js (re-exported by src/worker.js, which is
// the wrangler `main`). The bundle is a plain concatenation with `export`
// stripped from lib/auth and esbuild-style `__name(fn, "fn")` annotations
// re-added after each top-level function declaration, so function bodies in
// the generated file stay byte-identical to the sources. No network access,
// no snapshot unpacking, no timestamps: the same sources always produce the
// same bytes. `--check` verifies the committed bundle and the
// release-manifest worker hash are up to date without writing anything.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// Brace scanner over lib/auth-sized sources. Handles strings, template
// literals, and line/block comments; regex literals in these two modules
// contain only balanced braces ({5}, {2,63}, ...), so they net to zero.
function nameInjections(text) {
  const insertions = new Map(); // line index -> [names]
  const lines = text.split('\n');
  let depth = 0;
  let state = 'normal'; // normal | sq | dq | tpl | line | block
  let pending = null; // {name, opened, line}
  let lineNo = 0;
  let atLineStart = true;
  const fnRe = /^(async )?function ([A-Za-z_$][\w$]*)\s*\(/;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1] || '';
    if (ch === '\n') {
      const endingLine = lineNo;
      lineNo++;
      atLineStart = true;
      if (state === 'line') state = 'normal';
      if (pending && pending.opened && depth === 0) {
        if (!insertions.has(endingLine)) insertions.set(endingLine, []);
        insertions.get(endingLine).push(pending.name);
        pending = null;
      }
      continue;
    }
    if (state === 'line') continue;
    if (state === 'block') {
      if (ch === '*' && next === '/') { state = 'normal'; i++; }
      continue;
    }
    if (state === 'sq' || state === 'dq' || state === 'tpl') {
      const closer = state === 'sq' ? "'" : state === 'dq' ? '"' : '`';
      if (ch === '\\') { i++; continue; }
      if (ch === closer) state = 'normal';
      atLineStart = false;
      continue;
    }
    // normal state
    if (atLineStart && depth === 0 && !pending) {
      const m = fnRe.exec(text.slice(i, i + 80));
      if (m) pending = { name: m[2], opened: false, line: lineNo };
    }
    if (ch === '/' && next === '/') { state = 'line'; i++; atLineStart = false; continue; }
    if (ch === '/' && next === '*') { state = 'block'; i++; atLineStart = false; continue; }
    if (ch === "'") state = 'sq';
    else if (ch === '"') state = 'dq';
    else if (ch === '`') state = 'tpl';
    else if (ch === '{') { depth++; if (pending) pending.opened = true; }
    else if (ch === '}') depth--;
    atLineStart = false;
  }
  if (pending && pending.opened && depth === 0) {
    const lastLine = lines.length - 1;
    if (!insertions.has(lastLine)) insertions.set(lastLine, []);
    insertions.get(lastLine).push(pending.name);
  }
  const out = [];
  lines.forEach((line, idx) => {
    out.push(line);
    for (const name of insertions.get(idx) || []) out.push(`__name(${name}, "${name}");`);
  });
  return out.join('\n');
}

function stripExports(text) {
  return text
    .split('\n')
    .map((line) => line.replace(/^export\s+(?=(async\s+function|function|const|let|var)\b)/, ''))
    .join('\n')
    .trim();
}

function bundleModule(text) {
  return nameInjections(stripExports(text));
}

export async function buildWorkerText() {
  const lib = bundleModule(await readFile(path.join(root, 'src', 'lib.js'), 'utf8'));
  const auth = bundleModule(await readFile(path.join(root, 'src', 'auth.js'), 'utf8'));
  const mainRaw = await readFile(path.join(root, 'src', 'worker-main.js'), 'utf8');
  const mainLines = mainRaw.split('\n');
  let firstCode = 0;
  while (firstCode < mainLines.length && (mainLines[firstCode].trim() === '' || mainLines[firstCode].trimStart().startsWith('//'))) firstCode++;
  const main = mainLines.slice(firstCode).join('\n').trim();
  if (!/^var worker_secure\b/m.test(main)) {
    throw new Error('src/worker-main.js must define `var worker_secure` (the default export)');
  }
  return [
    '// GENERATED FILE — do not edit directly.',
    '// Built deterministically by scripts/build-worker.mjs from canonical text',
    '// sources: src/lib.js, src/auth.js, src/worker-main.js.',
    '// Edit those sources and run: npm run build:worker',
    'var __defProp = Object.defineProperty;',
    'var __name = (target, value) => __defProp(target, "name", { value, configurable: true });',
    '',
    '// src/lib.js',
    lib,
    '',
    '// src/auth.js',
    auth,
    '',
    '// src/worker-main.js',
    main,
    '',
    'export {',
    '  worker_secure as default',
    '};',
    '',
  ].join('\n');
}

const generatedPath = path.join(root, 'src', 'worker.generated.js');
const manifestPath = path.join(root, 'release-manifest.json');
const generated = await buildWorkerText();
const generatedSha = sha256(Buffer.from(generated, 'utf8'));

if (process.argv.includes('--check')) {
  const committed = await readFile(generatedPath, 'utf8');
  if (committed !== generated) {
    throw new Error('src/worker.generated.js is stale: run `npm run build:worker` and commit the result');
  }
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (manifest.workerSha256 !== generatedSha) {
    throw new Error('release-manifest.json workerSha256 does not match the generated Worker: run `npm run build:worker`');
  }
  console.log(`Worker bundle is up to date (${generatedSha}).`);
} else {
  const committed = await readFile(generatedPath, 'utf8').catch(() => null);
  if (committed !== generated) await writeFile(generatedPath, generated);
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (manifest.workerSha256 !== generatedSha) {
    manifest.workerSha256 = generatedSha;
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  }
  console.log(`Built src/worker.generated.js (${Buffer.byteLength(generated)} bytes, sha256 ${generatedSha}).`);
}
