import { describe, expect, it } from 'bun:test';
import { DEMO_MINT_ADDRESSES, getDemoTokenGuardReport } from './demo-wallets';
import { computeRoundTripQuotePoint } from './exit-math';
import {
  anchorCurvePoints,
  buildCurveSampleSizes,
  interpolateMaxSafeBuyUsdWithTrace,
} from './guard-curve';
import { GUARD_CURVE_ANCHOR_USD } from './types';

const ANCHORS = [...GUARD_CURVE_ANCHOR_USD];

function point(buyUsd: number, lossPct: number) {
  return computeRoundTripQuotePoint({
    buyUsd,
    buyRouteAvailable: true,
    sellRouteAvailable: true,
    tokenOutRaw: '1000000',
    tokenOutUi: 1,
    entryImpactFraction: lossPct / 200,
    exitImpactFraction: lossPct / 200,
    sellProceedsUsd: buyUsd * (1 - lossPct / 100),
  });
}

describe('buildCurveSampleSizes', () => {
  it('samples exactly the fixed anchors when the requested size is one of them', () => {
    expect(buildCurveSampleSizes(1000)).toEqual(ANCHORS);
  });

  it('adds the requested size as an extra point instead of replacing an anchor', () => {
    expect(buildCurveSampleSizes(5000)).toEqual([250, 1000, 2500, 5000, 10000, 25000]);
    expect(buildCurveSampleSizes(50)).toEqual([50, ...ANCHORS]);
    expect(buildCurveSampleSizes(10_000_000)).toEqual([...ANCHORS, 10_000_000]);
  });

  it('falls back to the anchors for a missing or invalid size', () => {
    expect(buildCurveSampleSizes(0)).toEqual(ANCHORS);
    expect(buildCurveSampleSizes(Number.NaN)).toEqual(ANCHORS);
  });
});

describe('anchorCurvePoints', () => {
  it('keeps only the points quoted at a fixed anchor size', () => {
    const curve = [point(50, 1), point(250, 2), point(1000, 4), point(5000, 9)];
    expect(anchorCurvePoints(curve).map((pt) => pt.buyUsd)).toEqual([250, 1000]);
  });
});

describe('Max Safe Buy thresholds', () => {
  it('do not change with the size the user asks about', () => {
    const mint = DEMO_MINT_ADDRESSES.LIQFROG;
    const baseline = getDemoTokenGuardReport(mint, 1000)!.maxSafeBuy;
    for (const size of [50, 700, 5000, 100_000, 10_000_000]) {
      expect(getDemoTokenGuardReport(mint, size)!.maxSafeBuy).toEqual(baseline);
    }
  });
});

describe('Max Safe Buy below the smallest sampled size (thin pools)', () => {
  // Real shape from a ~$17k pool: $250 already loses 7.63%, $1,000 loses 20.07%.
  const thinCurve = [point(250, 7.63), point(1000, 20.07), point(2500, 37.04)];

  it('extends the first segment back toward $0 instead of answering $0', () => {
    const trace = interpolateMaxSafeBuyUsdWithTrace(thinCurve, 5);

    // 250 - (7.63 - 5) / ((20.07 - 7.63) / 750) = 91.44
    expect(trace.reason).toBe('extrapolated-below-min');
    expect(trace.maxBuyUsd).toBeCloseTo(91.44, 1);
    expect(trace.lower).toEqual({ buyUsd: 250, lossPct: 7.63 });
    expect(trace.upper).toEqual({ buyUsd: 1000, lossPct: 20.07 });
  });

  it('still answers $0 when the line never gets under the tolerance', () => {
    const trace = interpolateMaxSafeBuyUsdWithTrace(thinCurve, 2);

    expect(trace.reason).toBe('first-exceeds');
    expect(trace.maxBuyUsd).toBe(0);
  });

  it('never extrapolates from an unsellable first sample', () => {
    const trapped = computeRoundTripQuotePoint({
      buyUsd: 250,
      buyRouteAvailable: true,
      sellRouteAvailable: false,
      tokenOutRaw: '1',
      tokenOutUi: 1,
      entryImpactFraction: 0,
      exitImpactFraction: 1,
      sellProceedsUsd: 0,
    });
    const trace = interpolateMaxSafeBuyUsdWithTrace([trapped, point(1000, 20)], 5);

    expect(trace.maxBuyUsd).toBe(0);
  });
});
