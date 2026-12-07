import { NextResponse, type NextRequest } from 'next/server';
import { loadDiscoveryPools, parseDiscoveryKind } from '@/lib/discovery';

export async function GET(request: NextRequest) {
  const kind = parseDiscoveryKind(request.nextUrl.searchParams.get('kind'));

  try {
    return NextResponse.json(await loadDiscoveryPools(kind), { status: 200 });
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
