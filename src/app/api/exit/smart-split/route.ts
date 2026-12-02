import { PublicKey } from '@solana/web3.js';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { fetchTokenSpotPrices } from '@/lib/coingecko';
import { getDemoSmartSplitFallback } from '@/lib/demo-wallets';
import { getEnv } from '@/lib/env';
import {
  buildSmartSplitResponse,
  computeSplitChunkRawAmount,
  type SmartSplitQuoteSample,
} from '@/lib/exit-math';
import { quoteTokensBatch } from '@/lib/jupiter';
import {
  SOL_MINT,
  USDC_MINT,
  type ApiErrorResponse,
} from '@/lib/types';

const BASE58_ADDRESS_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SPLIT_COUNTS: readonly (1 | 4 | 10)[] = [1, 4, 10];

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

const smartSplitRequestSchema = z.object({
  inputMint: z
    .string()
    .trim()
    .min(1, 'inputMint is required.')
    .refine(isValidSolanaAddress, 'Invalid Solana inputMint address.'),
  decimals: z
    .number()
    .int('decimals must be an integer.')
    .min(0, 'decimals cannot be negative.')
    .max(18, 'decimals must be <= 18.'),
  rawBalance: z
    .string()
    .trim()
    .refine(
      isPositiveIntegerString,
      'rawBalance must be a positive base-unit integer string.',
    ),
  spotPriceUsd: z
    .number()
    .finite('spotPriceUsd must be a finite number.')
    .min(0, 'spotPriceUsd cannot be negative.'),
  poolAddress: z
    .string()
    .trim()
    .refine(
      (val) => val.length === 0 || isValidSolanaAddress(val),
      'Invalid Solana poolAddress.',
    )
    .optional(),
  volume24hUsd: z
    .number()
    .finite('volume24hUsd must be a finite number.'),
  reserveInUsd: z
    .number()
    .finite('reserveInUsd must be a finite number.')
    .min(0, 'reserveInUsd cannot be negative.')
    .optional(),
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

  const parsed = smartSplitRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return errorResponse(
      400,
      firstIssue?.message ?? 'Invalid Smart Split simulation payload.',
      'VALIDATION_ERROR',
      { issues: parsed.error.issues },
    );
  }

  const req = parsed.data;
  const env = getEnv(process.env);

  if (req.inputMint === USDC_MINT) {
    const uiBalance = Number(BigInt(req.rawBalance)) / 10 ** req.decimals;
    const totalUsd = uiBalance * Math.max(0, req.spotPriceUsd || 1);
    const quotes: SmartSplitQuoteSample[] = SPLIT_COUNTS.map((splits) => ({
      splits,
      routeFound: true,
      perChunkOutUsd: totalUsd / splits,
      priceImpactPct: 0,
    }));
    return NextResponse.json(
      buildSmartSplitResponse({
        inputMint: req.inputMint,
        rawBalance: req.rawBalance,
        decimals: req.decimals,
        spotPriceUsd: req.spotPriceUsd || 1,
        volume24hUsd: req.volume24hUsd,
        quotes,
      }),
      { status: 200 },
    );
  }

  if (!env.JUPITER_API_KEY) {
    const demoFallback = getDemoSmartSplitFallback(req);
    if (demoFallback) {
      return NextResponse.json(demoFallback, { status: 200 });
    }
    return errorResponse(
      503,
      'JUPITER_API_KEY is not configured for live Smart Split quoting.',
      'MISSING_API_KEY',
    );
  }

  const spotResult = await fetchTokenSpotPrices([SOL_MINT]);
  const solPriceUsd = spotResult.prices[SOL_MINT] ?? 0;

  const chunkRequests = SPLIT_COUNTS.map((splits) => ({
    splits,
    amount: computeSplitChunkRawAmount(req.rawBalance, splits),
  }));

  const jupiterQuotes = await quoteTokensBatch(
    chunkRequests.map((item) => ({
      inputMint: req.inputMint,
      amount: item.amount,
      solPriceUsd,
    })),
  );

  const anyRoute = jupiterQuotes.some((q) => q.routeFound && !q.trapped);
  if (!anyRoute) {
    const demoFallback = getDemoSmartSplitFallback(req);
    if (demoFallback) {
      return NextResponse.json(demoFallback, { status: 200 });
    }
  }

  const quotes: SmartSplitQuoteSample[] = chunkRequests.map((item, idx) => {
    const quote = jupiterQuotes[idx];
    return {
      splits: item.splits,
      routeFound: quote?.routeFound ?? false,
      perChunkOutUsd: quote?.outUsd ?? 0,
      priceImpactPct: quote?.priceImpactPct ?? 1,
    };
  });

  return NextResponse.json(
    buildSmartSplitResponse({
      inputMint: req.inputMint,
      rawBalance: req.rawBalance,
      decimals: req.decimals,
      spotPriceUsd: req.spotPriceUsd,
      volume24hUsd: req.volume24hUsd,
      quotes,
    }),
    { status: 200 },
  );
}
