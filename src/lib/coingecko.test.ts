import { describe, expect, it } from 'bun:test';
import {
  assessPoolDrain,
  fetchTokenPools,
  fetchTokenSpotPrices,
} from './coingecko';
import {
  CACHE_TTLS,
  RedisCacheClient,
  poolBaselineKey,
  spotPriceKey,
  type RedisLikeClient,
  type RedisSetOptions,
} from './redis';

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
      let c = 0;
      for (const k of keys) {
        if (store.delete(k)) c += 1;
      }
      return c;
    },
  };
  return { cache: new RedisCacheClient(client), store, setCalls };
}

describe('coingecko batch spot pricing and pool discovery', () => {
  it('chunks > 30 mints into <= 30-address batches, defaults missing prices to 0, and caches for 60s', async () => {
    const { cache, setCalls } = createMemoryRedis();
    const mints = Array.from({ length: 35 }, (_, i) => `Mint${i}`);
    const requestedUrls: string[] = [];

    const mockFetch = async (url: string | URL | Request) => {
      const urlStr = String(url);
      requestedUrls.push(urlStr);
      const segment = decodeURIComponent(urlStr.split('/').pop() ?? '');
      const batchMints = segment.split(',');
      expect(batchMints.length).toBeLessThanOrEqual(30);

      const token_prices: Record<string, string | null> = {};
      for (const m of batchMints) {
        token_prices[m] = m === 'Mint0' ? null : '1.5';
      }

      return new Response(
        JSON.stringify({ data: { attributes: { token_prices } } }),
        { status: 200 },
      );
    };

    const first = await fetchTokenSpotPrices(mints, {
      apiKey: 'cg-key',
      cache,
      fetchFn: mockFetch,
    });

    expect(requestedUrls.length).toBe(2);
    expect(first.prices['Mint0']).toBe(0);
    expect(first.prices['Mint1']).toBe(1.5);
    expect(first.prices['Mint34']).toBe(1.5);
    expect(setCalls.some((c) => c.key === spotPriceKey('Mint1') && c.opts?.ex === CACHE_TTLS.spot)).toBe(true);

    // Second call uses 60s Redis cache without hitting fetch
    const second = await fetchTokenSpotPrices(mints, {
      apiKey: 'cg-key',
      cache,
      fetchFn: async () => {
        throw new Error('Should not hit network when cached');
      },
    });
    expect(second.cacheHits).toBe(35);
    expect(second.prices['Mint34']).toBe(1.5);
  });

  it('parses /tokens/{address}/pools and normalizes DEX names', async () => {
    const { cache } = createMemoryRedis();
    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          data: [
            {
              id: 'solana_PoolSmall',
              attributes: {
                address: 'PoolSmall',
                reserve_in_usd: '5000',
                volume_usd: { h24: '2000' },
              },
              relationships: { dex: { data: { id: 'raydium' } } },
            },
            {
              id: 'solana_PoolPump',
              attributes: {
                address: 'PoolPump',
                reserve_in_usd: '25000',
                volume_usd: { h24: '18000' },
              },
              relationships: { dex: { data: { id: 'pumpswap' } } },
            },
          ],
        }),
        { status: 200 },
      );

    const res = await fetchTokenPools('MemeMint1', {
      apiKey: 'cg-key',
      cache,
      fetchFn: mockFetch,
    });

    expect(res.pools.length).toBe(2);
    expect(res.pools[0].poolAddress).toBe('PoolPump');
    expect(res.pools[0].dex).toBe('PumpSwap');
    expect(res.pools[0].reserveInUsd).toBe(25000);
    expect(res.pools[1].dex).toBe('Raydium');
  });
});

describe('coingecko Drain Radar', () => {
  it('detects PumpSwap / Meteora DAMM v2 liquidity_events drains and caches for 120s', async () => {
    const { cache, setCalls } = createMemoryRedis();
    const now = Date.parse('2026-12-02T12:00:00Z');

    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          data: [
            {
              attributes: {
                tx_hash: 'txRemove1',
                type: 'remove',
                amount_usd: '12000',
                block_timestamp: '2026-12-02T10:30:00Z',
              },
            },
            {
              attributes: {
                tx_hash: 'txAdd1',
                type: 'add',
                amount_usd: '500',
                block_timestamp: '2026-12-02T09:00:00Z',
              },
            },
          ],
        }),
        { status: 200 },
      );

    const drained = await assessPoolDrain(
      {
        poolAddress: 'PumpPool111',
        dex: 'PumpSwap',
        reserveInUsd: 20000,
        volume24hUsd: 45000,
      },
      {
        apiKey: 'cg-key',
        cache,
        fetchFn: mockFetch,
        nowMs: () => now,
      },
    );

    expect(drained.status).toBe('Liquidity Drained');
    expect(drained.isDrained).toBe(true);
    expect(drained.drainSeverity).toBe('CRITICAL');
    expect(drained.detectionMethod).toBe('liquidity_events');
    expect(drained.recentRemoveCount).toBe(1);
    expect(drained.recentRemoveTotalUsd).toBe(12000);
    expect(drained.reserveInUsd).toBe(20000);
    expect(drained.reserveUsd).toBe(20000);
    expect(setCalls.some((c) => c.opts?.ex === CACHE_TTLS.drain)).toBe(true);

    // Subsequent call hits 120s cache
    const cachedHit = await assessPoolDrain(
      { poolAddress: 'PumpPool111' },
      { apiKey: 'cg-key', cache },
    );
    expect(cachedHit.cacheHit).toBe(true);
    expect(cachedHit.status).toBe('Liquidity Drained');
  });

  it('marks Meteora DAMM v2 pool Healthy when only adds or tiny removes occur', async () => {
    const { cache } = createMemoryRedis();
    const now = Date.parse('2026-12-02T12:00:00Z');

    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          data: [
            {
              attributes: {
                tx_hash: 'txAdd',
                type: 'add',
                amount_usd: '8000',
                block_timestamp: '2026-12-02T11:00:00Z',
              },
            },
          ],
        }),
        { status: 200 },
      );

    const healthy = await assessPoolDrain(
      {
        poolAddress: 'MeteoraPool1',
        dex: 'Meteora DAMM v2',
        reserveInUsd: 100000,
        volume24hUsd: 80000,
      },
      { apiKey: 'cg-key', cache, fetchFn: mockFetch, nowMs: () => now },
    );

    expect(healthy.status).toBe('Healthy');
    expect(healthy.isDrained).toBe(false);
    expect(healthy.detectionMethod).toBe('liquidity_events');
  });

  it('uses reserve_delta fallback for Raydium/Orca: Unknown on first observation, then Liquidity Drained or Healthy', async () => {
    const { cache, store } = createMemoryRedis();

    // First-seen Raydium pool -> Unknown, records 24h baseline
    const firstSeen = await assessPoolDrain(
      {
        poolAddress: 'RaydiumPool1',
        dex: 'Raydium',
        reserveInUsd: 100000,
        volume24hUsd: 50000,
      },
      { apiKey: 'cg-key', cache },
    );

    expect(firstSeen.status).toBe('Unknown');
    expect(firstSeen.detectionMethod).toBe('reserve_delta');
    expect(store.get(poolBaselineKey('RaydiumPool1'))?.value).toBe(100000);

    // Reserve drops by 50% -> Liquidity Drained (CRITICAL)
    const dropped = await assessPoolDrain(
      {
        poolAddress: 'RaydiumPool1',
        dex: 'Raydium',
        reserveInUsd: 50000,
        volume24hUsd: 50000,
      },
      { apiKey: 'cg-key', cache },
    );

    expect(dropped.status).toBe('Liquidity Drained');
    expect(dropped.isDrained).toBe(true);
    expect(dropped.drainSeverity).toBe('CRITICAL');
    expect(dropped.detectionMethod).toBe('reserve_delta');
    expect(dropped.reserveDropPct).toBe(50);

    // Stable reserve on another Raydium pool -> Healthy
    store.set(poolBaselineKey('RaydiumHealthy'), { value: 80000, ex: 86400 });
    const stable = await assessPoolDrain(
      {
        poolAddress: 'RaydiumHealthy',
        dex: 'Orca',
        reserveInUsd: 78000,
        volume24hUsd: 30000,
      },
      { apiKey: 'cg-key', cache },
    );

    expect(stable.status).toBe('Healthy');
    expect(stable.isDrained).toBe(false);
    expect(stable.detectionMethod).toBe('reserve_delta');
  });

  it('degrades gracefully to Unknown when CoinGecko fails or rate-limits', async () => {
    const { cache } = createMemoryRedis();
    const failFetch = async () =>
      new Response('Rate limited', { status: 429 });

    const degraded = await assessPoolDrain(
      {
        poolAddress: 'PumpFailPool',
        dex: 'PumpSwap',
        reserveInUsd: 20000,
        volume24hUsd: 1000,
      },
      { apiKey: 'cg-key', cache, fetchFn: failFetch },
    );

    expect(degraded.status).toBe('Unknown');
    expect(degraded.degraded).toBe(true);
    expect(degraded.isDrained).toBe(false);
  });
});
