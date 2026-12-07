import { describe, expect, it } from 'bun:test';
import {
  DUMP_PRESSURE_RULES,
  applyDumpPressureEscalation,
  computeDumpPressureEscalation,
} from './exit-math';
import type { DumpCohortId, DumpCohortScenario } from './types';

function scenario(cohortId: DumpCohortId, exitValueDropPct: number, empty = false): DumpCohortScenario {
  return {
    cohortId,
    label: cohortId,
    walletCount: empty ? 0 : 5,
    addresses: [],
    tokenAmountUi: empty ? 0 : 1,
    tokenAmountRaw: '1',
    dumpValueAtSpotUsd: 1,
    dumpProceedsUsd: 1,
    dumpImpactPct: 1,
    routeFound: true,
    empty,
    exhaustsLiquidity: false,
    effectiveDepthUsd: 1,
    postDumpDepthUsd: 1,
    postDumpPriceFactor: 1,
    calibrationFactor: 1,
    baselineExitProceedsUsd: 100,
    projectedExitProceedsUsd: 100 - exitValueDropPct,
    exitValueDropPct,
  };
}

const dp = (...scenarios: DumpCohortScenario[]) => ({ available: true, scenarios });

describe('applyDumpPressureEscalation', () => {
  it('steps SAFE → CAUTION at ≥50% Top-5 drop and prepends the reason', () => {
    const r = applyDumpPressureEscalation({
      verdict: 'SAFE',
      reasons: ['Liquid round-trip.'],
      dumpPressure: dp(scenario('top1', 30), scenario('top5', 62)),
    });
    expect(r.verdict).toBe('CAUTION');
    expect(r.escalated).toBe(true);
    expect(r.reasons[0]).toBe('If the top 5 holders sell first, your exit loses 62%.');
    expect(r.reasons).toContain('Liquid round-trip.');
  });

  it('steps CAUTION → HIGH_RISK', () => {
    const r = applyDumpPressureEscalation({
      verdict: 'CAUTION',
      reasons: [],
      dumpPressure: dp(scenario('top1', 55)),
    });
    expect(r.verdict).toBe('HIGH_RISK');
    expect(r.label).toBe('High Danger · 危');
  });

  it('HIGH_RISK is the ceiling but the reason is still appended', () => {
    const r = applyDumpPressureEscalation({
      verdict: 'HIGH_RISK',
      reasons: ['x'],
      dumpPressure: dp(scenario('top1', 90)),
    });
    expect(r.verdict).toBe('HIGH_RISK');
    expect(r.escalated).toBe(false);
    expect(r.reasons).toEqual(['x', 'If the top holder sells first, your exit loses 90%.']);
  });

  it('never touches TRAP_UNSELLABLE', () => {
    const r = applyDumpPressureEscalation({
      verdict: 'TRAP_UNSELLABLE',
      reasons: ['trap'],
      dumpPressure: dp(scenario('top5', 99)),
    });
    expect(r.verdict).toBe('TRAP_UNSELLABLE');
    expect(r.reasons).toEqual(['trap']);
  });

  it('adds an informational reason for 25–50% drops without changing the verdict', () => {
    const r = applyDumpPressureEscalation({
      verdict: 'SAFE',
      reasons: ['ok'],
      dumpPressure: dp(scenario('top5', 38)),
    });
    expect(r.verdict).toBe('SAFE');
    expect(r.escalation?.outcome).toBe('info');
    expect(r.reasons[1]).toContain('38%');
  });

  it('ignores Top 10 / In-Profit cohorts and empty cohorts for escalation', () => {
    const r = applyDumpPressureEscalation({
      verdict: 'SAFE',
      reasons: [],
      dumpPressure: dp(scenario('top10', 80), scenario('inProfit', 80), scenario('top5', 70, true)),
    });
    expect(r.verdict).toBe('SAFE');
    expect(r.reasons).toEqual([]);
  });

  it('no change when dump pressure is unavailable or missing', () => {
    for (const dumpPressure of [null, undefined, { available: false, scenarios: [scenario('top1', 99)] }]) {
      const r = applyDumpPressureEscalation({ verdict: 'SAFE', reasons: ['a'], dumpPressure });
      expect(r.verdict).toBe('SAFE');
      expect(r.reasons).toEqual(['a']);
    }
  });

  it('exposes thresholds for the walkthrough', () => {
    expect(DUMP_PRESSURE_RULES.escalateDropPct).toBe(50);
    expect(DUMP_PRESSURE_RULES.infoDropPct).toBe(25);
    expect(computeDumpPressureEscalation([]).outcome).toBe('none');
  });
});
