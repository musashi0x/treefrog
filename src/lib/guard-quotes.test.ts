import { afterEach, describe, expect, it } from 'bun:test';
import { quoteRoundTripsWithRetry } from './guard-quotes';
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
