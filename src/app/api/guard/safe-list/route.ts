import { NextResponse, type NextRequest } from 'next/server';
import { loadDiscoveryPools, parseDiscoveryKind } from '@/lib/discovery';
import { mapWithConcurrency } from '@/lib/jupiter';
import {
  computeQuickVerdict,
  groupQuickVerdicts,
  snapScanSize,
} from '@/lib/quick-verdict';
import { parseScanSize } from '@/lib/quick-verdict-groups';
import type {
  ApiErrorResponse,
  SafeListEntry,
  SafeListResponse,
} from '@/lib/types';

const SAFE_LIST_SCAN_CONCURRENCY = 4;

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const kind = parseDiscoveryKind(params.get('kind'));
  const sizeUsd = snapScanSize(parseScanSize(params.get('size')));

  try {
    const discovery = await loadDiscoveryPools(kind);
    const entries = await mapWithConcurrency<
      SafeListEntry['pool'],
      SafeListEntry
    >(discovery.pools, SAFE_LIST_SCAN_CONCURRENCY, async (pool) => ({
      pool,
      verdict: await computeQuickVerdict({ mint: pool.mint, sizeUsd, pool }),
    }));

    const body: SafeListResponse = {
      kind,
      sizeUsd,
      dataSource: discovery.dataSource,
      groups: groupQuickVerdicts(entries, (entry) => entry.verdict),
      scannedAt: new Date().toISOString(),
    };
    return NextResponse.json(body, { status: 200 });
  } catch (error) {
    const body: ApiErrorResponse = {
      error:
        error instanceof Error ? error.message : 'Safe list scan failed.',
      code: 'UPSTREAM_ERROR',
    };
    return NextResponse.json(body, { status: 502 });
  }
}
