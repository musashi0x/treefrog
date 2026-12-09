import { describe, expect, it } from 'bun:test';
import {
  DISCOVERY_FRESH_MS,
  loadDiscoveryPools,
  type DiscoveryDeps,
} from './discovery';
import type { DiscoveredSolanaPool } from './types';

function pool(symbol: string): DiscoveredSolanaPool {
  return {
    poolAddress: `pool-${symbol}`,
    mint: `mint-${symbol}`,
    symbol,
    name: symbol,
    decimals: 6,
    dex: 'Raydium',
    priceUsd: 1,
    reserveInUsd: 100_000,
    volume24hUsd: 50_000,
  };
}

/** A fake clock, cache and upstream feed, with background work run by hand. */
function harness(upstream: () => Promise<DiscoveredSolanaPool[]>) {
  const store = new Map<string, unknown>();
  const background: Array<() => Promise<void>> = [];
  const state = { now: 1_000_000, upstreamCalls: 0 };
  const deps: DiscoveryDeps = {
    hasKey: () => true,
    fetchPools: async () => {
      state.upstreamCalls += 1;
      return { pools: await upstream(), cacheHit: false };
    },
    cache: {
      get: async <T,>(key: string) => (store.get(key) as T | undefined) ?? null,
      set: async (key: string, value: unknown) => {
        store.set(key, value);
        return true;
      },
    },
    now: () => state.now,
    defer: (task) => {
      background.push(task);
    },
  };
  return {
    deps,
    state,
    runBackground: async () => {
      while (background.length > 0) await (background.shift() as () => Promise<void>)();
    },
    pendingBackground: () => background.length,
  };
}

describe('loadDiscoveryPools', () => {
  it('waits for the feed only when nothing has been kept yet', async () => {
    const h = harness(async () => [pool('AAA')]);

    const first = await loadDiscoveryPools('trending', h.deps);

    expect(first).toMatchObject({ dataSource: 'live', cacheHit: false });
    expect(first.pools.map((p) => p.symbol)).toEqual(['AAA']);
    expect(h.state.upstreamCalls).toBe(1);
  });

  it('answers from the kept feed without touching upstream while it is fresh', async () => {
    const h = harness(async () => [pool('AAA')]);
    await loadDiscoveryPools('trending', h.deps);
    h.state.now += DISCOVERY_FRESH_MS - 1;

    const second = await loadDiscoveryPools('trending', h.deps);

    expect(second).toMatchObject({ dataSource: 'live', cacheHit: true });
    expect(h.state.upstreamCalls).toBe(1);
    expect(h.pendingBackground()).toBe(0);
  });

  it('answers at once from a stale feed and refreshes it after the response', async () => {
    let symbol = 'AAA';
    const h = harness(async () => [pool(symbol)]);
    await loadDiscoveryPools('trending', h.deps);
    h.state.now += DISCOVERY_FRESH_MS + 5_000;
    symbol = 'BBB';

    const stale = await loadDiscoveryPools('trending', h.deps);

    // The visitor gets the last good list immediately; upstream was not awaited.
    expect(stale.pools.map((p) => p.symbol)).toEqual(['AAA']);
    expect(h.state.upstreamCalls).toBe(1);

    await h.runBackground();
    const next = await loadDiscoveryPools('trending', h.deps);

    expect(next.pools.map((p) => p.symbol)).toEqual(['BBB']);
    expect(h.state.upstreamCalls).toBe(2);
  });

  it('keeps serving the last good feed when the refresh fails or comes back empty', async () => {
    let mode: 'ok' | 'empty' | 'throw' = 'ok';
    const h = harness(async () => {
      if (mode === 'throw') throw new Error('upstream timed out');
      return mode === 'empty' ? [] : [pool('AAA')];
    });
    await loadDiscoveryPools('trending', h.deps);

    for (const failure of ['empty', 'throw'] as const) {
      mode = failure;
      h.state.now += DISCOVERY_FRESH_MS + 5_000;
      const served = await loadDiscoveryPools('trending', h.deps);
      await h.runBackground();

      expect(served).toMatchObject({ dataSource: 'live' });
      expect(served.pools.map((p) => p.symbol)).toEqual(['AAA']);
    }
  });

  it('starts one refresh, not one per visitor, while a feed is stale', async () => {
    const h = harness(async () => [pool('AAA')]);
    await loadDiscoveryPools('trending', h.deps);
    h.state.now += DISCOVERY_FRESH_MS + 5_000;

    await Promise.all([
      loadDiscoveryPools('trending', h.deps),
      loadDiscoveryPools('trending', h.deps),
      loadDiscoveryPools('trending', h.deps),
    ]);

    expect(h.pendingBackground()).toBe(1);
  });

  it('keeps trending and new feeds apart', async () => {
    const h = harness(async () => [pool('AAA')]);
    await loadDiscoveryPools('trending', h.deps);

    await loadDiscoveryPools('new', h.deps);

    expect(h.state.upstreamCalls).toBe(2);
  });

  it('falls back to the training feed when there is no key or no live pool at all', async () => {
    const empty = harness(async () => []);
    expect((await loadDiscoveryPools('trending', empty.deps)).dataSource).toBe('demo_fallback');

    const noKey = harness(async () => [pool('AAA')]);
    const result = await loadDiscoveryPools('trending', { ...noKey.deps, hasKey: () => false });
    expect(result.dataSource).toBe('demo_fallback');
    expect(noKey.state.upstreamCalls).toBe(0);
  });
});
