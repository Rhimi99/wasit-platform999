import Decimal from 'decimal.js';

const D = (v: string | number) => new Decimal(v);
import { missing, value, type DataQuality, type MarketEconomicInput } from '../market-economics/types.js';
import { recordById, TN_EVIDENCE, type EvidenceRecord } from './evidence.js';

/**
 * Turns the evidence register into the input the engine expects.
 *
 * Nothing here is written by hand: every number comes from a record, so the
 * register and the model cannot drift apart. The quality mapping is deliberate:
 *
 *   OFFICIAL + MEASURED  → VERIFIED   (an official text states it)
 *   PROVIDER + MEASURED  → ESTIMATED  (a published tariff, but not an official act)
 *   ESTIMATED            → ESTIMATED  (derived, derivation written down)
 *   ASSUMED              → ASSUMED    (WASIT chose it)
 *   UNKNOWN              → null       (never zero)
 */

function qualityOf(record: EvidenceRecord): DataQuality {
  if (record.type === 'UNKNOWN' || record.value === null) return 'UNKNOWN';
  if (record.type === 'ASSUMED') return 'ASSUMED';
  if (record.type === 'ESTIMATED') return 'ESTIMATED';
  return record.authority === 'OFFICIAL' ? 'VERIFIED' : 'ESTIMATED';
}

function numeric(records: EvidenceRecord[], id: string, quality?: DataQuality) {
  const record = recordById(records, id);
  const q = quality ?? qualityOf(record);
  if (q === 'UNKNOWN' || record.value === null) {
    return missing<string>(`${record.source} — ${record.notes}`);
  }
  return value(record.value, q as Exclude<DataQuality, 'UNKNOWN'>, record.source, record.checkedAt, record.notes);
}

/**
 * The measured basket in TND: (market value ÷ transactions) × planning FX.
 * The FX rate is an assumption and is carried as one — the basket's own quality
 * cannot be better than the conversion it depends on.
 */
export function derivedBasketTnd(records: EvidenceRecord[] = TN_EVIDENCE): { amount: string; quality: DataQuality; derivation: string } {
  const valueUsd = D(recordById(records, 'market.ecommerce.value.2024').value!);
  const transactions = D(recordById(records, 'market.ecommerce.transactions.2024').value!);
  const fx = D(recordById(records, 'fx.planningTndPerUsd').value!);
  const basketUsd = valueUsd.div(transactions);
  const basketTnd = basketUsd.mul(fx).toDecimalPlaces(2);
  return {
    amount: basketTnd.toFixed(2),
    quality: 'ESTIMATED',
    derivation: `(${valueUsd.toFixed(0)} USD ÷ ${transactions.toFixed(0)} transactions) × ${fx.toFixed(2)} TND/USD = ${basketTnd.toFixed(2)} TND`,
  };
}

export const TN_PILOT_CURRENCY = 'TND';

export function tnPilotInput(records: EvidenceRecord[] = TN_EVIDENCE): MarketEconomicInput {
  const basket = derivedBasketTnd(records);
  return {
    market: 'TN',
    currencyCode: TN_PILOT_CURRENCY,
    averageOrderValue: value(
      basket.amount,
      'ESTIMATED',
      `Derived from BCT market aggregates — ${basket.derivation}`,
      '2026-11-20',
      'Market-wide average e-payment, not a WASIT basket. Includes bill payments and top-ups, so a goods basket is probably higher.',
    ),
    monthlyOrders: numeric(records, 'activity.monthlyOrders'),
    paymentFeeRate: numeric(records, 'payment.rate.national'),
    paymentFixedFee: numeric(records, 'payment.fixedFee'),
    fxSpreadRate: numeric(records, 'fx.spread.domestic'),
    customsDutyRate: numeric(records, 'customs.duty'),
    complianceCostPerOrder: numeric(records, 'cost.compliance.perOrder'),
    complianceCostMonthly: numeric(records, 'cost.compliance.monthly'),
    operatingCostMonthly: numeric(records, 'cost.operating.monthly'),
    invoicingCostMonthly: numeric(records, 'cost.invoicing.monthly'),
    platformAbsorbsCustoms: false,
  };
}

/** The register rows the engine cannot use yet, with the reason. */
export function unusedEvidence(records: EvidenceRecord[] = TN_EVIDENCE) {
  return records
    .filter((r) => r.type === 'UNKNOWN')
    .map((r) => ({ id: r.id, label: r.label, reason: r.notes }));
}
