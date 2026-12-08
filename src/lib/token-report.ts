import {
  assessPoolDrain,
  fetchPoolOhlcv24h,
  fetchTokenInfo,
  fetchTokenMetadata,
  fetchTokenPools,
  fetchTokenSpotPrices,
} from '@/lib/coingecko';
import { getDemoTokenGuardReport } from '@/lib/demo-wallets';
import { getEnv } from '@/lib/env';
import {
  assessPriceCollapse,
  buildSmartSplitEntryPlan,
  classifyTrapVerdict,
  computeCombinedBagImpact,
  computeExitRiskAssessment,
  computeLpDrainStressSummary,
  computeMaxSafeBuyThresholds,
  computeRoundTripQuotePoint,
  roundTo,
  toPoolDrainSummary,
} from '@/lib/exit-math';
import { anchorCurvePoints, buildCurveSampleSizes } from '@/lib/guard-curve';
import { fetchWalletFungibleTokens } from '@/lib/helius';
import { quoteRoundTripsWithRetry } from '@/lib/guard-quotes';
import { quoteTokenExitToUsd } from '@/lib/jupiter';
import { getRedisCache } from '@/lib/redis';
import {
  SOL_MINT,
  USDC_MINT,
  type CombinedBagImpact,
  type DrainRadarResponse,
  type GuardCalcTrace,
  type OhlcvCandle,
  type PoolDrainSummary,
  type RoundTripQuotePoint,
  type TokenGuardReportResponse,
} from '@/lib/types';

const GUARD_REPORT_TTL_SECONDS = 30;

export class TokenReportError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = 'TokenReportError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * A quote lost to a rate limit, timeout or 5xx says nothing about the token.
 * Fail the report (retryable, never cached) instead of reporting it as a trap.
 */
function quoteUnavailableError(): TokenReportError {
  return new TokenReportError(
    'Jupiter quotes are temporarily unavailable. Try again in a few seconds.',
    503,
    'QUOTE_UNAVAILABLE',
  );
}

function guardReportCacheKey(
  mint: string,
  buyUsd: number,
  walletAddress?: string,
): string {
  const cents = Math.round(buyUsd * 100);
  const walletTag = walletAddress?.trim() || 'anon';
  return `guard:report:v1:${mint}:${cents}:${walletTag}`;
}

function rawAmountToUi(rawAmount: string, decimals: number): number {
  try {
    const raw = BigInt(rawAmount);
    if (raw <= 0n) return 0;
    const safeDecimals = Math.min(18, Math.max(0, Math.round(decimals)));
    const ui = Number(raw) / 10 ** safeDecimals;
    return Number.isFinite(ui) ? roundTo(ui, Math.min(9, Math.max(4, safeDecimals))) : 0;
  } catch {
    return 0;
  }
}

async function computeLiveTokenGuardReport(params: {
  mint: string;
  buyUsd: number;
  walletAddress?: string;
  forceRefresh?: boolean;
}): Promise<TokenGuardReportResponse> {
  const { mint, buyUsd, walletAddress, forceRefresh = false } = params;
  const env = getEnv(process.env);
  const normalizedWallet = walletAddress?.trim() || undefined;

  const [metaRes, spotRes, poolsRes, infoRes, walletDiscovery] =
    await Promise.all([
      fetchTokenMetadata(mint),
      fetchTokenSpotPrices([mint, SOL_MINT]),
      fetchTokenPools(mint),
      fetchTokenInfo(mint),
      normalizedWallet && env.HELIUS_API_KEY
        ? fetchWalletFungibleTokens(normalizedWallet).catch(() => null)
        : Promise.resolve(null),
    ]);

  const spotPriceUsd =
    (spotRes.prices[mint] ?? 0) > 0
      ? spotRes.prices[mint]
      : (metaRes.metadata?.priceUsd ?? (mint === USDC_MINT ? 1 : 0));

  if (spotPriceUsd <= 0) {
    const demoReport = getDemoTokenGuardReport(mint, buyUsd, normalizedWallet);
    if (demoReport) {
      return demoReport;
    }
    throw new TokenReportError(
      'Could not resolve a live CoinGecko spot price for this Solana token.',
      404,
      'TOKEN_PRICE_UNAVAILABLE',
    );
  }

  const decimals = metaRes.metadata?.decimals ?? (mint === SOL_MINT ? 9 : 6);
  const symbol =
    metaRes.metadata?.symbol ||
    (mint === USDC_MINT ? 'USDC' : mint === SOL_MINT ? 'SOL' : mint.slice(0, 6));
  const name = metaRes.metadata?.name || symbol;
  const logoUri = metaRes.metadata?.logoUri;
  const solPriceUsd = spotRes.prices[SOL_MINT] ?? 0;
  const topPool = poolsRes.pools[0];

  const sampleSizes = buildCurveSampleSizes(buyUsd);
  const quotedAt = new Date().toISOString();

  const [drainPair, roundTripQuotes] = await Promise.all([
    topPool
      ? Promise.all([
          assessPoolDrain({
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
          }),
          fetchPoolOhlcv24h(topPool.poolAddress, { forceRefresh }),
        ])
      : Promise.resolve(null),
    mint === USDC_MINT
      ? Promise.resolve([])
      : quoteRoundTripsWithRetry(
          sampleSizes.map((size) => ({
            mint,
            buyUsd: size,
            solPriceUsd,
          })),
        ).then((batch) => {
          if (batch.unavailable) throw quoteUnavailableError();
          return batch.quotes;
        }),
  ]);

  let primaryPool: PoolDrainSummary | undefined;
  let drainRadar: DrainRadarResponse | undefined;
  let ohlcv24h: OhlcvCandle[] = [];
  if (drainPair) {
    const [drain, ohlcv] = drainPair;
    ohlcv24h = ohlcv.candles;
    const collapse = assessPriceCollapse({
      priceChange24hPct: drain.priceChange24hPct,
      ohlcv24h: ohlcv.candles,
    });
    drainRadar = {
      ...drain,
      ...collapse,
      ...(ohlcv.candles.length > 0 ? { ohlcv24h: ohlcv.candles } : {}),
    };
    primaryPool = toPoolDrainSummary(drainRadar);
  }

  const curve: RoundTripQuotePoint[] = sampleSizes.map((sizeUsd, idx) => {
    if (mint === USDC_MINT) {
      const rawUsdc = Math.max(1, Math.round(sizeUsd * 1e6)).toString();
      return computeRoundTripQuotePoint({
        buyUsd: sizeUsd,
        buyRouteAvailable: true,
        sellRouteAvailable: true,
        tokenOutRaw: rawUsdc,
        tokenOutUi: roundTo(sizeUsd, 2),
        entryImpactFraction: 0,
        exitImpactFraction: 0,
        sellProceedsUsd: sizeUsd,
        quoteAsset: 'USDC',
      });
    }

    const rt = roundTripQuotes[idx];
    if (!rt) {
      return computeRoundTripQuotePoint({
        buyUsd: sizeUsd,
        buyRouteAvailable: false,
        sellRouteAvailable: false,
        tokenOutRaw: '0',
        tokenOutUi: 0,
        entryImpactFraction: 1,
        exitImpactFraction: 1,
        sellProceedsUsd: 0,
        quoteAsset: 'USDC',
      });
    }

    return computeRoundTripQuotePoint({
      buyUsd: sizeUsd,
      buyRouteAvailable: rt.buyRouteFound,
      sellRouteAvailable: rt.sellRouteFound && !rt.unsellable,
      tokenOutRaw: rt.buyOutAmount,
      tokenOutUi: rawAmountToUi(rt.buyOutAmount, decimals),
      entryImpactFraction: rt.entryImpactPct,
      exitImpactFraction: rt.exitImpactPct,
      sellProceedsUsd: rt.sellOutUsd,
      quoteAsset: rt.legAsset,
      buyHops: rt.buyRouteHops,
      sellHops: rt.sellRouteHops,
    });
  });

  // Find the curve point matching the requested buyUsd
  const targetRounded = roundTo(buyUsd, 2);
  let quote = curve[0];
  let quoteIdx = 0;
  let bestDiff = Number.POSITIVE_INFINITY;
  curve.forEach((pt, idx) => {
    const diff = Math.abs(pt.buyUsd - targetRounded);
    if (diff < bestDiff) {
      bestDiff = diff;
      quote = pt;
      quoteIdx = idx;
    }
  });
  const selectedRt = roundTripQuotes[quoteIdx];
  const sellOutRaw =
    mint === USDC_MINT
      ? quote.tokenOutRaw
      : selectedRt && !quote.trapped
        ? selectedRt.sellOutAmount
        : undefined;
  const calcTrace: GuardCalcTrace = {
    quotedAt,
    ...(solPriceUsd > 0 ? { solPriceUsd } : {}),
    ...(sellOutRaw ? { sellOutRaw } : {}),
  };

  const maxSafeBuy = computeMaxSafeBuyThresholds(anchorCurvePoints(curve));

  // Optional connected-wallet combined-bag impact via Helius
  let combinedBag: CombinedBagImpact | undefined;
  if (normalizedWallet && walletDiscovery) {
    const holding = walletDiscovery.tokens.find((t) => t.mint === mint);
    if (holding) {
      let existingRaw = 0n;
      try {
        existingRaw = BigInt(holding.rawBalance);
      } catch {
        existingRaw = 0n;
      }
      if (existingRaw > 0n) {
        const existingValueUsd = holding.uiBalance * spotPriceUsd;
        const buyOutRaw = BigInt(quote.tokenOutRaw || '0');
        const combinedRaw = (existingRaw + buyOutRaw).toString();
        const combinedSell =
          mint === USDC_MINT
            ? {
                routeFound: true,
                outUsd: existingValueUsd + buyUsd,
                priceImpactPct: 0,
              }
            : await quoteTokenExitToUsd({
                inputMint: mint,
                amount: combinedRaw,
                solPriceUsd,
                preferredOutputMint:
                  quote.quoteAsset === 'SOL' ? SOL_MINT : USDC_MINT,
              });
        if ('degradedError' in combinedSell && combinedSell.degradedError) {
          throw quoteUnavailableError();
        }

        combinedBag = computeCombinedBagImpact({
          walletAddress: normalizedWallet,
          existingRawBalance: holding.rawBalance,
          existingUiBalance: holding.uiBalance,
          existingValueUsd,
          newBuyUsd: buyUsd,
          standaloneQuote: quote,
          combinedSellRouteAvailable: combinedSell.routeFound,
          combinedSellProceedsUsd: combinedSell.outUsd,
          combinedExitImpactFraction: combinedSell.priceImpactPct,
          maxSafeBuy5PctUsd: maxSafeBuy.at5Pct.maxBuyUsd,
        });
      }
    }
  }

  const {
    verdict,
    label: verdictLabel,
    reasons: verdictReasons,
  } = classifyTrapVerdict({
    quote,
    primaryPool,
    security: infoRes.security ?? undefined,
    combinedBag,
  });

  const lpDrainStress = computeLpDrainStressSummary({
    positionUsd: buyUsd,
    baselineReserveUsd: primaryPool?.reserveInUsd,
    quote,
  });

  const riskAssessment = computeExitRiskAssessment({
    primaryPool,
    security: infoRes.security ?? undefined,
    priceImpactPct: quote.exitImpactPct / 100,
    routeFound: quote.sellRouteAvailable,
    status:
      verdict === 'TRAP_UNSELLABLE'
        ? 'ILLIQUID_TRAPPED'
        : quote.exitImpactPct >= 20
          ? 'HIGH_IMPACT'
          : 'LIQUID',
  });

  const smartSplitEntry = buildSmartSplitEntryPlan({
    targetBuyUsd: buyUsd,
    safeBuyUsd: maxSafeBuy.recommendedMaxBuyUsd,
    verdict,
    volume24hUsd: primaryPool?.volume24hUsd ?? 0,
    curve,
  });

  const exceedsSafeBuy5Pct =
    verdict === 'TRAP_UNSELLABLE' ||
    (!maxSafeBuy.at5Pct.exceedsSampledMax && buyUsd > maxSafeBuy.at5Pct.maxBuyUsd);

  return {
    mint,
    buyUsd: roundTo(buyUsd, 2),
    scannedAt: new Date().toISOString(),
    cacheHit: false,
    dataSource: 'live',
    token: {
      mint,
      symbol,
      name,
      ...(logoUri ? { logoUri } : {}),
      tokenProgram: 'spl-token',
      decimals,
      spotPriceUsd,
      priceSource: 'coingecko',
    },
    quote,
    curve,
    maxSafeBuy,
    verdict,
    verdictLabel,
    verdictReasons,
    exceedsSafeBuy5Pct,
    ...(primaryPool ? { primaryPool } : {}),
    ...(drainRadar ? { drainRadar } : {}),
    lpDrainStress,
    riskAssessment,
    smartSplitEntry,
    ...(combinedBag ? { combinedBag } : {}),
    ...(ohlcv24h.length > 0 ? { ohlcv24h } : {}),
    calcTrace,
  };
}

export async function generateTokenGuardReport(params: {
  mint: string;
  buyUsd: number;
  walletAddress?: string;
  forceRefresh?: boolean;
}): Promise<TokenGuardReportResponse> {
  const { mint, buyUsd, walletAddress, forceRefresh = false } = params;
  const env = getEnv(process.env);
  const normalizedWallet = walletAddress?.trim() || undefined;

  if (!env.COINGECKO_API_KEY || !env.JUPITER_API_KEY) {
    const demoReport = getDemoTokenGuardReport(mint, buyUsd, normalizedWallet);
    if (demoReport) {
      return demoReport;
    }
    throw new TokenReportError(
      'COINGECKO_API_KEY and JUPITER_API_KEY are required for live Treefrog Guard simulation.',
      503,
      'MISSING_API_KEY',
    );
  }

  const cache = getRedisCache();
  const cacheKey = guardReportCacheKey(mint, buyUsd, normalizedWallet);

  const result = await cache.withSingleFlight<TokenGuardReportResponse>({
    cacheKey,
    ttlSeconds: GUARD_REPORT_TTL_SECONDS,
    forceRefresh,
    shouldCache: (report) => report.dataSource === 'live',
    fetcher: () =>
      computeLiveTokenGuardReport({
        mint,
        buyUsd,
        walletAddress: normalizedWallet,
        forceRefresh,
      }),
  });

  return {
    ...result.value,
    cacheHit: result.cacheHit,
  };
}

export async function getTokenGuardReportForCard(
  mint: string,
  buyUsd: number,
  timeoutMs = 3000,
): Promise<TokenGuardReportResponse | null> {
  try {
    const report = await Promise.race([
      generateTokenGuardReport({ mint, buyUsd }),
      new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), timeoutMs),
      ),
    ]);
    if (report) {
      return report;
    }
  } catch {
    // Fall through to demo fallback
  }
  return getDemoTokenGuardReport(mint, buyUsd);
}
