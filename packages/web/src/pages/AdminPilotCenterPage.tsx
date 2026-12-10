import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  api,
  type PilotCondition,
  type PilotDashboard,
  type PilotEconomicsPanel,
  type PilotEventLog,
  type PilotEvidenceReview,
  type PilotOperation,
  type PilotParty,
} from '@/lib/api';
import { useI18n } from '@/lib/i18n-context';
import { AppLayout } from '@/components/layouts/AppLayout';
import { Badge, Card, EmptyState, ErrorState, SectionHeader, Spinner } from '@/components/ui';

/**
 * The Tunisian pilot operations centre.
 *
 * One screen for status, the five conditions, parties, operations, evidence,
 * economics and the event log. It is a control room, not a switchboard: there is
 * no button that activates the market, starts a real transaction or moves money,
 * and the API it talks to has no such route either.
 */

type Tab = 'status' | 'conditions' | 'parties' | 'operations' | 'evidence' | 'economics' | 'events';

const STATUS_COLOR: Record<PilotDashboard['status'], 'slate' | 'amber' | 'red' | 'teal'> = {
  NOT_STARTED: 'slate',
  PREPARATION: 'amber',
  BLOCKED: 'red',
  READY_FOR_APPROVAL: 'teal',
};

const EVIDENCE_COLOR: Record<string, 'green' | 'teal' | 'amber' | 'red' | 'slate'> = {
  MEASURED: 'green',
  VERIFIED: 'teal',
  ESTIMATED: 'amber',
  ASSUMED: 'amber',
  UNKNOWN: 'red',
};

/**
 * Translates a stable code from the API, falling back to the server's prose.
 *
 * The server sends a code next to every sentence it generates (gate reasons,
 * sample checks, blockers). When a translation exists the interface shows it;
 * when it does not, the server text is still shown rather than a raw key — a
 * missing translation must never blank out a reason the operator needs.
 */
function useCodeText() {
  const { t } = useI18n();
  return (key: string, fallback: string): string => {
    const value = t(key);
    return value === key ? fallback : value;
  };
}

const money = (v: string | null, currency = 'TND') =>
  v === null
    ? '—'
    : `${Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-1 text-lg font-semibold ${tone ?? 'text-slate-900'}`}>{value}</p>
      {hint ? <p className="mt-1 text-[11px] text-slate-500">{hint}</p> : null}
    </Card>
  );
}

export function AdminPilotCenterPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('status');
  const [dashboard, setDashboard] = useState<PilotDashboard | null>(null);
  const [operations, setOperations] = useState<PilotOperation[]>([]);
  const [parties, setParties] = useState<PilotParty[]>([]);
  const [evidence, setEvidence] = useState<PilotEvidenceReview | null>(null);
  const [economics, setEconomics] = useState<PilotEconomicsPanel | null>(null);
  const [events, setEvents] = useState<PilotEventLog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [d, o, p, e, ec, ev] = await Promise.all([
        api.pilotDashboard(),
        api.pilotOperations(),
        api.pilotParties(),
        api.pilotEvidence(),
        api.pilotEconomics(),
        api.pilotEvents(),
      ]);
      setDashboard(d);
      setOperations(o.operations);
      setParties(p.parties);
      setEvidence(e);
      setEconomics(ec);
      setEvents(ev);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = useCallback(
    async (action: () => Promise<unknown>, successKey: string) => {
      setBusy(true);
      setNotice(null);
      setError(null);
      try {
        await action();
        setNotice(t(successKey));
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [load, t],
  );

  const tabs = useMemo(
    () =>
      (['status', 'conditions', 'parties', 'operations', 'evidence', 'economics', 'events'] as Tab[]).map((key) => ({
        key,
        label: t(`admin.pilotCenter.tabs.${key}`),
      })),
    [t],
  );

  if (loading) {
    return (
      <AppLayout>
        <div className="flex justify-center p-12">
          <Spinner />
        </div>
      </AppLayout>
    );
  }

  if (error && !dashboard) {
    return (
      <AppLayout>
        <div className="p-6">
          <ErrorState message={error} onRetry={() => void load()} />
        </div>
      </AppLayout>
    );
  }

  if (!dashboard) return null;

  return (
    <AppLayout>
      <div className="space-y-5 p-4 sm:p-6">
        <SectionHeader
          title={t('admin.pilotCenter.title')}
          subtitle={t('admin.pilotCenter.subtitle')}
          action={
            <div className="flex items-center gap-2">
              <Badge color={STATUS_COLOR[dashboard.status]}>{t(`admin.pilotCenter.status.${dashboard.status}`)}</Badge>
              <Badge color="red">{t('admin.pilotCenter.activationBlocked')}</Badge>
            </div>
          }
        />

        <Card className="border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {t('admin.pilotCenter.notAnAuthorisation')}
        </Card>

        {notice ? <Card className="border-teal-200 bg-teal-50 p-3 text-sm text-teal-900">{notice}</Card> : null}
        {error ? <ErrorState message={error} /> : null}

        <div className="flex flex-wrap gap-2">
          {tabs.map((entry) => (
            <button
              key={entry.key}
              type="button"
              onClick={() => setTab(entry.key)}
              className={`rounded-full px-3 py-1.5 text-sm ${
                tab === entry.key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {entry.label}
            </button>
          ))}
        </div>

        {tab === 'status' ? (
          <StatusTab dashboard={dashboard} />
        ) : null}

        {tab === 'conditions' ? (
          <ConditionsTab
            conditions={dashboard.conditions}
            busy={busy}
            onAttach={(code, payload) => void run(() => api.pilotAttachConditionEvidence(code, payload), 'admin.pilotCenter.condition.attached')}
            onClose={(code, reason) => void run(() => api.pilotCloseCondition(code, reason), 'admin.pilotCenter.condition.closed')}
            onReopen={(code, reason) => void run(() => api.pilotReopenCondition(code, reason), 'admin.pilotCenter.condition.reopened')}
          />
        ) : null}

        {tab === 'parties' ? (
          <PartiesTab
            parties={parties}
            busy={busy}
            onRegister={(payload) => void run(() => api.pilotRegisterParty(payload), 'admin.pilotCenter.party.registered')}
            onEligibility={(id, eligible, reason) =>
              void run(() => api.pilotSetPartyEligibility(id, eligible, reason), 'admin.pilotCenter.party.updated')
            }
          />
        ) : null}

        {tab === 'operations' ? <OperationsTab operations={operations} /> : null}

        {tab === 'evidence' ? <EvidenceTab evidence={evidence} /> : null}

        {tab === 'economics' ? <EconomicsTab economics={economics} /> : null}

        {tab === 'events' ? <EventsTab events={events} /> : null}
      </div>
    </AppLayout>
  );
}

function StatusTab({ dashboard }: { dashboard: PilotDashboard }) {
  const { t } = useI18n();
  const tx = useCodeText();
  const c = dashboard.counts;
  const s = dashboard.sample;
  return (
    <div className="space-y-4">
      <Card className="p-4">
        <p className="text-sm text-slate-700">
          {tx(`admin.pilotCenter.statusNote.${dashboard.status}`, dashboard.statusNote)}
        </p>
        <p className="mt-2 text-xs text-slate-500">
          {t('admin.pilotCenter.gate')}: <strong>{dashboard.gate.decision}</strong> · {t('admin.pilotCenter.basis')}:{' '}
          <strong>{dashboard.gate.basis}</strong> · {t('admin.pilotCenter.costEvidence')}:{' '}
          <strong>{dashboard.gate.costEvidence}</strong>
        </p>
        <ul className="mt-2 list-inside list-disc text-xs text-slate-600">
          {dashboard.gate.reasons.map((reason, index) => {
            const name = dashboard.gate.reasonCodes?.[index] ?? '';
            // Two reasons carry a count the operator needs; the rest are prose.
            const counts: Record<string, number> = {
              CONDITIONS_OPEN: dashboard.gate.conditions.filter((c) => c.status === 'OPEN').length,
              SYNTHETIC_EXCLUDED: c.synthetic,
            };
            const text = tx(`admin.pilotCenter.gateReason.${name}`, reason);
            const n = counts[name];
            return <li key={reason}>{n === undefined ? text : text.replace('{n}', String(n))}</li>;
          })}
        </ul>
      </Card>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={t('admin.pilotCenter.kpi.real')} value={String(c.real)} hint={t('admin.pilotCenter.kpi.realHint')} />
        <Kpi
          label={t('admin.pilotCenter.kpi.synthetic')}
          value={String(c.synthetic)}
          hint={t('admin.pilotCenter.kpi.syntheticHint')}
          tone="text-slate-500"
        />
        <Kpi label={t('admin.pilotCenter.kpi.completed')} value={String(c.completed)} />
        <Kpi label={t('admin.pilotCenter.kpi.inProgress')} value={String(c.inProgress)} />
        <Kpi label={t('admin.pilotCenter.kpi.cancelled')} value={String(c.cancelled)} />
        <Kpi label={t('admin.pilotCenter.kpi.refunded')} value={String(c.refunded)} />
        <Kpi label={t('admin.pilotCenter.kpi.pending')} value={String(c.pending)} />
        <Kpi label={t('admin.pilotCenter.kpi.rejected')} value={String(c.rejected)} />
      </div>

      <Card className="p-4">
        <p className="text-sm font-semibold text-slate-900">{t('admin.pilotCenter.sample.title')}</p>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-slate-900" style={{ width: `${s.percent}%` }} />
        </div>
        <p className="mt-2 text-xs text-slate-600">
          {s.completed}/{s.targetOrders} · {s.days}/{s.targetDays} {t('admin.pilotCenter.days')} · {s.percent}%
        </p>
        <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-600">
          <Badge color="slate">B2B {s.split.b2b}</Badge>
          <Badge color="slate">B2C {s.split.b2c}</Badge>
          <Badge color="slate">{t('admin.pilotCenter.scope.DOMESTIC')} {s.split.domestic}</Badge>
          <Badge color="amber">{t('admin.pilotCenter.scope.CROSS_BORDER')} {s.split.crossBorder}</Badge>
        </div>
        <ul className="mt-3 space-y-1 text-xs text-slate-600">
          {s.checks.map((check) => (
            <li key={check.code}>
              {check.ok ? '✓' : '✕'} {tx(`admin.pilotCenter.check.${check.code}`, check.code)} — {check.detail}
            </li>
          ))}
        </ul>
      </Card>

      <div className="grid gap-3 md:grid-cols-3">
        <Kpi label={t('admin.pilotCenter.kpi.sellers')} value={String(dashboard.parties.sellers)} />
        <Kpi label={t('admin.pilotCenter.kpi.buyers')} value={String(dashboard.parties.buyers)} />
        <Kpi
          label={t('admin.pilotCenter.kpi.eligible')}
          value={String(dashboard.parties.eligible)}
          hint={t('admin.pilotCenter.kpi.eligibleHint')}
        />
      </div>

      <Card className="border-red-200 bg-red-50 p-3 text-xs text-red-900">
        {t('admin.pilotCenter.capabilities.noActivation')}
      </Card>
    </div>
  );
}

function ConditionsTab({
  conditions,
  busy,
  onAttach,
  onClose,
  onReopen,
}: {
  conditions: PilotCondition[];
  busy: boolean;
  onAttach: (code: string, payload: { reference: string; documentHash: string; issuedAt: string; note?: string | null }) => void;
  onClose: (code: string, reason: string) => void;
  onReopen: (code: string, reason: string) => void;
}) {
  const { t } = useI18n();
  const tx = useCodeText();
  const [draft, setDraft] = useState<Record<string, { reference: string; documentHash: string; issuedAt: string; reason: string }>>({});

  const value = (code: string, field: 'reference' | 'documentHash' | 'issuedAt' | 'reason') =>
    draft[code]?.[field] ?? '';
  const set = (code: string, field: 'reference' | 'documentHash' | 'issuedAt' | 'reason', v: string) =>
    setDraft((prev) => ({
      ...prev,
      [code]: {
        reference: prev[code]?.reference ?? '',
        documentHash: prev[code]?.documentHash ?? '',
        issuedAt: prev[code]?.issuedAt ?? '',
        reason: prev[code]?.reason ?? '',
        [field]: v,
      },
    }));

  return (
    <div className="space-y-3">
      {conditions.map((condition) => (
        <Card key={condition.code} className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-slate-900">{t(`admin.pilotCenter.condition.${condition.code}`)}</p>
              <p className="mt-1 text-xs text-slate-600">
                {tx(`admin.pilotCenter.cond.${condition.code}.requirement`, condition.requirement)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge color={condition.status === 'CLOSED' ? 'green' : 'amber'}>{condition.status}</Badge>
              <Badge color="slate">{tx(`admin.pilotCenter.condOwner.${condition.owner}`, condition.owner)}</Badge>
            </div>
          </div>

          <p className="mt-2 text-xs text-slate-500">
            {t('admin.pilotCenter.condition.reason')}:{' '}
            {condition.status === 'OPEN' && condition.reason === condition.requirement
              ? tx(`admin.pilotCenter.cond.${condition.code}.requirement`, condition.reason)
              : condition.reason}
          </p>
          <p className="text-xs text-slate-500">
            {t('admin.pilotCenter.condition.evidenceKind')}: {condition.evidenceKind} ·{' '}
            {t('admin.pilotCenter.condition.evidenceCount')}: {condition.evidenceCount} ·{' '}
            {t('admin.pilotCenter.condition.updated')}: {condition.lastUpdatedAt} ({condition.updatedBy})
          </p>

          {condition.evidence.length > 0 ? (
            <ul className="mt-2 space-y-1 text-[11px] text-slate-600">
              {condition.evidence.map((e) => (
                <li key={e.id}>
                  {e.reference} · {e.documentHash.slice(0, 12)}… · {e.issuedAt} · {e.attachedBy}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-red-700">{t('admin.pilotCenter.condition.evidenceRequired')}</p>
          )}

          {condition.status === 'OPEN' ? (
            <div className="mt-3 grid gap-2 md:grid-cols-4">
              <input
                className="rounded border border-slate-300 px-2 py-1 text-xs"
                placeholder={t('admin.pilotCenter.condition.reference')}
                value={value(condition.code, 'reference')}
                onChange={(e) => set(condition.code, 'reference', e.target.value)}
              />
              <input
                className="rounded border border-slate-300 px-2 py-1 text-xs"
                placeholder={t('admin.pilotCenter.condition.hash')}
                value={value(condition.code, 'documentHash')}
                onChange={(e) => set(condition.code, 'documentHash', e.target.value)}
              />
              <input
                className="rounded border border-slate-300 px-2 py-1 text-xs"
                placeholder="2026-12-01"
                value={value(condition.code, 'issuedAt')}
                onChange={(e) => set(condition.code, 'issuedAt', e.target.value)}
              />
              <button
                type="button"
                disabled={busy}
                className="rounded bg-slate-900 px-3 py-1 text-xs text-white disabled:opacity-50"
                onClick={() =>
                  onAttach(condition.code, {
                    reference: value(condition.code, 'reference'),
                    documentHash: value(condition.code, 'documentHash'),
                    issuedAt: value(condition.code, 'issuedAt'),
                  })
                }
              >
                {t('admin.pilotCenter.condition.attachEvidence')}
              </button>
              <input
                className="rounded border border-slate-300 px-2 py-1 text-xs md:col-span-3"
                placeholder={t('admin.pilotCenter.condition.closeReason')}
                value={value(condition.code, 'reason')}
                onChange={(e) => set(condition.code, 'reason', e.target.value)}
              />
              <button
                type="button"
                disabled={busy}
                className="rounded border border-slate-900 px-3 py-1 text-xs text-slate-900 disabled:opacity-50"
                onClick={() => onClose(condition.code, value(condition.code, 'reason'))}
              >
                {t('admin.pilotCenter.condition.close')}
              </button>
            </div>
          ) : (
            <div className="mt-3 grid gap-2 md:grid-cols-4">
              <input
                className="rounded border border-slate-300 px-2 py-1 text-xs md:col-span-3"
                placeholder={t('admin.pilotCenter.condition.reopenReason')}
                value={value(condition.code, 'reason')}
                onChange={(e) => set(condition.code, 'reason', e.target.value)}
              />
              <button
                type="button"
                disabled={busy}
                className="rounded border border-slate-400 px-3 py-1 text-xs text-slate-700 disabled:opacity-50"
                onClick={() => onReopen(condition.code, value(condition.code, 'reason'))}
              >
                {t('admin.pilotCenter.condition.reopen')}
              </button>
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}

function PartiesTab({
  parties,
  busy,
  onRegister,
  onEligibility,
}: {
  parties: PilotParty[];
  busy: boolean;
  onRegister: (payload: { id: string; kind: 'B2B' | 'B2C'; role: 'SELLER' | 'BUYER'; channel: 'B2B' | 'B2C' }) => void;
  onEligibility: (id: string, eligible: boolean, reason: string) => void;
}) {
  const { t } = useI18n();
  const [form, setForm] = useState({ id: '', kind: 'B2C' as 'B2B' | 'B2C', role: 'BUYER' as 'SELLER' | 'BUYER' });
  const [reason, setReason] = useState('');

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <p className="text-sm font-semibold text-slate-900">{t('admin.pilotCenter.party.register')}</p>
        <p className="mt-1 text-xs text-slate-500">{t('admin.pilotCenter.party.syntheticOnly')}</p>
        <div className="mt-2 grid gap-2 md:grid-cols-4">
          <input
            className="rounded border border-slate-300 px-2 py-1 text-xs"
            placeholder="SYN-seller-001"
            value={form.id}
            onChange={(e) => setForm({ ...form, id: e.target.value })}
          />
          <select
            className="rounded border border-slate-300 px-2 py-1 text-xs"
            value={form.kind}
            onChange={(e) => setForm({ ...form, kind: e.target.value as 'B2B' | 'B2C' })}
          >
            <option value="B2B">B2B</option>
            <option value="B2C">B2C</option>
          </select>
          <select
            className="rounded border border-slate-300 px-2 py-1 text-xs"
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value as 'SELLER' | 'BUYER' })}
          >
            <option value="SELLER">{t('admin.pilotCenter.party.seller')}</option>
            <option value="BUYER">{t('admin.pilotCenter.party.buyer')}</option>
          </select>
          <button
            type="button"
            disabled={busy || !form.id}
            className="rounded bg-slate-900 px-3 py-1 text-xs text-white disabled:opacity-50"
            onClick={() => onRegister({ ...form, channel: form.kind })}
          >
            {t('admin.pilotCenter.party.register')}
          </button>
        </div>
      </Card>

      {parties.length === 0 ? (
        <EmptyState title={t('admin.pilotCenter.party.empty')} />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="p-2 text-start">{t('admin.pilotCenter.party.id')}</th>
                <th className="p-2 text-start">{t('admin.pilotCenter.party.kind')}</th>
                <th className="p-2 text-start">{t('admin.pilotCenter.party.role')}</th>
                <th className="p-2 text-start">{t('admin.pilotCenter.party.verification')}</th>
                <th className="p-2 text-start">{t('admin.pilotCenter.party.registeredAt')}</th>
                <th className="p-2 text-start">{t('admin.pilotCenter.party.eligibility')}</th>
                <th className="p-2 text-start" />
              </tr>
            </thead>
            <tbody>
              {parties.map((party) => (
                <tr key={party.id} className="border-t border-slate-100">
                  <td className="p-2 font-mono">{party.id}</td>
                  <td className="p-2">{party.kind}</td>
                  <td className="p-2">{party.role === 'SELLER' ? t('admin.pilotCenter.party.seller') : t('admin.pilotCenter.party.buyer')}</td>
                  <td className="p-2">
                    <Badge color={party.eligible ? 'green' : 'amber'}>{party.verification}</Badge>
                  </td>
                  <td className="p-2 text-slate-500">{party.registeredAt.slice(0, 10)}</td>
                  <td className="p-2">{party.eligible ? t('admin.pilotCenter.party.eligible') : t('admin.pilotCenter.party.notEligible')}</td>
                  <td className="p-2">
                    <div className="flex items-center gap-1">
                      <input
                        className="w-40 rounded border border-slate-300 px-1 py-0.5 text-[11px]"
                        placeholder={t('admin.pilotCenter.party.reason')}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      />
                      <button
                        type="button"
                        disabled={busy}
                        className="rounded border border-slate-300 px-2 py-0.5 text-[11px] disabled:opacity-50"
                        onClick={() => onEligibility(party.id, !party.eligible, reason)}
                      >
                        {party.eligible ? t('admin.pilotCenter.party.revoke') : t('admin.pilotCenter.party.grant')}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function OperationsTab({ operations }: { operations: PilotOperation[] }) {
  const { t } = useI18n();
  const tx = useCodeText();
  if (operations.length === 0) return <EmptyState title={t('admin.pilotCenter.operations.empty')} />;

  return (
    <div className="space-y-3">
      {operations.map((op) => (
        <Card key={op.id} className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-mono text-sm font-semibold text-slate-900">{op.id}</p>
              <p className="mt-1 text-xs text-slate-600">
                {op.sellerId} → {op.buyerId} · {op.channel} · {t(`admin.pilotCenter.scope.${op.scope}`)} · {op.category}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge color={op.status === 'COMPLETED' ? 'green' : op.status === 'IN_PROGRESS' ? 'amber' : 'slate'}>
                {op.status}
              </Badge>
              <Badge color="slate">{t(`admin.pilotCenter.stage.${op.stage}`)}</Badge>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 text-xs md:grid-cols-4">
            <div>
              {t('admin.pilotCenter.operations.goodsValue')}: <strong>{money(op.goodsValue)}</strong>
            </div>
            <div>
              {t('admin.pilotCenter.operations.commission')}: <strong>{money(op.commission)}</strong>
            </div>
            <div>
              {t('admin.pilotCenter.operations.updated')}: <span className="text-slate-500">{op.lastUpdated.slice(0, 16)}</span>
            </div>
            <div>
              {t('admin.pilotCenter.operations.evidence')}:{' '}
              <span className={op.evidence.unknowns > 0 ? 'text-amber-700' : 'text-slate-600'}>
                {op.evidence.measured} ✓ / {op.evidence.unknowns} ?
              </span>
            </div>
          </div>

          <ol className="mt-3 flex flex-wrap gap-1 text-[10px]">
            {op.steps.map((step, index) => (
              <li
                key={step.stage}
                className={`rounded px-1.5 py-0.5 ${
                  step.reached ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-400'
                }`}
                title={step.at ?? undefined}
              >
                {index + 1}. {t(`admin.pilotCenter.stage.${step.stage}`)}
              </li>
            ))}
          </ol>

          {op.blockers.length > 0 ? (
            <p className="mt-2 text-[11px] text-amber-700">
              {op.blockers
                .map((blocker, index) => tx(`admin.pilotCenter.blocker.${op.blockerCodes?.[index] ?? ''}`, blocker))
                .join(' · ')}
            </p>
          ) : null}
        </Card>
      ))}
    </div>
  );
}

function EvidenceTab({ evidence }: { evidence: PilotEvidenceReview | null }) {
  const { t } = useI18n();
  if (!evidence) return null;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {evidence.classes.map((row) => (
          <Kpi key={row.evidence} label={row.evidence} value={String(row.fields)} hint={`${row.records} records`} />
        ))}
      </div>

      <Card className="space-y-2 p-4">
        {evidence.warnings.map((warning) => (
          <div key={warning.code} className="flex items-start justify-between gap-2 text-xs">
            <div>
              <p className="font-semibold text-slate-800">
                {t(`admin.pilotCenter.evidence.warning.${warning.code}`)}
              </p>
              <p className="text-slate-500">{warning.detail}</p>
            </div>
            <Badge color={warning.severity === 'ERROR' ? 'red' : 'amber'}>{warning.count}</Badge>
          </div>
        ))}
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-[11px]">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="p-2 text-start">{t('admin.pilotCenter.evidence.record')}</th>
              <th className="p-2 text-start">{t('admin.pilotCenter.evidence.field')}</th>
              <th className="p-2 text-start">{t('admin.pilotCenter.evidence.class')}</th>
              <th className="p-2 text-start">{t('admin.pilotCenter.evidence.value')}</th>
              <th className="p-2 text-start">{t('admin.pilotCenter.evidence.source')}</th>
              <th className="p-2 text-start">{t('admin.pilotCenter.evidence.measuredAt')}</th>
              <th className="p-2 text-start">{t('admin.pilotCenter.evidence.enteredBy')}</th>
            </tr>
          </thead>
          <tbody>
            {evidence.rows.slice(0, 200).map((row, index) => (
              <tr key={`${row.recordId}-${row.field}-${index}`} className="border-t border-slate-100">
                <td className="p-2 font-mono">
                  {row.recordId}
                  {row.synthetic ? <span className="ms-1 text-amber-600">•</span> : null}
                </td>
                <td className="p-2 font-mono">{row.field}</td>
                <td className="p-2">
                  <Badge color={EVIDENCE_COLOR[row.evidence] ?? 'slate'}>{row.evidence}</Badge>
                </td>
                <td className="p-2">{row.value ?? '—'}</td>
                <td className="p-2 text-slate-500">{row.source ?? '—'}</td>
                <td className="p-2 text-slate-500">{row.measuredAt ?? '—'}</td>
                <td className="p-2 text-slate-500">{row.enteredBy}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function EconomicsTab({ economics }: { economics: PilotEconomicsPanel | null }) {
  const { t } = useI18n();
  if (!economics) return null;
  const a = economics.actual.metrics;
  const s = economics.synthetic.metrics;

  return (
    <div className="space-y-4">
      <Card className="border-slate-900 p-4">
        <p className="text-sm font-semibold text-slate-900">{t('admin.pilotCenter.economics.actual')}</p>
        <p className="mt-1 text-xs text-slate-500">{economics.actual.label}</p>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi label={t('admin.pilotCenter.economics.gmv')} value={money(a.gmv)} />
          <Kpi label={t('admin.pilotCenter.economics.basket')} value={money(a.averageBasket)} />
          <Kpi label={t('admin.pilotCenter.economics.commission')} value={money(a.commission.total)} />
          <Kpi label={t('admin.pilotCenter.economics.net')} value={money(a.netContribution)} />
          <Kpi label={t('admin.pilotCenter.economics.sellerShare')} value={money(a.commission.seller)} />
          <Kpi label={t('admin.pilotCenter.economics.buyerShare')} value={money(a.commission.buyer)} />
          <Kpi label={t('admin.pilotCenter.economics.fees')} value={money(a.payment.fees)} />
          <Kpi label={t('admin.pilotCenter.economics.refundFees')} value={money(a.payment.refundFees)} />
          <Kpi label={t('admin.pilotCenter.economics.operations')} value={money(a.costs.operations)} />
          <Kpi label={t('admin.pilotCenter.economics.compliance')} value={money(a.costs.compliance)} />
          <Kpi
            label={t('admin.pilotCenter.economics.breakEven')}
            value={economics.actual.report.projection.breakEvenOrders === null ? '—' : String(economics.actual.report.projection.breakEvenOrders)}
          />
          <Kpi label={t('admin.pilotCenter.economics.confidence')} value={a.confidence} />
        </div>
        <p className="mt-3 text-xs text-slate-600">
          {t('admin.pilotCenter.economics.statuses')}:{' '}
          {a.statuses.map((row) => `${row.status} ${row.count}`).join(' · ') || '—'}
        </p>
      </Card>

      <Card className="border-amber-200 bg-amber-50 p-4">
        <p className="text-sm font-semibold text-amber-900">{t('admin.pilotCenter.economics.synthetic')}</p>
        <p className="mt-1 text-xs text-amber-800">{economics.synthetic.label}</p>
        <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi label={t('admin.pilotCenter.economics.gmv')} value={money(s.gmv)} />
          <Kpi label={t('admin.pilotCenter.economics.commission')} value={money(s.commission.total)} />
          <Kpi label={t('admin.pilotCenter.economics.net')} value={money(s.netContribution)} />
          <Kpi label={t('admin.pilotCenter.economics.records')} value={String(s.completed)} />
        </div>
      </Card>

      <Card className="p-4">
        <p className="text-sm font-semibold text-slate-900">{t('admin.pilotCenter.economics.conventions')}</p>
        <table className="mt-2 w-full text-xs">
          <thead className="text-slate-500">
            <tr>
              <th className="p-1 text-start">HT / TTC / SPLIT</th>
              <th className="p-1 text-start">{t('admin.pilotCenter.economics.vat')}</th>
              <th className="p-1 text-start">{t('admin.pilotCenter.economics.contribution')}</th>
            </tr>
          </thead>
          <tbody>
            {economics.conventions.map((row) => (
              <tr key={row.convention} className="border-t border-slate-100">
                <td className="p-1 font-semibold">{row.convention}</td>
                <td className="p-1">{money(row.revenue)}</td>
                <td className="p-1">{money(row.contribution)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[11px] text-slate-500">{t('admin.pilotCenter.economics.noChoice')}</p>
        <p className="mt-1 text-[11px] text-slate-500">
          {t('admin.pilotCenter.economics.fixed')}: {economics.fixedCosts ? money(economics.fixedCosts.monthly) : '—'}
        </p>
      </Card>
    </div>
  );
}

function EventsTab({ events }: { events: PilotEventLog | null }) {
  const { t } = useI18n();
  const tx = useCodeText();
  if (!events) return null;
  return (
    <div className="space-y-3">
      <Card className={`p-4 ${events.integrity.ok ? 'border-teal-200 bg-teal-50' : 'border-red-200 bg-red-50'}`}>
        <p className="text-sm font-semibold">
          {t('admin.pilotCenter.events.integrity')}: {events.integrity.ok ? t('admin.pilotCenter.events.valid') : `${t('admin.pilotCenter.events.broken')} ${events.integrity.brokenAt}`}
        </p>
        <ul className="mt-2 list-inside list-disc text-xs text-slate-700">
          {events.gateBlockers.map((blocker, index) => (
            <li key={blocker}>
              {tx(`admin.pilotCenter.gateReason.${events.gateBlockerCodes?.[index] ?? ''}`, blocker)}
            </li>
          ))}
        </ul>
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-[11px]">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="p-2 text-start">#</th>
              <th className="p-2 text-start">{t('admin.pilotCenter.events.at')}</th>
              <th className="p-2 text-start">{t('admin.pilotCenter.events.actor')}</th>
              <th className="p-2 text-start">{t('admin.pilotCenter.events.action')}</th>
              <th className="p-2 text-start">{t('admin.pilotCenter.events.record')}</th>
              <th className="p-2 text-start">{t('admin.pilotCenter.events.reason')}</th>
            </tr>
          </thead>
          <tbody>
            {[...events.entries].reverse().slice(0, 200).map((entry) => (
              <tr key={entry.seq} className="border-t border-slate-100">
                <td className="p-2 text-slate-400">{entry.seq}</td>
                <td className="p-2 text-slate-500">{entry.at.slice(0, 19).replace('T', ' ')}</td>
                <td className="p-2 font-mono">{entry.actor}</td>
                <td className="p-2">
                  <Badge color="slate">{entry.action}</Badge>
                </td>
                <td className="p-2 font-mono">{entry.recordId}</td>
                <td className="p-2 text-slate-500">{entry.reason ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
