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

/** Pause before the retry pass so a rate-limit window can reopen. */
const RETRY_DELAY_MS = 400;

/**
 * Quotes every size. Quotes that failed transiently are retried once, after a short
 * pause and one at a time, so the retry does not repeat the burst that failed.
 */
export async function quoteRoundTripsWithRetry(
  requests: readonly RoundTripQuoteRequest[],
): Promise<RoundTripQuoteBatch> {
  // One lane per size (capped by the client), so the whole curve takes one round trip.
  const quotes = await quoteRoundTripsBatch(requests, {
    concurrency: requests.length,
  });

  const failedIdx = quotes.flatMap((quote, idx) =>
    quote.degradedError ? [idx] : [],
  );
  if (failedIdx.length > 0) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    const retried = await quoteRoundTripsBatch(
      failedIdx.map((idx) => requests[idx]),
      { concurrency: 1 },
    );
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
