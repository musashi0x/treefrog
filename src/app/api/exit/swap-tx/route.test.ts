import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { NextRequest } from 'next/server';
import { POST } from './route';
import * as redisModule from '@/lib/redis';
import { RedisCacheClient } from '@/lib/redis';
import {
  SOL_MINT,
  USDC_MINT,
  type ApiErrorResponse,
  type SwapTxResponse,
} from '@/lib/types';

const VALID_USER = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const INPUT_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const UNSUPPORTED_OUTPUT = 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm';

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/exit/swap-tx', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/exit/swap-tx', () => {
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

  it('returns 400 on invalid pubkey, unsupported outputMint, or non-positive amount without calling Jupiter', async () => {
    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      return new Response('{}');
    }) as unknown as typeof fetch;

    const badPubkey = await POST(
      makeRequest({
        userPublicKey: 'invalid-pubkey',
        inputMint: INPUT_MINT,
        amount: '100000',
      }),
    );
    expect(badPubkey.status).toBe(400);

    const badOutput = await POST(
      makeRequest({
        userPublicKey: VALID_USER,
        inputMint: INPUT_MINT,
        outputMint: UNSUPPORTED_OUTPUT,
        amount: '100000',
      }),
    );
    expect(badOutput.status).toBe(400);

    const zeroAmount = await POST(
      makeRequest({
        userPublicKey: VALID_USER,
        inputMint: INPUT_MINT,
        outputMint: USDC_MINT,
        amount: '0',
      }),
    );
    expect(zeroAmount.status).toBe(400);
    expect(fetchCalled).toBe(false);
  });

  it('returns unsigned base64 VersionedTransaction from Jupiter Swap V2 without signing', async () => {
    const sampleTxBase64 = Buffer.from('unsigned-versioned-tx-bytes').toString('base64');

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
        expect(parsed.searchParams.get('taker')).toBe(VALID_USER);
        return new Response(
          JSON.stringify({
            requestId: 'req-123',
            inputMint: INPUT_MINT,
            outputMint: USDC_MINT,
            inAmount: '5000000',
            outAmount: '125000000', // $125
            priceImpactPct: '0.12',
            transaction: sampleTxBase64,
            lastValidBlockHeight: 299123456,
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const res = await POST(
      makeRequest({
        userPublicKey: VALID_USER,
        inputMint: INPUT_MINT,
        outputMint: USDC_MINT,
        amount: '5000000',
        slippageBps: 100,
      }),
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as SwapTxResponse;
    expect(data.unsignedTransactionBase64).toBe(sampleTxBase64);
    expect(data.expectedOutUsd).toBe(125);
    expect(data.priceImpactPct).toBe(0.12);
    expect(data.requestId).toBe('req-123');
  });

  it('rejects priceImpactPct > 0.95 or NO_ROUTE with structured Trapped / No Route & $0 Real Exit error', async () => {
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/token_price/')) {
        return new Response(JSON.stringify({ data: { attributes: { token_prices: {} } } }));
      }
      return new Response(
        JSON.stringify({
          inputMint: INPUT_MINT,
          outputMint: USDC_MINT,
          inAmount: '5000000',
          outAmount: '100',
          priceImpactPct: '0.97',
          transaction: Buffer.from('tx').toString('base64'),
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const res = await POST(
      makeRequest({
        userPublicKey: VALID_USER,
        inputMint: INPUT_MINT,
        outputMint: USDC_MINT,
        amount: '5000000',
      }),
    );

    expect(res.status).toBe(422);
    const err = (await res.json()) as ApiErrorResponse;
    expect(err.code).toBe('ILLIQUID_TRAPPED');
    expect(err.error).toContain('Trapped / No Route');
    expect(err.error).toContain('$0 Real Exit');
    expect(err.details?.statusLabel).toBe('Trapped / No Route');
    expect(err.details?.realExitLabel).toBe('$0 Real Exit');
  });
});
