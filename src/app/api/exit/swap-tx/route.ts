import { PublicKey } from '@solana/web3.js';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { fetchTokenSpotPrices } from '@/lib/coingecko';
import { getEnv } from '@/lib/env';
import { JupiterApiError, buildUnsignedSwapTx } from '@/lib/jupiter';
import {
  SOL_MINT,
  USDC_MINT,
  type ApiErrorResponse,
} from '@/lib/types';

const BASE58_ADDRESS_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SUPPORTED_OUTPUT_MINTS = new Set<string>([USDC_MINT, SOL_MINT]);

function isValidSolanaAddress(value: string): boolean {
  const trimmed = value.trim();
  if (!BASE58_ADDRESS_REGEX.test(trimmed)) {
    return false;
  }
  try {
    new PublicKey(trimmed);
    return true;
  } catch {
    return false;
  }
}

function isPositiveIntegerString(value: string): boolean {
  if (!/^\d+$/.test(value)) {
    return false;
  }
  try {
    return BigInt(value) > 0n;
  } catch {
    return false;
  }
}

const swapTxRequestSchema = z.object({
  userPublicKey: z
    .string()
    .trim()
    .min(1, 'userPublicKey is required.')
    .refine(isValidSolanaAddress, 'Invalid Solana userPublicKey.'),
  inputMint: z
    .string()
    .trim()
    .min(1, 'inputMint is required.')
    .refine(isValidSolanaAddress, 'Invalid Solana inputMint.'),
  outputMint: z
    .string()
    .trim()
    .refine(
      (val) => SUPPORTED_OUTPUT_MINTS.has(val),
      'Unsupported outputMint (must be USDC or SOL).',
    )
    .optional(),
  amount: z
    .string()
    .trim()
    .refine(
      isPositiveIntegerString,
      'amount must be a positive base-unit integer string.',
    ),
  slippageBps: z
    .number()
    .int('slippageBps must be an integer.')
    .min(1, 'slippageBps must be >= 1.')
    .max(5000, 'slippageBps must be <= 5000.')
    .optional()
    .default(100),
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

  const parsed = swapTxRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return errorResponse(
      400,
      firstIssue?.message ?? 'Invalid swap transaction request.',
      'VALIDATION_ERROR',
      { issues: parsed.error.issues },
    );
  }

  const { userPublicKey, inputMint, outputMint, amount, slippageBps } = parsed.data;
  const effectiveOutputMint = outputMint ?? USDC_MINT;

  if (inputMint === effectiveOutputMint) {
    return errorResponse(
      400,
      'inputMint and outputMint cannot be identical.',
      'VALIDATION_ERROR',
    );
  }

  const env = getEnv(process.env);
  if (!env.JUPITER_API_KEY) {
    return errorResponse(
      503,
      'JUPITER_API_KEY is not configured for swap transaction building.',
      'MISSING_API_KEY',
    );
  }

  const spotResult = await fetchTokenSpotPrices([SOL_MINT]);
  const solPriceUsd = spotResult.prices[SOL_MINT] ?? 0;

  try {
    const swapTx = await buildUnsignedSwapTx({
      userPublicKey,
      inputMint,
      outputMint,
      amount,
      slippageBps,
      solPriceUsd,
    });
    return NextResponse.json(swapTx, { status: 200 });
  } catch (error) {
    if (error instanceof JupiterApiError) {
      return errorResponse(
        error.statusCode,
        error.message,
        error.code,
        error.details,
      );
    }
    return errorResponse(
      502,
      error instanceof Error
        ? error.message
        : 'Upstream error while building unsigned swap transaction.',
      'UPSTREAM_ERROR',
    );
  }
}
