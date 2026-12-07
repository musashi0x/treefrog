import { fetchDiscoveryPools } from '@/lib/coingecko';
import { getDemoDiscoveryPools } from '@/lib/demo-wallets';
import { getEnv } from '@/lib/env';
import type { DiscoveryPoolKind, DiscoveryPoolsResponse } from '@/lib/types';

export function parseDiscoveryKind(raw: string | null | undefined): DiscoveryPoolKind {
  return raw?.trim().toLowerCase() === 'new' ? 'new' : 'trending';
}

/**
 * Live CoinGecko Trending / New Pools feed with deterministic demo fallback
 * (no API key or empty upstream result). Throws on upstream errors.
 */
export async function loadDiscoveryPools(
  kind: DiscoveryPoolKind,
): Promise<DiscoveryPoolsResponse> {
  const env = getEnv(process.env);
  const demo = (): DiscoveryPoolsResponse => ({
    kind,
    pools: getDemoDiscoveryPools(kind),
    dataSource: 'demo_fallback',
    cacheHit: false,
  });

  if (!env.COINGECKO_API_KEY) return demo();

  const result = await fetchDiscoveryPools(kind);
  if (result.pools.length === 0) return demo();

  return {
    kind,
    pools: result.pools,
    dataSource: 'live',
    cacheHit: result.cacheHit,
  };
}
