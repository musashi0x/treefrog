import { TERMS } from './copy';
import {
  SOL_MINT,
  TRAPPED_PRICE_IMPACT_THRESHOLD,
  USDC_MINT,
  type DrainRadarResponse,
  type ExitCurvePoint,
  type PoolDrainSummary,
  type PortfolioDataSource,
  type PortfolioExitValueResponse,
  type PortfolioScanTrace,
  type SmartSplitOption,
  type SmartSplitResponse,
  type SwapRouteHop,
  type TokenExitBreakdown,
  type TokenLiquidityStatus,
  type TokenPriceSource,
  type TokenQuoteTrace,
} from './types';

export interface TokenExitQuoteInput {
  routeFound: boolean;
  outUsd: number;
  priceImpactPct: number;
  outputMint?: string;
  outAmount?: string;
  solPriceUsd?: number;
  routeHops?: SwapRouteHop[];
}

export interface TokenExitValuationInput {
  mint: string;
  symbol: string;
  name: string;
  logoUri?: string;
  tokenProgram: 'spl-token' | 'token-2022';
  decimals: number;
  rawBalance: string;
  uiBalance: number;
  spotPriceUsd: number;
  priceSource?: TokenPriceSource;
  quote?: TokenExitQuoteInput;
  primaryPool?: PoolDrainSummary;
}

export interface SmartSplitQuoteSample {
  splits: 1 | 4 | 10;
  routeFound: boolean;
  perChunkOutUsd: number;
  priceImpactPct: number;
}

export interface CurveQuoteSample {
  sellPct: 10 | 25 | 50 | 75 | 100;
  rawAmount: string;
  routeFound: boolean;
  outUsd: number;
  priceImpactPct: number;
}

export interface AmmCurveSparklinePoint {
  sellPct: 10 | 25 | 50 | 75 | 100;
  impactPct: number;
  proceedsPct: number;
}

export function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function computePaperValueUsd(
  uiBalance: number,
  spotPriceUsd: number,
): number {
  if (
    !Number.isFinite(uiBalance) ||
    !Number.isFinite(spotPriceUsd) ||
    uiBalance <= 0 ||
    spotPriceUsd <= 0
  ) {
    return 0;
  }
  return roundTo(uiBalance * spotPriceUsd, 4);
}

export function computeLiquidityHaircutPct(
  paperValueUsd: number,
  realExitValueUsd: number,
): number {
  if (!Number.isFinite(paperValueUsd) || paperValueUsd <= 0) {
    return 0;
  }
  const safeReal = Number.isFinite(realExitValueUsd)
    ? Math.max(0, realExitValueUsd)
    : 0;
  const rawPct = ((paperValueUsd - safeReal) / paperValueUsd) * 100;
  return roundTo(rawPct, 1);
}

export function isTrappedExit(
  routeFound: boolean,
  priceImpactPct: number,
): boolean {
  if (!routeFound) {
    return true;
  }
  if (!Number.isFinite(priceImpactPct)) {
    return true;
  }
  return priceImpactPct > TRAPPED_PRICE_IMPACT_THRESHOLD;
}

export function valuateTokenExit(
  input: TokenExitValuationInput,
): TokenExitBreakdown {
  const safeSpotPrice =
    Number.isFinite(input.spotPriceUsd) && input.spotPriceUsd > 0
      ? input.spotPriceUsd
      : 0;
  const safeUiBalance =
    Number.isFinite(input.uiBalance) && input.uiBalance > 0
      ? input.uiBalance
      : 0;

  const paperValueUsd = computePaperValueUsd(safeUiBalance, safeSpotPrice);

  let realExitValueUsd = 0;
  let priceImpactPct = 0;
  let routeFound = false;
  let status: TokenLiquidityStatus = 'ILLIQUID_TRAPPED';
  let statusLabel = 'Trapped / No Route';
  let quoteTrace: TokenQuoteTrace;

  if (input.mint === USDC_MINT) {
    realExitValueUsd = paperValueUsd;
    priceImpactPct = 0;
    routeFound = true;
    status = 'LIQUID';
    statusLabel = 'Liquid';
    quoteTrace = {
      outputMint: USDC_MINT,
      outputSymbol: 'USDC',
      outAmountRaw: input.rawBalance,
      hops: [],
      source: 'usdc_direct',
    };
  } else if (input.mint === SOL_MINT) {
    const quote = input.quote;
    if (
      quote &&
      quote.routeFound &&
      Number.isFinite(quote.priceImpactPct) &&
      quote.priceImpactPct <= TRAPPED_PRICE_IMPACT_THRESHOLD
    ) {
      realExitValueUsd = Math.max(0, roundTo(quote.outUsd, 4));
      priceImpactPct = Math.max(0, roundTo(quote.priceImpactPct, 6));
      quoteTrace = {
        outputMint: quote.outputMint ?? USDC_MINT,
        outputSymbol: quote.outputMint === SOL_MINT ? 'SOL' : 'USDC',
        ...(quote.outAmount ? { outAmountRaw: quote.outAmount } : {}),
        ...(quote.solPriceUsd ? { solPriceUsd: quote.solPriceUsd } : {}),
        hops: (quote.routeHops ?? []).map((hop) => ({
          ...hop,
          inputSymbol: hop.inputMint === input.mint ? input.symbol : hop.inputSymbol,
        })),
        source: 'jupiter_v2',
      };
    } else {
      realExitValueUsd = paperValueUsd;
      priceImpactPct = 0;
      quoteTrace = {
        outputMint: USDC_MINT,
        outputSymbol: 'USDC',
        hops: [],
        source: 'spot_fallback',
      };
    }
    routeFound = true;
    status = priceImpactPct >= 0.1 ? 'HIGH_IMPACT' : 'LIQUID';
    statusLabel = status === 'HIGH_IMPACT' ? 'High Price Impact' : 'Liquid';
  } else {
    const quote = input.quote;
    if (!quote || isTrappedExit(quote.routeFound, quote.priceImpactPct)) {
      realExitValueUsd = 0;
      routeFound = quote?.routeFound ?? false;
      priceImpactPct = quote
        ? Math.min(1, Math.max(0, roundTo(quote.priceImpactPct, 6)))
        : 1;
      status = 'ILLIQUID_TRAPPED';
      statusLabel = 'Trapped / No Route';
      quoteTrace = {
        outputMint: quote?.outputMint ?? USDC_MINT,
        outputSymbol: quote?.outputMint === SOL_MINT ? 'SOL' : 'USDC',
        hops: [],
        source: 'none',
      };
    } else {
      realExitValueUsd = Math.max(0, roundTo(quote.outUsd, 4));
      routeFound = true;
      priceImpactPct = Math.max(0, roundTo(quote.priceImpactPct, 6));
      status = priceImpactPct >= 0.1 ? 'HIGH_IMPACT' : 'LIQUID';
      statusLabel = status === 'HIGH_IMPACT' ? 'High Price Impact' : 'Liquid';
      const outputMint = quote.outputMint ?? USDC_MINT;
      quoteTrace = {
        outputMint,
        outputSymbol: outputMint === SOL_MINT ? 'SOL' : 'USDC',
        ...(quote.outAmount ? { outAmountRaw: quote.outAmount } : {}),
        ...(quote.solPriceUsd ? { solPriceUsd: quote.solPriceUsd } : {}),
        hops: (quote.routeHops ?? []).map((hop) => ({
          ...hop,
          inputSymbol: hop.inputMint === input.mint ? input.symbol : hop.inputSymbol,
        })),
        source: 'jupiter_v2',
      };
    }
  }

  const lossUsd = Math.max(0, roundTo(paperValueUsd - realExitValueUsd, 2));
  const haircutPct = computeLiquidityHaircutPct(
    paperValueUsd,
    realExitValueUsd,
  );

  return {
    mint: input.mint,
    symbol: input.symbol,
    name: input.name,
    logoUri: input.logoUri,
    tokenProgram: input.tokenProgram,
    decimals: input.decimals,
    rawBalance: input.rawBalance,
    uiBalance: safeUiBalance,
    spotPriceUsd: safeSpotPrice,
    ...(input.priceSource ? { priceSource: input.priceSource } : {}),
    paperValueUsd: roundTo(paperValueUsd, 2),
    realExitValueUsd: roundTo(realExitValueUsd, 2),
    lossUsd,
    haircutPct,
    priceImpactPct,
    routeFound,
    status,
    statusLabel,
    primaryPool: input.primaryPool,
    quoteTrace,
  };
}

export function sortTokensByLossDesc(
  tokens: readonly TokenExitBreakdown[],
): TokenExitBreakdown[] {
  return [...tokens].sort((a, b) => {
    if (b.lossUsd !== a.lossUsd) {
      return b.lossUsd - a.lossUsd;
    }
    if (b.paperValueUsd !== a.paperValueUsd) {
      return b.paperValueUsd - a.paperValueUsd;
    }
    return a.symbol.localeCompare(b.symbol);
  });
}

export function aggregatePortfolioExitValue(params: {
  walletAddress: string;
  tokens: readonly TokenExitBreakdown[];
  totalFungibleTokensFound: number;
  scannedAt?: string;
  cacheHit?: boolean;
  degradedCache?: boolean;
  dataSource?: PortfolioDataSource;
  scanTrace?: PortfolioScanTrace;
}): PortfolioExitValueResponse {
  const sortedTokens = sortTokensByLossDesc(params.tokens);

  let rawTotalPaper = 0;
  let rawTotalReal = 0;

  for (const token of sortedTokens) {
    rawTotalPaper += Math.max(0, token.paperValueUsd);
    rawTotalReal += Math.max(0, token.realExitValueUsd);
  }

  const totalPaperValueUsd = roundTo(rawTotalPaper, 2);
  const totalRealExitValueUsd = roundTo(rawTotalReal, 2);
  const totalLossUsd = Math.max(
    0,
    roundTo(totalPaperValueUsd - totalRealExitValueUsd, 2),
  );
  const liquidityHaircutPct = computeLiquidityHaircutPct(
    totalPaperValueUsd,
    totalRealExitValueUsd,
  );

  const analyzedTokenCount = sortedTokens.length;
  const totalFungibleTokensFound = Math.max(
    analyzedTokenCount,
    params.totalFungibleTokensFound,
  );

  return {
    walletAddress: params.walletAddress,
    scannedAt: params.scannedAt ?? new Date().toISOString(),
    cacheHit: params.cacheHit ?? false,
    degradedCache: params.degradedCache ?? false,
    dataSource: params.dataSource ?? 'live',
    totalPaperValueUsd,
    totalRealExitValueUsd,
    totalLossUsd,
    liquidityHaircutPct,
    totalFungibleTokensFound,
    analyzedTokenCount,
    truncated: totalFungibleTokensFound > 25,
    tokens: sortedTokens,
    ...(params.scanTrace ? { scanTrace: params.scanTrace } : {}),
  };
}

export function computeFractionRawAmount(
  rawBalance: string,
  pct: 10 | 25 | 50 | 75 | 100,
): string {
  try {
    const balance = BigInt(rawBalance);
    if (balance <= 0n) {
      return '0';
    }
    if (pct === 100) {
      return balance.toString();
    }
    if (pct === 25) {
      return (balance / 4n).toString();
    }
    if (pct === 10) {
      return (balance / 10n).toString();
    }
    return ((balance * BigInt(pct)) / 100n).toString();
  } catch {
    return '0';
  }
}

const SPARKLINE_FRACTIONS: readonly (10 | 25 | 50 | 75 | 100)[] = [
  10, 25, 50, 75, 100,
];

/**
 * Computes a zero-API-call constant-product AMM impact curve for table row sparklines.
 * Anchors the 100% exit impact (and optionally blends pool reserve depth when impact is tiny).
 */
export function computeAmmImpactCurvePoints(params: {
  paperValueUsd: number;
  realExitValueUsd: number;
  priceImpactPct: number;
  reserveInUsd?: number;
  routeFound: boolean;
}): AmmCurveSparklinePoint[] {
  if (
    !params.routeFound ||
    !Number.isFinite(params.priceImpactPct) ||
    params.priceImpactPct > TRAPPED_PRICE_IMPACT_THRESHOLD
  ) {
    return SPARKLINE_FRACTIONS.map((sellPct) => ({
      sellPct,
      impactPct: 1,
      proceedsPct: 0,
    }));
  }

  const safePaper = Number.isFinite(params.paperValueUsd)
    ? Math.max(0, params.paperValueUsd)
    : 0;
  const safeImpact = Math.min(
    TRAPPED_PRICE_IMPACT_THRESHOLD,
    Math.max(0, params.priceImpactPct),
  );
  const reserve = Number.isFinite(params.reserveInUsd)
    ? Math.max(0, params.reserveInUsd ?? 0)
    : 0;

  if (safePaper <= 0 || (safeImpact <= 0.0001 && reserve <= 0)) {
    return SPARKLINE_FRACTIONS.map((sellPct) => ({
      sellPct,
      impactPct: 0,
      proceedsPct: 1,
    }));
  }

  const reserveAnchor =
    safeImpact <= 0.0001 && reserve > 0
      ? Math.min(0.95, safePaper / (reserve + safePaper))
      : safeImpact;

  if (reserveAnchor <= 0.0001) {
    return SPARKLINE_FRACTIONS.map((sellPct) => ({
      sellPct,
      impactPct: 0,
      proceedsPct: 1,
    }));
  }

  const k = reserveAnchor / Math.max(0.001, 1 - reserveAnchor);

  return SPARKLINE_FRACTIONS.map((sellPct) => {
    const f = sellPct / 100;
    const rawImpact = (k * f) / (1 + k * f);
    const impactPct = roundTo(Math.min(1, Math.max(0, rawImpact)), 4);
    const proceedsPct = roundTo(Math.max(0, 1 - impactPct), 4);
    return {
      sellPct,
      impactPct,
      proceedsPct,
    };
  });
}

export function computeSplitChunkRawAmount(
  rawBalance: string,
  splits: 1 | 4 | 10,
): string {
  try {
    const balance = BigInt(rawBalance);
    if (balance <= 0n) {
      return '0';
    }
    if (splits === 1) {
      return balance.toString();
    }
    return (balance / BigInt(splits)).toString();
  } catch {
    return '0';
  }
}

export function computeSmartSplitIntervalMinutes(
  splits: 1 | 4 | 10,
  chunkUsdPaper: number,
  volume24hUsd: number,
): number {
  if (splits === 1) {
    return 0;
  }
  if (!Number.isFinite(volume24hUsd) || volume24hUsd <= 0) {
    return 60;
  }
  if (!Number.isFinite(chunkUsdPaper) || chunkUsdPaper <= 0) {
    return 5;
  }

  const volumePerMinute = volume24hUsd / 1440;
  if (!Number.isFinite(volumePerMinute) || volumePerMinute <= 0) {
    return 60;
  }

  const rawMinutes = (chunkUsdPaper / volumePerMinute) * 0.5;
  const clamped = Math.min(60, Math.max(5, rawMinutes));
  return roundTo(clamped, 2);
}

const SPLIT_PERCENTAGES: Record<1 | 4 | 10, 100 | 25 | 10> = {
  1: 100,
  4: 25,
  10: 10,
};

export function buildSmartSplitResponse(params: {
  inputMint: string;
  rawBalance: string;
  decimals: number;
  spotPriceUsd: number;
  volume24hUsd: number;
  quotes: readonly SmartSplitQuoteSample[];
  curveQuotes?: readonly CurveQuoteSample[];
}): SmartSplitResponse {
  let uiBalance = 0;
  try {
    const raw = BigInt(params.rawBalance);
    if (raw > 0n) {
      uiBalance = Number(raw) / 10 ** Math.max(0, params.decimals);
    }
  } catch {
    uiBalance = 0;
  }

  const paperValueUsd = roundTo(
    computePaperValueUsd(uiBalance, params.spotPriceUsd),
    2,
  );
  const quoteBySplits = new Map<1 | 4 | 10, SmartSplitQuoteSample>();
  for (const sample of params.quotes) {
    quoteBySplits.set(sample.splits, sample);
  }

  const splitLevels: readonly (1 | 4 | 10)[] = [1, 4, 10];
  const provisional = splitLevels.map((splits) => {
    const sample = quoteBySplits.get(splits);
    const chunkRawAmount = computeSplitChunkRawAmount(params.rawBalance, splits);
    const chunkUsdPaper = roundTo(paperValueUsd / splits, 2);
    const intervalMinutes = computeSmartSplitIntervalMinutes(
      splits,
      chunkUsdPaper,
      params.volume24hUsd,
    );

    const trapped =
      !sample ||
      isTrappedExit(sample.routeFound, sample.priceImpactPct) ||
      chunkRawAmount === '0';

    const perChunkExpectedOutUsd = trapped
      ? 0
      : Math.max(0, roundTo(sample.perChunkOutUsd, 2));
    const totalExpectedOutUsd = trapped
      ? 0
      : Math.max(0, roundTo(sample.perChunkOutUsd * splits, 2));
    const estimatedPriceImpactPct = sample
      ? Math.min(1, Math.max(0, roundTo(sample.priceImpactPct, 6)))
      : 1;

    return {
      splits,
      splitPct: SPLIT_PERCENTAGES[splits],
      chunkRawAmount,
      chunkUsdPaper,
      perChunkExpectedOutUsd,
      totalExpectedOutUsd,
      estimatedPriceImpactPct,
      intervalMinutes,
      routeAvailable: !trapped,
    };
  });

  const singleExitUsd = provisional[0].totalExpectedOutUsd;
  const options = provisional.map((opt) => ({
    ...opt,
    savingsUsdVsSingle:
      opt.splits === 1 || !opt.routeAvailable
        ? 0
        : Math.max(0, roundTo(opt.totalExpectedOutUsd - singleExitUsd, 2)),
  })) as [SmartSplitOption, SmartSplitOption, SmartSplitOption];

  let recommendedSplits: 1 | 4 | 10 = 1;
  const opt4 = options[1];
  const opt10 = options[2];
  if (opt10.routeAvailable && opt10.savingsUsdVsSingle > 0 && opt10.totalExpectedOutUsd > opt4.totalExpectedOutUsd) {
    recommendedSplits = 10;
  } else if (opt4.routeAvailable && opt4.savingsUsdVsSingle > 0) {
    recommendedSplits = 4;
  }

  let curve: ExitCurvePoint[];
  if (params.curveQuotes && params.curveQuotes.length > 0) {
    curve = [...params.curveQuotes]
      .sort((a, b) => a.sellPct - b.sellPct)
      .map((point) => {
        const trapped =
          isTrappedExit(point.routeFound, point.priceImpactPct) ||
          point.rawAmount === '0';
        return {
          sellPct: point.sellPct,
          rawAmount: point.rawAmount,
          expectedOutUsd: trapped ? 0 : Math.max(0, roundTo(point.outUsd, 2)),
          priceImpactPct: Math.min(1, Math.max(0, roundTo(point.priceImpactPct, 6))),
          routeAvailable: !trapped,
        };
      });
  } else {
    // Synthesize 3-point curve from 10x (10%), 4x (25%), and 1x (100%) for backward-compatible callers
    const opt1 = options[0];
    curve = [
      {
        sellPct: 10,
        rawAmount: opt10.chunkRawAmount,
        expectedOutUsd: opt10.perChunkExpectedOutUsd,
        priceImpactPct: opt10.estimatedPriceImpactPct,
        routeAvailable: opt10.routeAvailable,
      },
      {
        sellPct: 25,
        rawAmount: opt4.chunkRawAmount,
        expectedOutUsd: opt4.perChunkExpectedOutUsd,
        priceImpactPct: opt4.estimatedPriceImpactPct,
        routeAvailable: opt4.routeAvailable,
      },
      {
        sellPct: 100,
        rawAmount: opt1.chunkRawAmount,
        expectedOutUsd: opt1.perChunkExpectedOutUsd,
        priceImpactPct: opt1.estimatedPriceImpactPct,
        routeAvailable: opt1.routeAvailable,
      },
    ];
  }

  return {
    inputMint: params.inputMint,
    paperValueUsd,
    volume24hUsd: Number.isFinite(params.volume24hUsd)
      ? Math.max(0, params.volume24hUsd)
      : 0,
    recommendedSplits,
    options,
    curve,
  };
}

export function toPoolDrainSummary(
  drain: DrainRadarResponse,
): PoolDrainSummary {
  return {
    poolAddress: drain.poolAddress,
    dex: drain.dex,
    reserveInUsd: drain.reserveInUsd,
    volume24hUsd: drain.volume24hUsd,
    status: drain.status,
    isDrained: drain.isDrained,
    drainSeverity: drain.drainSeverity,
    recentRemoveUsd: drain.recentRemoveTotalUsd,
    detectionMethod: drain.detectionMethod,
    summaryLabel: drain.isDrained ? TERMS.RECENTLY_DRAINED : undefined,
    ...(drain.poolCreatedAt ? { poolCreatedAt: drain.poolCreatedAt } : {}),
    ...(drain.priceChange24hPct !== undefined
      ? { priceChange24hPct: drain.priceChange24hPct }
      : {}),
    ...(drain.txns24hBuys !== undefined ? { txns24hBuys: drain.txns24hBuys } : {}),
    ...(drain.txns24hSells !== undefined ? { txns24hSells: drain.txns24hSells } : {}),
    ...(drain.fdvUsd !== undefined ? { fdvUsd: drain.fdvUsd } : {}),
  };
}
