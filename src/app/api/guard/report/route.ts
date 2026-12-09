import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  TokenReportError,
  generateTokenGuardReport,
} from '@/lib/token-report';
import { isValidSolanaAddress } from '@/lib/wallet-url';
import type { ApiErrorResponse } from '@/lib/types';

const usdAmountSchema = z
  .number()
  .finite('buyUsd must be a finite number.')
  .min(10, 'buyUsd must be at least $10.')
  .max(10_000_000, 'buyUsd must be <= $10,000,000.');

const guardReportRequestSchema = z
  .object({
    mint: z
      .string()
      .trim()
      .min(1, 'mint is required.')
      .refine(isValidSolanaAddress, 'Invalid Solana token mint address.'),
    buyUsd: usdAmountSchema.optional(),
    positionUsd: usdAmountSchema.optional(),
    walletAddress: z
      .string()
      .trim()
      .refine(
        (val) => val.length === 0 || isValidSolanaAddress(val),
        'Invalid Solana wallet address.',
      )
      .optional(),
    forceRefresh: z.boolean().optional(),
    /** 'prefetch': nobody is waiting on this report yet, so it must not queue on a rate limit. */
    intent: z.enum(['prefetch']).optional(),
  })
  .refine(
    (data) => data.buyUsd !== undefined || data.positionUsd !== undefined,
    { message: 'buyUsd is required.', path: ['buyUsd'] },
  );

/**
 * A visitor's report waits for Jupiter's rate-limit window to reopen (about 10s at most)
 * rather than failing, so the function needs room for that on top of the usual work.
 */
export const maxDuration = 30;

function errorResponse(
  status: number,
  error: string,
  code: string,
  details?: Record<string, unknown>,
) {
  const body: ApiErrorResponse = { error, code, ...(details ? { details } : {}) };
  return NextResponse.json(body, { status });
}

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return errorResponse(400, 'Invalid JSON request body.', 'INVALID_JSON');
  }

  const parsed = guardReportRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return errorResponse(
      400,
      firstIssue?.message ?? 'Invalid Treefrog Guard report request payload.',
      'VALIDATION_ERROR',
      { issues: parsed.error.issues },
    );
  }

  const buyUsd = parsed.data.buyUsd ?? parsed.data.positionUsd ?? 1000;
  const walletAddress =
    parsed.data.walletAddress && parsed.data.walletAddress.length > 0
      ? parsed.data.walletAddress
      : undefined;

  try {
    const report = await generateTokenGuardReport({
      mint: parsed.data.mint,
      buyUsd,
      walletAddress,
      forceRefresh: parsed.data.forceRefresh,
      background: parsed.data.intent === 'prefetch',
    });
    return NextResponse.json(report, { status: 200 });
  } catch (err) {
    if (err instanceof TokenReportError) {
      return errorResponse(err.statusCode, err.message, err.code);
    }
    return errorResponse(
      502,
      err instanceof Error
        ? err.message
        : 'Failed to generate Treefrog Guard report.',
      'UPSTREAM_ERROR',
    );
  }
}
