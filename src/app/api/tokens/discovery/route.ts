import { NextResponse, after, type NextRequest } from 'next/server';
import { loadDiscoveryPools, parseDiscoveryKind } from '@/lib/discovery';

export async function GET(request: NextRequest) {
  const kind = parseDiscoveryKind(request.nextUrl.searchParams.get('kind'));

  try {
    // A stale feed is answered at once and refreshed after the response has gone out.
    const feed = await loadDiscoveryPools(kind, { defer: (task) => after(task) });
    return NextResponse.json(feed, { status: 200 });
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
