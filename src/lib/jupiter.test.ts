import { describe, expect, it } from 'bun:test';
import {
  JupiterApiError,
  buildUnsignedSwapTx,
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
});
