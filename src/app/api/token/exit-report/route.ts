import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  TokenReportError,
  generateTokenExitReport,
} from '@/lib/token-report';
import { isValidSolanaAddress } from '@/lib/wallet-url';
import type { ApiErrorResponse } from '@/lib/types';

const tokenExitReportSchema = z.object({
  mint: z
    .string()
    .trim()
    .min(1, 'mint is required.')
    .refine(isValidSolanaAddress, 'Invalid Solana token mint address.'),
  positionUsd: z
    .number()
    .finite('positionUsd must be a finite number.')
    .min(10, 'positionUsd must be at least $10.')
    .max(10_000_000, 'positionUsd must be <= $10,000,000.'),
  forceRefresh: z.boolean().optional(),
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

  const parsed = tokenExitReportSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return errorResponse(
      400,
      firstIssue?.message ?? 'Invalid Token Mode request payload.',
      'VALIDATION_ERROR',
      { issues: parsed.error.issues },
    );
  }

  try {
    const report = await generateTokenExitReport(parsed.data);
    return NextResponse.json(report, { status: 200 });
  } catch (err) {
    if (err instanceof TokenReportError) {
      return errorResponse(err.statusCode, err.message, err.code);
    }
    return errorResponse(
      502,
      err instanceof Error ? err.message : 'Failed to generate token exit report.',
      'UPSTREAM_ERROR',
    );
  }
}
