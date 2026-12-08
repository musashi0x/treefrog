import { computeRoundTripQuotePoint, roundTo } from './exit-math';
import {
  quoteRoundTripsBatch,
  type JupiterRoundTripQuoteResult,
} from './jupiter';
import { USDC_MINT, type RoundTripQuotePoint } from './types';

export interface RoundTripQuoteRequest {
  mint: string;
  buyUsd: number;
  solPriceUsd?: number;
}

export interface RoundTripQuoteBatch {
  quotes: JupiterRoundTripQuoteResult[];
  /**
   * True when at least one quote is still missing for a transient upstream reason
   * (rate limit, timeout, 5xx) after one retry. Such a quote says nothing about the
   * token, so callers must not turn it into a verdict.
   */
  unavailable: boolean;
}

/** Quotes every size, retrying once the quotes that failed transiently. */
export async function quoteRoundTripsWithRetry(
  requests: readonly RoundTripQuoteRequest[],
): Promise<RoundTripQuoteBatch> {
  const quotes = await quoteRoundTripsBatch(requests);

  const failedIdx = quotes.flatMap((quote, idx) =>
    quote.degradedError ? [idx] : [],
  );
  if (failedIdx.length > 0) {
    const retried = await quoteRoundTripsBatch(failedIdx.map((idx) => requests[idx]));
    failedIdx.forEach((idx, i) => {
      quotes[idx] = retried[i];
    });
  }

  return {
    quotes,
    unavailable: quotes.some((quote) => Boolean(quote.degradedError)),
  };
}

function rawAmountToUi(rawAmount: string, decimals: number): number {
  try {
    const raw = BigInt(rawAmount);
    if (raw <= 0n) return 0;
    const safeDecimals = Math.min(18, Math.max(0, Math.round(decimals)));
    const ui = Number(raw) / 10 ** safeDecimals;
    return Number.isFinite(ui) ? roundTo(ui, Math.min(9, Math.max(4, safeDecimals))) : 0;
  } catch {
    return 0;
  }
}

/** Turns the Jupiter round-trip quotes for `sampleSizes` into report curve points. */
export function buildLiveCurve(params: {
  mint: string;
  decimals: number;
  sampleSizes: readonly number[];
  quotes: readonly JupiterRoundTripQuoteResult[];
}): RoundTripQuotePoint[] {
  const { mint, decimals, sampleSizes, quotes } = params;

  return sampleSizes.map((sizeUsd, idx) => {
    if (mint === USDC_MINT) {
      return computeRoundTripQuotePoint({
        buyUsd: sizeUsd,
        buyRouteAvailable: true,
        sellRouteAvailable: true,
        tokenOutRaw: Math.max(1, Math.round(sizeUsd * 1e6)).toString(),
        tokenOutUi: roundTo(sizeUsd, 2),
        entryImpactFraction: 0,
        exitImpactFraction: 0,
        sellProceedsUsd: sizeUsd,
        quoteAsset: 'USDC',
      });
    }

    const rt = quotes[idx];
    if (!rt) {
      return computeRoundTripQuotePoint({
        buyUsd: sizeUsd,
        buyRouteAvailable: false,
        sellRouteAvailable: false,
        tokenOutRaw: '0',
        tokenOutUi: 0,
        entryImpactFraction: 1,
        exitImpactFraction: 1,
        sellProceedsUsd: 0,
        quoteAsset: 'USDC',
      });
    }

    return computeRoundTripQuotePoint({
      buyUsd: sizeUsd,
      buyRouteAvailable: rt.buyRouteFound,
      sellRouteAvailable: rt.sellRouteFound && !rt.unsellable,
      tokenOutRaw: rt.buyOutAmount,
      tokenOutUi: rawAmountToUi(rt.buyOutAmount, decimals),
      entryImpactFraction: rt.entryImpactPct,
      exitImpactFraction: rt.exitImpactPct,
      sellProceedsUsd: rt.sellOutUsd,
      quoteAsset: rt.legAsset,
      buyHops: rt.buyRouteHops,
      sellHops: rt.sellRouteHops,
    });
  });
}
