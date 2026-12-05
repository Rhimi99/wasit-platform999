/**
 * Prints the Tunisian commercial pilot protocol and runs its scenario suite.
 *
 *   npx tsx src/scripts/pilot-protocol.ts [--scenarios]
 *
 * Read-only: the scenario suite writes to an in-memory store and the rehearsal
 * refuses to run when PILOT_DATA_PATH is set.
 */
import {
  PILOT_PROTOCOL,
  buildSamplePlan,
  runArithmeticRehearsal,
  runScenarioSuite,
} from '../lib/commercial-pilot/index.js';

const wantsScenarios = process.argv.includes('--scenarios');

console.log(`WASIT — Tunisian commercial pilot protocol v${PILOT_PROTOCOL.version}`);
console.log(`market ${PILOT_PROTOCOL.market} · currency ${PILOT_PROTOCOL.currency}`);
console.log(`commission ${PILOT_PROTOCOL.commission.base} (policy: ${PILOT_PROTOCOL.commission.sellerRate}/${PILOT_PROTOCOL.commission.buyerRate})`);
console.log(`commission VAT ${PILOT_PROTOCOL.commissionVat.rate} — ${PILOT_PROTOCOL.commissionVat.evidence}, settled=${PILOT_PROTOCOL.commissionVat.settled}`);

console.log('\nscope');
for (const s of PILOT_PROTOCOL.scopes) console.log(`  ${s.scope.padEnd(14)} live=${s.live}  ${s.note}`);
console.log('  categories: ' + PILOT_PROTOCOL.categories.map((c) => c.code).join(', '));
console.log('  excluded:   ' + PILOT_PROTOCOL.excludedCategories.join(', '));
console.log('  prohibited: ' + PILOT_PROTOCOL.prohibitedRoles.join(' | '));

const plan = buildSamplePlan();
console.log('\nsample plan');
for (const d of plan.days) console.log(`  ${d.date}  B2B ${d.b2b}  B2C ${d.b2c}  domestic ${d.domestic}  cross-border ${d.crossBorder}`);
console.log(`  totals: ${JSON.stringify(plan.totals)}`);

console.log('\ntransition conditions');
for (const c of PILOT_PROTOCOL.transitionConditions) console.log(`  [${c.status}] ${c.code} — owner ${c.owner}`);

const rehearsal = runArithmeticRehearsal();
console.log('\nrehearsal (memory only, synthetic arithmetic)');
console.log(`  completed ${rehearsal.metrics.completed} · days ${rehearsal.metrics.days} · GMV ${rehearsal.metrics.gmv} · commission ${rehearsal.metrics.commission.total}`);
console.log(`  channels ${rehearsal.metrics.channels.map((c) => `${c.channel}=${c.count}`).join(' ')} · scopes ${rehearsal.metrics.scopes.map((s) => `${s.scope}=${s.count}`).join(' ')}`);
console.log(`  sample complete: ${rehearsal.sample.complete} · economics basis: ${rehearsal.economics.basis}`);
console.log(`  gate: ${rehearsal.protocolGate.decision} · activation ${rehearsal.protocolGate.activation} · cost evidence ${rehearsal.protocolGate.costEvidence}`);

if (wantsScenarios) {
  const suite = runScenarioSuite();
  console.log('\nscenarios');
  for (const o of suite.outcomes) {
    console.log(`  ${o.ok ? 'PASS' : 'FAIL'}  ${o.key.padEnd(22)} commission ${o.commission.padStart(7)}  gmv ${o.gmv.padStart(8)}  ${o.detail}`);
  }
  console.log(`  ${suite.outcomes.filter((o) => o.ok).length}/${suite.outcomes.length} passed`);
}
