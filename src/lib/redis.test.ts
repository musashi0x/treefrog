import { describe, expect, it } from 'bun:test';
import {
  CACHE_TTLS,
  RedisCacheClient,
  createRedisClientFromEnv,
  drainRadarKey,
  lockKey,
  poolBaselineKey,
  portfolioKey,
  smartSplitKey,
  spotPriceKey,
  tokenPoolsKey,
  type RedisLikeClient,
  type RedisSetOptions,
} from './redis';

interface MockEntry {
  value: unknown;
  ex?: number;
}

function createMockRedis(options?: {
  throwOnGet?: boolean;
  throwOnSet?: boolean;
  delayMs?: number;
}) {
  const store = new Map<string, MockEntry>();
  const setCalls: Array<{ key: string; value: unknown; opts?: RedisSetOptions }> = [];
  const delCalls: string[] = [];

  const client: RedisLikeClient = {
    async get<T = unknown>(key: string): Promise<T | null> {
      if (options?.delayMs) {
        await new Promise((r) => setTimeout(r, options.delayMs));
      }
      if (options?.throwOnGet) {
        throw new Error('Redis connection refused');
      }
      const entry = store.get(key);
      return (entry?.value as T | undefined) ?? null;
    },
    async set(key: string, value: unknown, opts?: RedisSetOptions) {
      if (options?.delayMs) {
        await new Promise((r) => setTimeout(r, options.delayMs));
      }
      if (options?.throwOnSet) {
        throw new Error('Redis write failed');
      }
      setCalls.push({ key, value, opts });
      if (opts?.nx && store.has(key)) {
        return null;
      }
      store.set(key, { value, ex: opts?.ex });
      return 'OK';
    },
    async del(...keys: string[]) {
      delCalls.push(...keys);
      let count = 0;
      for (const k of keys) {
        if (store.delete(k)) {
          count += 1;
        }
      }
      return count;
    },
  };

  return { client, store, setCalls, delCalls };
}

describe('redis canonical keys and TTLs', () => {
  it('builds canonical versioned keys and exposes spec-compliant TTL constants', () => {
    expect(CACHE_TTLS.spot).toBe(60);
    expect(CACHE_TTLS.pools).toBe(60);
    expect(CACHE_TTLS.drain).toBe(120);
    expect(CACHE_TTLS.portfolio).toBe(30);
    expect(CACHE_TTLS.lock).toBe(10);
    expect(CACHE_TTLS.poolBaseline).toBe(86400);

    expect(spotPriceKey('MintABC')).toBe('exit:spot:v1:MintABC');
    expect(tokenPoolsKey('MintABC')).toBe('exit:pools:v1:MintABC');
    expect(drainRadarKey('PoolXYZ')).toBe('exit:drain:v1:PoolXYZ');
    expect(portfolioKey('Wallet123')).toBe('exit:portfolio:v1:Wallet123');
    expect(lockKey('exit:portfolio:v1:Wallet123')).toBe(
      'exit:lock:v1:exit:portfolio:v1:Wallet123',
    );
    expect(poolBaselineKey('PoolXYZ')).toBe('exit:pool-baseline:v1:PoolXYZ');
  });

  it('writes entries with distinct TTLs (60s, 120s, 30s, 10s, 24h)', async () => {
    const { client, setCalls } = createMockRedis();
    const cache = new RedisCacheClient(client);

    await cache.set(spotPriceKey('m1'), 1.25, CACHE_TTLS.spot);
    await cache.set(tokenPoolsKey('m1'), [], CACHE_TTLS.pools);
    await cache.set(drainRadarKey('p1'), { status: 'Healthy' }, CACHE_TTLS.drain);
    await cache.set(portfolioKey('w1'), { total: 10 }, CACHE_TTLS.portfolio);
    await cache.set(poolBaselineKey('p1'), 50000, CACHE_TTLS.poolBaseline);
    await cache.acquireLock(lockKey('k1'), 'tok', CACHE_TTLS.lock);

    expect(setCalls.map((c) => c.opts)).toEqual([
      { ex: 60 },
      { ex: 60 },
      { ex: 120 },
      { ex: 30 },
      { ex: 86400 },
      { nx: true, ex: 10 },
    ]);
  });
});

describe('redis single-flight coalescing and locking', () => {
  it('coalesces concurrent in-process cache misses into a single fetcher call', async () => {
    const { client, setCalls } = createMockRedis();
    const cache = new RedisCacheClient(client);

    let fetchCount = 0;
    const key = portfolioKey('WalletCoalesce');

    const [r1, r2, r3] = await Promise.all([
      cache.withSingleFlight({
        cacheKey: key,
        ttlSeconds: CACHE_TTLS.portfolio,
        fetcher: async () => {
          fetchCount += 1;
          await new Promise((r) => setTimeout(r, 25));
          return { totalPaperValueUsd: 1234 };
        },
      }),
      cache.withSingleFlight({
        cacheKey: key,
        ttlSeconds: CACHE_TTLS.portfolio,
        fetcher: async () => {
          fetchCount += 1;
          return { totalPaperValueUsd: 9999 };
        },
      }),
      cache.withSingleFlight({
        cacheKey: key,
        ttlSeconds: CACHE_TTLS.portfolio,
        fetcher: async () => {
          fetchCount += 1;
          return { totalPaperValueUsd: 9999 };
        },
      }),
    ]);

    expect(fetchCount).toBe(1);
    expect(r1.value).toEqual({ totalPaperValueUsd: 1234 });
    expect(r2.value).toEqual({ totalPaperValueUsd: 1234 });
    expect(r3.value).toEqual({ totalPaperValueUsd: 1234 });
    expect(r1.cacheHit).toBe(false);
    expect(r2.cacheHit).toBe(true);
    expect(r3.cacheHit).toBe(true);

    // Lock was acquired with NX EX 10 and cleaned up
    expect(
      setCalls.some(
        (c) =>
          c.key === lockKey(key) &&
          c.opts?.nx === true &&
          c.opts?.ex === CACHE_TTLS.lock,
      ),
    ).toBe(true);
  });

  it('waits on distributed Redis lock held by another isolate and reuses populated cache', async () => {
    const { client, store } = createMockRedis();
    const cacheA = new RedisCacheClient(client, {
      lockWaitMs: 300,
      pollIntervalMs: 15,
    });
    const cacheB = new RedisCacheClient(client, {
      lockWaitMs: 300,
      pollIntervalMs: 15,
    });

    const key = portfolioKey('WalletCrossIsolate');
    // Simulate isolate A holding the distributed lock and populating cache shortly after
    store.set(lockKey(key), { value: 'other-isolate-token', ex: 10 });
    setTimeout(() => {
      store.set(key, { value: { totalPaperValueUsd: 555 }, ex: 30 });
      store.delete(lockKey(key));
    }, 35);

    let bFetchCount = 0;
    const resB = await cacheB.withSingleFlight({
      cacheKey: key,
      ttlSeconds: CACHE_TTLS.portfolio,
      fetcher: async () => {
        bFetchCount += 1;
        return { totalPaperValueUsd: 777 };
      },
    });

    expect(bFetchCount).toBe(0);
    expect(resB.cacheHit).toBe(true);
    expect(resB.value).toEqual({ totalPaperValueUsd: 555 });
    expect(cacheA.isConfigured()).toBe(true);
  });

  it('releases coalescing lock when upstream fetcher throws so subsequent scans proceed', async () => {
    const { client, store } = createMockRedis();
    const cache = new RedisCacheClient(client);
    const key = portfolioKey('WalletFail');

    await expect(
      cache.withSingleFlight({
        cacheKey: key,
        ttlSeconds: CACHE_TTLS.portfolio,
        fetcher: async () => {
          throw new Error('Helius 502');
        },
      }),
    ).rejects.toThrow('Helius 502');

    expect(store.has(lockKey(key))).toBe(false);

    const retryRes = await cache.withSingleFlight({
      cacheKey: key,
      ttlSeconds: CACHE_TTLS.portfolio,
      fetcher: async () => ({ recovered: true }),
    });
    expect(retryRes.value).toEqual({ recovered: true });
    expect(retryRes.cacheHit).toBe(false);
  });
});

describe('redis graceful degradation', () => {
  it('degrades gracefully when Redis env vars are missing', async () => {
    const cache = createRedisClientFromEnv({});
    expect(cache.isConfigured()).toBe(false);

    const res = await cache.withSingleFlight({
      cacheKey: portfolioKey('WalletNoRedis'),
      ttlSeconds: CACHE_TTLS.portfolio,
      fetcher: async () => ({ live: true }),
    });

    expect(res.value).toEqual({ live: true });
    expect(res.cacheHit).toBe(false);
    expect(res.degradedCache).toBe(true);
  });

  it('falls back cleanly without crashing when Redis throws or times out', async () => {
    const throwingMock = createMockRedis({ throwOnGet: true, throwOnSet: true });
    const throwingCache = new RedisCacheClient(throwingMock.client);

    const res1 = await throwingCache.withSingleFlight({
      cacheKey: portfolioKey('WalletThrow'),
      ttlSeconds: CACHE_TTLS.portfolio,
      fetcher: async () => ({ ok: 'direct' }),
    });

    expect(res1.value).toEqual({ ok: 'direct' });
    expect(res1.cacheHit).toBe(false);
    expect(res1.degradedCache).toBe(true);

    const slowMock = createMockRedis({ delayMs: 80 });
    const timeoutCache = new RedisCacheClient(slowMock.client, { timeoutMs: 15 });

    const res2 = await timeoutCache.withSingleFlight({
      cacheKey: portfolioKey('WalletTimeout'),
      ttlSeconds: CACHE_TTLS.portfolio,
      fetcher: async () => ({ ok: 'timeout-fallback' }),
    });

    expect(res2.value).toEqual({ ok: 'timeout-fallback' });
    expect(res2.cacheHit).toBe(false);
    expect(res2.degradedCache).toBe(true);
  });

  it('treats placeholder Upstash credentials as unconfigured and supports in-process memory fallback', async () => {
    const placeholderCache = createRedisClientFromEnv({
      UPSTASH_REDIS_REST_URL: 'https://example-redis.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'your_upstash_redis_rest_token',
    });
    expect(placeholderCache.isConfigured()).toBe(false);

    const memClient = new RedisCacheClient(null, { enableMemoryFallback: true });
    let fetchCount = 0;
    const first = await memClient.withSingleFlight({
      cacheKey: portfolioKey('WalletMemFallback'),
      ttlSeconds: CACHE_TTLS.portfolio,
      fetcher: async () => {
        fetchCount += 1;
        return { ok: 'mem-cached' };
      },
    });
    expect(first.value).toEqual({ ok: 'mem-cached' });
    expect(first.cacheHit).toBe(false);
    expect(first.degradedCache).toBe(true);

    const second = await memClient.withSingleFlight({
      cacheKey: portfolioKey('WalletMemFallback'),
      ttlSeconds: CACHE_TTLS.portfolio,
      fetcher: async () => {
        fetchCount += 1;
        return { ok: 'should-not-refetch' };
      },
    });
    expect(second.value).toEqual({ ok: 'mem-cached' });
    expect(second.cacheHit).toBe(true);
    expect(second.degradedCache).toBe(true);
    expect(fetchCount).toBe(1);

    // del() must also evict from memoryFallback
    await memClient.del(portfolioKey('WalletMemFallback'));
    const afterDel = await memClient.get(portfolioKey('WalletMemFallback'));
    expect(afterDel).toBeNull();
  });

  it('supports smartSplitKey variant suffix and avoids stale cache on forceRefresh lock contention', async () => {
    expect(smartSplitKey('MintA', '100')).toBe('exit:smart-split:v1:MintA:100');
    expect(smartSplitKey('MintA', '100', 'drained-1')).toBe(
      'exit:smart-split:v1:MintA:100:drained-1',
    );

    const { client, store } = createMockRedis();
    const cache = new RedisCacheClient(client);
    const key = portfolioKey('WalletForceRefresh');
    store.set(key, { value: { version: 'stale' } });
    // Simulate another isolate holding the distributed lock
    store.set(lockKey(key), { value: 'other-isolate-token' });

    const res = await cache.withSingleFlight({
      cacheKey: key,
      ttlSeconds: CACHE_TTLS.portfolio,
      forceRefresh: true,
      fetcher: async () => ({ version: 'fresh' }),
    });
    expect(res.value).toEqual({ version: 'fresh' });
    expect(res.cacheHit).toBe(false);

    // shouldCache returning false must skip caching degraded results
    const degradedKey = portfolioKey('WalletDegradedRouting');
    let degradedCalls = 0;
    const firstDegraded = await cache.withSingleFlight({
      cacheKey: degradedKey,
      ttlSeconds: CACHE_TTLS.portfolio,
      shouldCache: (val: { routingStatus: string }) => val.routingStatus !== 'degraded',
      fetcher: async () => {
        degradedCalls += 1;
        return { routingStatus: 'degraded' };
      },
    });
    expect(firstDegraded.cacheHit).toBe(false);
    expect(store.has(degradedKey)).toBe(false);

    const secondDegraded = await cache.withSingleFlight({
      cacheKey: degradedKey,
      ttlSeconds: CACHE_TTLS.portfolio,
      shouldCache: (val: { routingStatus: string }) => val.routingStatus !== 'degraded',
      fetcher: async () => {
        degradedCalls += 1;
        return { routingStatus: 'ok' };
      },
    });
    expect(degradedCalls).toBe(2);
    expect(secondDegraded.value).toEqual({ routingStatus: 'ok' });
    expect(store.has(degradedKey)).toBe(true);
  });
});
