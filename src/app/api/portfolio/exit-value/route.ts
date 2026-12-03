import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { HeliusApiError } from '@/lib/helius';
import {
  getPortfolioExitValue,
  isValidSolanaAddress,
} from '@/lib/portfolio-scan';
import type { ApiErrorResponse } from '@/lib/types';

const requestSchema = z.object({
  walletAddress: z
    .string()
    .trim()
    .min(1, 'walletAddress is required.')
    .refine(isValidSolanaAddress, 'Invalid Solana wallet address (expected Base58 public key).'),
  forceRefresh: z.boolean().optional().default(false),
});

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

  const parsed = requestSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return errorResponse(
      400,
      firstIssue?.message ?? 'Invalid portfolio exit-value request.',
      'INVALID_WALLET_ADDRESS',
      { issues: parsed.error.issues },
    );
  }

  const { walletAddress, forceRefresh } = parsed.data;

  try {
    const payload = await getPortfolioExitValue(walletAddress, { forceRefresh });
    return NextResponse.json(payload, { status: 200 });
  } catch (error) {
    if (error instanceof HeliusApiError) {
      return errorResponse(error.statusCode, error.message, error.code);
    }
    return errorResponse(
      502,
      error instanceof Error
        ? error.message
        : 'Upstream error while scanning portfolio exit value.',
      'UPSTREAM_ERROR',
    );
  }
}
