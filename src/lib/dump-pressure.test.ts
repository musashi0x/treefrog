import { describe, expect, it } from 'bun:test';
import { CoinGeckoHolderDataError, type CoinGeckoTopHolder } from './coingecko';
import { GUARD_DEMO_SCENARIOS, getDemoTokenGuardReport } from './demo-wallets';
import { computeDumpPressure, type DumpPressureDeps } from './dump-pressure';
import type { JupiterOrderQuoteResult } from './jupiter';
import { RedisCacheClient, type RedisLikeClient } from './redis';
import type { TokenGuardReportResponse } from './types';

const LIVE_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';

function memoryCache() {
  const store = new Map<string, unknown>();
  const client: RedisLikeClient = {
    async get<T = unknown>(key: string) {
      return (store.get(key) as T | undefined) ?? null;
    },
    async set(key: string, value: unknown, opts?: { nx?: boolean }) {
      if (opts?.nx && store.has(key)) return null;
      store.set(key, value);
      return 'OK';
    },
    async del(...keys: string[]) {
      let n = 0;
      for (const k of keys) if (store.delete(k)) n += 1;
      return n;
    },
  };
  return { cache: new RedisCacheClient(client), store };
}

function liveReport(overrides: Partial<TokenGuardReportResponse> = {}): TokenGuardReportResponse {
  const safe = GUARD_DEMO_SCENARIOS.find((s) => s.id === 'safe-liquid-entry')!;
  const base = getDemoTokenGuardReport(safe.mint, 1000)!;
  return { ...base, mint: LIVE_MINT, dataSource: 'live', ...overrides };
}

const holders: CoinGeckoTopHolder[] = [
  { rank: 1, address: 'POOLADDR', label: 'LP', amountUi: 1_000_000, supplyPct: 10 },
  ...Array.from({ length: 12 }, (_, i) => ({
    rank: i + 2,
    address: `W${i}`,
    amountUi: 100_000 - i * 1000,
    supplyPct: 1,
    unrealizedPnlUsd: i % 2 === 0 ? 500 : -100,
  })),
];

function quoteResult(outUsd: number, impact: number): JupiterOrderQuoteResult {
  return {
    routeFound: true,
    trapped: false,
    outputMint: 'USDC',
    inAmount: '1',
    outAmount: '1',
    outUsd,
    priceImpactPct: impact,
  };
}

function deps(overrides: Partial<DumpPressureDeps> = {}) {
  const { cache } = memoryCache();
  const calls = { holders: 0, quotes: 0 };
  const d: Partial<DumpPressureDeps> = {
    hasLiveKeys: () => true,
    generateReport: async () => liveReport(),
    fetchHolders: async () => {
      calls.holders += 1;
      return { holders, lastUpdatedAt: '2026-12-07T00:00:00Z' };
    },
    fetchTraders: async () => [],
    fetchPools: async () => [],
    fetchSolPriceUsd: async () => 150,
    quoteExit: async () => {
      calls.quotes += 1;
      return quoteResult(5000, 0.2);
    },
    cache,
    ...overrides,
  };
  return { d, calls };
}

describe('computeDumpPressure (live orchestration)', () => {
  it('builds scenarios, dedupes quotes, and caches inputs per mint', async () => {
    const { d, calls } = deps();
    const first = await computeDumpPressure({ mint: LIVE_MINT, buyUsd: 1000 }, d);
    expect(first.available).toBe(true);
    expect(first.dataSource).toBe('live');
    expect(first.cacheHit).toBe(false);
    expect(first.scenarios.map((s) => s.cohortId)).toEqual(['top1', 'top5', 'top10', 'inProfit']);
    expect(first.holders.find((h) => h.address === 'POOLADDR')?.excluded).toBe(true);
    expect(first.holdersUpdatedAt).toBe('2026-12-07T00:00:00Z');
    expect(calls.quotes).toBe(4);

    const second = await computeDumpPressure({ mint: LIVE_MINT, buyUsd: 5000 }, d);
    expect(second.cacheHit).toBe(true);
    expect(second.buyUsd).toBe(5000);
    expect(calls.holders).toBe(1);
    expect(calls.quotes).toBe(4);

    await computeDumpPressure({ mint: LIVE_MINT, buyUsd: 1000, forceRefresh: true }, d);
    expect(calls.holders).toBe(2);
  });

  it('dedupes identical cohorts (Top 10 == Top 5 when only 5 eligible)', async () => {
    const { d, calls } = deps({
      fetchHolders: async () => ({ holders: holders.slice(0, 6) }),
    });
    const r = await computeDumpPressure({ mint: LIVE_MINT, buyUsd: 1000 }, d);
    expect(r.available).toBe(true);
    // top1, top5(=top10), inProfit → 3 unique quotes
    expect(calls.quotes).toBe(3);
  });

  it('PLAN_UNAVAILABLE when holder endpoint is plan-gated, and does not cache', async () => {
    let n = 0;
    const { d } = deps({
      fetchHolders: async () => {
        n += 1;
        throw new CoinGeckoHolderDataError('PLAN_UNAVAILABLE', 'plan', 403);
      },
    });
    const r = await computeDumpPressure({ mint: LIVE_MINT, buyUsd: 1000 }, d);
    expect(r.available).toBe(false);
    expect(r.unavailableReason).toBe('PLAN_UNAVAILABLE');
    await computeDumpPressure({ mint: LIVE_MINT, buyUsd: 1000 }, d);
    expect(n).toBe(2);
  });

  it('is unavailable, not silently wrong, when the pool list cannot be loaded', async () => {
    // Without the pool list, pool vaults would be counted as whales that can dump.
    const { d } = deps({
      fetchPools: async () => {
        throw new Error('pools endpoint down');
      },
    });
    const r = await computeDumpPressure({ mint: LIVE_MINT, buyUsd: 1000 }, d);
    expect(r.available).toBe(false);
    expect(r.unavailableReason).toBe('UPSTREAM_ERROR');
  });

  it('reports PLAN_UNAVAILABLE even when another holder call fails first', async () => {
    const { d } = deps({
      fetchTraders: async () => {
        throw new Error('traders endpoint down');
      },
      fetchHolders: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        throw new CoinGeckoHolderDataError('PLAN_UNAVAILABLE', 'plan', 403);
      },
    });
    const r = await computeDumpPressure({ mint: LIVE_MINT, buyUsd: 1000 }, d);
    expect(r.unavailableReason).toBe('PLAN_UNAVAILABLE');
  });

  it('UPSTREAM_ERROR on Jupiter rate limit / throw, not cached', async () => {
    let n = 0;
    const { d } = deps({
      quoteExit: async () => {
        n += 1;
        return { ...quoteResult(0, 0), degradedError: 'RATE_LIMITED' };
      },
    });
    const r = await computeDumpPressure({ mint: LIVE_MINT, buyUsd: 1000 }, d);
    expect(r.unavailableReason).toBe('UPSTREAM_ERROR');
    const before = n;
    await computeDumpPressure({ mint: LIVE_MINT, buyUsd: 1000 }, d);
    expect(n).toBeGreaterThan(before);

    const { d: d2 } = deps({ generateReport: async () => { throw new Error('boom'); } });
    const r2 = await computeDumpPressure({ mint: LIVE_MINT, buyUsd: 1000 }, d2);
    expect(r2.unavailableReason).toBe('UPSTREAM_ERROR');
  });

  it('BASELINE_UNSELLABLE and POOL_DEPTH_UNAVAILABLE short-circuit before holder calls', async () => {
    const { d, calls } = deps({ generateReport: async () => liveReport({ verdict: 'TRAP_UNSELLABLE' }) });
    const r = await computeDumpPressure({ mint: LIVE_MINT, buyUsd: 1000 }, d);
    expect(r.unavailableReason).toBe('BASELINE_UNSELLABLE');
    expect(calls.holders).toBe(0);

    const { d: d2, calls: c2 } = deps({ generateReport: async () => liveReport({ primaryPool: undefined }) });
    const r2 = await computeDumpPressure({ mint: LIVE_MINT, buyUsd: 1000 }, d2);
    expect(r2.unavailableReason).toBe('POOL_DEPTH_UNAVAILABLE');
    expect(c2.holders).toBe(0);
  });

  it('uses demo fixtures without keys, and NO_DEMO_DATA for unknown mints', async () => {
    const { d } = deps({ hasLiveKeys: () => false });
    const lp = GUARD_DEMO_SCENARIOS.find((s) => s.id === 'active-lp-drain')!;
    const demo = await computeDumpPressure({ mint: lp.mint, buyUsd: lp.defaultBuyUsd }, d);
    expect(demo.dataSource).toBe('demo_fallback');
    expect(demo.escalation?.outcome).toBe('escalate');

    const none = await computeDumpPressure({ mint: LIVE_MINT, buyUsd: 1000 }, d);
    expect(none.unavailableReason).toBe('NO_DEMO_DATA');
  });
});

describe('getDemoDumpPressure fixtures', () => {
  it('hits the escalation outcome per scenario', async () => {
    const { getDemoDumpPressure } = await import('./demo-wallets');
    const expected: Record<string, { outcome?: string; reason?: string }> = {
      'safe-liquid-entry': { outcome: 'none' },
      'high-round-trip-trap': { outcome: 'info' },
      'active-lp-drain': { outcome: 'escalate' },
      'unsellable-honeypot': { reason: 'BASELINE_UNSELLABLE' },
    };
    for (const s of GUARD_DEMO_SCENARIOS) {
      const r = getDemoDumpPressure(s.mint, s.defaultBuyUsd)!;
      const exp = expected[s.id];
      if (exp.reason) {
        expect(r.available).toBe(false);
        expect(r.unavailableReason).toBe(exp.reason as never);
      } else {
        expect(r.available).toBe(true);
        expect(r.escalation?.outcome).toBe(exp.outcome as never);
        const top5 = r.scenarios.find((x) => x.cohortId === 'top5')!;
        const targets: Record<string, number> = { 'safe-liquid-entry': 12, 'high-round-trip-trap': 38, 'active-lp-drain': 68 };
        const target = targets[s.id];
        expect(Math.abs(top5.exitValueDropPct - target)).toBeLessThan(1);
      }
    }
  });
});
