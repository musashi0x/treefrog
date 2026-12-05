import { PublicKey } from '@solana/web3.js';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { fetchPoolOhlcv24h, fetchTokenSpotPrices } from '@/lib/coingecko';
import { getDemoSmartSplitFallback } from '@/lib/demo-wallets';
import { getEnv } from '@/lib/env';
import {
  buildSmartSplitResponse,
  computeFractionRawAmount,
  type CurveQuoteSample,
  type SmartSplitQuoteSample,
} from '@/lib/exit-math';
import { quoteTokensBatch } from '@/lib/jupiter';
import { CACHE_TTLS, getRedisCache, smartSplitKey } from '@/lib/redis';
import {
  SOL_MINT,
  USDC_MINT,
  type ApiErrorResponse,
  type SmartSplitResponse,
} from '@/lib/types';

const BASE58_ADDRESS_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SPLIT_COUNTS: readonly (1 | 4 | 10)[] = [1, 4, 10];
const CURVE_FRACTIONS: readonly (10 | 25 | 50 | 75 | 100)[] = [
  10, 25, 50, 75, 100,
];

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
  priceChange24hPct: z
    .number()
    .finite('priceChange24hPct must be a finite number.')
    .optional(),
  isDrained: z.boolean().optional(),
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
    const curveQuotes: CurveQuoteSample[] = CURVE_FRACTIONS.map((sellPct) => ({
      sellPct,
      rawAmount: computeFractionRawAmount(req.rawBalance, sellPct),
      routeFound: true,
      outUsd: totalUsd * (sellPct / 100),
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
        curveQuotes,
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

  const cache = getRedisCache();
  const variant = [
    req.poolAddress ?? '',
    req.isDrained ? '1' : '0',
    Math.round(req.volume24hUsd),
    req.priceChange24hPct !== undefined ? req.priceChange24hPct.toFixed(2) : '',
    req.spotPriceUsd.toPrecision(6),
    req.decimals,
  ].join(':');

  try {
    const flight = await cache.withSingleFlight<SmartSplitResponse>({
      cacheKey: smartSplitKey(req.inputMint, req.rawBalance, variant),
      ttlSeconds: CACHE_TTLS.smartSplit,
      fetcher: async () => {
        const [spotResult, ohlcvResult] = await Promise.all([
          fetchTokenSpotPrices([SOL_MINT]),
          req.poolAddress
            ? fetchPoolOhlcv24h(req.poolAddress)
            : Promise.resolve({ candles: [], cacheHit: false, degraded: false }),
        ]);
        const solPriceUsd = spotResult.prices[SOL_MINT] ?? 0;

        const fractionRequests = CURVE_FRACTIONS.map((sellPct) => ({
          sellPct,
          amount: computeFractionRawAmount(req.rawBalance, sellPct),
        }));

        const jupiterQuotes = await quoteTokensBatch(
          fractionRequests.map((item) => ({
            inputMint: req.inputMint,
            amount: item.amount,
            solPriceUsd,
          })),
        );

        const anyRoute = jupiterQuotes.some((q) => q.routeFound && !q.trapped);
        if (!anyRoute) {
          const demoFallback = getDemoSmartSplitFallback(req);
          if (demoFallback) {
            return demoFallback;
          }
        }

        const quoteByPct = new Map(
          fractionRequests.map((item, idx) => [item.sellPct, jupiterQuotes[idx]]),
        );

        const splitToPct: Record<1 | 4 | 10, 100 | 25 | 10> = {
          1: 100,
          4: 25,
          10: 10,
        };

        const quotes: SmartSplitQuoteSample[] = SPLIT_COUNTS.map((splits) => {
          const quote = quoteByPct.get(splitToPct[splits]);
          return {
            splits,
            routeFound: quote?.routeFound ?? false,
            perChunkOutUsd: quote?.outUsd ?? 0,
            priceImpactPct: quote?.priceImpactPct ?? 1,
          };
        });

        const curveQuotes: CurveQuoteSample[] = fractionRequests.map((item) => {
          const quote = quoteByPct.get(item.sellPct);
          return {
            sellPct: item.sellPct,
            rawAmount: item.amount,
            routeFound: quote?.routeFound ?? false,
            outUsd: quote?.outUsd ?? 0,
            priceImpactPct: quote?.priceImpactPct ?? 1,
          };
        });

        return buildSmartSplitResponse({
          inputMint: req.inputMint,
          rawBalance: req.rawBalance,
          decimals: req.decimals,
          spotPriceUsd: req.spotPriceUsd,
          volume24hUsd: req.volume24hUsd,
          quotes,
          curveQuotes,
          ohlcv24h: ohlcvResult.candles,
          priceChange24hPct: req.priceChange24hPct,
          isDrained: req.isDrained,
        });
      },
    });

    return NextResponse.json(
      {
        ...flight.value,
        cacheHit: flight.cacheHit,
      } satisfies SmartSplitResponse,
      { status: 200 },
    );
  } catch (error) {
    return errorResponse(
      502,
      error instanceof Error
        ? error.message
        : 'Upstream error while simulating Smart Split options.',
      'UPSTREAM_ERROR',
    );
  }
}
