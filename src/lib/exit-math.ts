import { TERMS, TRAP_VERDICT_LABELS } from './copy';
import {
  GUARD_CURVE_ANCHOR_USD,
  SOL_MINT,
  TRAPPED_PRICE_IMPACT_THRESHOLD,
  USDC_MINT,
  type CoinGeckoTokenSecurity,
  type CombinedBagImpact,
  type DrainRadarResponse,
  type DumpCohortId,
  type DumpCohortScenario,
  type DumpPressureEscalation,
  type DumpPressureResponse,
  type ExitCurvePoint,
  type ExitRiskAssessment,
  type ExitRiskFactor,
  type ExitRiskLevel,
  type GuardInputAsset,
  type LpDrainStressScenario,
  type LpDrainStressSummary,
  type MaxSafeBuyThreshold,
  type MaxSafeBuyThresholds,
  type OhlcvCandle,
  type PoolDrainSummary,
  type PortfolioDataSource,
  type PortfolioExitValueResponse,
  type PortfolioScanTrace,
  type PriceCollapseSeverity,
  type RoundTripQuotePoint,
  type SmartSplitEntryOption,
  type SmartSplitEntryPlan,
  type SmartSplitOption,
  type SmartSplitResponse,
  type SmartSplitTimeRiskSummary,
  type SwapRouteHop,
  type TokenExitBreakdown,
  type TokenLiquidityStatus,
  type TokenPriceSource,
  type TokenQuoteTrace,
  type TrapVerdict,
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

/* -------------------------------------------------------------------------- */
/* Shared risk-scoring rules (used by scoring AND the risk score walkthrough)  */
/* -------------------------------------------------------------------------- */

export interface RiskRuleBracket<V> {
  /** Human-readable bracket label, e.g. "≥ 70". */
  label: string;
  points: number;
  matches: (value: V) => boolean;
}

export interface RiskRule<V> {
  maxPoints: number;
  /** Ordered brackets; the first matching bracket wins. */
  brackets: readonly RiskRuleBracket<V>[];
}

export type RiskSeverityInput = 'NONE' | 'WARNING' | 'CRITICAL';
export type LiquidityDepthInput = 'trapped' | 'thin' | 'high-impact' | 'deep';

/** Reserve below this (USD) counts as thin exit liquidity. */
export const RISK_THIN_RESERVE_USD = 10_000;
/** Exit impact fraction at/above this counts as high impact. */
export const RISK_HIGH_EXIT_IMPACT_FRACTION = 0.1;

export const RISK_RULES = {
  gt_score: {
    maxPoints: 25,
    brackets: [
      { label: '≥ 70', points: 0, matches: (v: number) => v >= 70 },
      { label: '45–70', points: 12, matches: (v: number) => v >= 45 },
      { label: '< 45', points: 25, matches: () => true },
    ],
  } satisfies RiskRule<number>,
  top_holders: {
    maxPoints: 25,
    brackets: [
      { label: '≥ 50%', points: 25, matches: (v: number) => v >= 50 },
      { label: '25–50%', points: 12, matches: (v: number) => v >= 25 },
      { label: '< 25%', points: 0, matches: () => true },
    ],
  } satisfies RiskRule<number>,
  mint_authority: {
    maxPoints: 15,
    brackets: [
      { label: 'Active', points: 15, matches: (v: boolean) => v },
      { label: 'Renounced', points: 0, matches: () => true },
    ],
  } satisfies RiskRule<boolean>,
  freeze_authority: {
    maxPoints: 15,
    brackets: [
      { label: 'Active', points: 15, matches: (v: boolean) => v },
      { label: 'Renounced', points: 0, matches: () => true },
    ],
  } satisfies RiskRule<boolean>,
  pool_drain: {
    maxPoints: 20,
    brackets: [
      { label: 'Critical drain', points: 20, matches: (v: RiskSeverityInput) => v === 'CRITICAL' },
      { label: 'Warning drain', points: 12, matches: (v: RiskSeverityInput) => v === 'WARNING' },
      { label: 'No drain', points: 0, matches: () => true },
    ],
  } satisfies RiskRule<RiskSeverityInput>,
  price_collapse: {
    maxPoints: 20,
    brackets: [
      { label: 'Drop ≥ 50%', points: 20, matches: (v: RiskSeverityInput) => v === 'CRITICAL' },
      { label: 'Drop 30–50%', points: 12, matches: (v: RiskSeverityInput) => v === 'WARNING' },
      { label: 'Drop < 30%', points: 0, matches: () => true },
    ],
  } satisfies RiskRule<RiskSeverityInput>,
  liquidity_depth: {
    maxPoints: 20,
    brackets: [
      { label: 'No exit route', points: 20, matches: (v: LiquidityDepthInput) => v === 'trapped' },
      { label: 'Reserve < $10k', points: 12, matches: (v: LiquidityDepthInput) => v === 'thin' },
      { label: 'Exit impact ≥ 10%', points: 8, matches: (v: LiquidityDepthInput) => v === 'high-impact' },
      { label: 'Deep liquidity', points: 0, matches: () => true },
    ],
  } satisfies RiskRule<LiquidityDepthInput>,
} as const;

export type RiskFactorId = keyof typeof RISK_RULES;

/** Order the signals appear on the security card. */
export const RISK_FACTOR_ORDER: readonly RiskFactorId[] = [
  'gt_score',
  'top_holders',
  'mint_authority',
  'freeze_authority',
  'pool_drain',
  'price_collapse',
  'liquidity_depth',
];

export const RISK_SCORE_CAP = 100;
/** Trapped / unsellable tokens never score below this. */
export const RISK_TRAPPED_FLOOR = 65;

export const RISK_LEVEL_BANDS: readonly {
  min: number;
  level: ExitRiskLevel;
  label: string;
}[] = [
  { min: 65, level: 'CRITICAL', label: 'Critical Risk' },
  { min: 40, level: 'HIGH', label: 'High Risk' },
  { min: 20, level: 'MEDIUM', label: 'Moderate Risk' },
  { min: 0, level: 'LOW', label: 'Low Risk' },
];

export const PRICE_COLLAPSE_RULES = {
  warningDropPct: 30,
  criticalDropPct: 50,
} as const;

export function pickRiskBracket<V>(
  rule: RiskRule<V>,
  value: V,
): { index: number; bracket: RiskRuleBracket<V> } {
  const index = rule.brackets.findIndex((b) => b.matches(value));
  const safeIndex = index === -1 ? rule.brackets.length - 1 : index;
  return { index: safeIndex, bracket: rule.brackets[safeIndex] };
}

export function riskLevelForScore(score: number): {
  level: ExitRiskLevel;
  label: string;
} {
  const band =
    RISK_LEVEL_BANDS.find((b) => score >= b.min) ??
    RISK_LEVEL_BANDS[RISK_LEVEL_BANDS.length - 1];
  return { level: band.level, label: band.label };
}

/** Final score = cap(raw), raised to the trapped floor when trapped. */
export function finalizeRiskScore(rawScore: number, trapped: boolean): number {
  return Math.min(
    RISK_SCORE_CAP,
    trapped ? Math.max(RISK_TRAPPED_FLOOR, rawScore) : rawScore,
  );
}

function severityFromPoints(points: number): ExitRiskFactor['severity'] {
  return points === 0 ? 'ok' : points <= 12 ? 'warn' : 'danger';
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
    const rule = RISK_RULES.gt_score;
    const { points } = pickRiskBracket<number>(rule, gt).bracket;
    factors.push({
      id: 'gt_score',
      label: 'CoinGecko GT Score',
      detail: `${gt.toFixed(1)} / 100`,
      points,
      maxPoints: rule.maxPoints,
      severity: severityFromPoints(points),
    });
  }

  if (security?.top10HolderPct !== undefined) {
    const top10 = security.top10HolderPct;
    const rule = RISK_RULES.top_holders;
    const { points } = pickRiskBracket<number>(rule, top10).bracket;
    factors.push({
      id: 'top_holders',
      label: 'Top 10 Holders',
      detail: `${top10.toFixed(1)}% of supply`,
      points,
      maxPoints: rule.maxPoints,
      severity: severityFromPoints(points),
    });
  }

  if (security?.mintAuthorityActive !== undefined) {
    const rule = RISK_RULES.mint_authority;
    const { points } = pickRiskBracket<boolean>(rule, security.mintAuthorityActive).bracket;
    factors.push({
      id: 'mint_authority',
      label: 'Mint Authority',
      detail: security.mintAuthorityActive ? 'Active (can mint)' : 'Renounced',
      points,
      maxPoints: rule.maxPoints,
      severity: points > 0 ? 'danger' : 'ok',
    });
  }

  if (security?.freezeAuthorityActive !== undefined) {
    const rule = RISK_RULES.freeze_authority;
    const { points } = pickRiskBracket<boolean>(rule, security.freezeAuthorityActive).bracket;
    factors.push({
      id: 'freeze_authority',
      label: 'Freeze Authority',
      detail: security.freezeAuthorityActive
        ? 'Active (can freeze)'
        : 'Renounced',
      points,
      maxPoints: rule.maxPoints,
      severity: points > 0 ? 'danger' : 'ok',
    });
  }

  if (primaryPool) {
    const drainInput: RiskSeverityInput = primaryPool.isDrained
      ? primaryPool.drainSeverity === 'CRITICAL'
        ? 'CRITICAL'
        : 'WARNING'
      : 'NONE';
    const drainRule = RISK_RULES.pool_drain;
    const { points } = pickRiskBracket<RiskSeverityInput>(drainRule, drainInput).bracket;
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
      maxPoints: drainRule.maxPoints,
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
      const collapseRule = RISK_RULES.price_collapse;
      const collapsePoints = pickRiskBracket<RiskSeverityInput>(
        collapseRule,
        collapse.priceCollapseSeverity,
      ).bracket.points;
      factors.push({
        id: 'price_collapse',
        label: 'Price Collapse (24h)',
        detail:
          collapsePoints > 0
            ? `-${collapse.priceDrop24hPct.toFixed(1)}% price drop (24h)`
            : 'No severe price drop',
        points: collapsePoints,
        maxPoints: collapseRule.maxPoints,
        severity:
          collapsePoints === 0 ? 'ok' : collapsePoints <= 12 ? 'warn' : 'danger',
      });
    }
  }

  const trapped = status === 'ILLIQUID_TRAPPED' || !routeFound;
  const thinReserve =
    primaryPool !== undefined &&
    primaryPool.reserveInUsd > 0 &&
    primaryPool.reserveInUsd < RISK_THIN_RESERVE_USD;
  const depthInput: LiquidityDepthInput = trapped
    ? 'trapped'
    : thinReserve
      ? 'thin'
      : priceImpactPct >= RISK_HIGH_EXIT_IMPACT_FRACTION
        ? 'high-impact'
        : 'deep';
  const depthRule = RISK_RULES.liquidity_depth;
  const depthPoints = pickRiskBracket<LiquidityDepthInput>(depthRule, depthInput).bracket
    .points;
  const depthDetail = trapped
    ? 'No viable exit route'
    : thinReserve
      ? `$${Math.round(primaryPool.reserveInUsd).toLocaleString()} reserve`
      : priceImpactPct >= RISK_HIGH_EXIT_IMPACT_FRACTION
        ? `${(priceImpactPct * 100).toFixed(1)}% exit impact`
        : 'Deep exit liquidity';

  factors.push({
    id: 'liquidity_depth',
    label: 'Exit Liquidity',
    detail: depthDetail,
    points: depthPoints,
    maxPoints: depthRule.maxPoints,
    severity: depthPoints === 0 ? 'ok' : depthPoints <= 12 ? 'warn' : 'danger',
  });

  const rawScore = factors.reduce((sum, factor) => sum + factor.points, 0);
  const score = finalizeRiskScore(rawScore, trapped);
  const { level, label } = riskLevelForScore(score);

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
    // Cap each token's executable contribution at its spot valuation so unpriced tokens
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
  if (priceDrop24hPct >= PRICE_COLLAPSE_RULES.criticalDropPct) {
    priceCollapseSeverity = 'CRITICAL';
  } else if (priceDrop24hPct >= PRICE_COLLAPSE_RULES.warningDropPct) {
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

// ============================================================================
// Treefrog Guard — Pre-Trade Round-Trip, Max Safe Buy, and LP Drain Math
// ============================================================================

export interface RoundTripQuoteInput {
  buyUsd: number;
  buyRouteAvailable: boolean;
  sellRouteAvailable: boolean;
  tokenOutRaw: string;
  tokenOutUi: number;
  /** Buy-leg price impact as a 0..1 fraction (Jupiter format). */
  entryImpactFraction: number;
  /** Sell-leg price impact as a 0..1 fraction (Jupiter format). */
  exitImpactFraction: number;
  sellProceedsUsd: number;
  quoteAsset?: GuardInputAsset;
  buyHops?: SwapRouteHop[];
  sellHops?: SwapRouteHop[];
}

export function computeRoundTripQuotePoint(
  input: RoundTripQuoteInput,
): RoundTripQuotePoint {
  const safeBuyUsd =
    Number.isFinite(input.buyUsd) && input.buyUsd > 0
      ? roundTo(input.buyUsd, 2)
      : 0;
  const quoteAsset: GuardInputAsset = input.quoteAsset ?? 'USDC';

  const safeEntryFrac =
    Number.isFinite(input.entryImpactFraction) && input.entryImpactFraction >= 0
      ? Math.min(1, input.entryImpactFraction)
      : 1;
  const safeExitFrac =
    Number.isFinite(input.exitImpactFraction) && input.exitImpactFraction >= 0
      ? Math.min(1, input.exitImpactFraction)
      : 1;
  const safeSellProceeds =
    Number.isFinite(input.sellProceedsUsd) && input.sellProceedsUsd > 0
      ? input.sellProceedsUsd
      : 0;

  const trapped =
    safeBuyUsd > 0 &&
    (!input.buyRouteAvailable ||
      !input.sellRouteAvailable ||
      !Number.isFinite(input.exitImpactFraction) ||
      safeExitFrac > TRAPPED_PRICE_IMPACT_THRESHOLD ||
      safeSellProceeds <= 0);

  if (safeBuyUsd <= 0) {
    return {
      buyUsd: 0,
      buyRouteAvailable: false,
      sellRouteAvailable: false,
      tokenOutRaw: '0',
      tokenOutUi: 0,
      entryImpactPct: 0,
      exitImpactPct: 0,
      roundTripProceedsUsd: 0,
      roundTripLossUsd: 0,
      roundTripLossPct: 0,
      trapped: false,
      quoteAsset,
      ...(input.buyHops ? { buyHops: input.buyHops } : {}),
      ...(input.sellHops ? { sellHops: input.sellHops } : {}),
    };
  }

  if (trapped) {
    return {
      buyUsd: safeBuyUsd,
      buyRouteAvailable: input.buyRouteAvailable,
      sellRouteAvailable: false,
      tokenOutRaw: input.buyRouteAvailable ? input.tokenOutRaw : '0',
      tokenOutUi:
        input.buyRouteAvailable && Number.isFinite(input.tokenOutUi)
          ? Math.max(0, input.tokenOutUi)
          : 0,
      entryImpactPct: roundTo(
        (input.buyRouteAvailable ? safeEntryFrac : 1) * 100,
        2,
      ),
      exitImpactPct: roundTo(
        (input.sellRouteAvailable ? safeExitFrac : 1) * 100,
        2,
      ),
      roundTripProceedsUsd: 0,
      roundTripLossUsd: safeBuyUsd,
      roundTripLossPct: 100,
      trapped: true,
      quoteAsset,
      ...(input.buyHops ? { buyHops: input.buyHops } : {}),
      ...(input.sellHops ? { sellHops: input.sellHops } : {}),
    };
  }

  const roundTripProceedsUsd = roundTo(safeSellProceeds, 2);
  const roundTripLossUsd = Math.max(
    0,
    roundTo(safeBuyUsd - roundTripProceedsUsd, 2),
  );
  const rawLossPct =
    ((safeBuyUsd - Math.min(safeBuyUsd, safeSellProceeds)) / safeBuyUsd) * 100;
  const roundTripLossPct = roundTo(Math.min(100, Math.max(0, rawLossPct)), 2);

  return {
    buyUsd: safeBuyUsd,
    buyRouteAvailable: true,
    sellRouteAvailable: true,
    tokenOutRaw: input.tokenOutRaw,
    tokenOutUi:
      Number.isFinite(input.tokenOutUi) && input.tokenOutUi > 0
        ? input.tokenOutUi
        : 0,
    entryImpactPct: roundTo(safeEntryFrac * 100, 2),
    exitImpactPct: roundTo(safeExitFrac * 100, 2),
    roundTripProceedsUsd,
    roundTripLossUsd,
    roundTripLossPct,
    trapped: false,
    quoteAsset,
    ...(input.buyHops ? { buyHops: input.buyHops } : {}),
    ...(input.sellHops ? { sellHops: input.sellHops } : {}),
  };
}

/**
 * Returns up to 5 sorted, unique positive USD sample sizes for the round-trip curve,
 * always including the user's requested `buyUsd` while staying within the 5-point Jupiter budget.
 */
export function buildCurveSampleSizes(buyUsd: number): number[] {
  const anchors: number[] = [...GUARD_CURVE_ANCHOR_USD];
  const safeBuy =
    Number.isFinite(buyUsd) && buyUsd > 0 ? roundTo(buyUsd, 2) : 0;

  if (safeBuy <= 0) {
    return anchors;
  }
  if (anchors.some((a) => Math.abs(a - safeBuy) < 0.01)) {
    return anchors;
  }

  // Replace the closest non-extreme anchor (or closest overall) so we keep 5 points total
  let replaceIdx = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < anchors.length; i += 1) {
    const dist = Math.abs(anchors[i] - safeBuy);
    if (dist < bestDist) {
      bestDist = dist;
      replaceIdx = i;
    }
  }
  anchors[replaceIdx] = safeBuy;
  return anchors.sort((a, b) => a - b);
}

/**
 * Piecewise-linear interpolation of Max Safe Buy USD for a given round-trip loss tolerance (%).
 * Clamps to $0 if the smallest point is trapped or already exceeds the tolerance;
 * marks `exceedsSampledMax = true` when even the largest sampled point stays <= tolerance.
 */
export type MaxSafeBuyTraceReason =
  /** Tolerance falls between two sampled points: linear interpolation. */
  | 'interpolated'
  /** Smallest sampled size already loses more than the tolerance. */
  | 'first-exceeds'
  /** Next sampled size is trapped/unsellable, so we stop at the previous size. */
  | 'trapped-next'
  /** Every sampled size stays within tolerance: threshold >= largest sample. */
  | 'exceeds-sampled-max'
  /** No sampled size has a viable sell route (or no samples at all). */
  | 'no-route';

export interface MaxSafeBuyTraceBracketPoint {
  buyUsd: number;
  lossPct: number;
}

export interface MaxSafeBuyTrace {
  maxBuyUsd: number;
  exceedsSampledMax: boolean;
  reason: MaxSafeBuyTraceReason;
  /** Lower bracket point (last sample within tolerance). */
  lower?: MaxSafeBuyTraceBracketPoint;
  /** Upper bracket point (first sample above tolerance / trapped). */
  upper?: MaxSafeBuyTraceBracketPoint;
  /** Interpolation ratio (0..1) when reason is 'interpolated'. */
  ratio?: number;
}

/**
 * Same algorithm as `interpolateMaxSafeBuyUsd`, but also returns the bracketing
 * sample points and the reason, so the UI can explain the derivation step by step.
 */
export function interpolateMaxSafeBuyUsdWithTrace(
  curve: readonly RoundTripQuotePoint[],
  tolerancePct: number,
): MaxSafeBuyTrace {
  const valid = curve
    .filter((pt) => Number.isFinite(pt.buyUsd) && pt.buyUsd > 0)
    .sort((a, b) => a.buyUsd - b.buyUsd);

  if (valid.length === 0 || !Number.isFinite(tolerancePct) || tolerancePct < 0) {
    return { maxBuyUsd: 0, exceedsSampledMax: false, reason: 'no-route' };
  }

  if (valid.every((pt) => pt.trapped || !pt.sellRouteAvailable)) {
    return { maxBuyUsd: 0, exceedsSampledMax: false, reason: 'no-route' };
  }

  const effectiveLoss = (pt: RoundTripQuotePoint): number =>
    pt.trapped || !pt.sellRouteAvailable ? 100 : pt.roundTripLossPct;
  const toPoint = (pt: RoundTripQuotePoint): MaxSafeBuyTraceBracketPoint => ({
    buyUsd: pt.buyUsd,
    lossPct: effectiveLoss(pt),
  });

  const first = valid[0];
  const firstLoss = effectiveLoss(first);
  if (first.trapped || !first.sellRouteAvailable || firstLoss > tolerancePct) {
    return {
      maxBuyUsd: 0,
      exceedsSampledMax: false,
      reason: 'first-exceeds',
      upper: toPoint(first),
    };
  }

  for (let i = 1; i < valid.length; i += 1) {
    const prev = valid[i - 1];
    const curr = valid[i];
    const prevLoss = effectiveLoss(prev);
    const currLoss = effectiveLoss(curr);

    if (curr.trapped || !curr.sellRouteAvailable) {
      return {
        maxBuyUsd: roundTo(prev.buyUsd, 2),
        exceedsSampledMax: false,
        reason: 'trapped-next',
        lower: toPoint(prev),
        upper: toPoint(curr),
      };
    }

    if (currLoss > tolerancePct) {
      const span = currLoss - prevLoss;
      if (span <= 0) {
        return {
          maxBuyUsd: roundTo(prev.buyUsd, 2),
          exceedsSampledMax: false,
          reason: 'interpolated',
          lower: toPoint(prev),
          upper: toPoint(curr),
          ratio: 0,
        };
      }
      const ratio = Math.min(1, Math.max(0, (tolerancePct - prevLoss) / span));
      const interpolated = prev.buyUsd + ratio * (curr.buyUsd - prev.buyUsd);
      return {
        maxBuyUsd: roundTo(Math.max(0, interpolated), 2),
        exceedsSampledMax: false,
        reason: 'interpolated',
        lower: toPoint(prev),
        upper: toPoint(curr),
        ratio,
      };
    }
  }

  const last = valid[valid.length - 1];
  return {
    maxBuyUsd: roundTo(last.buyUsd, 2),
    exceedsSampledMax: true,
    reason: 'exceeds-sampled-max',
    lower: toPoint(last),
  };
}

export function interpolateMaxSafeBuyUsd(
  curve: readonly RoundTripQuotePoint[],
  tolerancePct: number,
): { maxBuyUsd: number; exceedsSampledMax: boolean } {
  const { maxBuyUsd, exceedsSampledMax } = interpolateMaxSafeBuyUsdWithTrace(
    curve,
    tolerancePct,
  );
  return { maxBuyUsd, exceedsSampledMax };
}

export function computeMaxSafeBuyThresholds(
  curve: readonly RoundTripQuotePoint[],
): MaxSafeBuyThresholds {
  const sampledMaxUsd = curve.reduce(
    (max, pt) => (Number.isFinite(pt.buyUsd) && pt.buyUsd > max ? pt.buyUsd : max),
    0,
  );

  const build = (tolerancePct: 2 | 5 | 10): MaxSafeBuyThreshold => {
    const res = interpolateMaxSafeBuyUsd(curve, tolerancePct);
    return {
      tolerancePct,
      maxBuyUsd: res.maxBuyUsd,
      exceedsSampledMax: res.exceedsSampledMax,
    };
  };

  const at2Pct = build(2);
  const at5Pct = build(5);
  const at10Pct = build(10);

  return {
    at2Pct,
    at5Pct,
    at10Pct,
    recommendedMaxBuyUsd: at5Pct.maxBuyUsd,
    sampledMaxUsd: roundTo(sampledMaxUsd, 2),
  };
}

const VERDICT_RANK: Record<TrapVerdict, number> = {
  SAFE: 0,
  CAUTION: 1,
  HIGH_RISK: 2,
  TRAP_UNSELLABLE: 3,
};

function upgradeVerdict(current: TrapVerdict, minimum: TrapVerdict): TrapVerdict {
  return VERDICT_RANK[current] >= VERDICT_RANK[minimum] ? current : minimum;
}

function stepUpVerdict(current: TrapVerdict): TrapVerdict {
  if (current === 'SAFE') return 'CAUTION';
  if (current === 'CAUTION') return 'HIGH_RISK';
  return current;
}

export function classifyTrapVerdict(params: {
  quote: RoundTripQuotePoint;
  primaryPool?: PoolDrainSummary;
  security?: CoinGeckoTokenSecurity;
  combinedBag?: CombinedBagImpact;
}): {
  verdict: TrapVerdict;
  label: string;
  reasons: string[];
} {
  const { quote, primaryPool, security, combinedBag } = params;
  const reasons: string[] = [];

  const isUnsellable =
    quote.trapped ||
    !quote.sellRouteAvailable ||
    quote.exitImpactPct > 95 ||
    quote.roundTripLossPct >= 95 ||
    Boolean(combinedBag?.trapped);

  if (isUnsellable) {
    reasons.push(
      quote.buyRouteAvailable
        ? 'Sell-back route unavailable or exceeds 95% exit impact — capital would be trapped on entry.'
        : 'No viable swap route exists for this token at the requested buy size.',
    );
    if (primaryPool?.isDrained) {
      reasons.push(
        primaryPool.recentRemoveUsd > 0
          ? `Active LP drain detected (-$${Math.round(primaryPool.recentRemoveUsd).toLocaleString()} removed).`
          : 'Pool liquidity recently drained.',
      );
    }
    if (security?.freezeAuthorityActive) {
      reasons.push('Freeze authority is still active (token accounts can be frozen).');
    }
    return {
      verdict: 'TRAP_UNSELLABLE',
      label: TRAP_VERDICT_LABELS.TRAP_UNSELLABLE,
      reasons,
    };
  }

  const effectiveLossPct = Math.max(
    quote.roundTripLossPct,
    combinedBag?.combinedRoundTripLossPct ?? 0,
  );

  let verdict: TrapVerdict = 'SAFE';
  if (effectiveLossPct >= 15) {
    verdict = 'HIGH_RISK';
    reasons.push(
      `Round-trip cost of ${effectiveLossPct.toFixed(1)}% indicates severe slippage risk at this size.`,
    );
  } else if (effectiveLossPct >= 5) {
    verdict = 'CAUTION';
    reasons.push(
      `Round-trip cost of ${effectiveLossPct.toFixed(1)}% exceeds the 5% safe entry threshold.`,
    );
  }

  if (primaryPool?.isDrained) {
    if (primaryPool.drainSeverity === 'CRITICAL') {
      verdict = upgradeVerdict(verdict, 'HIGH_RISK');
    } else {
      verdict = stepUpVerdict(verdict);
    }
    reasons.push(
      primaryPool.recentRemoveUsd > 0
        ? `LP Drain Radar flagged -$${Math.round(primaryPool.recentRemoveUsd).toLocaleString()} in recent liquidity removals.`
        : primaryPool.reserveDropPct !== undefined
          ? `Pool reserves dropped ${primaryPool.reserveDropPct.toFixed(1)}% recently.`
          : 'Pool Drain Radar flagged recent liquidity removal.',
    );
  }

  if (security?.freezeAuthorityActive) {
    verdict = upgradeVerdict(verdict, 'HIGH_RISK');
    reasons.push('Freeze authority is active (issuer can freeze holder balances).');
  }
  if (security?.mintAuthorityActive) {
    verdict = upgradeVerdict(verdict, 'CAUTION');
    reasons.push('Mint authority is still active (supply can be inflated).');
  }
  if (security?.top10HolderPct !== undefined && security.top10HolderPct >= 50) {
    verdict = upgradeVerdict(verdict, 'CAUTION');
    reasons.push(
      `High holder concentration: top 10 holders control ${security.top10HolderPct.toFixed(1)}% of supply.`,
    );
  }

  if (reasons.length === 0) {
    reasons.push(
      `Liquid round-trip (${quote.roundTripLossPct.toFixed(2)}% cost) with healthy pool depth.`,
    );
  }

  return {
    verdict,
    label: TRAP_VERDICT_LABELS[verdict],
    reasons,
  };
}

export interface LpDrainStressInput {
  positionUsd: number;
  baselineReserveUsd: number;
  baselineExitImpactPct: number; // 0..100
  baselineProceedsUsd: number;
  baselineRoundTripLossPct: number; // 0..100
  baselineTrapped?: boolean;
  drainPct: number; // 0..90
}

/**
 * Pure AMM constant-product LP drain stress simulator.
 * For drain fraction d in [0, 0.9], effective reserve scales to R' = R * (1 - d),
 * and stressed AMM exit impact scales with positionUsd / (positionUsd + R' / 2),
 * bounded to [baselineExitImpact, 1].
 */
export function computeLpDrainStressScenario(
  input: LpDrainStressInput,
): LpDrainStressScenario {
  const safePosition =
    Number.isFinite(input.positionUsd) && input.positionUsd > 0
      ? roundTo(input.positionUsd, 2)
      : 0;
  const safeReserve =
    Number.isFinite(input.baselineReserveUsd) && input.baselineReserveUsd > 0
      ? roundTo(input.baselineReserveUsd, 2)
      : 0;
  const safeDrainPct = Number.isFinite(input.drainPct)
    ? roundTo(Math.min(90, Math.max(0, input.drainPct)), 1)
    : 0;
  const d = safeDrainPct / 100;

  const postDrainReserveUsd = roundTo(safeReserve * (1 - d), 2);
  const baselineExitFrac = Math.min(
    1,
    Math.max(
      0,
      Number.isFinite(input.baselineExitImpactPct)
        ? input.baselineExitImpactPct / 100
        : 0,
    ),
  );
  const baselineProceeds = Math.max(
    0,
    Number.isFinite(input.baselineProceedsUsd) ? input.baselineProceedsUsd : 0,
  );
  const baselineLossPct = Math.min(
    100,
    Math.max(
      0,
      Number.isFinite(input.baselineRoundTripLossPct)
        ? input.baselineRoundTripLossPct
        : 0,
    ),
  );

  if (safePosition <= 0 || safeReserve <= 0) {
    return {
      drainPct: safeDrainPct,
      baselineReserveUsd: safeReserve,
      postDrainReserveUsd,
      projectedExitImpactPct: roundTo(baselineExitFrac * 100, 2),
      additionalSlippagePct: 0,
      projectedProceedsUsd: roundTo(baselineProceeds, 2),
      projectedRoundTripLossUsd: roundTo(
        Math.max(0, safePosition - baselineProceeds),
        2,
      ),
      projectedRoundTripLossPct: roundTo(baselineLossPct, 2),
      verdict: input.baselineTrapped ? 'TRAP_UNSELLABLE' : 'SAFE',
      becomesHighImpact: false,
      becomesTrapped: Boolean(input.baselineTrapped),
    };
  }

  let stressedExitFrac = baselineExitFrac;
  if (d > 0) {
    const singleSideReserve = postDrainReserveUsd / 2;
    const ammStressedImpact =
      singleSideReserve > 0
        ? safePosition / (safePosition + singleSideReserve)
        : 1;
    stressedExitFrac = Math.min(
      1,
      Math.max(baselineExitFrac, ammStressedImpact),
    );
  }

  const becomesTrapped =
    Boolean(input.baselineTrapped) ||
    stressedExitFrac > TRAPPED_PRICE_IMPACT_THRESHOLD;

  const projectedExitImpactPct = roundTo(stressedExitFrac * 100, 2);
  const additionalSlippagePct = roundTo(
    Math.max(0, projectedExitImpactPct - baselineExitFrac * 100),
    2,
  );

  let projectedProceedsUsd: number;
  let projectedRoundTripLossUsd: number;
  let projectedRoundTripLossPct: number;

  if (becomesTrapped) {
    projectedProceedsUsd = 0;
    projectedRoundTripLossUsd = safePosition;
    projectedRoundTripLossPct = 100;
  } else if (d === 0 || additionalSlippagePct === 0) {
    projectedProceedsUsd = roundTo(baselineProceeds, 2);
    projectedRoundTripLossUsd = Math.max(
      0,
      roundTo(safePosition - projectedProceedsUsd, 2),
    );
    projectedRoundTripLossPct = roundTo(baselineLossPct, 2);
  } else {
    const scaleFactor =
      baselineExitFrac < 1
        ? (1 - stressedExitFrac) / (1 - baselineExitFrac)
        : 0;
    projectedProceedsUsd = roundTo(
      Math.max(0, baselineProceeds * Math.min(1, Math.max(0, scaleFactor))),
      2,
    );
    projectedRoundTripLossUsd = Math.max(
      0,
      roundTo(safePosition - projectedProceedsUsd, 2),
    );
    projectedRoundTripLossPct = roundTo(
      Math.min(
        100,
        Math.max(0, ((safePosition - projectedProceedsUsd) / safePosition) * 100),
      ),
      2,
    );
  }

  const verdict: TrapVerdict = becomesTrapped
    ? 'TRAP_UNSELLABLE'
    : projectedRoundTripLossPct >= 15
      ? 'HIGH_RISK'
      : projectedRoundTripLossPct >= 5
        ? 'CAUTION'
        : 'SAFE';

  const becomesHighImpact =
    !becomesTrapped &&
    (projectedRoundTripLossPct >= 15 || projectedExitImpactPct >= 15);

  return {
    drainPct: safeDrainPct,
    baselineReserveUsd: safeReserve,
    postDrainReserveUsd,
    projectedExitImpactPct,
    additionalSlippagePct,
    projectedProceedsUsd,
    projectedRoundTripLossUsd,
    projectedRoundTripLossPct,
    verdict,
    becomesHighImpact,
    becomesTrapped,
  };
}

export function computeLpDrainStressSummary(params: {
  positionUsd: number;
  baselineReserveUsd?: number;
  quote: RoundTripQuotePoint;
}): LpDrainStressSummary {
  const reserve = params.baselineReserveUsd ?? 0;
  if (!Number.isFinite(reserve) || reserve <= 0) {
    return {
      available: false,
      unavailableReason: 'Pool depth unavailable for stress test',
      baselineReserveUsd: 0,
      presets: [],
    };
  }

  const presetDrains: readonly number[] = [25, 50, 75];
  const presets = presetDrains.map((drainPct) =>
    computeLpDrainStressScenario({
      positionUsd: params.positionUsd,
      baselineReserveUsd: reserve,
      baselineExitImpactPct: params.quote.exitImpactPct,
      baselineProceedsUsd: params.quote.roundTripProceedsUsd,
      baselineRoundTripLossPct: params.quote.roundTripLossPct,
      baselineTrapped: params.quote.trapped,
      drainPct,
    }),
  );

  return {
    available: true,
    baselineReserveUsd: roundTo(reserve, 2),
    presets,
  };
}

export function computeCombinedBagImpact(params: {
  walletAddress: string;
  existingRawBalance: string;
  existingUiBalance: number;
  existingValueUsd: number;
  newBuyUsd: number;
  standaloneQuote: RoundTripQuotePoint;
  combinedSellRouteAvailable: boolean;
  combinedSellProceedsUsd: number;
  /** Sell-leg price impact as a 0..1 fraction (Jupiter format). */
  combinedExitImpactFraction: number;
  maxSafeBuy5PctUsd: number;
}): CombinedBagImpact {
  const safeExistingUsd =
    Number.isFinite(params.existingValueUsd) && params.existingValueUsd > 0
      ? roundTo(params.existingValueUsd, 2)
      : 0;
  const safeNewBuyUsd =
    Number.isFinite(params.newBuyUsd) && params.newBuyUsd > 0
      ? roundTo(params.newBuyUsd, 2)
      : 0;
  const combinedPositionUsd = roundTo(safeExistingUsd + safeNewBuyUsd, 2);

  const safeExitFrac =
    Number.isFinite(params.combinedExitImpactFraction) &&
    params.combinedExitImpactFraction >= 0
      ? Math.min(1, params.combinedExitImpactFraction)
      : 1;
  const safeProceeds =
    Number.isFinite(params.combinedSellProceedsUsd) &&
    params.combinedSellProceedsUsd > 0
      ? params.combinedSellProceedsUsd
      : 0;

  const trapped =
    params.standaloneQuote.trapped ||
    !params.combinedSellRouteAvailable ||
    safeExitFrac > TRAPPED_PRICE_IMPACT_THRESHOLD ||
    safeProceeds <= 0;

  const combinedExitProceedsUsd = trapped ? 0 : roundTo(safeProceeds, 2);
  const combinedExitImpactPct = trapped ? 100 : roundTo(safeExitFrac * 100, 2);
  const combinedRoundTripLossPct = trapped
    ? 100
    : combinedPositionUsd > 0
      ? roundTo(
          Math.min(
            100,
            Math.max(
              0,
              ((combinedPositionUsd - Math.min(combinedPositionUsd, safeProceeds)) /
                combinedPositionUsd) *
                100,
            ),
          ),
          2,
        )
      : 0;

  const maxSafeAdditionalBuyUsd = Math.max(
    0,
    roundTo(
      (Number.isFinite(params.maxSafeBuy5PctUsd) ? params.maxSafeBuy5PctUsd : 0) -
        safeExistingUsd,
      2,
    ),
  );

  return {
    walletAddress: params.walletAddress,
    existingRawBalance: params.existingRawBalance,
    existingUiBalance: params.existingUiBalance,
    existingValueUsd: safeExistingUsd,
    newBuyUsd: safeNewBuyUsd,
    combinedPositionUsd,
    standaloneExitImpactPct: params.standaloneQuote.exitImpactPct,
    combinedExitImpactPct,
    standaloneRoundTripLossPct: params.standaloneQuote.roundTripLossPct,
    combinedRoundTripLossPct,
    combinedExitProceedsUsd,
    maxSafeAdditionalBuyUsd,
    trapped,
  };
}

function interpolateCurveLossPct(
  curve: readonly RoundTripQuotePoint[],
  buyUsd: number,
): { entryImpactPct: number; roundTripLossPct: number; routeAvailable: boolean } {
  const valid = curve
    .filter((pt) => Number.isFinite(pt.buyUsd) && pt.buyUsd > 0)
    .sort((a, b) => a.buyUsd - b.buyUsd);

  if (valid.length === 0 || buyUsd <= 0) {
    return { entryImpactPct: 100, roundTripLossPct: 100, routeAvailable: false };
  }

  if (buyUsd <= valid[0].buyUsd) {
    const first = valid[0];
    if (first.trapped) {
      return { entryImpactPct: first.entryImpactPct, roundTripLossPct: 100, routeAvailable: false };
    }
    const scale = buyUsd / first.buyUsd;
    return {
      entryImpactPct: roundTo(first.entryImpactPct * scale, 2),
      roundTripLossPct: roundTo(first.roundTripLossPct * scale, 2),
      routeAvailable: true,
    };
  }

  for (let i = 1; i < valid.length; i += 1) {
    const prev = valid[i - 1];
    const curr = valid[i];
    if (buyUsd <= curr.buyUsd) {
      if (prev.trapped && curr.trapped) {
        return { entryImpactPct: 100, roundTripLossPct: 100, routeAvailable: false };
      }
      if (curr.trapped) {
        return { entryImpactPct: curr.entryImpactPct, roundTripLossPct: 100, routeAvailable: false };
      }
      const ratio = (buyUsd - prev.buyUsd) / Math.max(0.01, curr.buyUsd - prev.buyUsd);
      return {
        entryImpactPct: roundTo(
          prev.entryImpactPct + ratio * (curr.entryImpactPct - prev.entryImpactPct),
          2,
        ),
        roundTripLossPct: roundTo(
          prev.roundTripLossPct + ratio * (curr.roundTripLossPct - prev.roundTripLossPct),
          2,
        ),
        routeAvailable: true,
      };
    }
  }

  const last = valid[valid.length - 1];
  return {
    entryImpactPct: last.entryImpactPct,
    roundTripLossPct: last.trapped ? 100 : last.roundTripLossPct,
    routeAvailable: !last.trapped,
  };
}

export function buildSmartSplitEntryPlan(params: {
  targetBuyUsd: number;
  safeBuyUsd: number;
  verdict: TrapVerdict;
  volume24hUsd: number;
  curve: readonly RoundTripQuotePoint[];
}): SmartSplitEntryPlan {
  const safeTargetUsd =
    Number.isFinite(params.targetBuyUsd) && params.targetBuyUsd > 0
      ? roundTo(params.targetBuyUsd, 2)
      : 0;
  const safeBuyUsd =
    Number.isFinite(params.safeBuyUsd) && params.safeBuyUsd > 0
      ? roundTo(params.safeBuyUsd, 2)
      : 0;
  const blocked = params.verdict === 'TRAP_UNSELLABLE';

  const splitsList: readonly (1 | 4 | 10)[] = [1, 4, 10];
  const provisional = splitsList.map((splits) => {
    const trancheBuyUsd = roundTo(safeTargetUsd / splits, 2);
    const trancheInputRaw = Math.max(0, Math.round(trancheBuyUsd * 1e6)).toString();
    const intervalMinutes = computeSmartSplitIntervalMinutes(
      splits,
      trancheBuyUsd,
      params.volume24hUsd,
    );
    const totalWindowMinutes =
      splits === 1 ? 0 : roundTo((splits - 1) * intervalMinutes, 1);

    if (blocked || trancheBuyUsd <= 0) {
      return {
        splits,
        trancheBuyUsd,
        trancheInputRaw,
        estimatedEntryImpactPct: 100,
        estimatedRoundTripLossPct: 100,
        estimatedProceedsUsd: 0,
        intervalMinutes,
        totalWindowMinutes,
        routeAvailable: false,
      };
    }

    const est = interpolateCurveLossPct(params.curve, trancheBuyUsd);
    const estimatedProceedsUsd = est.routeAvailable
      ? roundTo(safeTargetUsd * (1 - est.roundTripLossPct / 100), 2)
      : 0;

    return {
      splits,
      trancheBuyUsd,
      trancheInputRaw,
      estimatedEntryImpactPct: est.entryImpactPct,
      estimatedRoundTripLossPct: est.roundTripLossPct,
      estimatedProceedsUsd,
      intervalMinutes,
      totalWindowMinutes,
      routeAvailable: est.routeAvailable,
    };
  });

  const singleProceeds = provisional[0].estimatedProceedsUsd;
  const options = provisional.map((opt) => ({
    ...opt,
    savingsUsdVsSingle:
      opt.splits === 1 || !opt.routeAvailable
        ? 0
        : Math.max(0, roundTo(opt.estimatedProceedsUsd - singleProceeds, 2)),
  })) as [SmartSplitEntryOption, SmartSplitEntryOption, SmartSplitEntryOption];

  let recommendedSplits: 1 | 4 | 10 = 1;
  if (!blocked) {
    const [opt1, opt4, opt10] = options;
    if (opt1.estimatedRoundTripLossPct >= 5) {
      if (opt10.routeAvailable && opt10.savingsUsdVsSingle > opt4.savingsUsdVsSingle * 1.15) {
        recommendedSplits = 10;
      } else if (opt4.routeAvailable && opt4.savingsUsdVsSingle > 0) {
        recommendedSplits = 4;
      }
    }
  }

  return {
    targetBuyUsd: safeTargetUsd,
    safeBuyUsd,
    recommendedSplits,
    options,
    blocked,
    ...(blocked
      ? {
          blockReason:
            'Execution blocked: chained sell-back quote failed or exceeded 95% impact (Unsellable Trap).',
        }
      : {}),
  };
}

// ----------------------------------------------------------------------------
// Holder Dump Pressure — Capped Verdict Escalation (shared by UI, OG, MCP)
// ----------------------------------------------------------------------------

export const DUMP_PRESSURE_RULES = {
  /** Worst Top 1 / Top 5 exit value drop (pp) that steps the verdict up one level. */
  escalateDropPct: 50,
  /** Worst Top 1 / Top 5 exit value drop (pp) that appends an informational reason. */
  infoDropPct: 25,
  /** Cohorts considered for escalation. */
  cohorts: ['top1', 'top5'] as const satisfies readonly DumpCohortId[],
  /** Escalation never exceeds this verdict. */
  ceiling: 'HIGH_RISK' as TrapVerdict,
} as const;

const DUMP_COHORT_PHRASES: Record<DumpCohortId, string> = {
  top1: 'the top holder sells',
  top5: 'the top 5 holders sell',
  top10: 'the top 10 holders sell',
  inProfit: 'in-profit traders sell',
};

export function computeDumpPressureEscalation(
  scenarios: readonly DumpCohortScenario[],
): DumpPressureEscalation {
  let worst: DumpCohortScenario | undefined;
  for (const s of scenarios) {
    if (s.empty) continue;
    if (!(DUMP_PRESSURE_RULES.cohorts as readonly DumpCohortId[]).includes(s.cohortId)) continue;
    if (!worst || s.exitValueDropPct > worst.exitValueDropPct) worst = s;
  }
  if (!worst) {
    return { worstDropPct: 0, outcome: 'none' };
  }
  const dropPct = worst.exitValueDropPct;
  const reason = `If ${DUMP_COHORT_PHRASES[worst.cohortId]} first, your exit loses ${Math.round(dropPct)}%.`;
  if (dropPct >= DUMP_PRESSURE_RULES.escalateDropPct) {
    return { worstCohortId: worst.cohortId, worstDropPct: dropPct, outcome: 'escalate', reason };
  }
  if (dropPct >= DUMP_PRESSURE_RULES.infoDropPct) {
    return { worstCohortId: worst.cohortId, worstDropPct: dropPct, outcome: 'info', reason };
  }
  return { worstCohortId: worst.cohortId, worstDropPct: dropPct, outcome: 'none' };
}

export function applyDumpPressureEscalation(params: {
  verdict: TrapVerdict;
  reasons: readonly string[];
  dumpPressure?: Pick<DumpPressureResponse, 'available' | 'scenarios'> | null;
}): {
  verdict: TrapVerdict;
  label: string;
  reasons: string[];
  escalated: boolean;
  escalation?: DumpPressureEscalation;
} {
  const { verdict, dumpPressure } = params;
  const reasons = [...params.reasons];
  const unchanged = { verdict, label: TRAP_VERDICT_LABELS[verdict], reasons, escalated: false };

  if (!dumpPressure?.available || verdict === 'TRAP_UNSELLABLE') {
    return unchanged;
  }

  const escalation = computeDumpPressureEscalation(dumpPressure.scenarios);
  if (escalation.outcome === 'none' || !escalation.reason) {
    return { ...unchanged, escalation };
  }

  let next: TrapVerdict = verdict;
  if (escalation.outcome === 'escalate') {
    const stepped = stepUpVerdict(verdict);
    next =
      VERDICT_RANK[stepped] > VERDICT_RANK[DUMP_PRESSURE_RULES.ceiling]
        ? verdict
        : stepped;
  }
  const escalated = next !== verdict;

  return {
    verdict: next,
    label: TRAP_VERDICT_LABELS[next],
    reasons: escalated ? [escalation.reason, ...reasons] : [...reasons, escalation.reason],
    escalated,
    escalation,
  };
}
