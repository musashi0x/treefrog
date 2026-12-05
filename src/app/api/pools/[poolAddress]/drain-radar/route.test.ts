import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { DEMO_POOL_ADDRESSES } from '@/lib/demo-wallets';
import * as redisModule from '@/lib/redis';
import {
  CACHE_TTLS,
  RedisCacheClient,
  poolBaselineKey,
  type RedisLikeClient,
  type RedisSetOptions,
} from '@/lib/redis';
import type { ApiErrorResponse, DrainRadarResponse } from '@/lib/types';

function createMemoryRedis() {
  const store = new Map<string, { value: unknown; ex?: number }>();
  const setCalls: Array<{ key: string; value: unknown; opts?: RedisSetOptions }> = [];
  const client: RedisLikeClient = {
    async get<T = unknown>(key: string) {
      return (store.get(key)?.value as T | undefined) ?? null;
    },
    async set(key: string, value: unknown, opts?: RedisSetOptions) {
      setCalls.push({ key, value, opts });
      if (opts?.nx && store.has(key)) {
        return null;
      }
      store.set(key, { value, ex: opts?.ex });
      return 'OK';
    },
    async del(...keys: string[]) {
      let deleted = 0;
      for (const key of keys) {
        if (store.delete(key)) deleted += 1;
      }
      return deleted;
    },
  };
  return { cache: new RedisCacheClient(client), store, setCalls };
}

const VALID_POOL = '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2';

function makeGetRequest(poolAddress: string, query = ''): [NextRequest, { params: Promise<{ poolAddress: string }> }] {
  const req = new NextRequest(
    `http://localhost:3000/api/pools/${poolAddress}/drain-radar${query}`,
    { method: 'GET' },
  );
  return [req, { params: Promise.resolve({ poolAddress }) }];
}

describe('GET /api/pools/[poolAddress]/drain-radar', () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = { ...process.env };
  let redisSpy: ReturnType<typeof spyOn> | null = null;

  beforeEach(() => {
    process.env.COINGECKO_API_KEY = 'test-cg-key';
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env = { ...originalEnv };
    redisSpy?.mockRestore();
    redisSpy = null;
  });

  it('returns 400 on malformed pool address', async () => {
    const [req, ctx] = makeGetRequest('bad-pool-address');
    const res = await GET(req, ctx);
    expect(res.status).toBe(400);
    const body = (await res.json()) as ApiErrorResponse;
    expect(body.code).toBe('INVALID_POOL_ADDRESS');
  });

  it('evaluates PumpSwap liquidity_events and caches result for 120s', async () => {
    const { cache, setCalls } = createMemoryRedis();
    redisSpy = spyOn(redisModule, 'getRedisCache').mockReturnValue(cache);

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith(`/pools/${VALID_POOL}`)) {
        return new Response(
          JSON.stringify({
            data: {
              attributes: {
                address: VALID_POOL,
                reserve_in_usd: '4000',
                volume_usd: { h24: '15000' },
              },
              relationships: { dex: { data: { id: 'pumpswap' } } },
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes(`/pools/${VALID_POOL}/liquidity_events`)) {
        return new Response(
          JSON.stringify({
            data: [
              {
                attributes: {
                  tx_hash: 'txDrain1',
                  type: 'remove',
                  amount_usd: '18000',
                  timestamp: new Date().toISOString(),
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const [req, ctx] = makeGetRequest(VALID_POOL);
    const res = await GET(req, ctx);
    expect(res.status).toBe(200);
    const data = (await res.json()) as DrainRadarResponse;
    expect(data.status).toBe('Liquidity Drained');
    expect(data.isDrained).toBe(true);
    expect(data.detectionMethod).toBe('liquidity_events');
    expect(data.recentRemoveTotalUsd).toBe(18000);
    expect(data.cacheHit).toBe(false);

    const drainWrite = setCalls.find((c) => c.key === `exit:drain:v1:${VALID_POOL}`);
    expect(drainWrite?.opts?.ex).toBe(CACHE_TTLS.drain);

    // Second request serves 120s cached entry
    const [req2, ctx2] = makeGetRequest(VALID_POOL);
    const res2 = await GET(req2, ctx2);
    const data2 = (await res2.json()) as DrainRadarResponse;
    expect(data2.cacheHit).toBe(true);
  });

  it('uses reserve_delta fallback for Raydium pools and returns Unknown when no baseline exists', async () => {
    const { cache, store } = createMemoryRedis();
    redisSpy = spyOn(redisModule, 'getRedisCache').mockReturnValue(cache);

    globalThis.fetch = (async () => {
      return new Response(
        JSON.stringify({
          data: {
            attributes: {
              address: VALID_POOL,
              reserve_in_usd: '5000',
              volume_usd: { h24: '9000' },
            },
            relationships: { dex: { data: { id: 'raydium' } } },
          },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    // First sight without baseline => Unknown
    const [req1, ctx1] = makeGetRequest(VALID_POOL, '?dex=Raydium');
    const res1 = await GET(req1, ctx1);
    expect(res1.status).toBe(200);
    const first = (await res1.json()) as DrainRadarResponse;
    expect(first.status).toBe('Unknown');
    expect(first.detectionMethod).toBe('reserve_delta');

    // Simulate baseline drop from 10000 -> 5000 (50% drop => CRITICAL Liquidity Drained)
    store.set(poolBaselineKey(VALID_POOL), { value: 10000 });
    const [req2, ctx2] = makeGetRequest(VALID_POOL, '?dex=Raydium');
    const res2 = await GET(req2, ctx2);
    const second = (await res2.json()) as DrainRadarResponse;
    expect(second.status).toBe('Liquidity Drained');
    expect(second.isDrained).toBe(true);
    expect(second.drainSeverity).toBe('CRITICAL');
  });

  it('serves demo pool fallback when COINGECKO_API_KEY is unset and Unknown for non-demo pools', async () => {
    delete process.env.COINGECKO_API_KEY;
    const { cache } = createMemoryRedis();
    redisSpy = spyOn(redisModule, 'getRedisCache').mockReturnValue(cache);

    const [demoReq, demoCtx] = makeGetRequest(DEMO_POOL_ADDRESSES.RUGPEPE_PUMPSWAP);
    const demoRes = await GET(demoReq, demoCtx);
    expect(demoRes.status).toBe(200);
    const demoData = (await demoRes.json()) as DrainRadarResponse;
    expect(demoData.status).toBe('Liquidity Drained');
    expect(demoData.isDrained).toBe(true);
    expect(demoData.dataSource).toBe('demo_fallback');
    expect(demoData.ohlcv24h?.length).toBe(24);
    const rugRemoves = demoData.events.filter((e) => e.type === 'remove');
    expect(demoData.recentRemoveCount).toBe(rugRemoves.length);
    expect(demoData.recentRemoveTotalUsd).toBe(
      rugRemoves.reduce((sum, e) => sum + e.amountUsd, 0),
    );
    expect(demoData.recentRemoveCount).toBe(3);
    expect(demoData.recentRemoveTotalUsd).toBe(48500);

    const [ghostReq, ghostCtx] = makeGetRequest(DEMO_POOL_ADDRESSES.GHOST_PUMPSWAP);
    const ghostRes = await GET(ghostReq, ghostCtx);
    expect(ghostRes.status).toBe(200);
    const ghostData = (await ghostRes.json()) as DrainRadarResponse;
    const ghostRemoves = ghostData.events.filter((e) => e.type === 'remove');
    expect(ghostData.recentRemoveCount).toBe(ghostRemoves.length);
    expect(ghostData.recentRemoveTotalUsd).toBe(
      ghostRemoves.reduce((sum, e) => sum + e.amountUsd, 0),
    );
    expect(ghostData.recentRemoveCount).toBe(2);
    expect(ghostData.recentRemoveTotalUsd).toBe(19400);

    const [otherReq, otherCtx] = makeGetRequest(VALID_POOL);
    const otherRes = await GET(otherReq, otherCtx);
    expect(otherRes.status).toBe(200);
    const otherData = (await otherRes.json()) as DrainRadarResponse;
    expect(otherData.status).toBe('Unknown');
    expect(otherData.degraded).toBe(true);
  });

  it('flags price collapse from 24h OHLCV candles even when rolling 24h change is positive and LP events are empty', async () => {
    const { cache } = createMemoryRedis();
    redisSpy = spyOn(redisModule, 'getRedisCache').mockReturnValue(cache);

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/liquidity_events')) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      if (url.includes('/ohlcv/hour')) {
        return new Response(
          JSON.stringify({
            data: {
              attributes: {
                ohlcv_list: [
                  [1764723600, 0.004, 0.0042, 0.0025, 0.0026, 20000],
                  [1764720000, 0.01, 0.011, 0.004, 0.004, 30000],
                ],
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          data: {
            attributes: {
              address: VALID_POOL,
              reserve_in_usd: '40000',
              volume_usd: { h24: '500000' },
              price_change_percentage: { h24: '1.9' },
            },
            relationships: { dex: { data: { id: 'pumpswap' } } },
          },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const [req, ctx] = makeGetRequest(VALID_POOL, '?dex=PumpSwap');
    const res = await GET(req, ctx);
    expect(res.status).toBe(200);
    const data = (await res.json()) as DrainRadarResponse;
    expect(data.status).toBe('Healthy');
    expect(data.isDrained).toBe(false);
    expect(data.detectionMethod).toBe('liquidity_events');
    expect(data.isPriceCollapsed).toBe(true);
    expect(data.priceCollapseSeverity).toBe('CRITICAL');
    expect(data.priceDrop24hPct).toBe(74);
  });
});
