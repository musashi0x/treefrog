import { roundTo } from './exit-math';
import { GUARD_CURVE_ANCHOR_USD, type RoundTripQuotePoint } from './types';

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
