/**
 * Validates a pilot export before it is loaded.
 *
 *   npx tsx src/scripts/pilot-validate.ts <file.json> [sellerRate] [buyerRate]
 *
 * Reads only. It prints what would be rejected and what the metrics would be,
 * so a spreadsheet can be checked before anything reaches the store.
 */
import { readFileSync } from 'node:fs';
import {
  computeMetrics,
  evidenceSufficiency,
  feasibilityReport,
  pilotGateSummary,
  validateTransaction,
  type PilotTransaction,
} from '../lib/commercial-pilot/index.js';

const [, , file, sellerRate = '0.02', buyerRate = '0.02'] = process.argv;

if (!file) {
  console.error('usage: pilot-validate <file.json> [sellerRate] [buyerRate]');
  process.exit(2);
}

const raw = JSON.parse(readFileSync(file, 'utf8')) as PilotTransaction[] | { transactions: PilotTransaction[] };
const transactions = Array.isArray(raw) ? raw : raw.transactions;

let rejected = 0;
for (const tx of transactions) {
  const problems = validateTransaction(tx, { sellerRate, buyerRate });
  if (problems.length > 0) {
    rejected += 1;
    console.log(`\n${tx.id}: ${problems.length} problem(s)`);
    for (const problem of problems) console.log(`  - ${problem}`);
  }
}

const admissible = transactions.filter((tx) => validateTransaction(tx, { sellerRate, buyerRate }).length === 0);
const metrics = computeMetrics(admissible);
const summary = pilotGateSummary(metrics, feasibilityReport(metrics));
const sufficiency = evidenceSufficiency(metrics);

console.log(`\nrecords: ${transactions.length} | admissible: ${admissible.length} | rejected: ${rejected}`);
console.log(`completed: ${metrics.completed} | GMV ${metrics.gmv} | commission ${metrics.commission.total} | net ${metrics.netContribution}`);
console.log(`confidence: ${metrics.confidence} | gate basis: ${summary.basis}`);
console.log(`sufficient: ${sufficiency.sufficient}${sufficiency.reasons.length ? ` — ${sufficiency.reasons.join(' ')}` : ''}`);
if (metrics.missing.length > 0) console.log(`missing: ${metrics.missing.map((m) => `${m.field}(${m.records})`).join(', ')}`);

process.exit(rejected > 0 ? 1 : 0);
