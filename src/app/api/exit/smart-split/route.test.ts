import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { DEMO_MINT_ADDRESSES } from '@/lib/demo-wallets';
import * as redisModule from '@/lib/redis';
import { RedisCacheClient } from '@/lib/redis';
import { SOL_MINT, type ApiErrorResponse, type SmartSplitResponse } from '@/lib/types';

const TEST_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/exit/smart-split', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/exit/smart-split', () => {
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

  it('returns 400 on invalid mint or non-positive rawBalance', async () => {
    const badMintRes = await POST(
      makeRequest({
        inputMint: 'invalid-mint',
        decimals: 6,
        rawBalance: '1000000',
        spotPriceUsd: 1,
        volume24hUsd: 10000,
      }),
    );
    expect(badMintRes.status).toBe(400);
    const badMintErr = (await badMintRes.json()) as ApiErrorResponse;
    expect(badMintErr.code).toBe('VALIDATION_ERROR');

    const zeroAmountRes = await POST(
      makeRequest({
        inputMint: TEST_MINT,
        decimals: 6,
        rawBalance: '0',
        spotPriceUsd: 1,
        volume24hUsd: 10000,
      }),
    );
    expect(zeroAmountRes.status).toBe(400);
  });

  it('computes 1x/4x/10x quotes, interval clamping (Volume24h <= 0 -> 60), and USD savings', async () => {
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/onchain/simple/networks/solana/token_price/')) {
        return new Response(
          JSON.stringify({
            data: { attributes: { token_prices: { [SOL_MINT]: '150' } } },
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.jup.ag/swap/v2/order')) {
        const parsed = new URL(url);
        const amount = parsed.searchParams.get('amount');
        if (amount === '1000000000') {
          return new Response(
            JSON.stringify({
              inAmount: amount,
              outAmount: '500000000', // $500 for 1x
              priceImpactPct: '0.50',
            }),
            { status: 200 },
          );
        }
        if (amount === '250000000') {
          return new Response(
            JSON.stringify({
              inAmount: amount,
              outAmount: '200000000', // $200 * 4 = $800
              priceImpactPct: '0.20',
            }),
            { status: 200 },
          );
        }
        if (amount === '100000000') {
          return new Response(
            JSON.stringify({
              inAmount: amount,
              outAmount: '90000000', // $90 * 10 = $900
              priceImpactPct: '0.10',
            }),
            { status: 200 },
          );
        }
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const res = await POST(
      makeRequest({
        inputMint: TEST_MINT,
        decimals: 6,
        rawBalance: '1000000000', // 1000 tokens * $1 = $1000 paper
        spotPriceUsd: 1,
        volume24hUsd: 0, // <= 0 => clamp interval to 60 for 4x/10x
      }),
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as SmartSplitResponse;
    expect(data.options).toHaveLength(3);
    expect(data.recommendedSplits).toBe(10);

    const [opt1, opt4, opt10] = data.options;
    expect(opt1.intervalMinutes).toBe(0);
    expect(opt1.totalExpectedOutUsd).toBe(500);
    expect(opt1.savingsUsdVsSingle).toBe(0);

    expect(opt4.intervalMinutes).toBe(60);
    expect(opt4.totalExpectedOutUsd).toBe(800);
    expect(opt4.savingsUsdVsSingle).toBe(300);

    expect(opt10.intervalMinutes).toBe(60);
    expect(opt10.totalExpectedOutUsd).toBe(900);
    expect(opt10.savingsUsdVsSingle).toBe(400);

    expect(data.curve).toHaveLength(5);
    expect(data.curve?.map((pt) => pt.sellPct)).toEqual([10, 25, 50, 75, 100]);
  });

  it('reports $0 Real Exit and routeAvailable=false when Jupiter returns NO_ROUTE', async () => {
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/token_price/')) {
        return new Response(JSON.stringify({ data: { attributes: { token_prices: {} } } }));
      }
      return new Response(JSON.stringify({ errorCode: 'NO_ROUTE' }), { status: 404 });
    }) as unknown as typeof fetch;

    const res = await POST(
      makeRequest({
        inputMint: TEST_MINT,
        decimals: 6,
        rawBalance: '1000000000',
        spotPriceUsd: 1,
        volume24hUsd: 5000,
      }),
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as SmartSplitResponse;
    for (const opt of data.options) {
      expect(opt.routeAvailable).toBe(false);
      expect(opt.totalExpectedOutUsd).toBe(0);
      expect(opt.savingsUsdVsSingle).toBe(0);
    }
  });

  it('supports demo mints cleanly when JUPITER_API_KEY is unset', async () => {
    delete process.env.JUPITER_API_KEY;

    const res = await POST(
      makeRequest({
        inputMint: DEMO_MINT_ADDRESSES.FROGWIF,
        decimals: 6,
        rawBalance: '4100000000000',
        spotPriceUsd: 0.002,
        volume24hUsd: 28800,
      }),
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as SmartSplitResponse;
    expect(data.options).toHaveLength(3);
    expect(data.options[2].savingsUsdVsSingle).toBeGreaterThan(0);
    expect(data.options[0].totalExpectedOutUsd).toBe(1853.2);

    // Scales dynamically across $1k, $5k, and $25k rawBalance inputs
    const sizes = [
      { rawBalance: '500000000000', usd: 1000 },
      { rawBalance: '2500000000000', usd: 5000 },
      { rawBalance: '12500000000000', usd: 25000 },
    ];
    const impacts: number[] = [];
    for (const size of sizes) {
      const sizedRes = await POST(
        makeRequest({
          inputMint: DEMO_MINT_ADDRESSES.FROGWIF,
          decimals: 6,
          rawBalance: size.rawBalance,
          spotPriceUsd: 0.002,
          volume24hUsd: 28800,
        }),
      );
      expect(sizedRes.status).toBe(200);
      const sizedData = (await sizedRes.json()) as SmartSplitResponse;
      impacts.push(sizedData.options[0].estimatedPriceImpactPct);
    }
    expect(impacts[0]).toBeLessThan(impacts[1]);
    expect(impacts[1]).toBeLessThan(impacts[2]);
  });

  it('uses CoinGecko pool OHLCV to flip recommendedSplits to 1 (EXIT_NOW) when price is crashing', async () => {
    const poolAddress = 'DTa2dU78o4giffvDbNBavcQcBto9a5roAwiY5d8USDuo';
    const crashingCandles = Array.from({ length: 10 }, (_, idx) => {
      const tsSec = 1_764_700_000 + idx * 3600;
      const close = 0.01 * (1 - (0.75 * idx) / 9);
      return [tsSec, close * 1.02, close * 1.04, close * 0.95, close, 50000];
    });

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/onchain/simple/networks/solana/token_price/')) {
        return new Response(
          JSON.stringify({
            data: { attributes: { token_prices: { [SOL_MINT]: '150' } } },
          }),
          { status: 200 },
        );
      }
      if (url.includes(`/pools/${poolAddress}/ohlcv/hour`)) {
        return new Response(
          JSON.stringify({
            data: { attributes: { ohlcv_list: crashingCandles } },
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.jup.ag/swap/v2/order')) {
        const parsed = new URL(url);
        const amount = parsed.searchParams.get('amount');
        if (amount === '1000000000') {
          return new Response(
            JSON.stringify({ inAmount: amount, outAmount: '700000000', priceImpactPct: '0.30' }),
            { status: 200 },
          );
        }
        if (amount === '250000000') {
          return new Response(
            JSON.stringify({ inAmount: amount, outAmount: '190000000', priceImpactPct: '0.16' }),
            { status: 200 },
          );
        }
        if (amount === '100000000') {
          return new Response(
            JSON.stringify({ inAmount: amount, outAmount: '90000000', priceImpactPct: '0.10' }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({ inAmount: amount, outAmount: '400000000', priceImpactPct: '0.22' }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const res = await POST(
      makeRequest({
        inputMint: TEST_MINT,
        decimals: 6,
        rawBalance: '1000000000',
        spotPriceUsd: 1,
        poolAddress,
        volume24hUsd: 0,
      }),
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as SmartSplitResponse;
    expect(data.recommendedSplits).toBe(1);
    expect(data.timeRisk?.verdict).toBe('EXIT_NOW');
    expect(data.timeRisk?.provider).toBe('CoinGecko');
    expect(data.timeRisk?.candlesAnalyzed).toBe(10);
    expect(data.options[2].timeRiskCostUsd ?? 0).toBeGreaterThan(200);
  });

  it('separates Redis cache entries when pool/drain inputs differ for the same mint and rawBalance', async () => {
    let fetchCalls = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/onchain/simple/networks/solana/token_price/')) {
        return new Response(
          JSON.stringify({
            data: { attributes: { token_prices: { [SOL_MINT]: '150' } } },
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.jup.ag/swap/v2/order')) {
        fetchCalls += 1;
        const parsed = new URL(url);
        const amount = parsed.searchParams.get('amount');
        if (amount === '1000000000') {
          return new Response(
            JSON.stringify({ inAmount: amount, outAmount: '750000000', priceImpactPct: '0.25' }),
            { status: 200 },
          );
        }
        if (amount === '250000000') {
          return new Response(
            JSON.stringify({ inAmount: amount, outAmount: '220000000', priceImpactPct: '0.12' }),
            { status: 200 },
          );
        }
        if (amount === '100000000') {
          return new Response(
            JSON.stringify({ inAmount: amount, outAmount: '95000000', priceImpactPct: '0.05' }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({ inAmount: amount, outAmount: '420000000', priceImpactPct: '0.18' }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const healthyRes = await POST(
      makeRequest({
        inputMint: TEST_MINT,
        decimals: 6,
        rawBalance: '1000000000',
        spotPriceUsd: 1,
        volume24hUsd: 5000,
        isDrained: false,
      }),
    );
    expect(healthyRes.status).toBe(200);
    const healthyData = (await healthyRes.json()) as SmartSplitResponse;
    expect(healthyData.recommendedSplits).toBe(10);
    const callsAfterFirst = fetchCalls;

    const drainedRes = await POST(
      makeRequest({
        inputMint: TEST_MINT,
        decimals: 6,
        rawBalance: '1000000000',
        spotPriceUsd: 1,
        volume24hUsd: 5000,
        isDrained: true,
      }),
    );
    expect(drainedRes.status).toBe(200);
    const drainedData = (await drainedRes.json()) as SmartSplitResponse;
    expect(drainedData.cacheHit).toBe(false);
    expect(drainedData.timeRisk?.isDrainedPool).toBe(true);
    expect(fetchCalls).toBeGreaterThan(callsAfterFirst);
  });
});
