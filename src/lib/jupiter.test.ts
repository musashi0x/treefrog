import { describe, expect, it } from 'bun:test';
import {
  JupiterApiError,
  buildUnsignedSwapTx,
  normalizePriceImpact,
  quoteRoundTrip,
  quoteRoundTripsBatch,
  quoteTokenBuyFromUsd,
  quoteTokenExitToUsd,
  quoteTokensBatch,
} from './jupiter';
import { SOL_MINT, USDC_MINT } from './types';

describe('jupiter Swap V2 client', () => {
  it('skips /order for USDC self-swap and converts SOL fallback quotes to USD', async () => {
    const usdc = await quoteTokenExitToUsd(
      {
        inputMint: USDC_MINT,
        amount: '250000000',
      },
      {
        fetchFn: async () => {
          throw new Error('USDC should not call Jupiter');
        },
      },
    );

    expect(usdc.routeFound).toBe(true);
    expect(usdc.outUsd).toBe(250);
    expect(usdc.priceImpactPct).toBe(0);

    // Token without USDC route falls back to SOL -> USD
    let calls = 0;
    const mockFetch = async (url: string | URL | Request) => {
      calls += 1;
      const parsed = new URL(String(url));
      const outputMint = parsed.searchParams.get('outputMint');
      if (outputMint === USDC_MINT) {
        return new Response(
          JSON.stringify({ errorCode: 'NO_ROUTE', errorMessage: 'No routes found' }),
          { status: 400 },
        );
      }
      return new Response(
        JSON.stringify({
          inputMint: 'LongTailMint',
          outputMint: SOL_MINT,
          inAmount: '1000000',
          outAmount: '2000000000', // 2 SOL
          priceImpactPct: '0.12',
        }),
        { status: 200 },
      );
    };

    const fallback = await quoteTokenExitToUsd(
      {
        inputMint: 'LongTailMint',
        amount: '1000000',
        solPriceUsd: 180,
      },
      { apiKey: 'jup-key', fetchFn: mockFetch },
    );

    expect(calls).toBe(2);
    expect(fallback.routeFound).toBe(true);
    expect(fallback.outputMint).toBe(SOL_MINT);
    expect(fallback.outUsd).toBe(360);
    expect(fallback.priceImpactPct).toBe(0.12);
    expect(fallback.trapped).toBe(false);
  });

  it('bounds outbound concurrency to <= 4-5 in-flight requests and retries 429 once', async () => {
    let active = 0;
    let maxObserved = 0;
    let first429Seen = false;

    const mockFetch = async (url: string | URL | Request) => {
      active += 1;
      maxObserved = Math.max(maxObserved, active);
      await new Promise((r) => setTimeout(r, 12));
      try {
        const parsed = new URL(String(url));
        const inputMint = parsed.searchParams.get('inputMint');
        if (inputMint === 'Mint0' && !first429Seen) {
          first429Seen = true;
          return new Response('Rate limited', { status: 429 });
        }
        return new Response(
          JSON.stringify({
            inputMint,
            outputMint: USDC_MINT,
            inAmount: '1000000',
            outAmount: '5000000',
            priceImpactPct: '0.05',
          }),
          { status: 200 },
        );
      } finally {
        active -= 1;
      }
    };

    const requests = Array.from({ length: 12 }, (_, i) => ({
      inputMint: `Mint${i}`,
      amount: '1000000',
      solPriceUsd: 180,
    }));

    const results = await quoteTokensBatch(requests, {
      apiKey: 'jup-key',
      concurrency: 4,
      retryDelayMs: 5,
      fetchFn: mockFetch,
    });

    expect(results.length).toBe(12);
    expect(maxObserved).toBeLessThanOrEqual(4);
    expect(first429Seen).toBe(true);
    expect(results[0].routeFound).toBe(true);
    expect(results[0].outUsd).toBe(5);
  });

  it('flags NO_ROUTE and priceImpactPct > 0.95 as trapped, while keeping 0.95 valid', async () => {
    const noRouteFetch = async () =>
      new Response(JSON.stringify({ error: 'No route found' }), {
        status: 404,
      });

    const noRoute = await quoteTokenExitToUsd(
      { inputMint: 'DeadMint', amount: '1000', solPriceUsd: 180 },
      { fetchFn: noRouteFetch },
    );
    expect(noRoute.routeFound).toBe(false);
    expect(noRoute.trapped).toBe(true);
    expect(noRoute.outUsd).toBe(0);

    const highImpactFetch = async () =>
      new Response(
        JSON.stringify({
          outAmount: '1000000',
          priceImpactPct: '0.96',
        }),
        { status: 200 },
      );

    const highImpact = await quoteTokenExitToUsd(
      { inputMint: 'RugMint', amount: '1000', solPriceUsd: 180 },
      { fetchFn: highImpactFetch },
    );
    expect(highImpact.trapped).toBe(true);
    expect(highImpact.outUsd).toBe(0);

    const boundaryFetch = async () =>
      new Response(
        JSON.stringify({
          outAmount: '50000000',
          priceImpactPct: '0.95',
        }),
        { status: 200 },
      );

    const boundary = await quoteTokenExitToUsd(
      { inputMint: 'EdgeMint', amount: '1000', solPriceUsd: 180 },
      { fetchFn: boundaryFetch },
    );
    expect(boundary.trapped).toBe(false);
    expect(boundary.outUsd).toBe(50);
  });

  it('extracts unsigned VersionedTransaction base64 and rejects trapped swaps in buildUnsignedSwapTx', async () => {
    const sampleBase64 = Buffer.from('mock-unsigned-versioned-tx').toString(
      'base64',
    );
    const validFetch = async () =>
      new Response(
        JSON.stringify({
          inputMint: 'MemeMint',
          outputMint: USDC_MINT,
          inAmount: '1000000',
          outAmount: '45000000',
          priceImpactPct: '0.18',
          requestId: 'req-123',
          lastValidBlockHeight: 300123456,
          transaction: sampleBase64,
        }),
        { status: 200 },
      );

    const tx = await buildUnsignedSwapTx(
      {
        userPublicKey: 'UserPubkey111111111111111111111111111111111',
        inputMint: 'MemeMint',
        amount: '1000000',
        slippageBps: 100,
      },
      { apiKey: 'jup-key', fetchFn: validFetch },
    );

    expect(tx.unsignedTransactionBase64).toBe(sampleBase64);
    expect(tx.expectedOutUsd).toBe(45);
    expect(tx.priceImpactPct).toBe(0.18);
    expect(tx.requestId).toBe('req-123');
    expect(tx.lastValidBlockHeight).toBe(300123456);

    const trappedFetch = async () =>
      new Response(
        JSON.stringify({
          outAmount: '100',
          priceImpactPct: '0.98',
          transaction: sampleBase64,
        }),
        { status: 200 },
      );

    await expect(
      buildUnsignedSwapTx(
        {
          userPublicKey: 'UserPubkey111111111111111111111111111111111',
          inputMint: 'RugMint',
          amount: '1000000',
        },
        { apiKey: 'jup-key', fetchFn: trappedFetch },
      ),
    ).rejects.toBeInstanceOf(JupiterApiError);
  });

  it('extracts multi-hop routePlan steps with DEX labels and known symbols', async () => {
    const routeFetch = async () =>
      new Response(
        JSON.stringify({
          inputMint: 'MemeMint1111111111111111111111111111111111',
          outputMint: USDC_MINT,
          inAmount: '1000000',
          outAmount: '125000000',
          priceImpactPct: '0.14',
          routePlan: [
            {
              swapInfo: {
                ammKey: 'PoolPumpSwap1111111111111111111111111111111',
                label: 'PumpSwap',
                inputMint: 'MemeMint1111111111111111111111111111111111',
                outputMint: SOL_MINT,
              },
              percent: 100,
            },
            {
              swapInfo: {
                ammKey: 'PoolOrca11111111111111111111111111111111111',
                label: 'Orca Whirlpool',
                inputMint: SOL_MINT,
                outputMint: USDC_MINT,
              },
              percent: 100,
            },
          ],
        }),
        { status: 200 },
      );

    const quoted = await quoteTokenExitToUsd(
      {
        inputMint: 'MemeMint1111111111111111111111111111111111',
        amount: '1000000',
        solPriceUsd: 180,
      },
      { apiKey: 'jup-key', fetchFn: routeFetch },
    );

    expect(quoted.routeFound).toBe(true);
    expect(quoted.routeHops?.length).toBe(2);
    expect(quoted.routeHops?.[0].dexLabel).toBe('PumpSwap');
    expect(quoted.routeHops?.[0].outputSymbol).toBe('SOL');
    expect(quoted.routeHops?.[1].dexLabel).toBe('Orca Whirlpool');
    expect(quoted.routeHops?.[1].outputSymbol).toBe('USDC');
  });

  it('normalizes Swap V2 signed percentage points, empty strings, and favorable impacts without false trapping', () => {
    expect(normalizePriceImpact({ priceImpactPct: '', priceImpact: -42.5 })).toBeCloseTo(0.425, 4);
    expect(normalizePriceImpact({ priceImpact: 2.5 })).toBe(0);
    expect(normalizePriceImpact({ priceImpact: -15.3 })).toBeCloseTo(0.153, 4);
    expect(normalizePriceImpact({ priceImpactPct: '-1.2' })).toBeCloseTo(0.012, 4);
    expect(normalizePriceImpact({ priceImpactPct: '15.3' })).toBeCloseTo(0.153, 4);
    expect(normalizePriceImpact({ priceImpactPct: '0.12' })).toBeCloseTo(0.12, 4);
  });

  it('marks degradedError on 5xx/timeout and falls back to SOL when USDC route is trapped (>95%)', async () => {
    const errFetch = async () =>
      new Response(JSON.stringify({ error: 'Upstream unavailable' }), { status: 502 });
    const degraded = await quoteTokenExitToUsd(
      { inputMint: 'ErrMint', amount: '1000', solPriceUsd: 180 },
      { apiKey: 'jup-key', fetchFn: errFetch },
    );
    expect(degraded.trapped).toBe(true);
    expect(degraded.degradedError).toBe('UPSTREAM_ERROR');

    const solFallbackFetch = async (url: string | URL | Request) => {
      const outputMint = new URL(String(url)).searchParams.get('outputMint');
      if (outputMint === USDC_MINT) {
        return new Response(
          JSON.stringify({ outAmount: '1000', priceImpactPct: '0.99' }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({ outAmount: '1000000000', priceImpactPct: '0.08' }),
        { status: 200 },
      );
    };
    const recovered = await quoteTokenExitToUsd(
      { inputMint: 'SolOnlyDeepMint', amount: '1000000', solPriceUsd: 180 },
      { apiKey: 'jup-key', fetchFn: solFallbackFetch },
    );
    expect(recovered.trapped).toBe(false);
    expect(recovered.outputMint).toBe(SOL_MINT);
    expect(recovered.outUsd).toBe(180);
  });

  it('resolves expectedOutUsd on SOL fallback in buildUnsignedSwapTx when solPriceUsd is omitted', async () => {
    const sampleBase64 = Buffer.from('mock-sol-fallback-tx').toString('base64');

    // Case 1: uses outUsdValue directly from Jupiter /order response when present
    const directUsdFetch = async (url: string | URL | Request) => {
      const outputMint = new URL(String(url)).searchParams.get('outputMint');
      if (outputMint === USDC_MINT) {
        return new Response(JSON.stringify({ errorCode: 'NO_ROUTE' }), { status: 404 });
      }
      return new Response(
        JSON.stringify({
          inputMint: 'SolOnlyMint1',
          outputMint: SOL_MINT,
          inAmount: '1000000',
          outAmount: '2000000000',
          outUsdValue: 360.5,
          priceImpactPct: '0.05',
          transaction: sampleBase64,
        }),
        { status: 200 },
      );
    };
    const txDirect = await buildUnsignedSwapTx(
      {
        userPublicKey: 'UserPubkey111111111111111111111111111111111',
        inputMint: 'SolOnlyMint1',
        amount: '1000000',
      },
      { apiKey: 'jup-key', fetchFn: directUsdFetch },
    );
    expect(txDirect.outputMint).toBe(SOL_MINT);
    expect(txDirect.expectedOutUsd).toBe(360.5);

    // Case 2: derives SOL/USD via Jupiter 1 SOL -> USDC quote when outUsdValue & solPriceUsd are absent
    const derivedRateFetch = async (url: string | URL | Request) => {
      const parsed = new URL(String(url));
      const inputMint = parsed.searchParams.get('inputMint');
      const outputMint = parsed.searchParams.get('outputMint');
      if (inputMint === SOL_MINT && outputMint === USDC_MINT) {
        return new Response(
          JSON.stringify({ outAmount: '185000000', priceImpactPct: '0.0001' }),
          { status: 200 },
        );
      }
      if (outputMint === USDC_MINT) {
        return new Response(JSON.stringify({ errorCode: 'NO_ROUTE' }), { status: 404 });
      }
      return new Response(
        JSON.stringify({
          inputMint: 'SolOnlyMint2',
          outputMint: SOL_MINT,
          inAmount: '1000000',
          outAmount: '2000000000', // 2 SOL * $185 = $370
          priceImpactPct: '0.05',
          transaction: sampleBase64,
        }),
        { status: 200 },
      );
    };
    const txDerived = await buildUnsignedSwapTx(
      {
        userPublicKey: 'UserPubkey111111111111111111111111111111111',
        inputMint: 'SolOnlyMint2',
        amount: '1000000',
      },
      { apiKey: 'jup-key', fetchFn: derivedRateFetch },
    );
    expect(txDerived.outputMint).toBe(SOL_MINT);
    expect(txDerived.expectedOutUsd).toBe(370);
  });

  it('quotes USDC -> Token buys and falls back to SOL -> Token when USDC has no route', async () => {
    const usdcSelf = await quoteTokenBuyFromUsd(
      { outputMint: USDC_MINT, buyUsd: 500 },
      {
        fetchFn: async () => {
          throw new Error('USDC self-buy should not call Jupiter');
        },
      },
    );
    expect(usdcSelf.routeFound).toBe(true);
    expect(usdcSelf.inAmount).toBe('500000000');
    expect(usdcSelf.outAmount).toBe('500000000');

    let calls = 0;
    const solFallbackFetch = async (url: string | URL | Request) => {
      calls += 1;
      const parsed = new URL(String(url));
      const inputMint = parsed.searchParams.get('inputMint');
      if (inputMint === USDC_MINT) {
        return new Response(JSON.stringify({ errorCode: 'NO_ROUTE' }), { status: 404 });
      }
      return new Response(
        JSON.stringify({
          inputMint: SOL_MINT,
          outputMint: 'FreshMemeMint',
          inAmount: parsed.searchParams.get('amount'),
          outAmount: '777000000000',
          priceImpactPct: '0.03',
        }),
        { status: 200 },
      );
    };

    const solBuy = await quoteTokenBuyFromUsd(
      { outputMint: 'FreshMemeMint', buyUsd: 360, solPriceUsd: 180 },
      { apiKey: 'jup-key', fetchFn: solFallbackFetch },
    );

    expect(calls).toBe(2);
    expect(solBuy.routeFound).toBe(true);
    expect(solBuy.inputMint).toBe(SOL_MINT);
    expect(solBuy.inAmount).toBe('2000000000'); // $360 / $180 = 2 SOL
    expect(solBuy.outAmount).toBe('777000000000');
    expect(solBuy.priceImpactPct).toBe(0.03);
  });

  it('chains USDC -> Token -> USDC in quoteRoundTrip using exact buy outAmount', async () => {
    const observedCalls: Array<{ inputMint: string; outputMint: string; amount: string }> = [];
    const roundTripFetch = async (url: string | URL | Request) => {
      const parsed = new URL(String(url));
      const inputMint = parsed.searchParams.get('inputMint') ?? '';
      const outputMint = parsed.searchParams.get('outputMint') ?? '';
      const amount = parsed.searchParams.get('amount') ?? '';
      observedCalls.push({ inputMint, outputMint, amount });

      if (inputMint === USDC_MINT && outputMint === 'LiquidMint') {
        return new Response(
          JSON.stringify({
            inputMint,
            outputMint,
            inAmount: amount,
            outAmount: '50000000000',
            priceImpactPct: '0.015',
          }),
          { status: 200 },
        );
      }

      if (inputMint === 'LiquidMint' && outputMint === USDC_MINT) {
        return new Response(
          JSON.stringify({
            inputMint,
            outputMint,
            inAmount: amount,
            outAmount: '962000000', // $962 returned on $1,000 buy
            priceImpactPct: '0.023',
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ error: 'unexpected route' }), { status: 400 });
    };

    const rt = await quoteRoundTrip(
      { mint: 'LiquidMint', buyUsd: 1000, solPriceUsd: 180 },
      { apiKey: 'jup-key', fetchFn: roundTripFetch },
    );

    expect(observedCalls.length).toBe(2);
    expect(observedCalls[0]).toEqual({
      inputMint: USDC_MINT,
      outputMint: 'LiquidMint',
      amount: '1000000000',
    });
    expect(observedCalls[1]).toEqual({
      inputMint: 'LiquidMint',
      outputMint: USDC_MINT,
      amount: '50000000000',
    });
    expect(rt.legAsset).toBe('USDC');
    expect(rt.buyRouteFound).toBe(true);
    expect(rt.sellRouteFound).toBe(true);
    expect(rt.trapped).toBe(false);
    expect(rt.unsellable).toBe(false);
    expect(rt.sellOutUsd).toBe(962);
    expect(rt.roundTripLossUsd).toBe(38);
    expect(rt.roundTripLossPct).toBeCloseTo(0.038, 4);
    expect(rt.entryImpactPct).toBeCloseTo(0.015, 4);
    expect(rt.exitImpactPct).toBeCloseTo(0.023, 4);
  });

  it('detects unsellable honeypots when buy succeeds but sell returns NO_ROUTE or >95% impact', async () => {
    const honeypotFetch = async (url: string | URL | Request) => {
      const parsed = new URL(String(url));
      const inputMint = parsed.searchParams.get('inputMint');
      if (inputMint === USDC_MINT) {
        return new Response(
          JSON.stringify({
            inputMint: USDC_MINT,
            outputMint: 'HoneypotMint',
            inAmount: '1000000000',
            outAmount: '999999999',
            priceImpactPct: '0.01',
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ errorCode: 'NO_ROUTE' }), { status: 404 });
    };

    const trap = await quoteRoundTrip(
      { mint: 'HoneypotMint', buyUsd: 1000, solPriceUsd: 180 },
      { apiKey: 'jup-key', fetchFn: honeypotFetch },
    );

    expect(trap.buyRouteFound).toBe(true);
    expect(trap.sellRouteFound).toBe(false);
    expect(trap.trapped).toBe(true);
    expect(trap.unsellable).toBe(true);
    expect(trap.sellOutUsd).toBe(0);
    expect(trap.roundTripLossUsd).toBe(1000);
    expect(trap.roundTripLossPct).toBe(1);
  });

  it('short-circuits sell leg when buy leg has no route and runs quoteRoundTripsBatch with bounded concurrency', async () => {
    let sellCalled = false;
    const noBuyFetch = async (url: string | URL | Request) => {
      const parsed = new URL(String(url));
      if (parsed.searchParams.get('inputMint') === 'NoBuyMint') {
        sellCalled = true;
      }
      return new Response(JSON.stringify({ errorCode: 'NO_ROUTE' }), { status: 404 });
    };

    const noBuy = await quoteRoundTrip(
      { mint: 'NoBuyMint', buyUsd: 500, solPriceUsd: 180 },
      { apiKey: 'jup-key', fetchFn: noBuyFetch },
    );
    expect(sellCalled).toBe(false);
    expect(noBuy.buyRouteFound).toBe(false);
    expect(noBuy.trapped).toBe(true);
    expect(noBuy.unsellable).toBe(false);

    const batchFetch = async (url: string | URL | Request) => {
      const parsed = new URL(String(url));
      const inputMint = parsed.searchParams.get('inputMint');
      const amount = Number(parsed.searchParams.get('amount') ?? '0');
      if (inputMint === USDC_MINT) {
        return new Response(
          JSON.stringify({ outAmount: String(amount), priceImpactPct: '0.01' }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          outAmount: String(Math.round(amount * 0.95)),
          priceImpactPct: '0.04',
        }),
        { status: 200 },
      );
    };

    const batch = await quoteRoundTripsBatch(
      [
        { mint: 'BatchMint', buyUsd: 250, solPriceUsd: 180 },
        { mint: 'BatchMint', buyUsd: 1000, solPriceUsd: 180 },
        { mint: 'BatchMint', buyUsd: 5000, solPriceUsd: 180 },
      ],
      { apiKey: 'jup-key', concurrency: 2, fetchFn: batchFetch },
    );

    expect(batch.length).toBe(3);
    expect(batch[0].sellOutUsd).toBeCloseTo(237.5, 2);
    expect(batch[1].roundTripLossPct).toBeCloseTo(0.05, 4);
    expect(batch[2].sellOutUsd).toBeCloseTo(4750, 2);
  });
});
