import {
  assessPoolDrain,
  fetchPoolOhlcv24h,
  fetchTokenInfo,
  fetchTokenMetadata,
  fetchTokenPools,
  fetchTokenSpotPrices,
} from '@/lib/coingecko';
import { getDemoTokenExitReport } from '@/lib/demo-wallets';
import { getEnv } from '@/lib/env';
import {
  assessPriceCollapse,
  buildSmartSplitResponse,
  computeFractionRawAmount,
  toPoolDrainSummary,
  usdToRawBalance,
  valuateTokenExit,
  type CurveQuoteSample,
  type SmartSplitQuoteSample,
} from '@/lib/exit-math';
import { quoteTokensBatch } from '@/lib/jupiter';
import {
  SOL_MINT,
  USDC_MINT,
  type OhlcvCandle,
  type PoolDrainSummary,
  type TokenExitReportResponse,
} from '@/lib/types';

const CURVE_FRACTIONS: readonly (10 | 25 | 50 | 75 | 100)[] = [
  10, 25, 50, 75, 100,
];
const SPLIT_COUNTS: readonly (1 | 4 | 10)[] = [1, 4, 10];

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

export async function generateTokenExitReport(params: {
  mint: string;
  positionUsd: number;
  forceRefresh?: boolean;
}): Promise<TokenExitReportResponse> {
  const { mint, positionUsd, forceRefresh = false } = params;
  const env = getEnv(process.env);

  if (!env.COINGECKO_API_KEY || !env.JUPITER_API_KEY) {
    const demoReport = getDemoTokenExitReport(mint, positionUsd);
    if (demoReport) {
      return demoReport;
    }
    throw new TokenReportError(
      'COINGECKO_API_KEY and JUPITER_API_KEY are required for live Token Mode simulation.',
      503,
      'MISSING_API_KEY',
    );
  }

  const [metaRes, spotRes, poolsRes, infoRes] = await Promise.all([
    fetchTokenMetadata(mint),
    fetchTokenSpotPrices([mint, SOL_MINT]),
    fetchTokenPools(mint),
    fetchTokenInfo(mint),
  ]);

  const spotPriceUsd =
    (spotRes.prices[mint] ?? 0) > 0
      ? spotRes.prices[mint]
      : (metaRes.metadata?.priceUsd ?? (mint === USDC_MINT ? 1 : 0));

  if (spotPriceUsd <= 0) {
    const demoReport = getDemoTokenExitReport(mint, positionUsd);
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

  const { uiBalance, rawBalance } = usdToRawBalance(
    positionUsd,
    spotPriceUsd,
    decimals,
  );

  const topPool = poolsRes.pools[0];
  const fractionRequests = CURVE_FRACTIONS.map((sellPct) => ({
    sellPct,
    amount: computeFractionRawAmount(rawBalance, sellPct),
  }));

  const [drainPair, jupiterQuotes] = await Promise.all([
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
      : quoteTokensBatch(
          fractionRequests.map((item) => ({
            inputMint: mint,
            amount: item.amount,
            solPriceUsd,
          })),
        ),
  ]);

  let primaryPool: PoolDrainSummary | undefined;
  let ohlcv24h: OhlcvCandle[] = [];
  if (drainPair) {
    const [drain, ohlcv] = drainPair;
    ohlcv24h = ohlcv.candles;
    const collapse = assessPriceCollapse({
      priceChange24hPct: drain.priceChange24hPct,
      ohlcv24h: ohlcv.candles,
    });
    primaryPool = toPoolDrainSummary({
      ...drain,
      ...collapse,
    });
  }

  const quoteByPct = new Map(
    fractionRequests.map((item, idx) => [item.sellPct, jupiterQuotes[idx]]),
  );
  const fullQuote = quoteByPct.get(100);

  const token = valuateTokenExit({
    mint,
    symbol,
    name,
    ...(logoUri ? { logoUri } : {}),
    tokenProgram: 'spl-token',
    decimals,
    rawBalance,
    uiBalance,
    spotPriceUsd,
    priceSource: 'coingecko',
    quote:
      mint === USDC_MINT
        ? {
            routeFound: true,
            outUsd: positionUsd,
            priceImpactPct: 0,
            outputMint: USDC_MINT,
          }
        : fullQuote
          ? {
              routeFound: fullQuote.routeFound,
              outUsd: fullQuote.outUsd,
              priceImpactPct: fullQuote.priceImpactPct,
              outputMint: fullQuote.outputMint,
              outAmount: fullQuote.outAmount,
              solPriceUsd,
              routeHops: fullQuote.routeHops,
            }
          : undefined,
    primaryPool,
    security: infoRes.security,
  });

  const splitToPct: Record<1 | 4 | 10, 100 | 25 | 10> = {
    1: 100,
    4: 25,
    10: 10,
  };
  const quotes: SmartSplitQuoteSample[] = SPLIT_COUNTS.map((splits) => {
    if (mint === USDC_MINT) {
      return {
        splits,
        routeFound: true,
        perChunkOutUsd: positionUsd / splits,
        priceImpactPct: 0,
      };
    }
    const q = quoteByPct.get(splitToPct[splits]);
    return {
      splits,
      routeFound: q?.routeFound ?? false,
      perChunkOutUsd: q?.outUsd ?? 0,
      priceImpactPct: q?.priceImpactPct ?? 1,
    };
  });

  const curveQuotes: CurveQuoteSample[] = fractionRequests.map((item) => {
    if (mint === USDC_MINT) {
      return {
        sellPct: item.sellPct,
        rawAmount: item.amount,
        routeFound: true,
        outUsd: positionUsd * (item.sellPct / 100),
        priceImpactPct: 0,
      };
    }
    const q = quoteByPct.get(item.sellPct);
    return {
      sellPct: item.sellPct,
      rawAmount: item.amount,
      routeFound: q?.routeFound ?? false,
      outUsd: q?.outUsd ?? 0,
      priceImpactPct: q?.priceImpactPct ?? 1,
    };
  });

  const smartSplit = buildSmartSplitResponse({
    inputMint: mint,
    rawBalance,
    decimals,
    spotPriceUsd,
    volume24hUsd: primaryPool?.volume24hUsd ?? 0,
    quotes,
    curveQuotes,
    ohlcv24h,
    priceChange24hPct: primaryPool?.priceChange24hPct,
    isDrained: primaryPool?.isDrained,
  });

  return {
    mint,
    positionUsd,
    scannedAt: new Date().toISOString(),
    dataSource: 'live',
    token,
    smartSplit,
    ...(ohlcv24h.length > 0 ? { ohlcv24h } : {}),
  };
}

export async function getTokenExitReportForCard(
  mint: string,
  positionUsd: number,
  timeoutMs = 3000,
): Promise<TokenExitReportResponse | null> {
  try {
    const report = await Promise.race([
      generateTokenExitReport({ mint, positionUsd }),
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
  return getDemoTokenExitReport(mint, positionUsd);
}
