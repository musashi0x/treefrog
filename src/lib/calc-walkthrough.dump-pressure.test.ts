import { describe, expect, it } from 'bun:test';
import { buildDumpPressureSteps } from './calc-walkthrough';
import { GUARD_DEMO_SCENARIOS, getDemoDumpPressure } from './demo-wallets';

const scenario = (id: string) => GUARD_DEMO_SCENARIOS.find((s) => s.id === id)!;

describe('buildDumpPressureSteps', () => {
  it('walks the Top 5 cohort in order with tagged sources and report-parity values', () => {
    const lp = scenario('active-lp-drain');
    const dp = getDemoDumpPressure(lp.mint, lp.defaultBuyUsd)!;
    const steps = buildDumpPressureSteps(dp, 'top5');
    const top5 = dp.scenarios.find((s) => s.cohortId === 'top5')!;

    expect(steps.map((s) => s.id)).toEqual([
      'dump-cohort',
      'dump-quote',
      'dump-depth',
      'dump-post-pool',
      'dump-your-exit',
      'dump-escalation',
    ]);
    expect(steps.map((s) => s.source)).toEqual([
      'coingecko',
      'jupiter',
      'calculated',
      'calculated',
      'calculated',
      'calculated',
    ]);
    expect(steps[0].sentence).toContain('5 wallet(s)');
    expect(steps[0].sentence).toContain('2 LP / burn / exchange');
    expect(steps[4].result).toBe(`−${top5.exitValueDropPct.toFixed(1)}% exit value`);
    const matched = steps[5].rules?.find((r) => r.matched);
    expect(matched?.value).toContain('steps up');
    expect(steps[5].result).toContain('top 5 holders');
  });

  it('marks a no-route dump as failed and an empty cohort as unavailable', () => {
    const safe = scenario('safe-liquid-entry');
    const dp = getDemoDumpPressure(safe.mint, safe.defaultBuyUsd)!;
    const broken = {
      ...dp,
      scenarios: dp.scenarios.map((s) =>
        s.cohortId === 'top1' ? { ...s, routeFound: false, exhaustsLiquidity: true } : s,
      ),
    };
    expect(buildDumpPressureSteps(broken, 'top1')[1].status).toBe('failed');

    const empty = {
      ...dp,
      scenarios: dp.scenarios.map((s) => (s.cohortId === 'top1' ? { ...s, empty: true } : s)),
    };
    const steps = buildDumpPressureSteps(empty, 'top1');
    expect(steps).toHaveLength(1);
    expect(steps[0].status).toBe('unavailable');
  });

  it('returns a single unavailable step when dump pressure is unavailable', () => {
    const hp = scenario('unsellable-honeypot');
    const dp = getDemoDumpPressure(hp.mint, hp.defaultBuyUsd)!;
    const steps = buildDumpPressureSteps(dp, 'top5');
    expect(steps).toHaveLength(1);
    expect(steps[0].status).toBe('unavailable');
  });
});
