import { describe, expect, it } from 'bun:test';
import { DEMO_MINT_ADDRESSES, getDemoTokenGuardReport } from './demo-wallets';
import { computeLpDrainStressScenario } from './lp-drain-stress';

const base = {
  positionUsd: 1000,
  baselineReserveUsd: 20_000,
  baselineExitImpactPct: 10,
  baselineProceedsUsd: 880,
  baselineRoundTripLossPct: 12,
};

describe('computeLpDrainStressScenario', () => {
  it('is continuous at 0%: a tiny drain barely moves the proceeds', () => {
    const report = getDemoTokenGuardReport(DEMO_MINT_ADDRESSES.RUGPEPE, 2500)!;
    const scenarioAt = (drainPct: number) =>
      computeLpDrainStressScenario({
        positionUsd: report.buyUsd,
        baselineReserveUsd: report.primaryPool!.reserveInUsd,
        baselineExitImpactPct: report.quote.exitImpactPct,
        baselineProceedsUsd: report.quote.roundTripProceedsUsd,
        baselineRoundTripLossPct: report.quote.roundTripLossPct,
        drainPct,
      });

    const untouched = scenarioAt(0).projectedProceedsUsd;
    const tinyDrain = scenarioAt(0.1).projectedProceedsUsd;

    expect(untouched).toBe(report.quote.roundTripProceedsUsd);
    expect(tinyDrain).toBeLessThanOrEqual(untouched);
    expect(tinyDrain).toBeGreaterThan(untouched * 0.99);
  });

  it('scales the depth implied by the baseline quote, as a constant-product pool would', () => {
    // 10% impact means the sale is 1/9 of the depth; halving the depth makes it 2/9,
    // so impact becomes (2/9) / (1 + 2/9) = 18.18%.
    const half = computeLpDrainStressScenario({ ...base, drainPct: 50 });

    expect(half.projectedExitImpactPct).toBe(18.18);
    expect(half.additionalSlippagePct).toBe(8.18);
    // Proceeds shrink in proportion to (1 - impact): 880 * (1 - 0.1818) / (1 - 0.10).
    expect(half.projectedProceedsUsd).toBeCloseTo(800, 1);
    expect(half.projectedRoundTripLossPct).toBeCloseTo(20, 1);
  });

  it('gets monotonically worse as more liquidity is drained', () => {
    const impacts = [0, 10, 25, 50, 75, 90].map(
      (drainPct) =>
        computeLpDrainStressScenario({ ...base, drainPct }).projectedExitImpactPct,
    );
    expect([...impacts].sort((a, b) => a - b)).toEqual(impacts);
    expect(new Set(impacts).size).toBe(impacts.length);
  });

  it('falls back to the pool reserve when the baseline quote reports no impact', () => {
    // Depth = half of a $20,000 pool. Selling $1,000: 1000/11000 before, 1000/6000 after a 50% drain.
    const half = computeLpDrainStressScenario({
      ...base,
      baselineExitImpactPct: 0,
      drainPct: 50,
    });
    expect(half.projectedExitImpactPct).toBe(7.58);
  });
});
