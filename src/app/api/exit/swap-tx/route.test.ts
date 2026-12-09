import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { DEMO_MINT_ADDRESSES } from '@/lib/demo-wallets';
import * as redisModule from '@/lib/redis';
import { RedisCacheClient } from '@/lib/redis';
import {
  SOL_MINT,
  USDC_MINT,
  type ApiErrorResponse,
  type SwapTxResponse,
} from '@/lib/types';

const VALID_USER = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const TARGET_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const OTHER_TOKEN_MINT = 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm';

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/exit/swap-tx', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/exit/swap-tx (Safe Buy & Swap Tx Builder)', () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = { ...process.env };
  let redisSpy: ReturnType<typeof spyOn> | null = null;

  beforeEach(() => {
    process.env.JUPITER_API_KEY = 'test-jup-key';
    process.env.COINGECKO_API_KEY = 'test-cg-key';
    redisSpy = spyOn(redisModule, 'getRedisCache').mockReturnValue(
      new RedisCacheClient(null),
    );
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env = { ...originalEnv };
    redisSpy?.mockRestore();
    redisSpy = null;
  });

  it('returns 400 on invalid pubkey, non-USDC/SOL token-to-token pair, or non-positive amount without calling Jupiter', async () => {
    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      return new Response('{}');
    }) as unknown as typeof fetch;

    const badPubkey = await POST(
      makeRequest({
        userPublicKey: 'invalid-pubkey',
        inputMint: USDC_MINT,
        outputMint: TARGET_MINT,
        amount: '100000000',
      }),
    );
    expect(badPubkey.status).toBe(400);

    const unsupportedPair = await POST(
      makeRequest({
        userPublicKey: VALID_USER,
        inputMint: TARGET_MINT,
        outputMint: OTHER_TOKEN_MINT,
        amount: '100000',
      }),
    );
    expect(unsupportedPair.status).toBe(400);

    const zeroAmount = await POST(
      makeRequest({
        userPublicKey: VALID_USER,
        inputMint: USDC_MINT,
        outputMint: TARGET_MINT,
        amount: '0',
      }),
    );
    expect(zeroAmount.status).toBe(400);
    expect(fetchCalled).toBe(false);
  });

  it('builds unsigned USDC -> Token Safe Buy transaction when sell-back route is viable', async () => {
    const sampleTxBase64 = Buffer.from('unsigned-safe-buy-tx').toString('base64');

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/token_price/')) {
        return new Response(
          JSON.stringify({
            data: { attributes: { token_prices: { [SOL_MINT]: '180' } } },
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.jup.ag/swap/v2/order')) {
        const parsed = new URL(url);
        const inMint = parsed.searchParams.get('inputMint');
        const outMint = parsed.searchParams.get('outputMint');

        if (inMint === USDC_MINT && outMint === TARGET_MINT) {
          expect(parsed.searchParams.get('taker')).toBe(VALID_USER);
          return new Response(
            JSON.stringify({
              requestId: 'buy-req-1',
              inputMint: USDC_MINT,
              outputMint: TARGET_MINT,
              inAmount: '500000000', // $500 USDC
              outAmount: '5000000000',
              priceImpactPct: '0.012',
              transaction: sampleTxBase64,
              lastValidBlockHeight: 300123456,
            }),
            { status: 200 },
          );
        }

        // Sell-back trap check
        if (inMint === TARGET_MINT && outMint === USDC_MINT) {
          return new Response(
            JSON.stringify({
              inputMint: TARGET_MINT,
              outputMint: USDC_MINT,
              inAmount: '5000000000',
              outAmount: '485000000', // $485 recoverable
              priceImpactPct: '0.018',
            }),
            { status: 200 },
          );
        }
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const res = await POST(
      makeRequest({
        userPublicKey: VALID_USER,
        targetMint: TARGET_MINT,
        inputAsset: 'USDC',
        amountRaw: '500000000',
        slippageBps: 100,
      }),
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as SwapTxResponse;
    expect(data.unsignedTransactionBase64).toBe(sampleTxBase64);
    expect(data.inputMint).toBe(USDC_MINT);
    expect(data.outputMint).toBe(TARGET_MINT);
    expect(data.expectedOutUsd).toBe(485);
    expect(data.priceImpactPct).toBe(0.012);
    expect(data.requestId).toBe('buy-req-1');
  });

  it('rejects TRAP_UNSELLABLE honeypot buys (both known demo trap and live NO_ROUTE sell-back)', async () => {
    // 1. Known TRAP_UNSELLABLE demo mint is blocked immediately without calling Jupiter
    const demoTrapRes = await POST(
      makeRequest({
        userPublicKey: VALID_USER,
        targetMint: DEMO_MINT_ADDRESSES.GHOST,
        inputAsset: 'USDC',
        amountRaw: '100000000',
      }),
    );
    expect(demoTrapRes.status).toBe(422);
    const demoTrapErr = (await demoTrapRes.json()) as ApiErrorResponse;
    expect(demoTrapErr.code).toBe('TRAP_UNSELLABLE');

    // 2. Live mint with valid buy leg but NO_ROUTE on sell-back leg is blocked with 422 TRAP_UNSELLABLE
    const sampleTxBase64 = Buffer.from('honeypot-buy-tx').toString('base64');
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/token_price/')) {
        return new Response(
          JSON.stringify({
            data: { attributes: { token_prices: { [SOL_MINT]: '180' } } },
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.jup.ag/swap/v2/order')) {
        const parsed = new URL(url);
        if (parsed.searchParams.get('inputMint') === USDC_MINT) {
          return new Response(
            JSON.stringify({
              inputMint: USDC_MINT,
              outputMint: TARGET_MINT,
              inAmount: '500000000',
              outAmount: '999999999',
              priceImpactPct: '0.01',
              transaction: sampleTxBase64,
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ errorCode: 'NO_ROUTE' }), {
          status: 404,
        });
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const liveTrapRes = await POST(
      makeRequest({
        userPublicKey: VALID_USER,
        inputMint: USDC_MINT,
        outputMint: TARGET_MINT,
        amount: '500000000',
      }),
    );

    expect(liveTrapRes.status).toBe(422);
    const liveTrapErr = (await liveTrapRes.json()) as ApiErrorResponse;
    expect(liveTrapErr.code).toBe('TRAP_UNSELLABLE');
    expect(liveTrapErr.details?.verdict).toBe('TRAP_UNSELLABLE');
  });
  it('refuses to build a buy when the sell-back check itself could not be completed', async () => {
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/token_price/')) {
        return new Response(
          JSON.stringify({
            data: { attributes: { token_prices: { [SOL_MINT]: '180' } } },
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.jup.ag/swap/v2/order')) {
        const parsed = new URL(url);
        if (parsed.searchParams.get('inputMint') === USDC_MINT) {
          return new Response(
            JSON.stringify({
              inputMint: USDC_MINT,
              outputMint: TARGET_MINT,
              inAmount: '500000000',
              outAmount: '5000000000',
              priceImpactPct: '0.012',
              transaction: Buffer.from('unsigned-buy-tx').toString('base64'),
            }),
            { status: 200 },
          );
        }
        // Jupiter is down for the sell-back quote: sellability is unknown, not proven.
        return new Response(JSON.stringify({ error: 'internal error' }), { status: 500 });
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const res = await POST(
      makeRequest({
        userPublicKey: VALID_USER,
        targetMint: TARGET_MINT,
        inputAsset: 'USDC',
        amountRaw: '500000000',
      }),
    );

    expect(res.status).toBe(503);
    const body = (await res.json()) as ApiErrorResponse & Partial<SwapTxResponse>;
    expect(body.code).toBe('SELL_CHECK_UNAVAILABLE');
    expect(body.unsignedTransactionBase64).toBeUndefined();
  });
});
