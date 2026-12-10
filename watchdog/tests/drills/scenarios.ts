import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { signHeartbeat } from '../../src/contract.js';
import { FileStore } from '../../src/store.js';
import { Watchdog } from '../../src/watchdog.js';
import {
  DRILL_ENV,
  DRILL_KEY_ID,
  DRILL_SECRET,
  EVAL_EVERY_MS,
  HTTP_500,
  INTERVAL_MS,
  OK,
  DrillClock,
  ScriptedProvider,
  T0,
  createWorld,
  median,
  type World,
} from './harness.js';

/**
 * P2-5 drills.
 *
 * Scope is fixed by P2-0: `docs/P2-0-ACCEPTANCE-CRITERIA.md` §1 (ten scenarios)
 * and the report's §6 table. Nothing here adds a capability; each drill drives
 * the existing watchdog/delivery code with synthetic beats and a fake clock.
 *
 * Grading rule (stated, not implied): latency is measured from the moment the
 * fault starts (T_stop / T_delay / T_stall) to the timestamp of the evaluation
 * that first raises the incident. It is compared to the P2-0 number with **no
 * tolerance**. A discrete evaluator and the heartbeat phase both add latency,
 * so a threshold that sits exactly on the target cannot meet it.
 */

export type DrillStatus = 'PASS' | 'FAIL' | 'BLOCKED' | 'NOT TESTED';

export interface DrillResult {
  id: string;
  title: string;
  criterion: string;
  source: string;
  status: DrillStatus;
  expected: string;
  actual: string;
  targetMs: number | null;
  repetitions: number;
  measurementsMs: number[];
  medianMs: number | null;
  worstMs: number | null;
  steps: string[];
  evidence: Record<string, unknown>;
  limitations: string[];
}

function result(partial: Omit<DrillResult, 'repetitions' | 'measurementsMs' | 'medianMs' | 'worstMs'> & {
  measurementsMs?: number[];
  repetitions?: number;
}): DrillResult {
  const measurements = partial.measurementsMs ?? [];
  return {
    ...partial,
    measurementsMs: measurements,
    repetitions: partial.repetitions ?? measurements.length,
    medianMs: measurements.length > 0 ? median(measurements) : null,
    worstMs: measurements.length > 0 ? Math.max(...measurements) : null,
  };
}

/** Restarts the fleet cleanly: both instances healthy at the current clock. */
function prime(world: World, instances = ['api-1', 'api-2']): void {
  for (const instanceId of instances) {
    world.beat({ instanceId, alertLoopAgeMs: 5_000 });
  }
}

// ---------------------------------------------------------------------------
// S1 — full platform outage, target ≤ 120s, CRITICAL
// ---------------------------------------------------------------------------
export function s1FullOutage(): DrillResult {
  const measurements: number[] = [];
  let worstSeverity = '';
  let rules: string[] = [];

  for (let i = 0; i < 10; i += 1) {
    const world = createWorld({ expected: ['api-1', 'api-2'], schedulerOwner: 'api-1' });
    prime(world);
    // The crash lands somewhere inside the 30s beat interval.
    const phase = Math.round((i / 10) * INTERVAL_MS);
    const stopAt = world.clock.set(world.clock.t + phase);

    const run = world.until((w) => w.incident('fleet_down') !== undefined, { maxMs: 10 * 60_000 });
    const incident = world.incident('fleet_down');
    if (run.ok && incident) {
      measurements.push(Date.parse(incident.openedAt) - stopAt);
      worstSeverity = incident.severity;
      rules = world.incidents().filter((x) => x.status !== 'RESOLVED').map((x) => x.rule);
    } else {
      measurements.push(Number.POSITIVE_INFINITY);
    }
  }

  const worst = Math.max(...measurements);
  const pass = worst <= 120_000 && worstSeverity === 'CRITICAL';

  return result({
    id: 'S1',
    title: 'توقف المنصة بالكامل (كل النسخ)',
    criterion: '≤ 120s · CRITICAL',
    source: 'P2-0 acceptance §1 row 1',
    status: pass ? 'PASS' : 'FAIL',
    expected: 'حادث fleet_down من نوع CRITICAL خلال 120s من لحظة التوقف',
    actual: `أسوأ حالة ${Math.round(worst / 1000)}s · متوسط ${Math.round(median(measurements) / 1000)}s · الشدّة ${worstSeverity}`,
    targetMs: 120_000,
    measurementsMs: measurements,
    steps: [
      'عالم معزول: نسختان (api-1, api-2) بنبضة كل 30s، تقييم كل 10s (افتراضي createWatchdogServer).',
      'توقفت النبضات عند T_stop مع إزاحة طور من 0 إلى 27s (10 تكرارات).',
      'قياس T(openedAt) − T_stop لحادث fleet_down.',
    ],
    evidence: { rulesActive: rules, intervalMs: INTERVAL_MS, evaluateEveryMs: EVAL_EVERY_MS },
    limitations: ['إزاحة الطور محاكاة (0–27s) وليست قياساً على نشر حقيقي.'],
  });
}

// ---------------------------------------------------------------------------
// S5 — one replica of several, target ≤ 90s, WARNING
// ---------------------------------------------------------------------------
export function s5OneReplica(): DrillResult {
  const measurements: number[] = [];
  let othersHealthy = true;
  let fleetStatus = '';

  for (let i = 0; i < 10; i += 1) {
    const world = createWorld({ expected: ['api-1', 'api-2', 'api-3'] });
    prime(world, ['api-1', 'api-2', 'api-3']);
    const phase = Math.round((i / 10) * INTERVAL_MS);
    const stopAt = world.clock.set(world.clock.t + phase);

    // api-1 and api-3 keep beating every 30s; api-2 stops.
    let nextBeat = world.clock.t;
    const run = world.until(
      (w) => {
        if (w.clock.t >= nextBeat) {
          w.beat({ instanceId: 'api-1', alertLoopAgeMs: 5_000 });
          w.beat({ instanceId: 'api-3', alertLoopAgeMs: 5_000 });
          nextBeat = w.clock.t + INTERVAL_MS;
        }
        return w.incident('instance_silent', 'api-2') !== undefined;
      },
      { maxMs: 10 * 60_000 },
    );

    const incident = world.incident('instance_silent', 'api-2');
    if (run.ok && incident) measurements.push(Date.parse(incident.openedAt) - stopAt);
    else measurements.push(Number.POSITIVE_INFINITY);

    const snapshot = world.watchdog.snapshot(world.clock.t);
    fleetStatus = snapshot.fleet.status;
    othersHealthy = snapshot.fleet.healthy.includes('api-1') && snapshot.fleet.healthy.includes('api-3');
    if (incident && incident.severity !== 'WARNING') othersHealthy = false;
    if (world.incident('fleet_down')) othersHealthy = false;
  }

  const worst = Math.max(...measurements);
  const pass = worst <= 90_000 && othersHealthy && fleetStatus === 'WARNING';

  return result({
    id: 'S5',
    title: 'توقف نسخة واحدة من عدة',
    criterion: '≤ 90s · WARNING · بقية الخدمة سليمة',
    source: 'P2-0 acceptance §1 row 5',
    status: pass ? 'PASS' : 'FAIL',
    expected: 'instance_silent لـapi-2 فقط، WARNING، api-1/api-3 سليمتان، لا fleet_down',
    actual: `أسوأ حالة ${Math.round(worst / 1000)}s · متوسط ${Math.round(median(measurements) / 1000)}s · حالة الأسطول ${fleetStatus}`,
    targetMs: 90_000,
    measurementsMs: measurements,
    steps: [
      'ثلاث نسخ متوقعة؛ توقفت api-2 فقط مع استمرار نبض api-1 وapi-3.',
      'قياس أول تقييم يفتح instance_silent على api-2.',
      'التحقق من أن بقية النسخ HEALTHY وأن الحادث WARNING وليس CRITICAL.',
    ],
    evidence: { fleetStatus, othersHealthy },
    limitations: [
      'عتبة WARNING في P2-2 = 2×interval = 60s؛ مع طور النبضة (≤30s) ودورة التقييم (10s) يتجاوز الأسوأ 90s.',
    ],
  });
}

// ---------------------------------------------------------------------------
// S6 — all replicas, CRITICAL, service-level semantics
// ---------------------------------------------------------------------------
export function s6AllReplicas(): DrillResult {
  const measurements: number[] = [];
  let fleetIncident = false;
  let perInstance = 0;

  for (let i = 0; i < 10; i += 1) {
    const world = createWorld({ expected: ['api-1', 'api-2'], schedulerOwner: 'api-1' });
    prime(world);
    const phase = Math.round((i / 10) * INTERVAL_MS);
    const stopAt = world.clock.set(world.clock.t + phase);

    const run = world.until((w) => w.incident('fleet_down') !== undefined, { maxMs: 10 * 60_000 });
    const incident = world.incident('fleet_down');
    if (run.ok && incident) measurements.push(Date.parse(incident.openedAt) - stopAt);
    else measurements.push(Number.POSITIVE_INFINITY);

    fleetIncident = incident?.scope === 'FLEET' && incident?.severity === 'CRITICAL';
    perInstance = world.incidents().filter((x) => x.rule === 'instance_silent' && x.status !== 'RESOLVED').length;
  }

  const worst = Math.max(...measurements);
  const pass = worst <= 120_000 && fleetIncident && perInstance === 2;

  return result({
    id: 'S6',
    title: 'توقف جميع النسخ — «الخدمة متعطّلة» لا «نسخة»',
    criterion: '≤ 120s · CRITICAL · نطاق FLEET',
    source: 'P2-0 acceptance §1 row 6',
    status: pass ? 'PASS' : 'FAIL',
    expected: 'حادث fleet_down بنطاق FLEET وشدّة CRITICAL + حادثان instance_silent',
    actual: `أسوأ حالة ${Math.round(worst / 1000)}s · fleet_down=${fleetIncident} · instance_silent=${perInstance}`,
    targetMs: 120_000,
    measurementsMs: measurements,
    steps: [
      'نسختان متوقعتان؛ توقفت النبضتان معاً (10 تكرارات بطور مختلف).',
      'التحقق من حادث على مستوى الأسطول (FLEET/CRITICAL) لا على مستوى نسخة فقط.',
    ],
    evidence: { fleetIncident, perInstanceSilentIncidents: perInstance },
    limitations: [],
  });
}

// ---------------------------------------------------------------------------
// S3 — scheduler stall, target ≤ 16 min, CRITICAL, API stays alive
// ---------------------------------------------------------------------------
export function s3SchedulerStall(): DrillResult {
  const measurements: number[] = [];
  let apiAlive = true;
  let lastIngest = 0;

  for (let i = 0; i < 10; i += 1) {
    const world = createWorld({ expected: ['api-1'], schedulerOwner: 'api-1' });
    const stallAt = world.clock.t;
    let nextBeat = world.clock.t;
    lastIngest = 0;

    const run = world.until(
      (w) => {
        if (w.clock.t >= nextBeat) {
          // The API keeps beating; only the scheduler stops passing.
          const ingest = w.beat({ instanceId: 'api-1', alertLoopAgeMs: w.clock.t - stallAt });
          lastIngest = ingest.status;
          nextBeat = w.clock.t + INTERVAL_MS;
        }
        return w.incident('scheduler_stalled') !== undefined;
      },
      { maxMs: 30 * 60_000 },
    );

    const incident = world.incident('scheduler_stalled');
    if (run.ok && incident) measurements.push(Date.parse(incident.openedAt) - stallAt);
    else measurements.push(Number.POSITIVE_INFINITY);

    apiAlive = lastIngest === 202;
  }

  const worst = Math.max(...measurements);
  const pass = worst <= 16 * 60_000 && apiAlive;

  return result({
    id: 'S3',
    title: 'توقف Scheduler مع بقاء API',
    criterion: '≤ 16 دقيقة · CRITICAL · API حيّ',
    source: 'P2-0 acceptance §1 row 3',
    status: pass ? 'PASS' : 'FAIL',
    expected: 'scheduler_stalled خلال 16 دقيقة، مع بقاء النبضة مقبولة (202)',
    actual: `أسوأ حالة ${(worst / 60_000).toFixed(1)} دقيقة · آخر نبضة ${lastIngest}`,
    targetMs: 16 * 60_000,
    measurementsMs: measurements,
    steps: [
      'نبضة كل 30s تحمل alertLoopAgeMs متزايداً من T_stall (المهمة توقفت، الواجهة تعمل).',
      'عتبة P2-2 = 15 دقيقة (schedulerThresholdMs)؛ التقييم كل 10s.',
      'التحقق أن النبضة تُقبل (202) طوال التدريب ⇒ الكشف مستقل عن Scheduler.',
    ],
    evidence: { schedulerThresholdMs: 15 * 60_000, lastIngestStatus: lastIngest },
    limitations: [],
  });
}

// ---------------------------------------------------------------------------
// S9 — heartbeat delay, WARNING ≤ 60s / CRITICAL ≤ 120s
// ---------------------------------------------------------------------------
export function s9HeartbeatDelay(): DrillResult {
  const warn: number[] = [];
  const critical: number[] = [];

  for (let i = 0; i < 3; i += 1) {
    const world = createWorld({ expected: ['api-1', 'api-2'] });
    prime(world);
    const lastBeatAt = world.clock.t;

    const warnRun = world.until(
      (w) => w.watchdog.snapshot(w.clock.t).instances.find((x) => x.instanceId === 'api-1')?.health !== 'HEALTHY',
      { maxMs: 10 * 60_000 },
    );
    warn.push(warnRun.ok ? world.clock.t - lastBeatAt : Number.POSITIVE_INFINITY);

    const critRun = world.until(
      (w) => w.watchdog.snapshot(w.clock.t).instances.find((x) => x.instanceId === 'api-1')?.health === 'CRITICAL',
      { maxMs: 10 * 60_000 },
    );
    critical.push(critRun.ok ? world.clock.t - lastBeatAt : Number.POSITIVE_INFINITY);
  }

  const worstWarn = Math.max(...warn);
  const worstCritical = Math.max(...critical);
  const pass = worstWarn <= 60_000 && worstCritical <= 120_000;

  return result({
    id: 'S9',
    title: 'تأخر Heartbeat — WARNING ثم CRITICAL',
    criterion: '≤ 60s (WARNING) · ≤ 120s (CRITICAL)',
    source: 'P2-0 acceptance §1 row 9',
    status: pass ? 'PASS' : 'FAIL',
    expected: 'WARNING عند 60s وCRITICAL عند 120s من آخر نبضة',
    actual: `WARNING: أسوأ ${Math.round(worstWarn / 1000)}s · CRITICAL: أسوأ ${Math.round(worstCritical / 1000)}s`,
    targetMs: 60_000,
    measurementsMs: warn,
    steps: [
      'نبضتان سليمتان ثم انقطاع تام لـapi-1.',
      'قياس أول تقييم يجعل health ≠ HEALTHY (WARNING) ثم = CRITICAL.',
      'المقارنة الصارمة بالهدفين 60s و120s.',
    ],
    evidence: { warningMeasurementsMs: warn, criticalMeasurementsMs: critical, criticalTargetMs: 120_000 },
    limitations: [
      'العتبات مضبوطة على 60s/120s بالضبط؛ إضافة دورة تقييم (10s) تجعل الكشف المرصود يتجاوز الرقم المستهدف.',
    ],
  });
}

// ---------------------------------------------------------------------------
// S8 — alert channel failure: 3 attempts + DLQ + second channel, ≤ 5 min
// ---------------------------------------------------------------------------
export async function s8ChannelFailure(): Promise<DrillResult> {
  const measurements: number[] = [];
  let primaryAttempts = 0;
  let deadLetters = 0;
  let deliveredVia = '';
  let incidentStillOpen = false;

  for (let i = 0; i < 3; i += 1) {
    const clock = new DrillClock(T0);
    const world = createWorld({
      expected: ['api-1'],
      clock,
      primary: new ScriptedProvider('p1', 'primary', [HTTP_500], clock.now),
      backup: new ScriptedProvider('b1', 'backup', [OK], clock.now),
    });
    prime(world, ['api-1']);

    // Open the incident.
    world.until((w) => w.incident('fleet_down') !== undefined || w.incident('instance_silent') !== undefined, {
      maxMs: 5 * 60_000,
    });
    const incident = world.incidents().find((x) => x.status !== 'RESOLVED');
    if (!incident) {
      measurements.push(Number.POSITIVE_INFINITY);
      continue;
    }

    const openedAt = Date.parse(incident.openedAt);
    let delivered = false;
    for (let step = 0; step < 40 && !delivered; step += 1) {
      await world.runtime.runOnce();
      const snapshot = world.delivery.snapshot(world.clock.t);
      const jobs = snapshot.jobs.filter((j) => j.incidentId === incident.id);
      if (jobs.some((j) => j.status === 'DELIVERED' && j.deliveredVia === 'backup')) {
        delivered = true;
        measurements.push(world.clock.t - openedAt);
      } else {
        world.clock.advance(EVAL_EVERY_MS);
      }
    }
    if (!delivered) measurements.push(Number.POSITIVE_INFINITY);

    const jobs = world.delivery.snapshot(world.clock.t).jobs.filter((j) => j.incidentId === incident.id);
    primaryAttempts = Math.max(primaryAttempts, jobs.reduce((sum, j) => sum + j.attempts.filter((a) => a.result !== 'delivered').length, 0));
    deadLetters = world.delivery.deadLetters().length;
    deliveredVia = jobs.find((j) => j.status === 'DELIVERED')?.deliveredVia ?? '';
    incidentStillOpen = world.incidents().some((x) => x.id === incident.id && x.status !== 'RESOLVED');
  }

  const worst = Math.max(...measurements);
  const pass = worst <= 5 * 60_000 && primaryAttempts >= 3 && deadLetters >= 1 && deliveredVia === 'backup' && incidentStillOpen;

  return result({
    id: 'S8',
    title: 'فشل قناة التنبيه الأساسية والاحتياطية',
    criterion: '3 محاولات + dead-letter + قناة ثانية ≤ 5 دقائق · WARNING (قناة)',
    source: 'P2-0 acceptance §1 row 8',
    status: pass ? 'PASS' : 'FAIL',
    expected: '3 محاولات على الأساسية (500) ⇒ DLQ ⇒ تسليم عبر الاحتياطية، والحادث يبقى مفتوحاً',
    actual: `أسوأ ${Math.round(worst / 1000)}s · محاولات فاشلة ${primaryAttempts} · DLQ ${deadLetters} · via=${deliveredVia}`,
    targetMs: 5 * 60_000,
    measurementsMs: measurements,
    steps: [
      'مزوّد أساسي يعيد 500 دائماً، مزوّد احتياطي ينجح — كلاهما اصطناعي داخل العملية.',
      'دورة مراقبة كل 10s: sync ثم tick على محرك P2-3 الحقيقي.',
      'قياس الزمن من فتح الحادث إلى أول تسليم ناجح عبر الاحتياطية.',
      'التحقق أن الحادث لم يُغلق بسبب نجاح التنبيه.',
    ],
    evidence: { primaryAttempts, deadLetters, deliveredVia, incidentStillOpen },
    limitations: ['القناتان اصطناعيتان: لا webhook ولا SMS حقيقي (ممنوع في هذا التفويض).'],
  });
}

// ---------------------------------------------------------------------------
// S10 — recovery: RESOLVED after ≤ 2 healthy evaluations, ACK is not recovery
// ---------------------------------------------------------------------------
export async function s10Recovery(): Promise<DrillResult> {
  const measurements: number[] = [];
  let ackIsNotRecovery = false;
  let resolveAfter: number | null = null;

  for (let i = 0; i < 3; i += 1) {
    const world = createWorld({ expected: ['api-1'], schedulerOwner: 'api-1' });
    prime(world, ['api-1']);
    world.until((w) => w.incident('fleet_down') !== undefined || w.incident('instance_silent') !== undefined, {
      maxMs: 5 * 60_000,
    });
    const incident = world.incidents().find((x) => x.status !== 'RESOLVED');
    if (!incident) {
      measurements.push(Number.POSITIVE_INFINITY);
      continue;
    }

    // ACK must not resolve anything.
    world.watchdog.ack(incident.id, 'drill-operator', world.clock.t);
    const acked = world.incidents().find((x) => x.id === incident.id);
    for (let k = 0; k < 5; k += 1) {
      world.clock.advance(EVAL_EVERY_MS);
      world.evaluate();
    }
    const stillOpenAfterAck = world.incidents().find((x) => x.id === incident.id)?.status !== 'RESOLVED';
    ackIsNotRecovery = acked?.status === 'ACK' && stillOpenAfterAck;

    // Real recovery: beats resume every 30s. A beat is applied *before* the
    // evaluation so the count reflects healthy evaluations, not loop turns.
    const recoveryStart = world.clock.t;
    let nextBeat = world.clock.t;
    let healthyEvaluations = 0;
    let resolvedAt: number | null = null;
    for (let step = 0; step < 60 && resolvedAt === null; step += 1) {
      world.clock.advance(EVAL_EVERY_MS);
      if (world.clock.t >= nextBeat) {
        world.beat({ instanceId: 'api-1', alertLoopAgeMs: 5_000 });
        nextBeat = world.clock.t + INTERVAL_MS;
      }
      world.evaluate();
      const current = world.incidents().find((x) => x.id === incident.id);
      if (current?.status === 'RESOLVED') resolvedAt = world.clock.t;
      else healthyEvaluations += 1;
    }

    measurements.push(resolvedAt === null ? Number.POSITIVE_INFINITY : resolvedAt - recoveryStart);
    resolveAfter = resolvedAt === null ? null : healthyEvaluations + 1;
  }

  const worst = Math.max(...measurements);
  const pass = worst <= 2 * EVAL_EVERY_MS + 1 && ackIsNotRecovery && resolveAfter !== null && resolveAfter <= 2;

  return result({
    id: 'S10',
    title: 'عودة الخدمة بعد العطل — RESOLVED',
    criterion: '≤ فحصين · RESOLVED · ACK ليس تعافياً',
    source: 'P2-0 acceptance §1 row 10',
    status: pass ? 'PASS' : 'FAIL',
    expected: 'ACK يبقي الحادث مفتوحاً؛ التعافي الحقيقي يغلق الحادث بعد تقييمين سليمين',
    actual: `عدد التقييمات حتى RESOLVED = ${resolveAfter} · ACK≠تعافٍ = ${ackIsNotRecovery} · أسوأ زمن ${Math.round(worst / 1000)}s`,
    targetMs: 2 * EVAL_EVERY_MS,
    measurementsMs: measurements,
    steps: [
      'فتح حادث بانقطاع النبضة، ثم ACK من مشغّل اصطناعي.',
      'خمسة تقييمات بلا نبض: التحقق أن الحادث لم يُغلق بالـACK.',
      'استئناف النبض كل 30s وقياس عدد التقييمات حتى RESOLVED.',
    ],
    evidence: { resolveAfterEvaluations: resolveAfter, ackIsNotRecovery },
    limitations: [],
  });
}

// ---------------------------------------------------------------------------
// S2 — database outage (AD-P2-05) — BLOCKED: no rule consumes dbUp
// ---------------------------------------------------------------------------
export function s2DatabaseOutage(): DrillResult {
  const world = createWorld({ expected: ['api-1', 'api-2'], schedulerOwner: 'api-1' });
  let nextBeat = world.clock.t;
  const observed: string[] = [];

  world.until(
    (w) => {
      if (w.clock.t >= nextBeat) {
        w.beat({ instanceId: 'api-1', dbUp: false, alertLoopAgeMs: 5_000 });
        w.beat({ instanceId: 'api-2', dbUp: false, alertLoopAgeMs: 5_000 });
        nextBeat = w.clock.t + INTERVAL_MS;
      }
      return false;
    },
    { maxMs: 10 * 60_000 },
  );

  const snapshot = world.watchdog.snapshot(world.clock.t);
  for (const instance of snapshot.instances) observed.push(`${instance.instanceId}:dbUp=${instance.dbUp}`);
  const dbIncident = world.incidents().find((i) => i.rule.includes('database') || i.rule.includes('db_'));
  const fleetStatus = snapshot.fleet.status;

  return result({
    id: 'S2',
    title: 'انقطاع قاعدة بيانات WASIT مع بقاء المراقب قادراً على تسجيل الحادث',
    criterion: '≤ 90s · CRITICAL',
    source: 'P2-0 acceptance §1 row 2 (AD-P2-05)',
    status: 'BLOCKED',
    expected: 'حادث database_down من المراقب الخارجي عند dbUp=false',
    actual: `10 دقائق من النبضات بـdbUp=false: لا حادث DB. الحالة ${fleetStatus}. ${observed.join(' · ')}`,
    targetMs: 90_000,
    repetitions: 1,
    steps: [
      'نبضات سليمة توقيتياً تحمل dbUp=false لمدة 10 دقائق، تقييم كل 10s.',
      'البحث عن أي حادث قاعدة بيانات في سجل الحوادث.',
      'فحص اللقطة: dbUp محفوظ في الحالة لكن لا قاعدة اشتقاق تستهلكه.',
    ],
    evidence: {
      dbUpCarriedInState: observed,
      incidentsRaised: world.incidents().map((i) => i.rule),
      databaseRulePresent: Boolean(dbIncident),
      rulesImplemented: [
        'fleet_unconfigured',
        'fleet_down',
        'instance_silent',
        'scheduler_stalled',
        'scheduler_unknown',
        'configuration_drift',
        'duplicate_instance',
        'invalid_heartbeat',
      ],
    },
    limitations: [
      'AD-P2-05 غير منفَّذ في المراقب الخارجي: النبضة تحمل dbUp لكن لا قاعدة تفتح حادثاً (فجوة تنفيذ، لا فجوة قياس).',
      'قاعدة database_down الموجودة في التطبيق (P0-3 alerts.ts) تعتمد على كتابة DB — وهي بالضبط الحالة التي لا تعمل عند الانقطاع (G-1).',
      'تشغيل انقطاع DB حقيقي ممنوع في هذا التفويض (لا مساس بقواعد البيانات).',
    ],
  });
}

// ---------------------------------------------------------------------------
// S4 — API failure — BLOCKED for the two-vantage-point criterion
// ---------------------------------------------------------------------------
export function s4ApiFailure(): DrillResult {
  const world = createWorld({ expected: ['api-1'], schedulerOwner: 'api-1' });
  prime(world, ['api-1']);
  const stopAt = world.clock.t;
  const run = world.until((w) => w.incident('fleet_down') !== undefined || w.incident('instance_silent') !== undefined, {
    maxMs: 5 * 60_000,
  });
  const incident = world.incidents().find((x) => x.status !== 'RESOLVED');
  const silenceLatency = incident ? Date.parse(incident.openedAt) - stopAt : null;

  return result({
    id: 'S4',
    title: 'فشل API — نقطتا رؤية لـ/live',
    criterion: '≤ 120s · CRITICAL',
    source: 'P2-0 acceptance §1 row 4',
    status: 'BLOCKED',
    expected: 'فشل /live من نقطتَي رؤية مستقلتين',
    actual: `انهيار API يُكتشف كصمت خلال ${silenceLatency === null ? '—' : Math.round(silenceLatency / 1000) + 's'}؛ لا فحص /live خارجي في المراقب`,
    targetMs: 120_000,
    measurementsMs: silenceLatency === null ? [] : [silenceLatency],
    steps: [
      'محاكاة انهيار API (توقف النبض) وقياس زمن الكشف.',
      'فحص ما إذا كان المراقب يفحص /live من نقطتَي رؤية (لا يوجد فحص خارجي في P2-2).',
    ],
    evidence: {
      crashSilenceDetectedMs: silenceLatency,
      outboundProbing: 'none (P2-2 has no outbound network path by design)',
      vantagePoints: 1,
    },
    limitations: [
      'حالة الانهيار مغطاة عبر الصمت (S1/S6)، لكن معيار «/live من نقطتَي رؤية» غير منفَّذ.',
      'لا يمكن محاكاة فشل حافة/502 دون نشر أو فتح منافذ (ممنوع).',
    ],
  });
}

// ---------------------------------------------------------------------------
// S7 — watcher↔app path outage — BLOCKED (no path concept)
// ---------------------------------------------------------------------------
export function s7PathOutage(): DrillResult {
  return result({
    id: 'S7',
    title: 'انقطاع مسار الاتصال بين المراقب والتطبيق',
    criterion: 'كشف مستقل · WARNING (مسار) / CRITICAL إن اتفقت النقاط',
    source: 'P2-0 acceptance §1 row 7',
    status: 'BLOCKED',
    expected: 'تمييز «المسار معطوب» عن «التطبيق معطوب»',
    actual: 'غير قابل للتمييز: مسار استقبال واحد، وأي انقطاع يظهر كصمت نسخة',
    targetMs: null,
    repetitions: 1,
    steps: [
      'مراجعة قواعد المراقب: لا قاعدة reachability/path ولا نقطة رؤية ثانية.',
      'الاستنتاج: انقطاع المسار = صمت تام = نفس بصمة تعطل التطبيق.',
    ],
    evidence: {
      rulesImplemented: 8,
      pathRulePresent: false,
      vantagePoints: 1,
    },
    limitations: [
      'يتطلب نقطة رؤية ثانية أو فحصاً خارجياً (AD-P2-01/04) — غير منشور.',
    ],
  });
}

// ---------------------------------------------------------------------------
// Supporting drills (evidence for the acceptance scenarios, not new scope)
// ---------------------------------------------------------------------------
export function d1ReplayAndExpired(): DrillResult {
  const world = createWorld({ expected: ['api-1'] });
  const first = world.beat({ instanceId: 'api-1', seq: 10 });
  const before = world.watchdog.snapshot(world.clock.t).instances[0]!;
  const replay = world.beat({ instanceId: 'api-1', seq: 10 });
  const expired = world.beat({ instanceId: 'api-1', seq: 11, tsMs: world.clock.t - 6 * 60_000 });
  const after = world.watchdog.snapshot(world.clock.t).instances[0]!;

  const pass =
    first.status === 202 &&
    replay.status === 409 &&
    replay.body.reason === 'replay' &&
    expired.status === 401 &&
    expired.body.reason === 'timestamp_expired' &&
    after.seq === before.seq &&
    after.lastBeatAt === before.lastBeatAt;

  return result({
    id: 'D1',
    title: 'Replay ونبضة قديمة',
    criterion: 'رفض بلا تغيير في الحالة',
    source: 'AD-P2-03 / Threat T-2',
    status: pass ? 'PASS' : 'FAIL',
    expected: 'seq مكرر ⇒ 409 replay · طابع أقدم من ±5د ⇒ 401 timestamp_expired · الحالة لا تتغير',
    actual: `replay=${replay.status}/${replay.body.reason} · expired=${expired.status}/${expired.body.reason} · lastSeq=${after.seq}`,
    targetMs: null,
    repetitions: 1,
    steps: ['نبضة سليمة (202) ثم نفس seq (409) ثم طابع قبل 6 دقائق (401).', 'مقارنة lastSeq وlastBeatAt قبل/بعد.'],
    evidence: { first: first.status, replay, expired, lastSeqBefore: before.seq, lastSeqAfter: after.seq },
    limitations: [],
  });
}

export function d2InvalidSignature(): DrillResult {
  const world = createWorld({ expected: ['api-1'] });
  world.beat({ instanceId: 'api-1', seq: 1 });
  const before = world.watchdog.snapshot(world.clock.t).instances[0]!;
  const rejected: number[] = [];
  for (let i = 0; i < 3; i += 1) {
    world.clock.advance(5_000);
    const res = world.beat({ instanceId: 'api-1', seq: 2 + i, secret: 'wrong-synthetic-key-0000000000000000' });
    rejected.push(res.status);
  }
  world.clock.advance(EVAL_EVERY_MS);
  world.evaluate();
  const after = world.watchdog.snapshot(world.clock.t).instances[0]!;
  const incident = world.incident('invalid_heartbeat');

  const pass = rejected.every((s) => s === 401) && after.seq === before.seq && incident?.severity === 'WARNING';

  return result({
    id: 'D2',
    title: 'توقيع غير صالح متكرر',
    criterion: 'رفض 401 + حادث invalid_heartbeat WARNING',
    source: 'AD-P2-03 / Threat T-1',
    status: pass ? 'PASS' : 'FAIL',
    expected: 'كل نبضة بتوقيع خاطئ تُرفض، والحالة لا تتغير، وبعد 3 محاولات يُفتح invalid_heartbeat',
    actual: `الرفض=${rejected.join(',')} · الحادث=${incident?.rule ?? 'لا شيء'} · lastSeq=${after.seq}`,
    targetMs: null,
    repetitions: 1,
    steps: ['نبضة سليمة ثم 3 نبضات بمفتاح خاطئ خلال 60s.', 'التحقق من 401 وعدم تغيّر seq ثم من حادث invalid_heartbeat.'],
    evidence: { rejected, incident: incident?.rule ?? null, lastSeq: after.seq },
    limitations: [],
  });
}

export function d3UnknownInstance(): DrillResult {
  const world = createWorld({ expected: ['api-1'] });
  world.beat({ instanceId: 'api-1', seq: 1 });
  const res = world.beat({ instanceId: 'api-9', seq: 1 });
  world.clock.advance(EVAL_EVERY_MS);
  world.evaluate();
  const drift = world.incident('configuration_drift', 'api-9');

  const pass = res.status === 403 && res.body.reason === 'unknown_instance' && drift?.severity === 'WARNING';

  return result({
    id: 'D3',
    title: 'نسخة غير معروفة (Configuration Drift)',
    criterion: '403 + حادث drift',
    source: 'AD-P2-02 (R-2)',
    status: pass ? 'PASS' : 'FAIL',
    expected: 'رفض النسخة غير المدرجة في البيان + حادث configuration_drift WARNING',
    actual: `${res.status}/${res.body.reason} · drift=${drift?.rule ?? 'لا شيء'}`,
    targetMs: null,
    repetitions: 1,
    steps: ['نبضة من api-9 غير المدرجة في expectedInstances.', 'التحقق من الرفض ثم من ظهور الحادث.'],
    evidence: { status: res.status, reason: res.body.reason, drift: drift?.rule ?? null },
    limitations: [],
  });
}

export function d4DuplicateIdentity(): DrillResult {
  const world = createWorld({ expected: ['api-1'] });
  world.beat({ instanceId: 'api-1', seq: 1, generation: 'aaaaaaaa', startedAt: new Date(T0 - 60_000).toISOString() });
  world.beat({ instanceId: 'api-1', seq: 1, generation: 'bbbbbbbb', startedAt: new Date(T0 - 10_000).toISOString() });
  const stale = [world.beat({ instanceId: 'api-1', seq: 2, generation: 'aaaaaaaa' }).body.reason];
  stale.push(world.beat({ instanceId: 'api-1', seq: 3, generation: 'aaaaaaaa' }).body.reason);
  world.clock.advance(EVAL_EVERY_MS);
  world.evaluate();
  const incident = world.incident('duplicate_instance');

  const pass = stale.every((r) => r === 'duplicate_instance') && incident?.severity === 'CRITICAL';

  return result({
    id: 'D4',
    title: 'تكرار الهوية (جيلان يتكلمان في آن)',
    criterion: '409 duplicate_instance + CRITICAL',
    source: 'AD-P2-02 / Threat T-4',
    status: pass ? 'PASS' : 'FAIL',
    expected: 'رفض الجيل المسحوب مرتين ⇒ حادث duplicate_instance CRITICAL',
    actual: `reasons=${stale.join(',')} · incident=${incident?.rule ?? 'لا شيء'}`,
    targetMs: null,
    repetitions: 1,
    steps: ['جيل g1 ثم g2 (إعادة تشغيل مشروعة) ثم نبضتان من g1.', 'التحقق من 409 ثم من الحادث CRITICAL.'],
    evidence: { staleReasons: stale, incident: incident?.rule ?? null },
    limitations: [],
  });
}

export function d5RestartContinuity(): DrillResult {
  const dir = mkdtempSync(join(tmpdir(), 'wasit-drill-'));
  const file = join(dir, 'state.json');
  try {
    const clock = { t: T0 };
    const first = new Watchdog(
      { env: DRILL_ENV, expectedInstances: ['api-1'], intervalMs: INTERVAL_MS, keys: { [DRILL_KEY_ID]: DRILL_SECRET }, clock: () => clock.t },
      new FileStore(file),
    );
    const beat = (seq: number): number => {
      const payload = {
        v: 1, env: DRILL_ENV, instanceId: 'api-1', seq, generation: 'aaaaaaaa',
        sentAt: new Date(clock.t).toISOString(), startedAt: new Date(T0 - 60_000).toISOString(),
        version: '0.1.0', role: 'api', schedulerEnabled: true, alertLoopAgeMs: 5_000, dbUp: true,
      };
      const body = JSON.stringify(payload);
      const ts = String(Math.floor(clock.t / 1_000));
      return first.ingest({
        headers: { 'x-wasit-signature': `v1=${signHeartbeat(DRILL_SECRET, ts, body)}`, 'x-wasit-timestamp': ts, 'x-wasit-key-id': DRILL_KEY_ID },
        body,
        nowMs: clock.t,
      }).status;
    };

    beat(1);
    clock.t += 5 * 60_000;
    first.evaluate(clock.t);
    const openBefore = first.snapshot(clock.t).incidents.filter((i) => i.status !== 'RESOLVED').length;

    // Restart: a new process, the same file.
    const second = new Watchdog(
      { env: DRILL_ENV, expectedInstances: ['api-1'], intervalMs: INTERVAL_MS, keys: { [DRILL_KEY_ID]: DRILL_SECRET }, clock: () => clock.t },
      new FileStore(file),
    );
    const restored = second.snapshot(clock.t);
    second.evaluate(clock.t);
    const afterEval = second.snapshot(clock.t);

    const pass =
      openBefore > 0 &&
      restored.incidents.length === openBefore &&
      afterEval.incidents.length === openBefore &&
      restored.instances[0]?.seq === 1;

    return result({
      id: 'D5',
      title: 'إعادة تشغيل المراقب — استمرارية الحوادث والتسلسل',
      criterion: 'لا فقدان ولا تكرار للحوادث بعد إعادة التشغيل',
      source: 'AD-P2-06 / P2-2 storage',
      status: pass ? 'PASS' : 'FAIL',
      expected: 'الحوادث المفتوحة تُستعاد كما هي، وإعادة التقييم لا تُنشئ نسخاً مكررة، والتسلسل محفوظ',
      actual: `قبل=${openBefore} · بعد الاستعادة=${restored.incidents.length} · بعد التقييم=${afterEval.incidents.length} · seq=${restored.instances[0]?.seq}`,
      targetMs: null,
      repetitions: 1,
      steps: ['نبضة ثم صمت 5 دقائق لتوليد حادث، مع FileStore.', 'إنشاء Watchdog جديد على نفس الملف.', 'مقارنة الحوادث وseq قبل/بعد ثم إعادة التقييم.'],
      evidence: { openBefore, restored: restored.incidents.length, afterEvaluation: afterEval.incidents.length, seq: restored.instances[0]?.seq ?? null },
      limitations: ['تخزين ملف محلي (قيد P2-2 المعلن).'],
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function d6StorageFailure(): DrillResult {
  const dir = mkdtempSync(join(tmpdir(), 'wasit-drill-'));
  const file = join(dir, 'state.json');
  try {
    writeFileSync(file, '{ not json', 'utf8');
    const clock = { t: T0 };
    const world = createWorld({ expected: ['api-1'], store: new FileStore(file) });
    const corrupted = world.watchdog.snapshot(clock.t).storage.corruptedOnLoad;

    // A store that always throws must not stop monitoring.
    const failing = {
      load: () => ({ state: null, corrupted: false }),
      save: () => {
        throw new Error('disk full');
      },
      describe: () => 'failing',
    };
    const world2 = createWorld({ expected: ['api-1'], store: failing });
    world2.beat({ instanceId: 'api-1' });
    world2.clock.advance(5 * 60_000);
    world2.evaluate();
    const degraded = world2.watchdog.snapshot(world2.clock.t).storage.degraded;
    const detected = world2.incidents().some((i) => i.status !== 'RESOLVED');

    const pass = corrupted && degraded && detected;

    return result({
      id: 'D6',
      title: 'تلف ملف الحالة وفشل التخزين',
      criterion: 'المراقبة تستمر + إعلان التدهور',
      source: 'AD-P2-05 / P2-2 storage',
      status: pass ? 'PASS' : 'FAIL',
      expected: 'ملف تالف ⇒ بدء فارغ + corruptedOnLoad · فشل الكتابة ⇒ degraded مع استمرار الكشف',
      actual: `corruptedOnLoad=${corrupted} · degraded=${degraded} · حادث=${detected}`,
      targetMs: null,
      repetitions: 1,
      steps: ['ملف JSON تالف ⇒ إنشاء Watchdog.', 'مخزن يرمي عند save ⇒ نبضة + تقييم بعد 5 دقائق.'],
      evidence: { corruptedOnLoad: corrupted, degraded, incidentRaised: detected },
      limitations: ['لا اختبار لامتلاء قرص حقيقي (يتطلب بيئة نشر).'],
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function d7WatcherDown(): DrillResult {
  return result({
    id: 'D7',
    title: 'تعطل المراقب نفسه (dead-man’s switch)',
    criterion: 'كشف مستقل عبر رقيب ثانٍ',
    source: 'AD-P2-07',
    status: 'BLOCKED',
    expected: 'رقيب مستقل يلاحظ صمت المراقب ويصعّد',
    actual: 'غير منشور: لا رقيب ثانٍ، ولا نبضة مراقب، ولا قناة مستقلة',
    targetMs: null,
    repetitions: 1,
    steps: ['مراجعة P2-2/P2-3: لا كيان خارجي يراقب المراقب.', 'التحقق من أن delivery.monitorState يعلن supervisor.deployed=false.'],
    evidence: { supervisorDeployed: false, monitorOfMonitor: 'not deployed (AD-P2-07 design only)' },
    limitations: ['يتطلب نشر رقيب ثانٍ على بنية ومزوّد مختلفين — خارج هذا التفويض.'],
  });
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------
export interface DrillRun {
  startedAt: string;
  finishedAt: string;
  results: DrillResult[];
  summary: { pass: number; fail: number; blocked: number; notTested: number };
}

export async function runAllDrills(): Promise<DrillRun> {
  const startedAt = new Date().toISOString();
  const results: DrillResult[] = [
    s1FullOutage(),
    s5OneReplica(),
    s6AllReplicas(),
    s3SchedulerStall(),
    s9HeartbeatDelay(),
    await s8ChannelFailure(),
    await s10Recovery(),
    s2DatabaseOutage(),
    s4ApiFailure(),
    s7PathOutage(),
    d1ReplayAndExpired(),
    d2InvalidSignature(),
    d3UnknownInstance(),
    d4DuplicateIdentity(),
    d5RestartContinuity(),
    d6StorageFailure(),
    d7WatcherDown(),
  ];
  const count = (status: DrillStatus): number => results.filter((r) => r.status === status).length;
  return {
    startedAt,
    finishedAt: new Date().toISOString(),
    results,
    summary: { pass: count('PASS'), fail: count('FAIL'), blocked: count('BLOCKED'), notTested: count('NOT TESTED') },
  };
}
