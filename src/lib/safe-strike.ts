import type { GuardInputAsset, TokenGuardReportResponse } from './types';

const USD_EPSILON = 0.005;

/**
 * Live SOL price to convert a USD strike into lamports: an explicit override, else the
 * price the report was quoted at. `null` when neither is known — callers must then
 * refuse SOL payment rather than guess a price.
 */
export function resolveSolPriceUsd(
  report: TokenGuardReportResponse,
  override?: number,
): number | null {
  const candidates = [override, report.calcTrace?.solPriceUsd];
  for (const price of candidates) {
    if (typeof price === 'number' && Number.isFinite(price) && price > 0) {
      return price;
    }
  }
  return null;
}

/** Raw input amount (USDC base units or lamports) for a USD strike; `null` if SOL price is unknown. */
export function usdToInputAmountRaw(
  usdAmount: number,
  inputAsset: GuardInputAsset,
  solPriceUsd: number | null,
): string | null {
  const safeUsd = Math.max(1, usdAmount);
  if (inputAsset === 'SOL') {
    if (!solPriceUsd) return null;
    return String(Math.max(1, Math.round((safeUsd / solPriceUsd) * 1_000_000_000)));
  }
  return String(Math.max(1, Math.round(safeUsd * 1_000_000)));
}

export interface SafeStrikeCap {
  /**
   * Largest buy that stays within the 5% round-trip tolerance, reduced by what the
   * connected wallet already holds. 0 means no sampled size is safe.
   */
  capUsd: number;
  /** True when `capUsd` is only a lower bound (even the largest sampled size is safe). */
  openEnded: boolean;
  /** Size the Safe Strike picker starts on. */
  defaultUsd: number;
}

export function resolveSafeStrikeCap(report: TokenGuardReportResponse): SafeStrikeCap {
  const at5 = report.maxSafeBuy.at5Pct;
  const bagCap = report.combinedBag?.maxSafeAdditionalBuyUsd;
  const bagLimited = typeof bagCap === 'number' && bagCap < at5.maxBuyUsd;
  const capUsd = Math.max(0, bagLimited ? bagCap : at5.maxBuyUsd);
  return {
    capUsd,
    openEnded: at5.exceedsSampledMax && !bagLimited,
    defaultUsd: capUsd > 0 && capUsd < report.buyUsd ? capUsd : report.buyUsd,
  };
}

/** Whether a strike of `usd` is larger than the Safe Strike cap. */
export function exceedsSafeStrikeCap(usd: number, cap: SafeStrikeCap): boolean {
  if (cap.openEnded) return false;
  return usd > cap.capUsd + USD_EPSILON;
}
