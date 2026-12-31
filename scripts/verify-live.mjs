// Legacy alias kept for existing callers (test/release.test.js, older docs).
// The old verify extracted snapshots/live-v93 and fetched missing assets
// from the live site; verification is now fully local and offline — see
// scripts/verify-local.mjs and scripts/build-worker.mjs.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
execFileSync(process.execPath, [path.join(root, 'scripts', 'verify-local.mjs')], { stdio: 'inherit', cwd: root });
