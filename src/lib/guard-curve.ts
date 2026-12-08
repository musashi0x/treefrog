import { roundTo } from './exit-math';
import {
  GUARD_CURVE_ANCHOR_USD,
  type MaxSafeBuyThreshold,
  type MaxSafeBuyThresholds,
  type RoundTripQuotePoint,
} from './types';

const SIZE_EPSILON_USD = 0.01;

function isAnchorSize(sizeUsd: number): boolean {
  return GUARD_CURVE_ANCHOR_USD.some(
    (anchor) => Math.abs(anchor - sizeUsd) < SIZE_EPSILON_USD,
  );
}

/**
 * Sorted USD sizes to quote for a round-trip curve: every fixed anchor, plus the
 * user's requested `buyUsd` as an extra point when it is not already an anchor.
 * The anchors are never replaced, so the Max Safe Buy thresholds derived from
 * them are a property of the token, not of the size the user typed.
 */
export function buildCurveSampleSizes(buyUsd: number): number[] {
  const anchors: number[] = [...GUARD_CURVE_ANCHOR_USD];
  const requested =
    Number.isFinite(buyUsd) && buyUsd > 0 ? roundTo(buyUsd, 2) : 0;

  if (requested <= 0 || isAnchorSize(requested)) {
    return anchors;
  }
  return [...anchors, requested].sort((a, b) => a - b);
}

/** The curve points quoted at a fixed anchor size: the only inputs to Max Safe Buy. */
export function anchorCurvePoints(
  curve: readonly RoundTripQuotePoint[],
): RoundTripQuotePoint[] {
  return curve.filter((pt) => isAnchorSize(pt.buyUsd));
}

/**
 * Piecewise-linear interpolation of Max Safe Buy USD for a given round-trip loss tolerance (%).
 * Clamps to $0 if the smallest point is trapped or already exceeds the tolerance;
 * marks `exceedsSampledMax = true` when even the largest sampled point stays <= tolerance.
 */
export type MaxSafeBuyTraceReason =
  /** Tolerance falls between two sampled points: linear interpolation. */
  | 'interpolated'
  /** Smallest sampled size already loses more than the tolerance. */
  | 'first-exceeds'
  /**
   * Smallest sampled size is above tolerance, but the line through the first two
   * samples reaches the tolerance at a smaller, positive size.
   */
  | 'extrapolated-below-min'
  /** Next sampled size is trapped/unsellable, so we stop at the previous size. */
  | 'trapped-next'
  /** Every sampled size stays within tolerance: threshold >= largest sample. */
  | 'exceeds-sampled-max'
  /** No sampled size has a viable sell route (or no samples at all). */
  | 'no-route';

export interface MaxSafeBuyTraceBracketPoint {
  buyUsd: number;
  lossPct: number;
}

export interface MaxSafeBuyTrace {
  maxBuyUsd: number;
  exceedsSampledMax: boolean;
  reason: MaxSafeBuyTraceReason;
  /** Lower bracket point (last sample within tolerance). */
  lower?: MaxSafeBuyTraceBracketPoint;
  /** Upper bracket point (first sample above tolerance / trapped). */
  upper?: MaxSafeBuyTraceBracketPoint;
  /** Interpolation ratio (0..1) when reason is 'interpolated'. */
  ratio?: number;
}

/**
 * Thin pools: the smallest sampled size already loses more than the tolerance, yet a
 * smaller buy may still be fine. Round-trip loss grows concavely with size, so the
 * straight line through the first two samples overstates the loss below the first
 * one. Following it back to the tolerance therefore gives a conservative size.
 */
function extrapolateBelowFirstSample(
  first: RoundTripQuotePoint,
  second: RoundTripQuotePoint | undefined,
  tolerancePct: number,
): MaxSafeBuyTrace | null {
  if (!second || second.trapped || !second.sellRouteAvailable) return null;

  const lossSpan = second.roundTripLossPct - first.roundTripLossPct;
  if (lossSpan <= 0) return null;

  const lossPerUsd = lossSpan / (second.buyUsd - first.buyUsd);
  const maxBuyUsd = first.buyUsd - (first.roundTripLossPct - tolerancePct) / lossPerUsd;
  if (!(maxBuyUsd >= 1)) return null;

  return {
    maxBuyUsd: roundTo(maxBuyUsd, 2),
    exceedsSampledMax: false,
    reason: 'extrapolated-below-min',
    lower: { buyUsd: first.buyUsd, lossPct: first.roundTripLossPct },
    upper: { buyUsd: second.buyUsd, lossPct: second.roundTripLossPct },
  };
}

/**
 * Same algorithm as `interpolateMaxSafeBuyUsd`, but also returns the bracketing
 * sample points and the reason, so the UI can explain the derivation step by step.
 */
export function interpolateMaxSafeBuyUsdWithTrace(
  curve: readonly RoundTripQuotePoint[],
  tolerancePct: number,
): MaxSafeBuyTrace {
  const valid = curve
    .filter((pt) => Number.isFinite(pt.buyUsd) && pt.buyUsd > 0)
    .sort((a, b) => a.buyUsd - b.buyUsd);

  if (valid.length === 0 || !Number.isFinite(tolerancePct) || tolerancePct < 0) {
    return { maxBuyUsd: 0, exceedsSampledMax: false, reason: 'no-route' };
  }

  if (valid.every((pt) => pt.trapped || !pt.sellRouteAvailable)) {
    return { maxBuyUsd: 0, exceedsSampledMax: false, reason: 'no-route' };
  }

  const effectiveLoss = (pt: RoundTripQuotePoint): number =>
    pt.trapped || !pt.sellRouteAvailable ? 100 : pt.roundTripLossPct;
  const toPoint = (pt: RoundTripQuotePoint): MaxSafeBuyTraceBracketPoint => ({
    buyUsd: pt.buyUsd,
    lossPct: effectiveLoss(pt),
  });

  const first = valid[0];
  const firstLoss = effectiveLoss(first);
  if (first.trapped || !first.sellRouteAvailable) {
    return {
      maxBuyUsd: 0,
      exceedsSampledMax: false,
      reason: 'first-exceeds',
      upper: toPoint(first),
    };
  }
  if (firstLoss > tolerancePct) {
    return (
      extrapolateBelowFirstSample(first, valid[1], tolerancePct) ?? {
        maxBuyUsd: 0,
        exceedsSampledMax: false,
        reason: 'first-exceeds',
        upper: toPoint(first),
      }
    );
  }

  for (let i = 1; i < valid.length; i += 1) {
    const prev = valid[i - 1];
    const curr = valid[i];
    const prevLoss = effectiveLoss(prev);
    const currLoss = effectiveLoss(curr);

    if (curr.trapped || !curr.sellRouteAvailable) {
      return {
        maxBuyUsd: roundTo(prev.buyUsd, 2),
        exceedsSampledMax: false,
        reason: 'trapped-next',
        lower: toPoint(prev),
        upper: toPoint(curr),
      };
    }

    if (currLoss > tolerancePct) {
      const span = currLoss - prevLoss;
      if (span <= 0) {
        return {
          maxBuyUsd: roundTo(prev.buyUsd, 2),
          exceedsSampledMax: false,
          reason: 'interpolated',
          lower: toPoint(prev),
          upper: toPoint(curr),
          ratio: 0,
        };
      }
      const ratio = Math.min(1, Math.max(0, (tolerancePct - prevLoss) / span));
      const interpolated = prev.buyUsd + ratio * (curr.buyUsd - prev.buyUsd);
      return {
        maxBuyUsd: roundTo(Math.max(0, interpolated), 2),
        exceedsSampledMax: false,
        reason: 'interpolated',
        lower: toPoint(prev),
        upper: toPoint(curr),
        ratio,
      };
    }
  }

  const last = valid[valid.length - 1];
  return {
    maxBuyUsd: roundTo(last.buyUsd, 2),
    exceedsSampledMax: true,
    reason: 'exceeds-sampled-max',
    lower: toPoint(last),
  };
}

export function interpolateMaxSafeBuyUsd(
  curve: readonly RoundTripQuotePoint[],
  tolerancePct: number,
): { maxBuyUsd: number; exceedsSampledMax: boolean } {
  const { maxBuyUsd, exceedsSampledMax } = interpolateMaxSafeBuyUsdWithTrace(
    curve,
    tolerancePct,
  );
  return { maxBuyUsd, exceedsSampledMax };
}

export function computeMaxSafeBuyThresholds(
  curve: readonly RoundTripQuotePoint[],
): MaxSafeBuyThresholds {
  const sampledMaxUsd = curve.reduce(
    (max, pt) => (Number.isFinite(pt.buyUsd) && pt.buyUsd > max ? pt.buyUsd : max),
    0,
  );

  const build = (tolerancePct: 2 | 5 | 10): MaxSafeBuyThreshold => {
    const res = interpolateMaxSafeBuyUsd(curve, tolerancePct);
    return {
      tolerancePct,
      maxBuyUsd: res.maxBuyUsd,
      exceedsSampledMax: res.exceedsSampledMax,
    };
  };

  const at2Pct = build(2);
  const at5Pct = build(5);
  const at10Pct = build(10);

  return {
    at2Pct,
    at5Pct,
    at10Pct,
    recommendedMaxBuyUsd: at5Pct.maxBuyUsd,
    sampledMaxUsd: roundTo(sampledMaxUsd, 2),
  };
}
