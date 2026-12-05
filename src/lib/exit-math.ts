import { TERMS } from './copy';
import {
  SOL_MINT,
  TRAPPED_PRICE_IMPACT_THRESHOLD,
  USDC_MINT,
  type CoinGeckoTokenSecurity,
  type DrainRadarResponse,
  type ExitCurvePoint,
  type ExitRiskAssessment,
  type ExitRiskFactor,
  type ExitRiskLevel,
  type OhlcvCandle,
  type PoolDrainSummary,
  type PortfolioDataSource,
  type PortfolioExitValueResponse,
  type PortfolioScanTrace,
  type PriceCollapseSeverity,
  type SmartSplitOption,
  type SmartSplitResponse,
  type SmartSplitTimeRiskSummary,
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
  security?: CoinGeckoTokenSecurity | null;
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
  return roundTo(Math.min(100, Math.max(0, rawPct)), 1);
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

  const roundedPaperValueUsd = roundTo(paperValueUsd, 2);
  const roundedRealExitValueUsd = roundTo(realExitValueUsd, 2);
  const lossUsd = Math.max(
    0,
    roundTo(roundedPaperValueUsd - roundedRealExitValueUsd, 2),
  );
  const haircutPct = computeLiquidityHaircutPct(
    roundedPaperValueUsd > 0 ? roundedPaperValueUsd : paperValueUsd,
    roundedPaperValueUsd > 0 ? roundedRealExitValueUsd : realExitValueUsd,
  );

  const exitRisk =
    input.mint === USDC_MINT || input.mint === SOL_MINT
      ? undefined
      : computeExitRiskAssessment({
          security: input.security ?? undefined,
          primaryPool: input.primaryPool,
          status,
          routeFound,
          priceImpactPct,
        });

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
    paperValueUsd: roundedPaperValueUsd,
    realExitValueUsd: roundedRealExitValueUsd,
    lossUsd,
    haircutPct,
    priceImpactPct,
    routeFound,
    status,
    statusLabel,
    primaryPool: input.primaryPool,
    quoteTrace,
    ...(exitRisk ? { exitRisk } : {}),
  };
}

export function computeExitRiskAssessment(params: {
  security?: CoinGeckoTokenSecurity;
  primaryPool?: PoolDrainSummary;
  status: TokenLiquidityStatus;
  routeFound: boolean;
  priceImpactPct: number;
}): ExitRiskAssessment {
  const { security, primaryPool, status, routeFound, priceImpactPct } = params;
  const factors: ExitRiskFactor[] = [];

  if (security?.gtScore !== undefined) {
    const gt = security.gtScore;
    const points = gt >= 70 ? 0 : gt >= 45 ? 12 : 25;
    factors.push({
      id: 'gt_score',
      label: 'CoinGecko GT Score',
      detail: `${gt.toFixed(1)} / 100`,
      points,
      maxPoints: 25,
      severity: points === 0 ? 'ok' : points <= 12 ? 'warn' : 'danger',
    });
  }

  if (security?.top10HolderPct !== undefined) {
    const top10 = security.top10HolderPct;
    const points = top10 >= 50 ? 25 : top10 >= 25 ? 12 : 0;
    factors.push({
      id: 'top_holders',
      label: 'Top 10 Holders',
      detail: `${top10.toFixed(1)}% of supply`,
      points,
      maxPoints: 25,
      severity: points === 0 ? 'ok' : points <= 12 ? 'warn' : 'danger',
    });
  }

  if (security?.mintAuthorityActive !== undefined) {
    const points = security.mintAuthorityActive ? 15 : 0;
    factors.push({
      id: 'mint_authority',
      label: 'Mint Authority',
      detail: security.mintAuthorityActive ? 'Active (can mint)' : 'Renounced',
      points,
      maxPoints: 15,
      severity: points > 0 ? 'danger' : 'ok',
    });
  }

  if (security?.freezeAuthorityActive !== undefined) {
    const points = security.freezeAuthorityActive ? 15 : 0;
    factors.push({
      id: 'freeze_authority',
      label: 'Freeze Authority',
      detail: security.freezeAuthorityActive
        ? 'Active (can freeze)'
        : 'Renounced',
      points,
      maxPoints: 15,
      severity: points > 0 ? 'danger' : 'ok',
    });
  }

  if (primaryPool) {
    const points = primaryPool.isDrained
      ? primaryPool.drainSeverity === 'CRITICAL'
        ? 20
        : 12
      : 0;
    const drainDetail = primaryPool.isDrained
      ? primaryPool.recentRemoveUsd > 0
        ? `-$${Math.round(primaryPool.recentRemoveUsd).toLocaleString()} removed`
        : primaryPool.detectionMethod === 'reserve_delta'
          ? primaryPool.reserveDropPct !== undefined
            ? `Reserve dropped ${primaryPool.reserveDropPct}% (may include price)`
            : 'Pool reserve dropped (may include price)'
          : 'Liquidity drained'
      : primaryPool.detectionMethod === 'liquidity_events'
        ? 'No LP withdrawals (24h)'
        : 'Healthy reserves';
    factors.push({
      id: 'pool_drain',
      label: 'Pool Drain Radar',
      detail: drainDetail,
      points,
      maxPoints: 20,
      severity: points === 0 ? 'ok' : points <= 12 ? 'warn' : 'danger',
    });

    if (
      primaryPool.isPriceCollapsed !== undefined ||
      primaryPool.priceChange24hPct !== undefined ||
      primaryPool.priceDrop24hPct !== undefined
    ) {
      const collapse =
        primaryPool.priceCollapseSeverity !== undefined &&
        primaryPool.priceDrop24hPct !== undefined
          ? {
              isPriceCollapsed: Boolean(primaryPool.isPriceCollapsed),
              priceCollapseSeverity: primaryPool.priceCollapseSeverity,
              priceDrop24hPct: primaryPool.priceDrop24hPct,
            }
          : assessPriceCollapse({
              priceChange24hPct: primaryPool.priceChange24hPct,
            });
      const collapsePoints =
        collapse.priceCollapseSeverity === 'CRITICAL'
          ? 20
          : collapse.priceCollapseSeverity === 'WARNING'
            ? 12
            : 0;
      factors.push({
        id: 'price_collapse',
        label: 'Price Collapse (24h)',
        detail:
          collapsePoints > 0
            ? `-${collapse.priceDrop24hPct.toFixed(1)}% price drop (24h)`
            : 'No severe price drop',
        points: collapsePoints,
        maxPoints: 20,
        severity:
          collapsePoints === 0 ? 'ok' : collapsePoints <= 12 ? 'warn' : 'danger',
      });
    }
  }

  const trapped = status === 'ILLIQUID_TRAPPED' || !routeFound;
  const thinReserve =
    primaryPool !== undefined &&
    primaryPool.reserveInUsd > 0 &&
    primaryPool.reserveInUsd < 10_000;
  const depthPoints = trapped
    ? 20
    : thinReserve
      ? 12
      : priceImpactPct >= 0.1
        ? 8
        : 0;
  const depthDetail = trapped
    ? 'No viable exit route'
    : thinReserve
      ? `$${Math.round(primaryPool.reserveInUsd).toLocaleString()} reserve`
      : priceImpactPct >= 0.1
        ? `${(priceImpactPct * 100).toFixed(1)}% exit impact`
        : 'Deep exit liquidity';

  factors.push({
    id: 'liquidity_depth',
    label: 'Exit Liquidity',
    detail: depthDetail,
    points: depthPoints,
    maxPoints: 20,
    severity: depthPoints === 0 ? 'ok' : depthPoints <= 12 ? 'warn' : 'danger',
  });

  const rawScore = factors.reduce((sum, factor) => sum + factor.points, 0);
  const score = Math.min(100, trapped ? Math.max(65, rawScore) : rawScore);

  let level: ExitRiskLevel = 'LOW';
  let label = 'Low Risk';
  if (score >= 65) {
    level = 'CRITICAL';
    label = 'Critical Risk';
  } else if (score >= 40) {
    level = 'HIGH';
    label = 'High Risk';
  } else if (score >= 20) {
    level = 'MEDIUM';
    label = 'Moderate Risk';
  }

  return {
    score,
    level,
    label,
    provider: 'CoinGecko',
    factors,
    ...(security ? { security } : {}),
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
  let rawTotalRealCapped = 0;

  for (const token of sortedTokens) {
    const paper = Math.max(0, token.paperValueUsd);
    const real = Math.max(0, token.realExitValueUsd);
    rawTotalPaper += paper;
    rawTotalReal += real;
    // Cap each token's real contribution at its paper value so unpriced tokens
    // or stale-spot positive spreads do not erase real trapped/slippage losses.
    rawTotalRealCapped += paper > 0 ? Math.min(paper, real) : 0;
  }

  const totalPaperValueUsd = roundTo(rawTotalPaper, 2);
  const totalRealExitValueUsd = roundTo(rawTotalReal, 2);
  const cappedRealForLoss = roundTo(rawTotalRealCapped, 2);
  const totalLossUsd = Math.max(
    0,
    roundTo(totalPaperValueUsd - cappedRealForLoss, 2),
  );
  const liquidityHaircutPct = computeLiquidityHaircutPct(
    totalPaperValueUsd,
    cappedRealForLoss,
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

export function usdToRawBalance(
  positionUsd: number,
  spotPriceUsd: number,
  decimals: number,
): { uiBalance: number; rawBalance: string } {
  if (
    !Number.isFinite(positionUsd) ||
    !Number.isFinite(spotPriceUsd) ||
    positionUsd <= 0 ||
    spotPriceUsd <= 0
  ) {
    return { uiBalance: 0, rawBalance: '0' };
  }

  const safeDecimals = Number.isFinite(decimals)
    ? Math.min(18, Math.max(0, Math.round(decimals)))
    : 6;
  const exactUiBalance = positionUsd / spotPriceUsd;
  if (!Number.isFinite(exactUiBalance) || exactUiBalance <= 0) {
    return { uiBalance: 0, rawBalance: '0' };
  }

  // Scale via scientific-notation string arithmetic to avoid 2^53 overflow on microcaps
  const expStr = exactUiBalance.toExponential(12);
  const [mantissaStr, exponentStr] = expStr.split('e');
  const exponent = Number(exponentStr);
  const dotIdx = mantissaStr.indexOf('.');
  const digits = dotIdx >= 0 ? mantissaStr.replace('.', '') : mantissaStr;
  const fracLen = dotIdx >= 0 ? mantissaStr.length - dotIdx - 1 : 0;
  const shift = exponent - fracLen + safeDecimals;

  let raw: bigint;
  if (shift >= 0) {
    raw = BigInt(digits) * 10n ** BigInt(shift);
  } else {
    const drop = -shift;
    if (drop >= digits.length) {
      raw = 1n;
    } else {
      const keep = digits.slice(0, digits.length - drop);
      const nextDigit = Number(digits[digits.length - drop] ?? '0');
      raw = BigInt(keep) + (nextDigit >= 5 ? 1n : 0n);
    }
  }
  if (raw < 1n) {
    raw = 1n;
  }

  const derivedUi = Number(raw) / 10 ** safeDecimals;
  return {
    uiBalance: Number.isFinite(derivedUi)
      ? roundTo(derivedUi, Math.min(9, Math.max(6, safeDecimals)))
      : roundTo(exactUiBalance, 6),
    rawBalance: raw.toString(),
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

  const singleSideReserve = reserve / 2;
  const reserveAnchor =
    safeImpact <= 0.0001 && singleSideReserve > 0
      ? Math.min(0.95, safePaper / (singleSideReserve + safePaper))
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

function formatDurationCompact(minutes: number): string {
  const safeMinutes = Math.max(0, Math.round(minutes));
  if (safeMinutes < 60) {
    return `${safeMinutes}m`;
  }
  const hours = Math.floor(safeMinutes / 60);
  const rem = safeMinutes % 60;
  return rem > 0 ? `${hours}h ${rem}m` : `${hours}h`;
}

export function computeOhlcvRiskParams(params: {
  ohlcv24h?: readonly OhlcvCandle[];
  priceChange24hPct?: number;
}): {
  candlesAnalyzed: number;
  hourlyDrift: number;
  hourlyVolatility: number;
  hasSignal: boolean;
} {
  const validCandles = (params.ohlcv24h ?? [])
    .filter(
      (c) =>
        Number.isFinite(c.timestamp) &&
        Number.isFinite(c.close) &&
        c.close > 0,
    )
    .sort((a, b) => a.timestamp - b.timestamp);

  if (validCandles.length >= 2) {
    const first = validCandles[0];
    const last = validCandles[validCandles.length - 1];
    const hasOpen = first.open > 0;
    const rawHours =
      (last.timestamp - first.timestamp) / 3_600_000 + (hasOpen ? 1 : 0);
    const hours = Math.min(24, Math.max(1, rawHours));
    const startPrice = hasOpen ? first.open : first.close;
    const hourlyDrift =
      startPrice > 0 ? (last.close - startPrice) / startPrice / hours : 0;

    const returns: number[] = [];
    for (let i = 1; i < validCandles.length; i += 1) {
      const prev = validCandles[i - 1].close;
      const curr = validCandles[i].close;
      const dtHours = Math.max(
        1,
        (validCandles[i].timestamp - validCandles[i - 1].timestamp) / 3_600_000,
      );
      if (prev > 0 && curr > 0) {
        returns.push((curr - prev) / prev / Math.sqrt(dtHours));
      }
    }

    let hourlyVolatility = 0;
    if (returns.length >= 2) {
      const mean =
        returns.reduce((sum, r) => sum + r, 0) / returns.length;
      const variance =
        returns.reduce((sum, r) => sum + (r - mean) ** 2, 0) /
        (returns.length - 1);
      hourlyVolatility = Math.min(0.5, Math.sqrt(Math.max(0, variance)));
    } else if (returns.length === 1) {
      hourlyVolatility = Math.min(0.5, Math.abs(returns[0]));
    }

    return {
      candlesAnalyzed: validCandles.length,
      hourlyDrift,
      hourlyVolatility,
      hasSignal: true,
    };
  }

  if (
    params.priceChange24hPct !== undefined &&
    Number.isFinite(params.priceChange24hPct)
  ) {
    return {
      candlesAnalyzed: 0,
      hourlyDrift: params.priceChange24hPct / 100 / 24,
      hourlyVolatility: 0,
      hasSignal: true,
    };
  }

  return {
    candlesAnalyzed: 0,
    hourlyDrift: 0,
    hourlyVolatility: 0,
    hasSignal: false,
  };
}

export function buildSmartSplitResponse(params: {
  inputMint: string;
  rawBalance: string;
  decimals: number;
  spotPriceUsd: number;
  volume24hUsd: number;
  quotes: readonly SmartSplitQuoteSample[];
  curveQuotes?: readonly CurveQuoteSample[];
  ohlcv24h?: readonly OhlcvCandle[];
  priceChange24hPct?: number;
  isDrained?: boolean;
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

  const riskParams = computeOhlcvRiskParams({
    ohlcv24h: params.ohlcv24h,
    priceChange24hPct: params.priceChange24hPct,
  });
  const isDrainedPool = Boolean(params.isDrained);
  const hasTimeRisk = riskParams.hasSignal || isDrainedPool;
  const adverseDriftPerHour = Math.max(0, -riskParams.hourlyDrift);
  const drainRatePerHour = isDrainedPool ? 0.06 : 0;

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
    const totalWindowMinutes =
      splits === 1 ? 0 : roundTo((splits - 1) * intervalMinutes, 1);

    const trapped =
      !sample ||
      isTrappedExit(sample.routeFound, sample.priceImpactPct) ||
      chunkRawAmount === '0';

    const rawPerChunkOutUsd = trapped
      ? 0
      : Math.max(0, Number.isFinite(sample.perChunkOutUsd) ? sample.perChunkOutUsd : 0);
    const perChunkExpectedOutUsd = roundTo(rawPerChunkOutUsd, 2);
    const totalExpectedOutUsd = roundTo(rawPerChunkOutUsd * splits, 2);
    const estimatedPriceImpactPct = sample
      ? Math.min(1, Math.max(0, roundTo(sample.priceImpactPct, 6)))
      : 1;

    return {
      splits,
      splitPct: SPLIT_PERCENTAGES[splits],
      chunkRawAmount,
      chunkUsdPaper,
      rawPerChunkOutUsd,
      perChunkExpectedOutUsd,
      totalExpectedOutUsd,
      estimatedPriceImpactPct,
      intervalMinutes,
      totalWindowMinutes,
      routeAvailable: !trapped,
    };
  });

  const singleExitUsd = provisional[0].totalExpectedOutUsd;
  const options = provisional.map((entry) => {
    const { rawPerChunkOutUsd, ...opt } = entry;
    const savingsUsdVsSingle =
      opt.splits === 1 || !opt.routeAvailable
        ? 0
        : Math.max(0, roundTo(opt.totalExpectedOutUsd - singleExitUsd, 2));

    let timeRiskCostUsd = 0;
    let netExpectedOutUsd = opt.totalExpectedOutUsd;
    if (opt.splits > 1 && opt.routeAvailable && hasTimeRisk) {
      let sumTrancheNet = 0;
      for (let k = 0; k < opt.splits; k += 1) {
        const tHours = (k * opt.intervalMinutes) / 60;
        const decayRatio = Math.min(
          0.9,
          adverseDriftPerHour * tHours +
            0.35 * riskParams.hourlyVolatility * Math.sqrt(tHours) +
            drainRatePerHour * tHours,
        );
        sumTrancheNet += rawPerChunkOutUsd * (1 - decayRatio);
      }
      netExpectedOutUsd = Math.min(
        opt.totalExpectedOutUsd,
        Math.max(0, roundTo(sumTrancheNet, 2)),
      );
      timeRiskCostUsd = Math.max(
        0,
        roundTo(opt.totalExpectedOutUsd - netExpectedOutUsd, 2),
      );
    }

    const netSavingsUsdVsSingle =
      opt.splits === 1 || !opt.routeAvailable
        ? 0
        : roundTo(netExpectedOutUsd - singleExitUsd, 2);

    return {
      ...opt,
      savingsUsdVsSingle,
      ...(hasTimeRisk
        ? {
            timeRiskCostUsd,
            netExpectedOutUsd,
            netSavingsUsdVsSingle,
          }
        : {}),
    };
  }) as [SmartSplitOption, SmartSplitOption, SmartSplitOption];

  const [opt1, opt4, opt10] = options;
  let recommendedSplits: 1 | 4 | 10 = 1;
  let bestNet = opt1.routeAvailable
    ? (opt1.netExpectedOutUsd ?? opt1.totalExpectedOutUsd)
    : 0;
  const opt4Net = opt4.netExpectedOutUsd ?? opt4.totalExpectedOutUsd;
  const opt10Net = opt10.netExpectedOutUsd ?? opt10.totalExpectedOutUsd;

  if (opt4.routeAvailable && opt4Net > bestNet) {
    recommendedSplits = 4;
    bestNet = opt4Net;
  }
  if (opt10.routeAvailable && opt10Net > bestNet) {
    recommendedSplits = 10;
    bestNet = opt10Net;
  }

  let timeRisk: SmartSplitTimeRiskSummary | undefined;
  if (hasTimeRisk) {
    const verdict: SmartSplitTimeRiskSummary['verdict'] =
      recommendedSplits === 1
        ? 'EXIT_NOW'
        : recommendedSplits === 4
          ? 'SPLIT_4X'
          : 'SPLIT_10X';

    let reason: string;
    if (!opt1.routeAvailable && !opt4.routeAvailable && !opt10.routeAvailable) {
      reason =
        'No viable exit route (<95% impact) across 1x, 4x, or 10x tranches.';
    } else if (recommendedSplits === 1) {
      const splitCandidates = [opt4, opt10].filter(
        (o) => o.routeAvailable && o.savingsUsdVsSingle > 0,
      );
      const bestRawSplit = splitCandidates.sort(
        (a, b) => b.savingsUsdVsSingle - a.savingsUsdVsSingle,
      )[0];
      if (bestRawSplit && (bestRawSplit.timeRiskCostUsd ?? 0) > 0) {
        const isVolatilityDrivenOnly = adverseDriftPerHour <= 0 && !isDrainedPool;
        const riskNoun = isVolatilityDrivenOnly
          ? 'volatility risk'
          : 'expected decay';
        reason = `Don't split — exit now: ${riskNoun} over ${formatDurationCompact(bestRawSplit.totalWindowMinutes ?? 0)} ($${Math.round(bestRawSplit.timeRiskCostUsd ?? 0).toLocaleString()}) exceeds slippage saved ($${Math.round(bestRawSplit.savingsUsdVsSingle).toLocaleString()}).`;
      } else {
        reason =
          'Exit now: single order already minimizes both slippage and waiting risk.';
      }
    } else {
      const chosen = recommendedSplits === 4 ? opt4 : opt10;
      reason = `Split ${recommendedSplits}x over ${formatDurationCompact(chosen.totalWindowMinutes ?? 0)}: saves +$${Math.round(chosen.savingsUsdVsSingle).toLocaleString()} in slippage vs $${Math.round(chosen.timeRiskCostUsd ?? 0).toLocaleString()} time-risk cost (net +$${Math.round(chosen.netSavingsUsdVsSingle ?? 0).toLocaleString()}).`;
    }

    timeRisk = {
      provider: 'CoinGecko',
      candlesAnalyzed: riskParams.candlesAnalyzed,
      hourlyDriftPct: roundTo(riskParams.hourlyDrift * 100, 2),
      hourlyVolatilityPct: roundTo(riskParams.hourlyVolatility * 100, 2),
      isDrainedPool,
      verdict,
      reason,
    };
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
    ...(timeRisk ? { timeRisk } : {}),
  };
}

export function assessPriceCollapse(params: {
  priceChange24hPct?: number;
  ohlcv24h?: readonly OhlcvCandle[];
}): {
  isPriceCollapsed: boolean;
  priceCollapseSeverity: PriceCollapseSeverity;
  priceDrop24hPct: number;
} {
  const from24h =
    params.priceChange24hPct !== undefined &&
    Number.isFinite(params.priceChange24hPct) &&
    params.priceChange24hPct < 0
      ? Math.abs(params.priceChange24hPct)
      : 0;

  let fromOhlcv = 0;
  if (params.ohlcv24h && params.ohlcv24h.length >= 2) {
    const sorted = [...params.ohlcv24h].sort(
      (a, b) => a.timestamp - b.timestamp,
    );
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const firstPrice = first.open > 0 ? first.open : first.close;
    if (firstPrice > 0 && last.close > 0 && last.close < firstPrice) {
      fromOhlcv = ((firstPrice - last.close) / firstPrice) * 100;
    }
  }

  const priceDrop24hPct = roundTo(Math.max(from24h, fromOhlcv), 1);
  let priceCollapseSeverity: PriceCollapseSeverity = 'NONE';
  if (priceDrop24hPct >= 50) {
    priceCollapseSeverity = 'CRITICAL';
  } else if (priceDrop24hPct >= 30) {
    priceCollapseSeverity = 'WARNING';
  }

  return {
    isPriceCollapsed: priceCollapseSeverity !== 'NONE',
    priceCollapseSeverity,
    priceDrop24hPct,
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
    ...(drain.baselineReserveInUsd !== undefined
      ? { baselineReserveInUsd: drain.baselineReserveInUsd }
      : {}),
    ...(drain.reserveDropPct !== undefined
      ? { reserveDropPct: drain.reserveDropPct }
      : {}),
    ...(drain.poolCreatedAt ? { poolCreatedAt: drain.poolCreatedAt } : {}),
    ...(drain.priceChange24hPct !== undefined
      ? { priceChange24hPct: drain.priceChange24hPct }
      : {}),
    ...(drain.isPriceCollapsed !== undefined
      ? { isPriceCollapsed: drain.isPriceCollapsed }
      : {}),
    ...(drain.priceCollapseSeverity !== undefined
      ? { priceCollapseSeverity: drain.priceCollapseSeverity }
      : {}),
    ...(drain.priceDrop24hPct !== undefined
      ? { priceDrop24hPct: drain.priceDrop24hPct }
      : {}),
    ...(drain.txns24hBuys !== undefined ? { txns24hBuys: drain.txns24hBuys } : {}),
    ...(drain.txns24hSells !== undefined ? { txns24hSells: drain.txns24hSells } : {}),
    ...(drain.fdvUsd !== undefined ? { fdvUsd: drain.fdvUsd } : {}),
  };
}
