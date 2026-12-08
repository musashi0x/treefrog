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
  type TokenGuardReportResponse,
} from '@/lib/types';

const LIVE_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const LIVE_POOL = 'DTa2dU78o4giffvDbNBavcQcBto9a5roAwiY5d8USDuo';
const TEST_WALLET = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/token/exit-report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/token/exit-report (Treefrog Guard Report)', () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = { ...process.env };
  let redisSpy: ReturnType<typeof spyOn> | null = null;

  beforeEach(() => {
    process.env.COINGECKO_API_KEY = 'test-cg-key';
    process.env.JUPITER_API_KEY = 'test-jup-key';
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

  it('returns 400 on invalid mint, out-of-range buyUsd, or invalid walletAddress', async () => {
    const badMint = await POST(
      makeRequest({ mint: 'not-a-mint', buyUsd: 5000 }),
    );
    expect(badMint.status).toBe(400);
    const err = (await badMint.json()) as ApiErrorResponse;
    expect(err.code).toBe('VALIDATION_ERROR');

    const tooSmall = await POST(
      makeRequest({ mint: LIVE_MINT, buyUsd: 1 }),
    );
    expect(tooSmall.status).toBe(400);

    const badWallet = await POST(
      makeRequest({ mint: LIVE_MINT, buyUsd: 1000, walletAddress: 'bad-wallet' }),
    );
    expect(badWallet.status).toBe(400);
  });

  it('serves deterministic demo Treefrog Guard reports for curated scenarios when API keys are unset', async () => {
    delete process.env.COINGECKO_API_KEY;
    delete process.env.JUPITER_API_KEY;

    const liqRes = await POST(
      makeRequest({
        mint: DEMO_MINT_ADDRESSES.LIQFROG,
        buyUsd: 1000,
      }),
    );
    expect(liqRes.status).toBe(200);
    const liq = (await liqRes.json()) as TokenGuardReportResponse;
    expect(liq.dataSource).toBe('demo_fallback');
    expect(liq.token.symbol).toBe('LIQFROG');
    expect(liq.verdict).toBe('SAFE');
    expect(liq.exceedsSafeBuy5Pct).toBe(false);
    expect(liq.maxSafeBuy.at5Pct.maxBuyUsd).toBeGreaterThan(0);
    expect(typeof liq.calcTrace?.quotedAt).toBe('string');
    expect(liq.calcTrace?.solPriceUsd).toBe(150);
    expect(liq.calcTrace?.sellOutRaw).toBe(
      String(Math.round(liq.quote.roundTripProceedsUsd * 1e6)),
    );

    const frogRes = await POST(
      makeRequest({
        mint: DEMO_MINT_ADDRESSES.FROGWIF,
        buyUsd: 5000,
      }),
    );
    expect(frogRes.status).toBe(200);
    const frog = (await frogRes.json()) as TokenGuardReportResponse;
    expect(frog.dataSource).toBe('demo_fallback');
    expect(frog.buyUsd).toBe(5000);
    expect(frog.token.symbol).toBe('FROGWIF');
    expect(frog.curve).toHaveLength(6); // 5 anchors + the requested $5,000
    expect(frog.verdict).toBe('HIGH_RISK');
    expect(frog.exceedsSafeBuy5Pct).toBe(true);
    expect(frog.maxSafeBuy.at10Pct.maxBuyUsd).toBeGreaterThanOrEqual(0);
    expect(frog.lpDrainStress.available).toBe(true);
    expect(frog.lpDrainStress.presets).toHaveLength(3);
    expect(frog.smartSplitEntry.options).toHaveLength(3);
    expect(frog.smartSplitEntry.blocked).toBe(false);

    // Unsellable honeypot demo (GHOST)
    const ghostRes = await POST(
      makeRequest({
        mint: DEMO_MINT_ADDRESSES.GHOST,
        buyUsd: 1000,
      }),
    );
    expect(ghostRes.status).toBe(200);
    const ghost = (await ghostRes.json()) as TokenGuardReportResponse;
    expect(ghost.verdict).toBe('TRAP_UNSELLABLE');
    expect(ghost.quote.roundTripLossPct).toBe(100);
    expect(ghost.quote.roundTripProceedsUsd).toBe(0);
    expect(ghost.maxSafeBuy.at2Pct.maxBuyUsd).toBe(0);
    expect(ghost.maxSafeBuy.at5Pct.maxBuyUsd).toBe(0);
    expect(ghost.maxSafeBuy.at10Pct.maxBuyUsd).toBe(0);
    expect(ghost.smartSplitEntry.blocked).toBe(true);
    expect(ghost.calcTrace?.quotedAt).toBeDefined();
    expect(ghost.calcTrace?.sellOutRaw).toBeUndefined();
  });

  it('orchestrates CoinGecko metadata, security info, Drain Radar, OHLCV, and chained Jupiter round-trip quotes with Redis caching', async () => {
    const memoryStore = new Map<string, string>();
    const mockCache = new RedisCacheClient({
      get: async <T,>(k: string) => {
        const raw = memoryStore.get(k);
        return raw ? (JSON.parse(raw) as T) : null;
      },
      set: async (k: string, v: unknown) => {
        memoryStore.set(k, JSON.stringify(v));
        return 'OK';
      },
      del: async (...keys: string[]) => {
        let removed = 0;
        for (const k of keys) {
          if (memoryStore.delete(k)) removed += 1;
        }
        return removed;
      },
    });
    redisSpy?.mockReturnValue(mockCache);

    const candles = Array.from({ length: 8 }, (_, idx) => {
      const ts = 1_764_700_000 + idx * 3600;
      return [ts, 0.01, 0.0102, 0.0098, 0.01, 50000];
    });

    let jupiterCalls = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith(`/tokens/${LIVE_MINT}`)) {
        return new Response(
          JSON.stringify({
            data: {
              attributes: {
                address: LIVE_MINT,
                symbol: 'BONK',
                name: 'Bonk',
                decimals: 5,
                price_usd: '0.01',
              },
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/onchain/simple/networks/solana/token_price/')) {
        return new Response(
          JSON.stringify({
            data: {
              attributes: {
                token_prices: { [LIVE_MINT]: '0.01', [SOL_MINT]: '150' },
              },
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith(`/tokens/${LIVE_MINT}/pools`)) {
        return new Response(
          JSON.stringify({
            data: [
              {
                attributes: {
                  address: LIVE_POOL,
                  reserve_in_usd: '250000',
                  volume_usd: { h24: '500000' },
                  price_change_percentage: { h24: '2.5' },
                },
                relationships: { dex: { data: { id: 'pumpswap' } } },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith(`/tokens/${LIVE_MINT}/info`)) {
        return new Response(
          JSON.stringify({
            data: {
              attributes: {
                gt_score: 82.4,
                mint_authority: 'no',
                freeze_authority: 'no',
                holders: {
                  count: 14000,
                  distribution_percentage: { top_10: 18.2 },
                },
              },
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/liquidity_events')) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      if (url.includes('/ohlcv/hour')) {
        return new Response(
          JSON.stringify({ data: { attributes: { ohlcv_list: candles } } }),
          { status: 200 },
        );
      }
      if (url.includes('api.jup.ag/swap/v2/order')) {
        jupiterCalls += 1;
        const parsed = new URL(url);
        const inputMint = parsed.searchParams.get('inputMint');
        const amount = Number(parsed.searchParams.get('amount') ?? '0');

        if (inputMint === USDC_MINT) {
          // Buy leg: USDC (6 dec) -> BONK (5 dec at $0.01 => 100 BONK/$ => 10_000_000 raw/$)
          const usd = amount / 1e6;
          const entryImpact = Math.min(0.4, usd / 100_000);
          const tokensRaw = Math.round(usd * 10_000_000 * (1 - entryImpact));
          return new Response(
            JSON.stringify({
              inAmount: String(amount),
              outAmount: String(tokensRaw),
              priceImpactPct: String(entryImpact),
            }),
            { status: 200 },
          );
        }

        // Sell leg: BONK raw -> USDC raw
        const usdBeforeImpact = amount / 10_000_000;
        const exitImpact = Math.min(0.4, usdBeforeImpact / 90_000);
        const outUsdcRaw = Math.round(
          usdBeforeImpact * (1 - exitImpact) * 1e6,
        );
        return new Response(
          JSON.stringify({
            inAmount: String(amount),
            outAmount: String(outUsdcRaw),
            priceImpactPct: String(exitImpact),
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const res = await POST(
      makeRequest({
        mint: LIVE_MINT,
        buyUsd: 5000,
      }),
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as TokenGuardReportResponse;
    expect(data.dataSource).toBe('live');
    expect(data.cacheHit).toBe(false);
    expect(data.token.symbol).toBe('BONK');
    expect(data.curve).toHaveLength(6); // 5 anchors + the requested $5,000
    expect(jupiterCalls).toBe(12); // 6 curve points * 2 legs
    expect(data.quote.buyUsd).toBe(5000);
    expect(data.quote.roundTripLossPct).toBeGreaterThan(0);
    expect(data.quote.roundTripProceedsUsd).toBeLessThan(5000);
    expect(data.maxSafeBuy.at5Pct.maxBuyUsd).toBeGreaterThan(0);
    expect(data.riskAssessment?.provider).toBe('CoinGecko');
    expect(data.riskAssessment?.security?.gtScore).toBe(82.4);
    expect(data.lpDrainStress.available).toBe(true);
    expect(data.ohlcv24h).toHaveLength(8);
    expect(data.combinedBag).toBeUndefined();
    expect(Number.isNaN(Date.parse(data.calcTrace?.quotedAt ?? ''))).toBe(false);
    expect(data.calcTrace?.solPriceUsd).toBe(150);
    expect(Number(data.calcTrace?.sellOutRaw) / 1e6).toBeCloseTo(
      data.quote.roundTripProceedsUsd,
      1,
    );

    // Second request hits Redis 30s cache without additional Jupiter calls
    const resCached = await POST(
      makeRequest({
        mint: LIVE_MINT,
        buyUsd: 5000,
      }),
    );
    expect(resCached.status).toBe(200);
    const cachedData = (await resCached.json()) as TokenGuardReportResponse;
    expect(cachedData.cacheHit).toBe(true);
    expect(jupiterCalls).toBe(12);
  });

  it('computes combined-bag impact via Helius when connected wallet already holds the target mint', async () => {
    process.env.HELIUS_API_KEY = 'test-helius-key';

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('mainnet.helius-rpc.com')) {
        return new Response(
          JSON.stringify({
            result: {
              nativeBalance: { lamports: 1_000_000_000, price_per_sol: 150 },
              items: [
                {
                  id: LIVE_MINT,
                  interface: 'FungibleToken',
                  content: { metadata: { symbol: 'BONK', name: 'Bonk' } },
                  token_info: {
                    symbol: 'BONK',
                    balance: '20000000000', // 200,000 BONK @ $0.01 = $2,000 existing bag
                    decimals: 5,
                    token_program: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
                  },
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith(`/tokens/${LIVE_MINT}`)) {
        return new Response(
          JSON.stringify({
            data: {
              attributes: {
                address: LIVE_MINT,
                symbol: 'BONK',
                name: 'Bonk',
                decimals: 5,
                price_usd: '0.01',
              },
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/onchain/simple/networks/solana/token_price/')) {
        return new Response(
          JSON.stringify({
            data: {
              attributes: {
                token_prices: { [LIVE_MINT]: '0.01', [SOL_MINT]: '150' },
              },
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith(`/tokens/${LIVE_MINT}/pools`)) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      if (url.endsWith(`/tokens/${LIVE_MINT}/info`)) {
        return new Response(JSON.stringify({ data: { attributes: {} } }), {
          status: 200,
        });
      }
      if (url.includes('api.jup.ag/swap/v2/order')) {
        const parsed = new URL(url);
        const inputMint = parsed.searchParams.get('inputMint');
        const amount = Number(parsed.searchParams.get('amount') ?? '0');

        if (inputMint === USDC_MINT) {
          const usd = amount / 1e6;
          const entryImpact = Math.min(0.4, usd / 100_000);
          const tokensRaw = Math.round(usd * 10_000_000 * (1 - entryImpact));
          return new Response(
            JSON.stringify({
              inAmount: String(amount),
              outAmount: String(tokensRaw),
              priceImpactPct: String(entryImpact),
            }),
            { status: 200 },
          );
        }

        const usdBeforeImpact = amount / 10_000_000;
        const exitImpact = Math.min(0.5, usdBeforeImpact / 60_000);
        const outUsdcRaw = Math.round(
          usdBeforeImpact * (1 - exitImpact) * 1e6,
        );
        return new Response(
          JSON.stringify({
            inAmount: String(amount),
            outAmount: String(outUsdcRaw),
            priceImpactPct: String(exitImpact),
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const res = await POST(
      makeRequest({
        mint: LIVE_MINT,
        buyUsd: 3000,
        walletAddress: TEST_WALLET,
      }),
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as TokenGuardReportResponse;
    expect(data.combinedBag).toBeDefined();
    expect(data.combinedBag?.existingValueUsd).toBe(2000);
    expect(data.combinedBag?.newBuyUsd).toBe(3000);
    expect(data.combinedBag?.combinedPositionUsd).toBe(5000);
    expect(data.combinedBag?.combinedExitImpactPct).toBeGreaterThan(
      data.combinedBag?.standaloneExitImpactPct ?? 0,
    );
  });
});
