import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { computeDumpPressure } from '@/lib/dump-pressure';
import { isValidSolanaAddress } from '@/lib/wallet-url';
import type { ApiErrorResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';

const DEFAULT_BUY_USD = 1000;
const MIN_BUY_USD = 10;
const MAX_BUY_USD = 10_000_000;

const buyUsdSchema = z.coerce.number().finite().min(MIN_BUY_USD).max(MAX_BUY_USD);

/**
 * Exact (non-snapped) buy size so the guard report cache entry is reused.
 * A missing `size` means the default; a present but unusable one is a client error (`null`).
 */
function parseBuyUsd(raw: string | null): number | null {
  if (raw === null) return DEFAULT_BUY_USD;
  if (raw.trim() === '') return null;
  const parsed = buyUsdSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function badRequest(error: string, code: string) {
  const body: ApiErrorResponse = { error, code };
  return NextResponse.json(body, { status: 400 });
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const mint = params.get('mint')?.trim() ?? '';

  if (!mint || !isValidSolanaAddress(mint)) {
    return badRequest('A valid Solana token mint address is required.', 'INVALID_MINT');
  }

  const buyUsd = parseBuyUsd(params.get('size'));
  if (buyUsd === null) {
    return badRequest(
      'size must be a number between 10 and 10,000,000 (USD).',
      'INVALID_SIZE',
    );
  }

  try {
    const result = await computeDumpPressure({
      mint,
      buyUsd,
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
