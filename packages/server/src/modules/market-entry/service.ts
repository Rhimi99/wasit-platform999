import { and, desc, eq } from 'drizzle-orm';
import { ApiError } from '@wasit/shared';
import type { DB } from '../../db/client';
import { commissionPolicies } from '../../db/schema/engine';
import { writeAudit } from '../../lib/audit';
import {
  HYPOTHESIS_PACKS,
  evaluateAllEconomics,
  evaluateMarketEconomics,
  type MarketEconomicInput,
  recommendFromEconomics,
  type MarketEconomics,
} from '../../lib/market-economics/index.js';
import { commissionTaxGate } from '../../lib/intermediary-tax/index.js';
import {
  assertDecisionAllowed,
  decisionJournal,
  evaluateAll,
  evaluateOne,
  evidenceHash,
  isMarketCode,
  riskLevel,
  type CommissionPolicy,
  type Decision,
  type MarketCode,
  type MarketEntryInput,
} from '../../lib/market-entry/index.js';

/**
 * Market-entry desk.
 *
 * The evaluation is pure; this service supplies only what the pure layer must
 * not own: the approved commission policy (read from configuration) and the
 * audit trail. It never opens, closes or activates a market — recording a
 * decision is a note about a market, not a switch.
 */

/** Reads the platform's base commission policy. No rate is written in code. */
export async function resolveBaseCommissionPolicy(db: DB): Promise<CommissionPolicy> {
  const rows = await db
    .select()
    .from(commissionPolicies)
    .where(and(eq(commissionPolicies.isActive, true), eq(commissionPolicies.policyType, 'BASE')))
    .orderBy(desc(commissionPolicies.priority))
    .limit(1);

  const policy = rows[0];
  if (!policy) {
    throw ApiError.commissionPolicyMissing('No active BASE commission policy is configured.');
  }

  return {
    sellerRate: String(policy.sellerRate ?? '0'),
    buyerRate: String(policy.buyerRate ?? '0'),
    policyRef: `commission_policies:${policy.id}`,
  };
}

function economicSummary(economics: MarketEconomics) {
  const base = economics.scenarios.find((s) => s.name === 'base') ?? null;
  const conservative = economics.scenarios.find((s) => s.name === 'conservative') ?? null;
  return {
    basis: economics.basis,
    dataQuality: economics.dataQuality,
    currencyCode: economics.currencyCode,
    base: base
      ? {
          totalRevenue: base.totalRevenue,
          netProfit: base.netProfit,
          marginRate: base.marginRate,
          breakEvenOrders: base.breakEvenOrders,
          ceilingMarginRate: base.ceilingMarginRate,
        }
      : null,
    conservativeNetProfit: conservative?.netProfit ?? null,
    caveats: economics.caveats,
  };
}

/**
 * The economic scenarios for every market, plus what they suggest. The
 * recommendation is advice: it cannot open a market, and the gate re-checks
 * every rule before anything is recorded.
 */
export async function listMarketEconomics(db: DB, at: string) {
  const commissionPolicy = await resolveBaseCommissionPolicy(db);
  return evaluateAllEconomics({ at, policy: commissionPolicy }).map((economics) => {
    const gate = commissionTaxGate(economics.market);
    return {
      ...economics,
      recommendation: recommendFromEconomics(economics, gate?.settled ?? false),
    };
  });
}

export async function getMarketEconomics(db: DB, market: string, at: string) {
  if (!isMarketCode(market)) throw ApiError.notFound(`Unknown market: ${market}`);
  const commissionPolicy = await resolveBaseCommissionPolicy(db);
  const economics = evaluateMarketEconomics(market, { at, policy: commissionPolicy });
  if (!economics) throw ApiError.notFound(`Unknown market: ${market}`);
  const gate = commissionTaxGate(market);
  return { ...economics, recommendation: recommendFromEconomics(economics, gate?.settled ?? false) };
}

/** Field overrides an analyst may supply. Each carries its own quality and source. */
export type EconomicOverride = {
  value: string;
  quality: 'VERIFIED' | 'ESTIMATED' | 'ASSUMED';
  source: string | null;
  asOf: string | null;
};

const OVERRIDABLE = [
  'averageOrderValue',
  'monthlyOrders',
  'paymentFeeRate',
  'paymentFixedFee',
  'fxSpreadRate',
  'customsDutyRate',
  'complianceCostPerOrder',
  'complianceCostMonthly',
  'operatingCostMonthly',
  'invoicingCostMonthly',
] as const;

/**
 * Recomputes one market with analyst-supplied values or scenario deltas.
 * Nothing is persisted: the result is a what-if, and the caller's quality tag
 * decides whether it counts as evidence or stays a hypothesis.
 */
export async function evaluateMarketEconomicsWithOverrides(
  db: DB,
  market: string,
  at: string,
  body: { overrides?: Partial<Record<(typeof OVERRIDABLE)[number], EconomicOverride>>; scenarios?: MarketEconomicInput['scenarios'] },
) {
  if (!isMarketCode(market)) throw ApiError.notFound(`Unknown market: ${market}`);
  const commissionPolicy = await resolveBaseCommissionPolicy(db);
  const baseInput = { ...HYPOTHESIS_PACKS[market] };

  for (const field of OVERRIDABLE) {
    const override = body.overrides?.[field];
    if (!override) continue;
    (baseInput as Record<string, unknown>)[field] = {
      value: override.value,
      quality: override.quality,
      source: override.source,
      asOf: override.asOf,
    };
  }
  if (body.scenarios) baseInput.scenarios = body.scenarios;

  const economics = evaluateMarketEconomics(market, { at, policy: commissionPolicy, input: baseInput });
  if (!economics) throw ApiError.notFound(`Unknown market: ${market}`);
  const gate = commissionTaxGate(market);
  return { ...economics, recommendation: recommendFromEconomics(economics, gate?.settled ?? false) };
}

export async function listMarketEvaluations(db: DB, at: string) {
  const commissionPolicy = await resolveBaseCommissionPolicy(db);
  const economics = evaluateAllEconomics({ at, policy: commissionPolicy });
  const byMarket = new Map(economics.map((e) => [e.market, economicSummary(e)]));
  return evaluateAll({ at, commissionPolicy }).map((evaluation) => ({
    ...evaluation,
    economics: byMarket.get(evaluation.market) ?? null,
  }));
}

export async function getMarketEvaluation(db: DB, market: string, at: string, input?: Partial<MarketEntryInput>) {
  if (!isMarketCode(market)) throw ApiError.notFound(`Unknown market: ${market}`);
  const commissionPolicy = await resolveBaseCommissionPolicy(db);
  const economics = evaluateMarketEconomics(market, { at, policy: commissionPolicy });
  return evaluateOne(market, {
    at,
    commissionPolicy,
    input,
    economics: economics ? economicSummary(economics) : null,
  });
}

export interface RecordDecisionInput {
  actorId: string;
  ipAddress: string | null;
  userAgent: string | null;
  market: string;
  decision: Decision;
  reason: string;
  at: string;
  input?: Partial<MarketEntryInput>;
}

/**
 * Records an owner decision. The gate's verdict is recomputed at record time:
 * a GO cannot be recorded over an open blocker, and a NO-GO cannot be softened.
 */
export async function recordMarketDecision(db: DB, args: RecordDecisionInput) {
  if (!isMarketCode(args.market)) throw ApiError.notFound(`Unknown market: ${args.market}`);

  const commissionPolicy = await resolveBaseCommissionPolicy(db);
  const evaluation = evaluateOne(args.market, { at: args.at, commissionPolicy, input: args.input });

  assertDecisionAllowed(evaluation.decision, args.decision);

  const record = decisionJournal.append({
    actorId: args.actorId,
    market: args.market as MarketCode,
    decision: args.decision,
    reason: args.reason,
    evidenceHash: evidenceHash(evaluation),
    rulesVersion: evaluation.rulesVersion,
    evaluatedAt: evaluation.evaluatedAt,
  });

  await writeAudit(
    db,
    { actorId: args.actorId, ipAddress: args.ipAddress, userAgent: args.userAgent },
    {
      action: 'MARKET_ENTRY.DECISION_RECORDED',
      entityType: 'market',
      entityId: args.market,
      before: null,
      after: {
        decision: args.decision,
        computed: evaluation.decision,
        risk: riskLevel(evaluation),
        evidenceHash: record.evidenceHash,
        rulesVersion: record.rulesVersion,
        journalSeq: record.seq,
        journalHash: record.hash,
      },
      metadata: { reason: args.reason },
    },
  );

  return { record, evaluation };
}

/** The journal, newest first, plus its integrity check. */
export function listDecisionRecords() {
  return { entries: [...decisionJournal.list()].reverse(), integrity: decisionJournal.verify() };
}
