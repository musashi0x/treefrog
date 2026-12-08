import {
  quoteRoundTripsBatch,
  type JupiterRoundTripQuoteResult,
} from './jupiter';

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
