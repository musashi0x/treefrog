import { PublicKey } from '@solana/web3.js';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  assessPoolDrain,
  fetchTokenPools,
  fetchTokenSpotPrices,
} from '@/lib/coingecko';
import {
  getDemoPortfolioFallback,
  isDemoWalletAddress,
} from '@/lib/demo-wallets';
import { getEnv } from '@/lib/env';
import {
  aggregatePortfolioExitValue,
  toPoolDrainSummary,
  valuateTokenExit,
} from '@/lib/exit-math';
import {
  HeliusApiError,
  fetchWalletFungibleTokens,
  type DiscoveredFungibleToken,
} from '@/lib/helius';
import { mapWithConcurrency, quoteTokensBatch } from '@/lib/jupiter';
import { CACHE_TTLS, getRedisCache, portfolioKey } from '@/lib/redis';
import {
  SOL_MINT,
  USDC_MINT,
  type ApiErrorResponse,
  type PoolDrainSummary,
  type PortfolioExitValueResponse,
} from '@/lib/types';

const BASE58_ADDRESS_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const POOL_CONCURRENCY = 4;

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

async function runLivePortfolioScan(
  walletAddress: string,
  forceRefresh: boolean,
): Promise<PortfolioExitValueResponse> {
  const discovery = await fetchWalletFungibleTokens(walletAddress);
  const discovered = discovery.tokens;

  if (discovered.length === 0) {
    return aggregatePortfolioExitValue({
      walletAddress,
      tokens: [],
      totalFungibleTokensFound: discovery.totalFungibleTokensFound,
    });
  }

  const mintsToPrice = Array.from(
    new Set([...discovered.map((token) => token.mint), SOL_MINT]),
  );

  const spotBatch = await fetchTokenSpotPrices(mintsToPrice);
  const solPriceUsd = spotBatch.prices[SOL_MINT] ?? 0;

  const nonQuoteTokens = discovered.filter(
    (token) => token.mint !== USDC_MINT && token.mint !== SOL_MINT,
  );
  const quotableTokens = discovered.filter(
    (token) => token.mint !== USDC_MINT,
  );

  const [poolSummaries, quotes] = await Promise.all([
    mapWithConcurrency<DiscoveredFungibleToken, [string, PoolDrainSummary | undefined]>(
      nonQuoteTokens,
      POOL_CONCURRENCY,
      async (token) => {
        const poolRes = await fetchTokenPools(token.mint);
        const topPool = poolRes.pools[0];
        if (!topPool) {
          return [token.mint, undefined];
        }
        const drain = await assessPoolDrain({
          poolAddress: topPool.poolAddress,
          dex: topPool.dex,
          reserveInUsd: topPool.reserveInUsd,
          volume24hUsd: topPool.volume24hUsd,
          forceRefresh,
        });
        return [token.mint, toPoolDrainSummary(drain)];
      },
    ),
    quoteTokensBatch(
      quotableTokens.map((token) => ({
        inputMint: token.mint,
        amount: token.rawBalance,
        solPriceUsd,
      })),
    ),
  ]);

  const poolByMint = new Map<string, PoolDrainSummary | undefined>(poolSummaries);
  const quoteByMint = new Map(
    quotableTokens.map((token, index) => [token.mint, quotes[index]]),
  );

  const valuedTokens = discovered.map((token) => {
    const spotPriceUsd = spotBatch.prices[token.mint] ?? 0;
    const quote = quoteByMint.get(token.mint);

    return valuateTokenExit({
      mint: token.mint,
      symbol: token.symbol,
      name: token.name,
      logoUri: token.logoUri,
      tokenProgram: token.tokenProgram,
      decimals: token.decimals,
      rawBalance: token.rawBalance,
      uiBalance: token.uiBalance,
      spotPriceUsd,
      quote: quote
        ? {
            routeFound: quote.routeFound,
            outUsd: quote.outUsd,
            priceImpactPct: quote.priceImpactPct,
          }
        : undefined,
      primaryPool: poolByMint.get(token.mint),
    });
  });

  return aggregatePortfolioExitValue({
    walletAddress,
    tokens: valuedTokens,
    totalFungibleTokensFound: discovery.totalFungibleTokensFound,
  });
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
  const env = getEnv(process.env);
  const isDemoWallet = isDemoWalletAddress(walletAddress);
  const cache = getRedisCache();

  if (!env.HELIUS_API_KEY && !isDemoWallet) {
    return errorResponse(
      503,
      'HELIUS_API_KEY is not configured for live wallet discovery.',
      'MISSING_API_KEY',
    );
  }

  try {
    const flight = await cache.withSingleFlight<PortfolioExitValueResponse>({
      cacheKey: portfolioKey(walletAddress),
      ttlSeconds: CACHE_TTLS.portfolio,
      forceRefresh,
      fetcher: async () => {
        if (!env.HELIUS_API_KEY) {
          const demoFallback = getDemoPortfolioFallback(walletAddress);
          if (!demoFallback) {
            throw new HeliusApiError(
              'HELIUS_API_KEY is not configured for live wallet discovery.',
              'MISSING_API_KEY',
              503,
            );
          }
          return demoFallback;
        }

        try {
          const live = await runLivePortfolioScan(walletAddress, forceRefresh);
          if (isDemoWallet && live.tokens.length === 0) {
            return getDemoPortfolioFallback(walletAddress) ?? live;
          }
          return live;
        } catch (error) {
          if (isDemoWallet) {
            const demoFallback = getDemoPortfolioFallback(walletAddress);
            if (demoFallback) {
              return demoFallback;
            }
          }
          throw error;
        }
      },
    });

    const payload: PortfolioExitValueResponse = {
      ...flight.value,
      cacheHit: flight.cacheHit,
      degradedCache: flight.degradedCache,
    };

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
