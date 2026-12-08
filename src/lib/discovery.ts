import { fetchDiscoveryPools } from '@/lib/coingecko';
import { getDemoDiscoveryPools } from '@/lib/demo-wallets';
import { getEnv } from '@/lib/env';
import { CACHE_TTLS, getRedisCache } from '@/lib/redis';
import type {
  DiscoveredSolanaPool,
  DiscoveryPoolKind,
  DiscoveryPoolsResponse,
} from '@/lib/types';

/** A kept feed younger than this is served as-is. */
export const DISCOVERY_FRESH_MS = CACHE_TTLS.discoveryPools * 1000;
/** A kept feed is served (and refreshed behind the response) for this long. */
const DISCOVERY_KEEP_SECONDS = 15 * 60;

interface KeptFeed {
  pools: DiscoveredSolanaPool[];
  fetchedAt: number;
}

export interface DiscoveryDeps {
  hasKey: () => boolean;
  fetchPools: (
    kind: DiscoveryPoolKind,
  ) => Promise<{ pools: DiscoveredSolanaPool[]; cacheHit: boolean }>;
  cache: {
    get: <T>(key: string) => Promise<T | null>;
    set: (key: string, value: unknown, ttlSeconds: number) => Promise<boolean>;
  };
  now: () => number;
  /** Runs a task without holding up the response (the route passes Next's `after`). */
  defer: (task: () => Promise<void>) => void;
}

function defaultDeps(): DiscoveryDeps {
  return {
    hasKey: () => Boolean(getEnv(process.env).COINGECKO_API_KEY),
    fetchPools: (kind) => fetchDiscoveryPools(kind),
    cache: getRedisCache(),
    now: () => Date.now(),
    defer: (task) => {
      void task();
    },
  };
}

function keptFeedKey(kind: DiscoveryPoolKind): string {
  return `exit:discovery-kept:v1:${kind}`;
}

/** Feeds with a refresh already scheduled on this server, so visitors do not each start one. */
const refreshing = new Set<DiscoveryPoolKind>();

export function parseDiscoveryKind(raw: string | null | undefined): DiscoveryPoolKind {
  return raw?.trim().toLowerCase() === 'new' ? 'new' : 'trending';
}

/**
 * Live CoinGecko Trending / New Pools feed with deterministic demo fallback (no API key,
 * or no live pool has ever been fetched).
 *
 * Served stale-while-revalidate: once a feed has been fetched, visitors always get the
 * last good copy at once, and a copy older than a minute is refreshed after the response.
 * Only the very first request waits for CoinGecko, and a slow or failing upstream no
 * longer costs every visitor a full timeout. Throws on upstream errors when nothing is kept.
 */
export async function loadDiscoveryPools(
  kind: DiscoveryPoolKind,
  depsOverride: Partial<DiscoveryDeps> = {},
): Promise<DiscoveryPoolsResponse> {
  const deps: DiscoveryDeps = { ...defaultDeps(), ...depsOverride };
  const demo = (): DiscoveryPoolsResponse => ({
    kind,
    pools: getDemoDiscoveryPools(kind),
    dataSource: 'demo_fallback',
    cacheHit: false,
  });

  if (!deps.hasKey()) return demo();

  const refresh = async () => {
    const result = await deps.fetchPools(kind);
    if (result.pools.length > 0) {
      const feed: KeptFeed = { pools: result.pools, fetchedAt: deps.now() };
      await deps.cache.set(keptFeedKey(kind), feed, DISCOVERY_KEEP_SECONDS);
    }
    return result;
  };

  const kept = await deps.cache.get<KeptFeed>(keptFeedKey(kind));
  if (kept && Array.isArray(kept.pools) && kept.pools.length > 0) {
    const isStale = deps.now() - kept.fetchedAt > DISCOVERY_FRESH_MS;
    if (isStale && !refreshing.has(kind)) {
      refreshing.add(kind);
      deps.defer(async () => {
        try {
          await refresh();
        } catch {
          // Keep serving the last good feed; the next stale request tries again.
        } finally {
          refreshing.delete(kind);
        }
      });
    }
    return { kind, pools: kept.pools, dataSource: 'live', cacheHit: true };
  }

  const result = await refresh();
  if (result.pools.length === 0) return demo();

  return {
    kind,
    pools: result.pools,
    dataSource: 'live',
    cacheHit: result.cacheHit,
  };
}
