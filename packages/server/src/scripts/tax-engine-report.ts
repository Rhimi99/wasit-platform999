/**
 * Prints the GLOBAL TAX ENGINE readiness matrix as Markdown.
 *
 * Read-only: it reads the registry and reports what is decided and what is not.
 * Nothing here activates a rule or writes to the database.
 *
 *   npx tsx src/scripts/tax-engine-report.ts
 */
import { COUNTRY_CODES, buildReport, getCountryProfile, readinessGaps } from '../lib/tax-engine/index.js';

const rows = buildReport(COUNTRY_CODES.map((c) => getCountryProfile(c)!));

const header = [
  '| Country | Currency | Taxes | Rules | ACTIVE | VERIFIED | NEEDS_VERIFICATION | E-invoicing | Platform collects | Computable |',
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
];

const body = rows.map(
  (r) =>
    `| ${r.countryCode} — ${r.countryName} | ${r.currencyCode} | ${r.taxTypes.join(', ')} | ${r.rules} | ${r.byStatus.ACTIVE} | ${r.byStatus.VERIFIED} | ${r.byStatus.NEEDS_VERIFICATION} | ${r.eInvoicing} | ${r.platformCollectsTax === null ? 'undecided' : r.platformCollectsTax} | ${r.computable ? 'yes' : 'no'} |`,
);

console.log(`# WASIT Global Tax Engine — readiness matrix\n`);
console.log(header.concat(body).join('\n'));

console.log('\n## Blocking gaps per market\n');
for (const code of COUNTRY_CODES) {
  const profile = getCountryProfile(code)!;
  console.log(`### ${code} — ${profile.name.en}`);
  for (const gap of readinessGaps(profile)) console.log(`- ${gap}`);
  console.log('');
}
