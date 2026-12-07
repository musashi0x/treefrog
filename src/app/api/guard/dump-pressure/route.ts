import { NextResponse, type NextRequest } from 'next/server';
import { computeDumpPressure } from '@/lib/dump-pressure';
import { isValidSolanaAddress } from '@/lib/wallet-url';
import type { ApiErrorResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';

const DEFAULT_BUY_USD = 1000;
const MIN_BUY_USD = 10;
const MAX_BUY_USD = 10_000_000;

/** Exact (non-snapped) buy size so the guard report cache entry is reused. */
function parseBuyUsd(raw: string | null): number {
  const value = Number(raw);
  if (!raw || !Number.isFinite(value)) return DEFAULT_BUY_USD;
  return Math.min(MAX_BUY_USD, Math.max(MIN_BUY_USD, value));
}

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
    const result = await computeDumpPressure({
      mint,
      buyUsd: parseBuyUsd(params.get('size')),
      forceRefresh: params.get('refresh') === '1',
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    const body: ApiErrorResponse = {
      error: error instanceof Error ? error.message : 'Dump pressure scan failed.',
      code: 'UPSTREAM_ERROR',
    };
    return NextResponse.json(body, { status: 502 });
  }
}
