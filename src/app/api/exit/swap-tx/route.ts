import { PublicKey } from '@solana/web3.js';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { fetchTokenSpotPrices } from '@/lib/coingecko';
import { getGuardDemoScenario } from '@/lib/demo-wallets';
import { getEnv } from '@/lib/env';
import { roundTo } from '@/lib/exit-math';
import {
  JupiterApiError,
  buildUnsignedSwapTx,
  quoteTokenExitToUsd,
} from '@/lib/jupiter';
import {
  SOL_MINT,
  USDC_MINT,
  type ApiErrorResponse,
} from '@/lib/types';

const BASE58_ADDRESS_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const QUOTE_ASSET_MINTS = new Set<string>([USDC_MINT, SOL_MINT]);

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

const swapTxRequestSchema = z
  .object({
    userPublicKey: z
      .string()
      .trim()
      .min(1, 'userPublicKey is required.')
      .refine(isValidSolanaAddress, 'Invalid Solana userPublicKey.'),
    inputMint: z
      .string()
      .trim()
      .refine(isValidSolanaAddress, 'Invalid Solana inputMint.')
      .optional(),
    outputMint: z
      .string()
      .trim()
      .refine(isValidSolanaAddress, 'Invalid Solana outputMint.')
      .optional(),
    targetMint: z
      .string()
      .trim()
      .refine(isValidSolanaAddress, 'Invalid Solana targetMint.')
      .optional(),
    inputAsset: z.enum(['USDC', 'SOL']).optional(),
    amount: z
      .string()
      .trim()
      .refine(
        isPositiveIntegerString,
        'amount must be a positive base-unit integer string.',
      )
      .optional(),
    amountRaw: z
      .string()
      .trim()
      .refine(
        isPositiveIntegerString,
        'amountRaw must be a positive base-unit integer string.',
      )
      .optional(),
    slippageBps: z
      .number()
      .int('slippageBps must be an integer.')
      .min(1, 'slippageBps must be >= 1.')
      .max(5000, 'slippageBps must be <= 5000.')
      .optional()
      .default(100),
  })
  .superRefine((data, ctx) => {
    const resolvedInputMint =
      data.inputMint ??
      (data.inputAsset === 'SOL'
        ? SOL_MINT
        : data.inputAsset === 'USDC' || data.targetMint
          ? USDC_MINT
          : undefined);
    const resolvedOutputMint = data.outputMint ?? data.targetMint ?? USDC_MINT;
    const resolvedAmount = data.amount ?? data.amountRaw;

    if (!resolvedInputMint) {
      ctx.addIssue({
        code: 'custom',
        path: ['inputMint'],
        message: 'inputMint or inputAsset is required.',
      });
    }
    if (!resolvedAmount) {
      ctx.addIssue({
        code: 'custom',
        path: ['amount'],
        message: 'amount (or amountRaw) is required.',
      });
    }
    if (
      resolvedInputMint &&
      !QUOTE_ASSET_MINTS.has(resolvedInputMint) &&
      !QUOTE_ASSET_MINTS.has(resolvedOutputMint)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['outputMint'],
        message:
          'Unsupported swap pair (either inputMint or outputMint must be USDC or SOL).',
      });
    }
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

  const { userPublicKey, slippageBps } = parsed.data;
  const inputMint =
    parsed.data.inputMint ??
    (parsed.data.inputAsset === 'SOL' ? SOL_MINT : USDC_MINT);
  const explicitOutputMint = parsed.data.outputMint ?? parsed.data.targetMint;
  const effectiveOutputMint = explicitOutputMint ?? USDC_MINT;
  const amount = (parsed.data.amount ?? parsed.data.amountRaw) as string;

  if (inputMint === effectiveOutputMint) {
    return errorResponse(
      400,
      'inputMint and outputMint cannot be identical.',
      'VALIDATION_ERROR',
    );
  }

  const isBuyMode =
    QUOTE_ASSET_MINTS.has(inputMint) &&
    !QUOTE_ASSET_MINTS.has(effectiveOutputMint);

  if (isBuyMode) {
    const demoScenario = getGuardDemoScenario(effectiveOutputMint);
    if (demoScenario?.expectedVerdict === 'TRAP_UNSELLABLE') {
      return errorResponse(
        422,
        'Blocked: target token is TRAP_UNSELLABLE — no viable exit route exists.',
        'TRAP_UNSELLABLE',
        { verdict: 'TRAP_UNSELLABLE', targetMint: effectiveOutputMint },
      );
    }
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
      outputMint: explicitOutputMint,
      amount,
      slippageBps,
      solPriceUsd,
    });

    if (isBuyMode) {
      const sellBack = await quoteTokenExitToUsd({
        inputMint: effectiveOutputMint,
        amount: swapTx.outAmount,
        solPriceUsd,
        preferredOutputMint: inputMint,
      });

      // A rate limit, timeout or 5xx on the sell-back quote proves nothing about the
      // token. Never hand out a buy whose exit could not be verified.
      if (sellBack.degradedError) {
        return errorResponse(
          503,
          'Could not verify a sell route for this token right now. No transaction was built; try again in a few seconds.',
          'SELL_CHECK_UNAVAILABLE',
          { targetMint: effectiveOutputMint, reason: sellBack.degradedError },
        );
      }

      if (!sellBack.routeFound || sellBack.trapped || sellBack.outUsd <= 0) {
        return errorResponse(
          422,
          'Blocked: target token is TRAP_UNSELLABLE — chained sell-back quote failed or exceeded 95% impact.',
          'TRAP_UNSELLABLE',
          {
            verdict: 'TRAP_UNSELLABLE',
            targetMint: effectiveOutputMint,
            exitImpactPct: sellBack.priceImpactPct,
          },
        );
      }

      if (swapTx.expectedOutUsd <= 0 && sellBack.outUsd > 0) {
        return NextResponse.json(
          {
            ...swapTx,
            expectedOutUsd: roundTo(sellBack.outUsd, 2),
          },
          { status: 200 },
        );
      }
    }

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
