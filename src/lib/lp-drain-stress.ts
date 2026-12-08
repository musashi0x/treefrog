import { roundTo } from './exit-math';
import {
  TRAPPED_PRICE_IMPACT_THRESHOLD,
  type LpDrainStressScenario,
  type LpDrainStressSummary,
  type RoundTripQuotePoint,
  type TrapVerdict,
} from './types';

export interface LpDrainStressInput {
  positionUsd: number;
  baselineReserveUsd: number;
  baselineExitImpactPct: number; // 0..100
  baselineProceedsUsd: number;
  baselineRoundTripLossPct: number; // 0..100
  baselineTrapped?: boolean;
  drainPct: number; // 0..90
}

function clampFraction(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

/**
 * Exit impact after `drainFraction` of the pool's liquidity is removed.
 *
 * In a constant-product pool, selling value v into single-side depth y moves the
 * price by v / (v + y), and an LP withdrawal scales y by (1 - d). The depth is
 * calibrated so the model reproduces the live baseline quote at d = 0:
 *   y = v(1 - i0) / i0   =>   i(d) = i0 / (i0 + (1 - i0)(1 - d))
 * so a 0% drain is exactly the Jupiter quote and the curve has no jump. When the
 * quote reports no impact there is nothing to calibrate on; the pool's own reserve
 * (half of it per side) supplies the depth and only the *extra* impact is added.
 */
function stressedExitImpact(params: {
  baselineExitFrac: number;
  drainFraction: number;
  positionUsd: number;
  reserveUsd: number;
}): number {
  const { baselineExitFrac: i0, drainFraction: d, positionUsd, reserveUsd } = params;
  if (d <= 0) return i0;
  if (i0 >= 1) return 1;

  if (i0 > 0) {
    return clampFraction(i0 / (i0 + (1 - i0) * (1 - d)));
  }

  const depth = reserveUsd / 2;
  if (depth <= 0) return i0;
  const impactAt = (y: number) => positionUsd / (positionUsd + y);
  return clampFraction(i0 + impactAt(depth * (1 - d)) - impactAt(depth));
}

/** Projects one round-trip quote onto a pool that has lost `drainPct`% of its liquidity. */
export function computeLpDrainStressScenario(
  input: LpDrainStressInput,
): LpDrainStressScenario {
  const safePosition =
    Number.isFinite(input.positionUsd) && input.positionUsd > 0
      ? roundTo(input.positionUsd, 2)
      : 0;
  const safeReserve =
    Number.isFinite(input.baselineReserveUsd) && input.baselineReserveUsd > 0
      ? roundTo(input.baselineReserveUsd, 2)
      : 0;
  const safeDrainPct = Number.isFinite(input.drainPct)
    ? roundTo(Math.min(90, Math.max(0, input.drainPct)), 1)
    : 0;
  const d = safeDrainPct / 100;

  const postDrainReserveUsd = roundTo(safeReserve * (1 - d), 2);
  const baselineExitFrac = clampFraction(input.baselineExitImpactPct / 100);
  const baselineProceeds = Math.max(
    0,
    Number.isFinite(input.baselineProceedsUsd) ? input.baselineProceedsUsd : 0,
  );
  const baselineLossPct = clampFraction(input.baselineRoundTripLossPct / 100) * 100;

  if (safePosition <= 0 || safeReserve <= 0) {
    return {
      drainPct: safeDrainPct,
      baselineReserveUsd: safeReserve,
      postDrainReserveUsd,
      projectedExitImpactPct: roundTo(baselineExitFrac * 100, 2),
      additionalSlippagePct: 0,
      projectedProceedsUsd: roundTo(baselineProceeds, 2),
      projectedRoundTripLossUsd: roundTo(
        Math.max(0, safePosition - baselineProceeds),
        2,
      ),
      projectedRoundTripLossPct: roundTo(baselineLossPct, 2),
      verdict: input.baselineTrapped ? 'TRAP_UNSELLABLE' : 'SAFE',
      becomesHighImpact: false,
      becomesTrapped: Boolean(input.baselineTrapped),
    };
  }

  const stressedExitFrac = stressedExitImpact({
    baselineExitFrac,
    drainFraction: d,
    positionUsd: safePosition,
    reserveUsd: safeReserve,
  });

  const becomesTrapped =
    Boolean(input.baselineTrapped) ||
    stressedExitFrac > TRAPPED_PRICE_IMPACT_THRESHOLD;

  const projectedExitImpactPct = roundTo(stressedExitFrac * 100, 2);
  const additionalSlippagePct = roundTo(
    Math.max(0, projectedExitImpactPct - baselineExitFrac * 100),
    2,
  );

  let projectedProceedsUsd: number;
  let projectedRoundTripLossPct: number;

  if (becomesTrapped) {
    projectedProceedsUsd = 0;
    projectedRoundTripLossPct = 100;
  } else if (stressedExitFrac <= baselineExitFrac) {
    projectedProceedsUsd = roundTo(baselineProceeds, 2);
    projectedRoundTripLossPct = roundTo(baselineLossPct, 2);
  } else {
    // Sale proceeds are proportional to (1 - exit impact).
    const scaleFactor = (1 - stressedExitFrac) / (1 - baselineExitFrac);
    projectedProceedsUsd = roundTo(baselineProceeds * clampFraction(scaleFactor), 2);
    projectedRoundTripLossPct = roundTo(
      clampFraction((safePosition - projectedProceedsUsd) / safePosition) * 100,
      2,
    );
  }
  const projectedRoundTripLossUsd = Math.max(
    0,
    roundTo(safePosition - projectedProceedsUsd, 2),
  );

  const verdict: TrapVerdict = becomesTrapped
    ? 'TRAP_UNSELLABLE'
    : projectedRoundTripLossPct >= 15
      ? 'HIGH_RISK'
      : projectedRoundTripLossPct >= 5
        ? 'CAUTION'
        : 'SAFE';

  const becomesHighImpact =
    !becomesTrapped &&
    (projectedRoundTripLossPct >= 15 || projectedExitImpactPct >= 15);

  return {
    drainPct: safeDrainPct,
    baselineReserveUsd: safeReserve,
    postDrainReserveUsd,
    projectedExitImpactPct,
    additionalSlippagePct,
    projectedProceedsUsd,
    projectedRoundTripLossUsd,
    projectedRoundTripLossPct,
    verdict,
    becomesHighImpact,
    becomesTrapped,
  };
}

export function computeLpDrainStressSummary(params: {
  positionUsd: number;
  baselineReserveUsd?: number;
  quote: RoundTripQuotePoint;
}): LpDrainStressSummary {
  const reserve = params.baselineReserveUsd ?? 0;
  if (!Number.isFinite(reserve) || reserve <= 0) {
    return {
      available: false,
      unavailableReason: 'Pool depth unavailable for stress test',
      baselineReserveUsd: 0,
      presets: [],
    };
  }

  const presetDrains: readonly number[] = [25, 50, 75];
  const presets = presetDrains.map((drainPct) =>
    computeLpDrainStressScenario({
      positionUsd: params.positionUsd,
      baselineReserveUsd: reserve,
      baselineExitImpactPct: params.quote.exitImpactPct,
      baselineProceedsUsd: params.quote.roundTripProceedsUsd,
      baselineRoundTripLossPct: params.quote.roundTripLossPct,
      baselineTrapped: params.quote.trapped,
      drainPct,
    }),
  );

  return {
    available: true,
    baselineReserveUsd: roundTo(reserve, 2),
    presets,
  };
}
