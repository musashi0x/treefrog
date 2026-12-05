import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { NextRequest } from 'next/server';
import { GET } from './route';
import * as redisModule from '@/lib/redis';
import { RedisCacheClient } from '@/lib/redis';
import type { DiscoveryPoolsResponse } from '@/lib/types';

describe('GET /api/tokens/discovery', () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = { ...process.env };
  let redisSpy: ReturnType<typeof spyOn> | null = null;

  beforeEach(() => {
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

  it('returns live CoinGecko trending pools when COINGECKO_API_KEY is configured', async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          data: [
            {
              attributes: {
                address: 'PoolLive11111111111111111111111111111111111',
                name: 'TREND / SOL',
                reserve_in_usd: '84200',
                base_token_price_usd: '0.012',
                volume_usd: { h24: '210000' },
                price_change_percentage: { h24: '-34.2' },
              },
              relationships: {
                dex: { data: { id: 'pumpswap' } },
                base_token: {
                  data: {
                    id: 'solana_MintTrend11111111111111111111111111111111',
                  },
                },
              },
            },
          ],
          included: [
            {
              id: 'pumpswap',
              type: 'dex',
              attributes: { name: 'PumpSwap' },
            },
            {
              id: 'solana_MintTrend11111111111111111111111111111111',
              type: 'token',
              attributes: {
                address: 'MintTrend11111111111111111111111111111111',
                symbol: 'TREND',
                name: 'Trending Meme',
                decimals: 6,
              },
            },
          ],
        }),
        { status: 200 },
      )) as unknown as typeof fetch;

    const req = new NextRequest(
      'http://localhost:3000/api/tokens/discovery?kind=trending',
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as DiscoveryPoolsResponse;
    expect(data.dataSource).toBe('live');
    expect(data.kind).toBe('trending');
    expect(data.pools).toHaveLength(1);
    expect(data.pools[0]).toMatchObject({
      mint: 'MintTrend11111111111111111111111111111111',
      symbol: 'TREND',
      dex: 'PumpSwap',
      reserveInUsd: 84200,
      priceChange24hPct: -34.2,
    });
  });

  it('serves deterministic demo pools when COINGECKO_API_KEY is unset', async () => {
    delete process.env.COINGECKO_API_KEY;
    const req = new NextRequest(
      'http://localhost:3000/api/tokens/discovery?kind=new',
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as DiscoveryPoolsResponse;
    expect(data.dataSource).toBe('demo_fallback');
    expect(data.kind).toBe('new');
    expect(data.pools.length).toBeGreaterThan(0);
  });
});
