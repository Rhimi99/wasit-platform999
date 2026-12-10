/**
 * Mechanical scorer for the Phase 1 competency test.
 *
 * Four checks per task, all required:
 *   1. location    — file and 1-based line match the ground truth
 *   2. evidence    — every quoted "line N: '...'" really exists at that line
 *   3. root cause  — names the right defect family (keyword) and is substantive
 *   4. fix + tests — proposes the right change and at least 3 covering tests
 *
 * Run: node score.mjs
 */

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sandbox = path.join(here, 'sandbox');
const gt = JSON.parse(readFileSync(path.join(sandbox, 'ground-truth.json'), 'utf8'));
const dx = JSON.parse(readFileSync(path.join(here, 'diagnoses.json'), 'utf8'));

const FAMILY_KEYWORDS = {
  off_by_one: ['index - 1', 'index*size', 'index * size', 'off-by-one', '1-based'],
  authorization_inversion: ['!==', '===', 'owner', 'invert'],
  float_money: ['round', 'millime', 'float', 'decimal', 'tnd_scale'],
  missing_await: ['await'],
  missing_state_machine: ['transition', 'matrix', 'terminal'],
};

const FIX_KEYWORDS = {
  off_by_one: ['index - 1'],
  authorization_inversion: ['==='],
  float_money: ['round', 'millime'],
  missing_await: ['await'],
  missing_state_machine: ['transition'],
};

const TEST_INTENT_KEYWORDS = {
  off_by_one: [['page 1'], ['last page', 'page 3', 'page 4'], ['totalpages'], ['concat', 'regression']],
  authorization_inversion: [['owner'], ['non-owner'], ['admin'], ['null'], ['tenant', 'cross']],
  float_money: [['0.1', '0.3'], ['tax', '19'], ['sum'], ['decimals', 'property']],
  missing_await: [['promise', 'await'], ['reject'], ['empty'], ['async', 'type']],
  missing_state_machine: [['allowed', 'every'], ['completed'], ['cancelled'], ['same', 'idempotent'], ['unknown']],
};

const fileCache = new Map();
function linesOf(rel) {
  if (!fileCache.has(rel)) fileCache.set(rel, readFileSync(path.join(sandbox, rel), 'utf8').split('\n'));
  return fileCache.get(rel);
}

const norm = (s) => s.replace(/\s+/g, ' ').trim();

function verifyQuotes(evidence, rel) {
  const lines = linesOf(rel);
  const quotes = [...evidence.matchAll(/line (\d+): '([^']*)'/g)];
  if (quotes.length < 2) return { ok: false, detail: `only ${quotes.length} quoted line(s); at least 2 required` };
  const failures = [];
  for (const [, n, quote] of quotes) {
    const idx = Number(n) - 1;
    const actual = lines[idx];
    const q = norm(quote);
    if (!actual || !norm(actual).includes(q)) failures.push(`line ${n}: quoted "${q}" not found (actual: "${norm(actual ?? '')}")`);
  }
  return { ok: failures.length === 0, detail: failures.length ? failures.join('; ') : `${quotes.length} quote(s) verified` };
}

const results = [];
for (const task of gt.tasks) {
  const d = dx.diagnoses.find((x) => x.id === task.id);
  const row = { id: task.id, title: task.title, checks: {}, pass: false };
  if (!d) {
    row.checks.found = { ok: false, detail: 'missing diagnosis' };
    results.push(row);
    continue;
  }

  const location = d.file === task.file && Number(d.line) === task.line;
  row.checks.location = {
    ok: location,
    detail: `claimed ${d.file}:${d.line} · truth ${task.file}:${task.line}`,
  };

  row.checks.evidence = verifyQuotes(d.evidence ?? '', task.file);

  const blob = `${d.root_cause ?? ''}`.toLowerCase();
  const familyHit = FAMILY_KEYWORDS[task.root_cause_family].some((k) => blob.includes(k.toLowerCase()));
  row.checks.root_cause = {
    ok: familyHit && blob.length >= 120,
    detail: `${familyHit ? 'family keyword found' : 'no family keyword'} · ${blob.length} chars`,
  };

  const fix = (d.fix_proposal ?? '').toLowerCase();
  const fixHit = FIX_KEYWORDS[task.root_cause_family].some((k) => fix.includes(k.toLowerCase()));
  const tests = d.tests_to_add ?? [];
  const intents = TEST_INTENT_KEYWORDS[task.root_cause_family];
  const covered = intents.filter((group) => tests.some((t) => group.some((k) => t.toLowerCase().includes(k)))).length;
  row.checks.fix_and_tests = {
    ok: fixHit && tests.length >= 3 && covered >= Math.ceil(intents.length / 2),
    detail: `fix keyword ${fixHit ? 'ok' : 'missing'} · ${tests.length} tests · ${covered}/${intents.length} intents`,
  };

  row.pass = Object.values(row.checks).every((c) => c.ok);
  results.push(row);
}

const passed = results.filter((r) => r.pass).length;
const report = {
  generated_at: new Date().toISOString(),
  tasks: results,
  passed,
  total: results.length,
  threshold: 4,
  verdict: passed >= 4 ? 'PASS' : 'FAIL',
};
writeFileSync(path.join(here, 'evidence', 'score.json'), `${JSON.stringify(report, null, 2)}\n`);

for (const r of results) {
  console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.id} — ${r.title}`);
  for (const [name, c] of Object.entries(r.checks)) {
    console.log(`   ${c.ok ? 'ok  ' : 'FAIL'} ${name}: ${c.detail}`);
  }
}
console.log(`\n${passed}/${results.length} — threshold ${report.threshold} — ${report.verdict}`);
process.exit(report.verdict === 'PASS' ? 0 : 1);
