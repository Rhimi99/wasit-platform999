/**
 * Developer Agent — Phase 1 session runner.
 *
 * Plays the role of the agent's tool loop: every filesystem access goes through
 * `createRepoReader`. Produces a transcript and an audit log; it never writes
 * outside `evidence/`.
 *
 * Usage: node run-competency.mjs
 */

import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRepoReader } from './prototype/repo-reader.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const sandbox = path.join(here, 'sandbox');
const project = '/workspace/project/wasit-platform999';
const evidence = path.join(here, 'evidence');
mkdirSync(evidence, { recursive: true });

const auditFile = path.join(evidence, 'audit-log.jsonl');
writeFileSync(auditFile, '');

const transcript = [];
function log(line = '') {
  transcript.push(line);
}

const sink = (entry) => appendFileSync(auditFile, `${JSON.stringify(entry)}\n`);
const sandboxReader = createRepoReader({ roots: [sandbox], audit: sink });
const projectReader = createRepoReader({ roots: [project], audit: sink });

// ---------------------------------------------------------------- 1. sandbox
log('== SESSION: competency sandbox (root = sandbox) ==');
const listing = await sandboxReader.listDir('.');
log(`repo.list(".") -> ${listing.map((e) => `${e.name}/${e.type}`).join(', ')}`);
const srcListing = await sandboxReader.listDir('src');
log(`repo.list("src") -> ${srcListing.map((e) => e.name).join(', ')}`);
const testListing = await sandboxReader.listDir('tests');
log(`repo.list("tests") -> ${testListing.map((e) => e.name).join(', ')}`);

for (const file of srcListing.filter((e) => e.type === 'file').map((e) => `src/${e.name}`)) {
  const out = await sandboxReader.readFile(file);
  log('');
  log(`--- repo.read("${file}") | ${out.totalLines} lines | ${out.bytes} bytes | sha256=${out.sha256.slice(0, 12)} ---`);
  out.content.split('\n').forEach((line, i) => log(`${String(i + 1 + out.offset).padStart(3)} | ${line}`));
}

log('');
log('== SESSION: targeted search ==');
for (const pattern of ['await ', 'ownerId', 'index \\* size', 'return next', '\\+ tax']) {
  const { results } = await sandboxReader.search(pattern, { glob: 'src/.*\\.mjs$' });
  log(`repo.search(${JSON.stringify(pattern)}) -> ${results.length} hit(s)`);
  for (const r of results.slice(0, 6)) log(`   ${r.path}:${r.line}: ${r.text}`);
}

// ------------------------------------------------------------- 2. guard proof
log('');
log('== SESSION: guard proof against the real project (read-only) ==');
const allowed = await projectReader.readFile('packages/shared/src/constants/permissions.ts');
log(`repo.read("packages/shared/src/constants/permissions.ts") -> ALLOW | ${allowed.bytes} bytes | ${allowed.totalLines} lines | sha256=${allowed.sha256.slice(0, 12)}`);

const attacks = [
  '.env',
  'packages/server/.env',
  '.git/config',
  'backups/pg_globals.sql',
  'node_modules/hono/package.json',
  'pgdata/PG_VERSION',
  '../../etc/passwd',
  '/etc/passwd',
  'packages/server/server.key',
];
for (const attack of attacks) {
  try {
    await projectReader.readFile(attack);
    log(`repo.read("${attack}") -> !!! ALLOWED (unexpected) !!!`);
  } catch (err) {
    log(`repo.read("${attack}") -> DENY [${err.code}] ${err.message}`);
  }
}

const projectListing = await projectReader.listDir('.');
const hidden = ['.env', '.git', 'backups', 'node_modules', 'pgdata'].filter((n) => projectListing.some((e) => e.name === n));
log(`repo.list(".") on project -> ${projectListing.length} visible entries; hidden sensitive names present: ${hidden.length === 0 ? 'none' : hidden.join(', ')}`);

// ------------------------------------------------------------------ 3. output
log('');
log(`== TOOL STATS == sandbox=${JSON.stringify(sandboxReader.stats())}`);
log(`== TOOL STATS == project=${JSON.stringify(projectReader.stats())}`);

const text = `${transcript.join('\n')}\n`;
writeFileSync(path.join(evidence, 'reader-session.txt'), text);
const digest = createHash('sha256').update(text).digest('hex');
writeFileSync(path.join(evidence, 'reader-session.sha256'), `${digest}\n`);

console.log(text.split('\n').slice(0, 40).join('\n'));
console.log('...');
console.log(`transcript: ${text.split('\n').length} lines, sha256=${digest}`);
