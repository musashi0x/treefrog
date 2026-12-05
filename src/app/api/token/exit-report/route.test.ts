import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { DEMO_MINT_ADDRESSES } from '@/lib/demo-wallets';
import * as redisModule from '@/lib/redis';
import { RedisCacheClient } from '@/lib/redis';
import {
  SOL_MINT,
  type ApiErrorResponse,
  type TokenExitReportResponse,
} from '@/lib/types';

const LIVE_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const LIVE_POOL = 'DTa2dU78o4giffvDbNBavcQcBto9a5roAwiY5d8USDuo';

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/token/exit-report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/token/exit-report', () => {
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

  it('returns 400 on invalid mint or out-of-range positionUsd', async () => {
    const badMint = await POST(
      makeRequest({ mint: 'not-a-mint', positionUsd: 5000 }),
    );
    expect(badMint.status).toBe(400);
    const err = (await badMint.json()) as ApiErrorResponse;
    expect(err.code).toBe('VALIDATION_ERROR');

    const tooSmall = await POST(
      makeRequest({ mint: LIVE_MINT, positionUsd: 1 }),
    );
    expect(tooSmall.status).toBe(400);
  });

  it('serves deterministic demo token report when API keys are unset', async () => {
    delete process.env.COINGECKO_API_KEY;
    delete process.env.JUPITER_API_KEY;

    const res = await POST(
      makeRequest({
        mint: DEMO_MINT_ADDRESSES.FROGWIF,
        positionUsd: 5000,
      }),
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as TokenExitReportResponse;
    expect(data.dataSource).toBe('demo_fallback');
    expect(data.positionUsd).toBe(5000);
    expect(data.token.symbol).toBe('FROGWIF');
    expect(data.token.exitRisk?.provider).toBe('CoinGecko');
    expect(data.smartSplit.options).toHaveLength(3);
  });

  it('scales demo AMM price impact monotonically across $1k, $5k, $8.2k preset, and $25k', async () => {
    delete process.env.COINGECKO_API_KEY;
    delete process.env.JUPITER_API_KEY;

    const sizes = [1000, 5000, 8200, 25000] as const;
    const reports: TokenExitReportResponse[] = [];
    for (const positionUsd of sizes) {
      const res = await POST(
        makeRequest({
          mint: DEMO_MINT_ADDRESSES.FROGWIF,
          positionUsd,
        }),
      );
      expect(res.status).toBe(200);
      reports.push((await res.json()) as TokenExitReportResponse);
    }

    expect(reports[0].token.priceImpactPct).toBeLessThan(
      reports[1].token.priceImpactPct,
    );
    expect(reports[1].token.priceImpactPct).toBeLessThan(
      reports[2].token.priceImpactPct,
    );
    expect(reports[2].token.priceImpactPct).toBeLessThan(
      reports[3].token.priceImpactPct,
    );

    // Executable recovery % decreases strictly as position size increases
    const recovery = (r: TokenExitReportResponse) =>
      r.token.realExitValueUsd / r.token.paperValueUsd;
    expect(recovery(reports[0])).toBeGreaterThan(recovery(reports[1]));
    expect(recovery(reports[1])).toBeGreaterThan(recovery(reports[2]));
    expect(recovery(reports[2])).toBeGreaterThan(recovery(reports[3]));

    // Preset baseline ($8,200) matches exact wallet calibration and 1x parity
    expect(reports[2].token.priceImpactPct).toBe(0.774);
    expect(reports[2].token.realExitValueUsd).toBe(1853.2);

    for (const r of reports) {
      expect(r.token.realExitValueUsd).toBe(
        r.smartSplit.options[0].totalExpectedOutUsd,
      );
    }
  });

  it('orchestrates CoinGecko token metadata, security info, pool OHLCV, and Jupiter quotes for any mint', async () => {
    const candles = Array.from({ length: 8 }, (_, idx) => {
      const ts = 1_764_700_000 + idx * 3600;
      return [ts, 0.01, 0.0102, 0.0098, 0.01, 50000];
    });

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
        const parsed = new URL(url);
        const amount = Number(parsed.searchParams.get('amount') ?? '0');
        // 5000 USD at $0.01 with 5 decimals => raw 50_000_000_000
        const ratio = amount / 50_000_000_000;
        const impact = ratio >= 1 ? 0.12 : ratio >= 0.25 ? 0.04 : 0.015;
        const outUsd = 5000 * ratio * (1 - impact);
        const outUsdcRaw = Math.round(outUsd * 1_000_000).toString();
        return new Response(
          JSON.stringify({
            inAmount: String(amount),
            outAmount: outUsdcRaw,
            priceImpactPct: String(impact),
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const res = await POST(
      makeRequest({
        mint: LIVE_MINT,
        positionUsd: 5000,
      }),
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as TokenExitReportResponse;
    expect(data.dataSource).toBe('live');
    expect(data.token.symbol).toBe('BONK');
    expect(data.token.paperValueUsd).toBe(5000);
    expect(data.token.realExitValueUsd).toBe(4400);
    expect(data.token.exitRisk?.provider).toBe('CoinGecko');
    expect(data.token.exitRisk?.security?.gtScore).toBe(82.4);
    expect(data.smartSplit.recommendedSplits).toBe(10);
    expect(data.smartSplit.timeRisk?.verdict).toBe('SPLIT_10X');
    expect(data.ohlcv24h).toHaveLength(8);
  });
});
