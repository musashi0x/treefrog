import { computeRoundTripQuotePoint, roundTo } from './exit-math';
import {
  quoteRoundTripsBatch,
  type JupiterRoundTripQuoteResult,
} from './jupiter';
import { VISITOR_RATE_LIMIT_WAIT_MS } from './jupiter-rate-limit';
import { getRedisCache } from './redis';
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

/** Where quotes are kept between requests. Redis in production; a Map in tests. */
export interface QuoteCache {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, ttlSeconds: number): Promise<boolean>;
}

export interface RoundTripQuoteOptions {
  /**
   * A visitor is waiting on this answer: if Jupiter's rate limit refuses a quote, wait
   * for its window to reopen instead of failing. Background work leaves this off, so it
   * gives up at once and never queues ahead of someone who is waiting.
   */
  waitForRateLimit?: boolean;
  /** Ignore kept quotes and ask Jupiter again (the visitor pressed refresh). */
  fresh?: boolean;
  cache?: QuoteCache;
}

/** Pause before the retry pass so a rate-limit window can reopen. */
const RETRY_DELAY_MS = 400;
/** A quote stays good for as long as a whole report does. */
const QUOTE_TTL_SECONDS = 30;

function quoteCacheKey({ mint, buyUsd }: RoundTripQuoteRequest): string {
  return `guard:quote:v1:${mint}:${Math.round(buyUsd * 100)}`;
}

/**
 * Quotes every size. A size quoted a moment ago (for another amount, for the same report
 * without a wallet, or by a prefetch) is reused, so only what is new costs a Jupiter
 * call. Quotes that failed transiently are retried once, after a short pause and one at
 * a time, so the retry does not repeat the burst that failed.
 */
export async function quoteRoundTripsWithRetry(
  requests: readonly RoundTripQuoteRequest[],
  options: RoundTripQuoteOptions = {},
): Promise<RoundTripQuoteBatch> {
  const { waitForRateLimit = false, fresh = false, cache = getRedisCache() } = options;

  const keptQuotes = fresh
    ? requests.map(() => null)
    : await Promise.all(
        requests.map((request) =>
          cache.get<JupiterRoundTripQuoteResult>(quoteCacheKey(request)).catch(() => null),
        ),
      );
  const missingIdx = requests.flatMap((_, idx) => (keptQuotes[idx] ? [] : [idx]));

  // One lane per size (capped by the client), so the whole curve takes one round trip.
  const fetched = await quoteRoundTripsBatch(
    missingIdx.map((idx) => requests[idx]),
    {
      concurrency: Math.max(1, missingIdx.length),
      maxRateLimitWaitMs: waitForRateLimit ? VISITOR_RATE_LIMIT_WAIT_MS : 0,
    },
  );

  const failed = fetched.flatMap((quote, i) => (quote.degradedError ? [i] : []));
  if (failed.length > 0) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    // No waiting on this pass: one wait per report is the most a visitor should sit through.
    const retried = await quoteRoundTripsBatch(
      failed.map((i) => requests[missingIdx[i]]),
      { concurrency: 1 },
    );
    failed.forEach((i, n) => {
      fetched[i] = retried[n];
    });
  }

  const quotes = requests.map(
    (_, idx) => keptQuotes[idx] ?? fetched[missingIdx.indexOf(idx)],
  );
  await Promise.all(
    fetched.map((quote, i) =>
      quote.degradedError
        ? null
        : cache
            .set(quoteCacheKey(requests[missingIdx[i]]), quote, QUOTE_TTL_SECONDS)
            .catch(() => false),
    ),
  );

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
