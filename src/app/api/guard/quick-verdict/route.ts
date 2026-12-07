import { NextResponse, type NextRequest } from 'next/server';
import { computeQuickVerdict } from '@/lib/quick-verdict';
import { parseScanSize } from '@/lib/quick-verdict-groups';
import { isValidSolanaAddress } from '@/lib/wallet-url';
import type { ApiErrorResponse } from '@/lib/types';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const mint = params.get('mint')?.trim() ?? '';

  if (!mint || !isValidSolanaAddress(mint)) {
    const body: ApiErrorResponse = {
      error: 'A valid Solana token mint address is required.',
      code: 'INVALID_MINT',
    };
    return NextResponse.json(body, { status: 400 });
  }

  try {
    const verdict = await computeQuickVerdict({
      mint,
      sizeUsd: parseScanSize(params.get('size')),
      forceRefresh: params.get('refresh') === '1',
    });
    return NextResponse.json(verdict, { status: 200 });
  } catch (error) {
    const body: ApiErrorResponse = {
      error:
        error instanceof Error ? error.message : 'Quick verdict scan failed.',
      code: 'UPSTREAM_ERROR',
    };
    return NextResponse.json(body, { status: 502 });
  }
}
