import { NextResponse, type NextRequest } from 'next/server';
import { fetchDiscoveryPools } from '@/lib/coingecko';
import { getDemoDiscoveryPools } from '@/lib/demo-wallets';
import { getEnv } from '@/lib/env';
import type { DiscoveryPoolKind, DiscoveryPoolsResponse } from '@/lib/types';

export async function GET(request: NextRequest) {
  const rawKind = request.nextUrl.searchParams.get('kind')?.trim().toLowerCase();
  const kind: DiscoveryPoolKind = rawKind === 'new' ? 'new' : 'trending';

  const env = getEnv(process.env);
  if (!env.COINGECKO_API_KEY) {
    return NextResponse.json(
      {
        kind,
        pools: getDemoDiscoveryPools(kind),
        dataSource: 'demo_fallback',
        cacheHit: false,
      } satisfies DiscoveryPoolsResponse,
      { status: 200 },
    );
  }

  try {
    const result = await fetchDiscoveryPools(kind);
    if (result.pools.length === 0) {
      return NextResponse.json(
        {
          kind,
          pools: getDemoDiscoveryPools(kind),
          dataSource: 'demo_fallback',
          cacheHit: false,
        } satisfies DiscoveryPoolsResponse,
        { status: 200 },
      );
    }

    return NextResponse.json(
      {
        kind,
        pools: result.pools,
        dataSource: 'live',
        cacheHit: result.cacheHit,
      } satisfies DiscoveryPoolsResponse,
      { status: 200 },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Upstream error while fetching discovery pools.',
        code: 'UPSTREAM_ERROR',
      },
      { status: 502 },
    );
  }
}
