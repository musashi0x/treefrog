import { describe, expect, it } from 'bun:test';
import {
  assessPoolDrain,
  fetchDiscoveryPools,
  fetchPoolOhlcv24h,
  fetchTokenInfo,
  fetchTokenMetadata,
  fetchTokenPools,
  fetchTokenSpotPrices,
  type FetchLike,
} from './coingecko';
import {
  CACHE_TTLS,
  RedisCacheClient,
  poolBaselineKey,
  poolOhlcvKey,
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

  it('extracts extended pool metadata and caches 24h hourly OHLCV candles for 120s', async () => {
    const { cache, setCalls } = createMemoryRedis();
    let ohlcvCalls = 0;

    const mockFetch = async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/tokens/MintMeta/pools')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                attributes: {
                  address: 'PoolMeta1',
                  pool_created_at: '2026-12-01T00:00:00Z',
                  fdv_usd: '125000',
                  reserve_in_usd: '25000',
                  volume_usd: { h24: '60000' },
                  price_change_percentage: { h24: '-42.5' },
                  transactions: { h24: { buys: 42, sells: 188 } },
                },
                relationships: { dex: { data: { id: 'pumpswap' } } },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/ohlcv/hour')) {
        ohlcvCalls += 1;
        return new Response(
          JSON.stringify({
            data: {
              attributes: {
                ohlcv_list: [
                  [1764723600, 0.005, 0.006, 0.004, 0.0045, 12000],
                  [1764720000, 0.008, 0.0085, 0.005, 0.005, 18000],
                ],
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    };

    const poolsRes = await fetchTokenPools('MintMeta', {
      apiKey: 'cg-key',
      cache,
      fetchFn: mockFetch,
    });
    expect(poolsRes.pools[0]).toMatchObject({
      poolAddress: 'PoolMeta1',
      poolCreatedAt: '2026-12-01T00:00:00Z',
      priceChange24hPct: -42.5,
      txns24hBuys: 42,
      txns24hSells: 188,
      fdvUsd: 125000,
    });

    const firstOhlcv = await fetchPoolOhlcv24h('PoolMeta1', {
      apiKey: 'cg-key',
      cache,
      fetchFn: mockFetch,
    });
    expect(firstOhlcv.cacheHit).toBe(false);
    expect(firstOhlcv.candles).toHaveLength(2);
    // Sorted ascending by timestamp
    expect(firstOhlcv.candles[0].timestamp).toBeLessThan(
      firstOhlcv.candles[1].timestamp,
    );
    const ohlcvWrite = setCalls.find(
      (c) => c.key === poolOhlcvKey('PoolMeta1'),
    );
    expect(ohlcvWrite?.opts?.ex).toBe(CACHE_TTLS.poolOhlcv);

    const secondOhlcv = await fetchPoolOhlcv24h('PoolMeta1', {
      apiKey: 'cg-key',
      cache,
      fetchFn: mockFetch,
    });
    expect(secondOhlcv.cacheHit).toBe(true);
    expect(ohlcvCalls).toBe(1);
  });

  it('parses live CoinGecko Pro liquidity_events using kind and volume_in_usd', async () => {
    const { cache } = createMemoryRedis();
    const now = Date.parse('2026-12-03T07:00:00Z');
    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          data: [
            {
              attributes: {
                tx_hash: '6j6RVBQPem8b9Zqtr36K16wGxvqW9EiHyEUpvKGa2D6S',
                block_timestamp: '2026-12-02T21:37:20Z',
                kind: 'remove',
                volume_in_usd: '142891.33',
              },
            },
            {
              attributes: {
                tx_hash: '4AhajizLuirjx9AvtvbrmWoGNB4qK2uEqAhLeNBUHmrF',
                block_timestamp: '2026-12-02T21:25:55Z',
                kind: 'add',
                volume_in_usd: '1.45',
              },
            },
          ],
        }),
        { status: 200 },
      );

    const drain = await assessPoolDrain(
      {
        poolAddress: 'DwaWKLeBFpeg1mARudytp4DoZo2xzrKXnU5J89pBkhbj',
        dex: 'PumpSwap',
        reserveInUsd: 0,
        volume24hUsd: 35000000,
      },
      { apiKey: 'cg-key', cache, fetchFn: mockFetch, nowMs: () => now },
    );

    expect(drain.status).toBe('Liquidity Drained');
    expect(drain.isDrained).toBe(true);
    expect(drain.drainSeverity).toBe('CRITICAL');
    expect(drain.recentRemoveCount).toBe(1);
    expect(drain.recentRemoveTotalUsd).toBe(142891.33);
    expect(drain.events).toHaveLength(2);
  });

  it('fetches and caches CoinGecko token security and holder info', async () => {
    const { cache } = createMemoryRedis();
    let calls = 0;

    const mockFetch: FetchLike = async () => {
      calls += 1;
      return new Response(
        JSON.stringify({
          data: {
            attributes: {
              gt_score: 38.4,
              mint_authority: 'yes',
              freeze_authority: 'no',
              holders: {
                count: 412,
                distribution_percentage: {
                  top_10: 64.2,
                },
              },
            },
          },
        }),
        { status: 200 },
      );
    };

    const first = await fetchTokenInfo('MemeMint11111111111111111111111111111111111', {
      apiKey: 'cg-key',
      cache,
      fetchFn: mockFetch,
    });
    expect(first.cacheHit).toBe(false);
    expect(first.degraded).toBe(false);
    expect(first.security).toEqual({
      gtScore: 38.4,
      holderCount: 412,
      top10HolderPct: 64.2,
      mintAuthorityActive: true,
      freezeAuthorityActive: false,
      source: 'coingecko_token_info',
    });

    const second = await fetchTokenInfo('MemeMint11111111111111111111111111111111111', {
      apiKey: 'cg-key',
      cache,
      fetchFn: mockFetch,
    });
    expect(second.cacheHit).toBe(true);
    expect(second.security?.gtScore).toBe(38.4);
    expect(calls).toBe(1);
  });

  it('trusts 0-event liquidity_events on PumpSwap and flags price collapse without false LP drain', async () => {
    const { cache, store } = createMemoryRedis();
    store.set(poolBaselineKey('PumpPriceDumpPool'), { value: 100_000, ex: 86400 });

    const mockFetch: FetchLike = async () =>
      new Response(JSON.stringify({ data: [] }), { status: 200 });

    const drain = await assessPoolDrain(
      {
        poolAddress: 'PumpPriceDumpPool',
        dex: 'PumpSwap',
        reserveInUsd: 35_000, // 65% drop in USD reserve from baseline due to token price dump
        volume24hUsd: 500_000,
        priceChange24hPct: -65,
      },
      { apiKey: 'cg-key', cache, fetchFn: mockFetch },
    );

    expect(drain.status).toBe('Healthy');
    expect(drain.isDrained).toBe(false);
    expect(drain.detectionMethod).toBe('liquidity_events');
    expect(drain.recentRemoveCount).toBe(0);
    expect(drain.isPriceCollapsed).toBe(true);
    expect(drain.priceCollapseSeverity).toBe('CRITICAL');
    expect(drain.priceDrop24hPct).toBe(65);
  });

  it('fetches token metadata and trending discovery pools while filtering SOL/USDC', async () => {
    const { cache } = createMemoryRedis();
    const mockFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.includes('trending_pools')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                attributes: {
                  address: 'PoolSolIgnore1111111111111111111111111111111',
                  name: 'SOL / USDC',
                  reserve_in_usd: '9000000',
                  base_token_price_usd: '180',
                  volume_usd: { h24: '20000000' },
                },
                relationships: {
                  dex: { data: { id: 'raydium' } },
                  base_token: {
                    data: { id: 'solana_So11111111111111111111111111111111111111112' },
                  },
                },
              },
              {
                attributes: {
                  address: 'PoolLongTail11111111111111111111111111111111',
                  name: 'TAIL / SOL',
                  reserve_in_usd: '42000',
                  base_token_price_usd: '0.004',
                  volume_usd: { h24: '95000' },
                  price_change_percentage: { h24: '-28.4' },
                },
                relationships: {
                  dex: { data: { id: 'pumpswap' } },
                  base_token: {
                    data: { id: 'solana_TailMint111111111111111111111111111111' },
                  },
                },
              },
            ],
            included: [
              { id: 'pumpswap', type: 'dex', attributes: { name: 'PumpSwap' } },
              {
                id: 'solana_TailMint111111111111111111111111111111',
                type: 'token',
                attributes: {
                  address: 'TailMint111111111111111111111111111111',
                  symbol: 'TAIL',
                  name: 'Long Tail',
                  decimals: 9,
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          data: {
            attributes: {
              address: 'TailMint111111111111111111111111111111',
              symbol: 'TAIL',
              name: 'Long Tail',
              decimals: 9,
              price_usd: '0.004',
            },
          },
        }),
        { status: 200 },
      );
    };

    const meta = await fetchTokenMetadata(
      'TailMint111111111111111111111111111111',
      { apiKey: 'cg-key', cache, fetchFn: mockFetch },
    );
    expect(meta.metadata?.decimals).toBe(9);
    expect(meta.metadata?.symbol).toBe('TAIL');

    const disc = await fetchDiscoveryPools('trending', {
      apiKey: 'cg-key',
      cache,
      fetchFn: mockFetch,
    });
    expect(disc.pools).toHaveLength(1);
    expect(disc.pools[0].mint).toBe('TailMint111111111111111111111111111111');
    expect(disc.pools[0].decimals).toBe(9);
    expect(disc.pools[0].dex).toBe('PumpSwap');
  });

  it('parses numeric-string timestamps, skips missing timestamps, and evaluates net LP outflow on rebalances', async () => {
    const { cache } = createMemoryRedis();
    const now = Date.parse('2026-12-02T12:00:00Z');
    const oldUnixSec = String(Math.floor(Date.parse('2026-06-01T00:00:00Z') / 1000));
    const recentUnixSec = String(Math.floor(Date.parse('2026-12-02T11:00:00Z') / 1000));

    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          data: [
            // 6-month-old numeric-string timestamp must be filtered out
            {
              attributes: {
                tx_hash: 'txOldRemove',
                kind: 'remove',
                volume_in_usd: '50000',
                block_timestamp: oldUnixSec,
              },
            },
            // Missing timestamp must be skipped
            {
              attributes: {
                tx_hash: 'txMissingTs',
                kind: 'remove',
                volume_in_usd: '50000',
              },
            },
            // LP rebalance: removed $10k, re-added $12k => net +$2k => Healthy
            {
              attributes: {
                tx_hash: 'txRebalanceRemove',
                kind: 'remove',
                volume_in_usd: '10000',
                block_timestamp: recentUnixSec,
              },
            },
            {
              attributes: {
                tx_hash: 'txRebalanceAdd',
                kind: 'add',
                volume_in_usd: '12000',
                block_timestamp: recentUnixSec,
              },
            },
          ],
        }),
        { status: 200 },
      );

    const res = await assessPoolDrain(
      {
        poolAddress: 'RebalancePool1',
        dex: 'PumpSwap',
        reserveInUsd: 40_000,
        volume24hUsd: 80_000,
      },
      { apiKey: 'cg-key', cache, fetchFn: mockFetch, nowMs: () => now },
    );
    expect(res.events).toHaveLength(2);
    expect(res.isDrained).toBe(false);
    expect(res.status).toBe('Healthy');
  });

  it('leaves TokenMetadataInfo.decimals undefined when omitted so SOL_MINT retains 9 decimals', async () => {
    const { cache } = createMemoryRedis();
    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          data: {
            attributes: {
              address: 'So11111111111111111111111111111111111111112',
              symbol: 'SOL',
              name: 'Solana',
              decimals: null,
              price_usd: '180',
            },
          },
        }),
        { status: 200 },
      );

    const meta = await fetchTokenMetadata(
      'So11111111111111111111111111111111111111112',
      { apiKey: 'cg-key', cache, fetchFn: mockFetch },
    );
    expect(meta.metadata?.decimals).toBeUndefined();
  });
});
