/**
 * Prints the Tunisian pilot dossier: the evidence register and the scenario
 * table, generated from the module so the paper cannot drift from the code.
 *
 *   npx tsx src/scripts/tn-pilot-report.ts [outDir]
 *
 * Read-only. It writes Markdown and nothing else.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  TN_EVIDENCE,
  TTC_VAT_SHARE,
  buildTnMatrix,
  conventionComparison,
  evidenceSummary,
  runTnB2bSensitivity,
  runTnPilot,
  tnGateInput,
  tnGateSummary,
} from '../lib/tn-pilot/index.js';
import { evaluateOne } from '../lib/market-entry/index.js';

const AT = '2026-11-20';
const POLICY = { sellerRate: '0.02', buyerRate: '0.02', policyRef: 'commission_policies:BASE (2% + 2%)' };
const OUT = process.argv[2] ?? '/workspace/reports/WASIT-TN-MEASURED-ECONOMIC-PILOT-01';

const pilot = runTnPilot({ at: AT, policy: POLICY });
const gate = evaluateOne('TN', {
  at: AT,
  commissionPolicy: POLICY,
  economics: tnGateSummary(pilot),
  input: tnGateInput() as never,
});
const b2b = runTnB2bSensitivity({ at: AT, policy: POLICY });
const matrix = buildTnMatrix({ at: AT, policy: POLICY });

const TYPE_ICON: Record<string, string> = {
  MEASURED: 'MEASURED',
  ESTIMATED: 'ESTIMATED',
  ASSUMED: 'ASSUMED',
  UNKNOWN: 'UNKNOWN',
};

function registerMarkdown(): string {
  const summary = evidenceSummary(TN_EVIDENCE);
  const rows = TN_EVIDENCE.map((r) => {
    const value = r.value === null ? '—' : r.value;
    const link = r.url ? `[${new URL(r.url).hostname}](${r.url})` : '—';
    return `| \`${r.id}\` | ${r.label} | \`${value}\` | ${r.unit} | **${TYPE_ICON[r.type]}** | ${r.authority} | ${link} | ${r.sourceDate ?? '—'} | ${r.checkedAt} | ${r.confidence} |`;
  });

  const notes = TN_EVIDENCE.filter((r) => r.type === 'UNKNOWN' || r.type === 'ASSUMED')
    .map((r) => `- **\`${r.id}\`** — ${r.notes}`)
    .join('\n');

  return `# سجل الأدلة — تونس (WASIT-TN-MEASURED-ECONOMIC-PILOT-01)

تاريخ القراءة: ${AT}

**الملخص:** ${summary.total} مدخلاً — ${summary.measured} MEASURED · ${summary.estimated} ESTIMATED · ${summary.assumed} ASSUMED · ${summary.unknown} UNKNOWN (منها ${summary.official} من مصدر رسمي).

## السجل

| المعرّف | المدخل | القيمة | الوحدة | النوع | الجهة | المصدر | تاريخ المصدر | تاريخ التحقق | الثقة |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
${rows.join('\n')}

## ملاحظات التحقق للقيم غير المؤكدة

${notes}

## قواعد السجل (مفروضة بالكود والاختبارات)

1. **MEASURED** يتطلب رابطاً وتاريخاً للمصدر وتاريخ تحقق — وإلا رفض السجل نفسه.
2. **UNKNOWN** قيمته \`null\` حصراً؛ لا صفر، ولا ثقة.
3. **ASSUMED** لا يجوز أن ينسب لنفسه جهة رسمية.
4. النسب تُخزَّن كسوراً عشرية (\`0.19\`) لا كأعداد (\`19\`).
5. وجود رابط لا يكفي: المصدر يجب أن ينص على القيمة المحددة. المصدر الرسمي الذي يناقض نفسه (18% مقابل 19%) لا يُرقّى إلى VERIFIED.
`;
}

function scenarioMarkdown(): string {
  const lines: string[] = [];
  for (const c of pilot.cases) {
    lines.push(`### قراءة العمولة: ${c.convention === 'HT' ? 'صافية من الضريبة (HT)' : 'شاملة الضريبة (TTC)'}`);
    lines.push('');
    lines.push('| السيناريو | GMV | إيراد البائع | إيراد المشتري | إجمالي الإيراد | الدفع | الصرف | الامتثال | التشغيل | ضريبة العمولة | صافي الربح | الهامش | التعادل | أدنى حجم |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const s of c.economics.scenarios) {
      lines.push(
        `| ${s.name} | ${s.gmv} | ${s.sellerCommission} | ${s.buyerCommission} | ${s.totalRevenue} | ${s.paymentCost} | ${s.fxCost} | ${s.complianceCost} | ${s.operatingCost} | ${s.commissionTax} | **${s.netProfit}** | ${(Number(s.marginRate) * 100).toFixed(1)}% | ${s.breakEvenOrders ?? '—'} | ${s.minViableOrders ?? '—'} |`,
      );
    }
    lines.push('');
    lines.push(`ضريبة العمولة في هذه القراءة: **${c.commissionVatCost}** (تكلفة) · المحصَّل والمورَّد: **${c.commissionVatCollected}** (ليس إيراداً) · صافي الربح بعدها: **${c.netProfitAfterCommissionVat}** · الهامش: ${(Number(c.marginAfterCommissionVat) * 100).toFixed(1)}%`);
    lines.push('');
    lines.push(`ضريبة السلعة (تمريرية، خارج الإيراد والربح): ${c.economics.scenarios.find((s) => s.name === 'base')!.goodsTaxPassThrough} ${c.economics.currencyCode}`);
    lines.push('');
  }

  return `# جدول السيناريوهات — تونس

العملة: ${pilot.currencyCode} · السلة: ${pilot.basket.amount} TND · ${pilot.basket.derivation}
العمولة: 2% بائع + 2% مشتري من سياسة \`${POLICY.policyRef}\` — لا نسبة مكتوبة في الكود.

${lines.join('\n')}

## قراءة B2B (حساسية، لا دليل)

سلة ${b2b.basketTnd} TND مفترضة، نفس التكاليف ونفس الضريبة:

| GMV | الإيراد | صافي الربح | الهامش | التعادل |
| --- | --- | --- | --- | --- |
| ${b2b.base!.gmv} | ${b2b.base!.totalRevenue} | **${b2b.base!.netProfit}** | ${(Number(b2b.base!.marginRate) * 100).toFixed(1)}% | ${b2b.base!.breakEvenOrders} |

${b2b.note}

## مقارنة HT / TTC / التوزيع

| القراءة | صافي إيراد WASIT | ضريبة مورَّدة | فاتورة البائع | فاتورة المشتري | يخصم المشتري؟ | من يتحملها |
| --- | --- | --- | --- | --- | --- | --- |
${conventionComparison('1265.00').map((r) => `| ${r.convention} | ${r.netRevenue} | ${r.vatRemitted} | ${r.sellerInvoice} | ${r.buyerInvoice} | ${r.buyerCanDeduct ? 'نعم' : 'لا'} | ${r.borneBy} |`).join('\n')}

## مصفوفة الحساسية (سلة × رسوم دفع × قراءة)

| السلة | رسوم الدفع | القراءة | صافي الإيراد | الدفع | المساهمة/عملية | التعادل | صافي الربح عند 500 | الهامش |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
${matrix.map((r) => `| ${r.basketTnd} | ${(Number(r.paymentRate) * 100).toFixed(1)}% | ${r.convention} | ${r.netRevenue} | ${r.paymentCost} | ${r.contributionPerOrder} | ${r.breakEvenOrders ?? '—'} | **${r.netProfitAt500}** | ${(Number(r.marginAt500) * 100).toFixed(1)}% |`).join('\n')}

## البوابة

الحكم: **${gate.decision}** · أساس البيانات: ${gate.economics?.basis} · الموانع: ${gate.blockers.map((b) => `\`${b.code}\``).join(' · ')}

نسبة الضريبة على العمولة في القراءة الشاملة: ${TTC_VAT_SHARE} (19/119).
`;
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'evidence-register.md'), registerMarkdown(), 'utf8');
writeFileSync(join(OUT, 'scenarios.md'), scenarioMarkdown(), 'utf8');

console.log(`Wrote ${join(OUT, 'evidence-register.md')}`);
console.log(`Wrote ${join(OUT, 'scenarios.md')}`);
console.log(`Gate: ${gate.decision} — ${gate.blockers.map((b) => b.code).join(', ')}`);
