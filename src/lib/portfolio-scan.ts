import { PublicKey } from '@solana/web3.js';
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
  type PoolDrainSummary,
  type PortfolioExitValueResponse,
  type TokenPriceSource,
} from '@/lib/types';

const BASE58_ADDRESS_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const POOL_CONCURRENCY = 4;

export function isValidSolanaAddress(value: string): boolean {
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

export async function runLivePortfolioScan(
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
      dataSource: 'live',
    });
  }

  const mintsToPrice = Array.from(
    new Set([...discovered.map((token) => token.mint), SOL_MINT]),
  );

  const spotBatch = await fetchTokenSpotPrices(mintsToPrice);
  const nativeSolToken = discovered.find((token) => token.mint === SOL_MINT);
  const coingeckoSolPrice = spotBatch.prices[SOL_MINT] ?? 0;
  const solPriceUsd =
    coingeckoSolPrice > 0
      ? coingeckoSolPrice
      : nativeSolToken?.heliusPriceUsd && nativeSolToken.heliusPriceUsd > 0
        ? nativeSolToken.heliusPriceUsd
        : 0;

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
          poolCreatedAt: topPool.poolCreatedAt,
          priceChange24hPct: topPool.priceChange24hPct,
          txns24hBuys: topPool.txns24hBuys,
          txns24hSells: topPool.txns24hSells,
          fdvUsd: topPool.fdvUsd,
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
    const cgPrice = spotBatch.prices[token.mint] ?? 0;
    const heliusPrice =
      token.heliusPriceUsd !== undefined &&
      Number.isFinite(token.heliusPriceUsd) &&
      token.heliusPriceUsd > 0
        ? token.heliusPriceUsd
        : 0;

    let spotPriceUsd = 0;
    let priceSource: TokenPriceSource = 'none';
    if (cgPrice > 0) {
      spotPriceUsd = cgPrice;
      priceSource = 'coingecko';
    } else if (heliusPrice > 0) {
      spotPriceUsd = heliusPrice;
      priceSource = 'helius';
    }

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
      priceSource,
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
    dataSource: 'live',
  });
}

export async function getPortfolioExitValue(
  walletAddress: string,
  options: { forceRefresh?: boolean } = {},
): Promise<PortfolioExitValueResponse> {
  const forceRefresh = options.forceRefresh ?? false;
  const env = getEnv(process.env);
  const isDemoWallet = isDemoWalletAddress(walletAddress);
  const cache = getRedisCache();

  if (!env.HELIUS_API_KEY && !isDemoWallet) {
    throw new HeliusApiError(
      'HELIUS_API_KEY is not configured for live wallet discovery.',
      'MISSING_API_KEY',
      503,
    );
  }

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

  return {
    ...flight.value,
    cacheHit: flight.cacheHit,
    degradedCache: flight.degradedCache,
  };
}

/**
 * Resolves portfolio summary for /api/og and Server Component unfurls.
 * Uses cached portfolio first, otherwise races a bounded live scan (<= timeoutMs).
 */
export async function getPortfolioForShareCard(
  walletAddress: string,
  timeoutMs = 3000,
): Promise<PortfolioExitValueResponse | null> {
  const trimmed = walletAddress.trim();
  if (!isValidSolanaAddress(trimmed)) {
    return null;
  }

  const cache = getRedisCache();
  const cached = await cache.getWithStatus<PortfolioExitValueResponse>(
    portfolioKey(trimmed),
  );
  if (cached.value) {
    return {
      ...cached.value,
      cacheHit: true,
      degradedCache: cached.degraded,
    };
  }

  const env = getEnv(process.env);
  if (!env.HELIUS_API_KEY) {
    return getDemoPortfolioFallback(trimmed);
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const scanPromise = getPortfolioExitValue(trimmed, { forceRefresh: false });
    const timeoutPromise = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    const result = await Promise.race([scanPromise, timeoutPromise]);
    if (result) {
      return result;
    }
    return getDemoPortfolioFallback(trimmed);
  } catch {
    return getDemoPortfolioFallback(trimmed);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
