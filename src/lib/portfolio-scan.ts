import { PublicKey } from '@solana/web3.js';
import {
  assessPoolDrain,
  fetchTokenInfo,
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
  type PortfolioScanTrace,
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
  const scanStart = Date.now();

  const discoverStart = Date.now();
  const discovery = await fetchWalletFungibleTokens(walletAddress);
  const discoverDurationMs = Math.max(1, Date.now() - discoverStart);
  const discovered = discovery.tokens;

  if (discovered.length === 0) {
    const emptyTrace: PortfolioScanTrace = {
      totalDurationMs: Math.max(1, Date.now() - scanStart),
      stages: [
        {
          id: 'discover',
          label: 'Discover Tokens',
          provider: 'Helius DAS',
          durationMs: discoverDurationMs,
          count: 0,
          detail: '0 fungible balances found',
          status: 'ok',
        },
        {
          id: 'pricing',
          label: 'Spot Pricing',
          provider: 'CoinGecko Onchain',
          durationMs: 0,
          count: 0,
          detail: 'Skipped (empty wallet)',
          status: 'skipped',
        },
        {
          id: 'routing',
          label: 'Exit Quotes',
          provider: 'Jupiter Swap V2',
          durationMs: 0,
          count: 0,
          detail: 'Skipped (empty wallet)',
          status: 'skipped',
        },
        {
          id: 'drain',
          label: 'Pool Drain Radar',
          provider: 'CoinGecko Pools',
          durationMs: 0,
          count: 0,
          detail: 'Skipped (empty wallet)',
          status: 'skipped',
        },
      ],
    };

    return aggregatePortfolioExitValue({
      walletAddress,
      tokens: [],
      totalFungibleTokensFound: discovery.totalFungibleTokensFound,
      dataSource: 'live',
      scanTrace: emptyTrace,
    });
  }

  const mintsToPrice = Array.from(
    new Set([...discovered.map((token) => token.mint), SOL_MINT]),
  );

  const pricingStart = Date.now();
  const spotBatch = await fetchTokenSpotPrices(mintsToPrice, { forceRefresh });
  const pricingDurationMs = Math.max(1, Date.now() - pricingStart);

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

  const drainStart = Date.now();
  let drainDurationMs = 0;
  const routingStart = Date.now();
  let routingDurationMs = 0;

  const [poolAndSecuritySummaries, quotes] = await Promise.all([
    mapWithConcurrency<
      DiscoveredFungibleToken,
      [
        string,
        PoolDrainSummary | undefined,
        Awaited<ReturnType<typeof fetchTokenInfo>>['security'],
      ]
    >(nonQuoteTokens, POOL_CONCURRENCY, async (token) => {
      const [poolRes, infoRes] = await Promise.all([
        fetchTokenPools(token.mint, { forceRefresh }),
        fetchTokenInfo(token.mint, { forceRefresh }),
      ]);
      const topPool = poolRes.pools[0];
      if (!topPool) {
        return [token.mint, undefined, infoRes.security];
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
      return [token.mint, toPoolDrainSummary(drain), infoRes.security];
    }).then((res) => {
      drainDurationMs = Math.max(1, Date.now() - drainStart);
      return res;
    }),
    quoteTokensBatch(
      quotableTokens.map((token) => ({
        inputMint: token.mint,
        amount: token.rawBalance,
        solPriceUsd,
      })),
    ).then((res) => {
      routingDurationMs = Math.max(1, Date.now() - routingStart);
      return res;
    }),
  ]);

  const poolByMint = new Map<string, PoolDrainSummary | undefined>(
    poolAndSecuritySummaries.map(([mint, pool]) => [mint, pool]),
  );
  const securityByMint = new Map(
    poolAndSecuritySummaries.map(([mint, , security]) => [mint, security]),
  );
  const quoteByMint = new Map(
    quotableTokens.map((token, index) => [token.mint, quotes[index]]),
  );

  let coingeckoPricedCount = 0;
  let heliusFallbackCount = 0;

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
      coingeckoPricedCount += 1;
    } else if (heliusPrice > 0) {
      spotPriceUsd = heliusPrice;
      priceSource = 'helius';
      heliusFallbackCount += 1;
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
            outputMint: quote.outputMint,
            outAmount: quote.outAmount,
            solPriceUsd,
            routeHops: quote.routeHops,
          }
        : undefined,
      primaryPool: poolByMint.get(token.mint),
      security: securityByMint.get(token.mint),
    });
  });

  const routedCount = quotes.filter((q) => q.routeFound && !q.trapped).length;
  const poolsFoundCount = valuedTokens.filter((t) => Boolean(t.primaryPool)).length;
  const drainedPoolsCount = valuedTokens.filter((t) => t.primaryPool?.isDrained).length;

  const scanTrace: PortfolioScanTrace = {
    totalDurationMs: Math.max(1, Date.now() - scanStart),
    stages: [
      {
        id: 'discover',
        label: 'Discover Tokens',
        provider: 'Helius DAS',
        durationMs: discoverDurationMs,
        count: discovered.length,
        detail:
          discovery.totalFungibleTokensFound > discovered.length
            ? `Top ${discovered.length} of ${discovery.totalFungibleTokensFound} balances`
            : `${discovered.length} token balance${discovered.length === 1 ? '' : 's'} loaded`,
        status: 'ok',
      },
      {
        id: 'pricing',
        label: 'Spot Pricing',
        provider:
          heliusFallbackCount > 0 ? 'CoinGecko + Helius' : 'CoinGecko Onchain',
        durationMs: pricingDurationMs,
        count: coingeckoPricedCount + heliusFallbackCount,
        detail:
          heliusFallbackCount > 0
            ? `${coingeckoPricedCount} CoinGecko · ${heliusFallbackCount} Helius fallback`
            : `${coingeckoPricedCount} spot prices fetched`,
        status: spotBatch.degraded ? 'degraded' : 'ok',
      },
      {
        id: 'routing',
        label: 'Exit Quotes',
        provider: 'Jupiter Swap V2',
        durationMs: routingDurationMs,
        count: routedCount,
        detail: `${routedCount}/${quotableTokens.length} liquid exit route${quotableTokens.length === 1 ? '' : 's'}`,
        status: quotes.some((q) => Boolean(q.degradedRateLimit || q.degradedError))
          ? 'degraded'
          : 'ok',
      },
      {
        id: 'drain',
        label: 'Pool Drain Radar',
        provider: 'CoinGecko Pools',
        durationMs: drainDurationMs,
        count: poolsFoundCount,
        detail:
          drainedPoolsCount > 0
            ? `${poolsFoundCount} pools · ${drainedPoolsCount} drained`
            : `${poolsFoundCount} primary pools checked`,
        status: 'ok',
      },
    ],
  };

  return aggregatePortfolioExitValue({
    walletAddress,
    tokens: valuedTokens,
    totalFungibleTokensFound: discovery.totalFungibleTokensFound,
    dataSource: 'live',
    scanTrace,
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
    shouldCache: (result) =>
      !result.scanTrace?.stages.some(
        (stage) => stage.id === 'routing' && stage.status === 'degraded',
      ),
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
