import { afterEach, describe, expect, it } from 'bun:test';
import { quoteRoundTripsWithRetry, type QuoteCache } from './guard-quotes';
import { USDC_MINT } from './types';

const MINT = 'So11111111111111111111111111111111111111112';
const ORIGINAL_FETCH = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

/** A quote API that answers after a tick and records how many buy legs wait at once. */
function stubSlowQuotes() {
  const stats = { buyLegsInFlight: 0, peakBuyLegs: 0 };
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const isBuyLeg = url.searchParams.get('inputMint') === USDC_MINT;
    if (isBuyLeg) {
      stats.buyLegsInFlight += 1;
      stats.peakBuyLegs = Math.max(stats.peakBuyLegs, stats.buyLegsInFlight);
    }
    await new Promise((resolve) => setTimeout(resolve, 15));
    if (isBuyLeg) stats.buyLegsInFlight -= 1;
    const amount = url.searchParams.get('amount') ?? '0';
    return new Response(
      JSON.stringify({ inAmount: amount, outAmount: amount, priceImpactPct: '0.001' }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as unknown as typeof fetch;
  return stats;
}

describe('quoteRoundTripsWithRetry', () => {
  it('quotes every size of a report at once: five anchors plus a custom size', async () => {
    const stats = stubSlowQuotes();
    const sizes = [250, 1000, 2500, 5000, 10000, 25000];

    const batch = await quoteRoundTripsWithRetry(
      sizes.map((buyUsd) => ({ mint: MINT, buyUsd, solPriceUsd: 180 })),
    );

    expect(batch.quotes).toHaveLength(sizes.length);
    // A size left waiting for a free lane costs a whole extra buy+sell round trip.
    expect(stats.peakBuyLegs).toBe(sizes.length);
  });
});

/** A quote API that counts calls, and an in-memory stand-in for the shared cache. */
function stubCountingQuotes() {
  const stats = { calls: 0 };
  globalThis.fetch = (async (input: string | URL | Request) => {
    stats.calls += 1;
    const amount = new URL(String(input)).searchParams.get('amount') ?? '0';
    return new Response(
      JSON.stringify({ inAmount: amount, outAmount: amount, priceImpactPct: '0.001' }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as unknown as typeof fetch;
  return stats;
}

function memoryCache(): QuoteCache & { size: () => number } {
  const store = new Map<string, unknown>();
  return {
    get: async <T,>(key: string) => (store.get(key) as T | undefined) ?? null,
    set: async (key, value) => {
      store.set(key, value);
      return true;
    },
    size: () => store.size,
  };
}

describe('quoteRoundTripsWithRetry quote reuse', () => {
  const sizes = [250, 1000, 2500, 5000, 10000, 25000];
  const requestsFor = (list: number[]) =>
    list.map((buyUsd) => ({ mint: MINT, buyUsd, solPriceUsd: 180 }));

  it('asks Jupiter nothing for sizes it quoted a moment ago', async () => {
    const stats = stubCountingQuotes();
    const cache = memoryCache();
    await quoteRoundTripsWithRetry(requestsFor(sizes), { cache });
    const callsForFirstReport = stats.calls;

    const again = await quoteRoundTripsWithRetry(requestsFor(sizes), { cache });

    expect(callsForFirstReport).toBe(sizes.length * 2);
    expect(stats.calls).toBe(callsForFirstReport);
    expect(again.quotes.map((quote) => quote.buyUsd)).toEqual(sizes);
    expect(again.unavailable).toBe(false);
  });

  it('quotes only the size that changed when the visitor picks another amount', async () => {
    const stats = stubCountingQuotes();
    const cache = memoryCache();
    await quoteRoundTripsWithRetry(requestsFor(sizes), { cache });
    const before = stats.calls;

    await quoteRoundTripsWithRetry(requestsFor([250, 1000, 2500, 7500, 10000, 25000]), { cache });

    expect(stats.calls - before).toBe(2);
  });

  it('quotes everything again when a fresh report is demanded', async () => {
    const stats = stubCountingQuotes();
    const cache = memoryCache();
    await quoteRoundTripsWithRetry(requestsFor(sizes), { cache });
    const before = stats.calls;

    await quoteRoundTripsWithRetry(requestsFor(sizes), { cache, fresh: true });

    expect(stats.calls - before).toBe(sizes.length * 2);
  });

  it('never keeps a quote that was lost to a rate limit', async () => {
    globalThis.fetch = (async () =>
      new Response('{}', { status: 429 })) as unknown as typeof fetch;
    const cache = memoryCache();

    const batch = await quoteRoundTripsWithRetry(requestsFor([250]), { cache });

    expect(batch.unavailable).toBe(true);
    expect(cache.size()).toBe(0);
  });
});

describe('quoteRoundTripsWithRetry under a rate limit', () => {
  /** Refuses every call until `reopensAt`, telling the caller when that is. */
  function stubRateLimitedUntil(reopensAt: number) {
    const stats = { calls: 0, refused: 0 };
    globalThis.fetch = (async (input: string | URL | Request) => {
      stats.calls += 1;
      if (Date.now() < reopensAt) {
        stats.refused += 1;
        return new Response('{}', {
          status: 429,
          headers: { 'x-ratelimit-reset': String(Math.ceil(reopensAt / 1000)) },
        });
      }
      const amount = new URL(String(input)).searchParams.get('amount') ?? '0';
      return new Response(
        JSON.stringify({ inAmount: amount, outAmount: amount, priceImpactPct: '0.001' }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as unknown as typeof fetch;
    return stats;
  }

  it(
    'waits for the window to reopen when the visitor is waiting on the report',
    async () => {
      stubRateLimitedUntil(Date.now() + 900);

      const batch = await quoteRoundTripsWithRetry(
        [{ mint: MINT, buyUsd: 250, solPriceUsd: 180 }],
        { cache: memoryCache(), waitForRateLimit: true },
      );

      expect(batch.unavailable).toBe(false);
    },
    10_000,
  );

  it('gives up quickly for a background request instead of queueing on the limit', async () => {
    const stats = stubRateLimitedUntil(Date.now() + 8_000);
    const startedAt = Date.now();

    const batch = await quoteRoundTripsWithRetry(
      [{ mint: MINT, buyUsd: 250, solPriceUsd: 180 }],
      { cache: memoryCache() },
    );

    expect(batch.unavailable).toBe(true);
    expect(Date.now() - startedAt).toBeLessThan(2_000);
    // Knowing the window is shut, it does not keep knocking.
    expect(stats.calls).toBeLessThanOrEqual(2);
  });
});
