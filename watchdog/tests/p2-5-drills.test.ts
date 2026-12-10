import { beforeAll, describe, it, expect } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runAllDrills, type DrillRun } from './drills/scenarios.js';
import { DRILL_SECRET } from './drills/harness.js';

/**
 * P2-5 — monitoring drills.
 *
 * These are drills, not unit tests: each one drives the real watchdog/delivery
 * code through a fault and measures the outcome against a P2-0 target.
 *
 * The expected statuses below are *pinned findings*. A drill that starts
 * passing (or stops passing) fails this suite until the P2-5 report is updated,
 * so a silent change in detection behaviour cannot slip through.
 */

const EXPECTED: Record<string, 'PASS' | 'FAIL' | 'BLOCKED' | 'NOT TESTED'> = {
  S1: 'PASS',
  S2: 'BLOCKED',
  S3: 'PASS',
  S4: 'BLOCKED',
  S5: 'PASS',
  S6: 'PASS',
  S7: 'BLOCKED',
  S8: 'PASS',
  S9: 'FAIL',
  S10: 'PASS',
  D1: 'PASS',
  D2: 'PASS',
  D3: 'PASS',
  D4: 'PASS',
  D5: 'PASS',
  D6: 'PASS',
  D7: 'BLOCKED',
};

let run: DrillRun;

beforeAll(async () => {
  run = await runAllDrills();
  const dir = process.env.P2_5_EVIDENCE_DIR;
  if (dir) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'drills.json'), JSON.stringify(run, null, 2), 'utf8');
    const lines = [
      '# P2-5 drill evidence',
      '',
      `- started: ${run.startedAt}`,
      `- finished: ${run.finishedAt}`,
      `- PASS ${run.summary.pass} · FAIL ${run.summary.fail} · BLOCKED ${run.summary.blocked} · NOT TESTED ${run.summary.notTested}`,
      '',
      '| # | drill | status | worst (ms) | median (ms) | reps |',
      '| --- | --- | --- | --- | --- | --- |',
      ...run.results.map(
        (r) => `| ${r.id} | ${r.title} | ${r.status} | ${r.worstMs ?? '—'} | ${r.medianMs ?? '—'} | ${r.repetitions} |`,
      ),
    ];
    writeFileSync(join(dir, 'summary.md'), lines.join('\n'), 'utf8');
  }
});

describe('P2-5 drills — statuses', () => {
  it('every drill reports the pinned status', () => {
    const actual = Object.fromEntries(run.results.map((r) => [r.id, r.status]));
    expect(actual).toEqual(EXPECTED);
  });

  it('covers the ten P2-0 acceptance scenarios', () => {
    const ids = run.results.map((r) => r.id);
    for (let n = 1; n <= 10; n += 1) expect(ids).toContain(`S${n}`);
  });

  it('every PASS drill has finite measurements or an explicit repetition count', () => {
    for (const drill of run.results.filter((r) => r.status === 'PASS')) {
      expect(drill.repetitions, drill.id).toBeGreaterThan(0);
      for (const value of drill.measurementsMs) expect(Number.isFinite(value), drill.id).toBe(true);
    }
  });

  it('a FAIL drill names the numeric miss instead of hiding it', () => {
    for (const drill of run.results.filter((r) => r.status === 'FAIL')) {
      expect(drill.targetMs, drill.id).not.toBeNull();
      expect(drill.worstMs, drill.id).not.toBeNull();
      expect(drill.worstMs!, drill.id).toBeGreaterThan(drill.targetMs!);
    }
  });

  it('a BLOCKED drill states why it cannot be executed', () => {
    for (const drill of run.results.filter((r) => r.status === 'BLOCKED')) {
      expect(drill.limitations.length, drill.id).toBeGreaterThan(0);
    }
  });
});

describe('P2-5 drills — safety', () => {
  it('carries no credential, no customer data and no real endpoint', () => {
    const serialised = JSON.stringify(run);
    expect(serialised).not.toContain(DRILL_SECRET);
    expect(serialised).not.toMatch(/https?:\/\//);
    expect(serialised).not.toMatch(/@[a-z0-9.-]+\.(com|tn|net)/i);
    expect(serialised).not.toMatch(/password|api[_-]?key|bearer/i);
  });

  it('never closes an incident because a notification succeeded', () => {
    const s8 = run.results.find((r) => r.id === 'S8');
    expect(s8?.evidence.incidentStillOpen).toBe(true);
  });

  it('never treats ACK as recovery', () => {
    const s10 = run.results.find((r) => r.id === 'S10');
    expect(s10?.evidence.ackIsNotRecovery).toBe(true);
  });
});
