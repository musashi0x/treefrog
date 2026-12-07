import { roundTo } from './exit-math';
import {
  TRAPPED_PRICE_IMPACT_THRESHOLD,
  type ExitCurvePoint,
  type PortfolioExitValueResponse,
  type TokenExitBreakdown,
  type TokenPriceSource,
} from './types';

export type PortfolioGrade = 'A' | 'B' | 'C' | 'D' | 'F';
export type TokenFocusAction = 'exit-now' | 'smart-split' | 'trace' | 'drain';

export interface RankedVerdictAction {
  id: string;
  rank: 1 | 2 | 3;
  urgency: 'urgent' | 'warn' | 'info' | 'good';
  verb: 'Exit Now' | 'Split Exit' | 'Inspect Drain' | 'View Trace' | 'Hold';
  title: string;
  subtitle: string;
  tokenMint?: string;
  actionType?: TokenFocusAction;
}

export interface PortfolioInsightItem {
  id: string;
  severity: 'critical' | 'warn' | 'info' | 'good';
  title: string;
  description: string;
  tokenMint?: string;
  actionType?: TokenFocusAction;
  actionLabel?: string;
}

export interface PortfolioInsightsSummary {
  grade: PortfolioGrade;
  gradeLabel: string;
  score: number;
  recoverablePct: number;
  haircutPct: number;
  trappedLossUsd: number;
  slippageLossUsd: number;
  trappedCount: number;
  drainedCount: number;
  highImpactCount: number;
  healthyCount: number;
  summarySentence: string;
  verdictHeadline: string;
  insights: PortfolioInsightItem[];
  rankedActions: RankedVerdictAction[];
}

export interface WhatIfSimulationResult {
  sellPct: number;
  tokensToSell: number;
  chunkPaperUsd: number;
  expectedCashUsd: number;
  priceImpactPct: number;
  slippageLossUsd: number;
  equivalentFullExitUsd: number;
  savedVsDumpUsd: number;
  isTrapped: boolean;
}

export interface RecentWalletEntry {
  address: string;
  label?: string;
  paperValueUsd?: number;
  realExitValueUsd?: number;
  haircutPct?: number;
  grade?: PortfolioGrade;
  scannedAt: string;
}

const RECENT_WALLETS_STORAGE_KEY = 'treefrog:recent-wallets:v1';
const MAX_RECENT_WALLETS = 6;

export interface PoolDrainLike {
  isDrained?: boolean;
  status?: string;
  drainSeverity?: string | null;
}

export function isTokenDrained(
  poolOrToken?: (PoolDrainLike & { primaryPool?: PoolDrainLike | null }) | null,
): boolean {
  if (!poolOrToken) {
    return false;
  }
  const target = poolOrToken.primaryPool ?? poolOrToken;
  return Boolean(
    target.isDrained ||
      target.status === 'Liquidity Drained' ||
      target.drainSeverity === 'CRITICAL',
  );
}

export function isTokenTrapped(token: TokenExitBreakdown): boolean {
  return (
    token.status === 'ILLIQUID_TRAPPED' ||
    !token.routeFound ||
    token.priceImpactPct > TRAPPED_PRICE_IMPACT_THRESHOLD
  );
}

const isTokenTrappedSafe = isTokenTrapped;

export function formatPct(pct: number, decimals = 1): string {
  if (!Number.isFinite(pct) || Number.isNaN(pct) || Math.abs(pct) < 0.05) {
    return '0%';
  }
  return `${pct.toFixed(decimals)}%`;
}

export function formatRelativeTime(isoTimestamp: string, nowMs = Date.now()): string {
  const parsed = Date.parse(isoTimestamp);
  if (!Number.isFinite(parsed)) {
    return 'just now';
  }
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 5) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function formatCompactUsdInline(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0';
  if (amount >= 1000) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0,
    }).format(amount);
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: amount < 10 ? 2 : 0,
    maximumFractionDigits: amount < 10 ? 2 : 0,
  }).format(amount);
}

export function formatUsdValue(amount: number): string {
  if (!Number.isFinite(amount) || Number.isNaN(amount)) {
    return '$0';
  }
  const abs = Math.abs(amount);
  if (abs < 0.0001) {
    return '$0';
  }
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1) {
    const isWholeDollar = Math.abs(abs - Math.round(abs)) < 0.005;
    const formatted = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: isWholeDollar ? 0 : 2,
      maximumFractionDigits: isWholeDollar ? 0 : 2,
    }).format(abs);
    return `${sign}${formatted}`;
  }
  const formattedSmall = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: abs < 0.01 ? 4 : 2,
  }).format(abs);
  return `${sign}${formattedSmall}`;
}

export const formatUsd = formatUsdValue;

export function formatCompactUsd(amount: number): string {
  if (!Number.isFinite(amount) || Number.isNaN(amount)) {
    return '$0';
  }
  const abs = Math.abs(amount);
  if (abs < 0.0001) {
    return '$0';
  }
  if (abs < 1_000) {
    return formatUsdValue(amount);
  }
  const sign = amount < 0 ? '-' : '';
  const fmt = (n: number) => (Number.isInteger(n) ? n.toFixed(0) : n.toFixed(1));

  if (abs >= 1_000_000_000) {
    const scaled = Math.round((abs / 1_000_000_000) * 10) / 10;
    return `${sign}$${fmt(scaled)}B`;
  }
  if (abs >= 1_000_000) {
    const scaled = Math.round((abs / 1_000_000) * 10) / 10;
    if (scaled >= 1_000) {
      return `${sign}$1B`;
    }
    return `${sign}$${fmt(scaled)}M`;
  }
  const scaled = Math.round((abs / 1_000) * 10) / 10;
  if (scaled >= 1_000) {
    return `${sign}$1M`;
  }
  return `${sign}$${fmt(scaled)}k`;
}

export function getExitRiskGridColsClass(factorCount: number): string {
  return factorCount === 3 || factorCount === 5 || factorCount === 6
    ? 'sm:grid-cols-2 lg:grid-cols-3'
    : 'sm:grid-cols-2 lg:grid-cols-4';
}

export function formatTokenBalance(amount: number): string {
  if (!Number.isFinite(amount) || Number.isNaN(amount) || amount <= 0) {
    return '0';
  }
  if (amount >= 1_000_000) {
    return new Intl.NumberFormat('en-US', {
      maximumFractionDigits: 0,
    }).format(amount);
  }
  if (amount >= 1) {
    return new Intl.NumberFormat('en-US', {
      maximumFractionDigits: 2,
    }).format(amount);
  }
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 6,
  }).format(amount);
}

export const formatTokenAmount = formatTokenBalance;

export function formatSpotPrice(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0.00';
  if (price >= 100) return `$${price.toFixed(2)}`;
  if (price >= 1) return `$${price.toFixed(3)}`;
  if (price >= 0.01) return `$${price.toFixed(4)}`;
  if (price >= 0.0001) return `$${price.toFixed(6)}`;
  return `$${price.toExponential(2)}`;
}

export function formatPriceSourceLabel(source?: TokenPriceSource): string {
  switch (source) {
    case 'coingecko':
      return 'CoinGecko Onchain';
    case 'helius':
      return 'Helius DAS';
    default:
      return 'No Spot Price';
  }
}

export function formatDetectionMethodLabel(method?: string): string {
  switch (method) {
    case 'liquidity_events':
      return 'On-chain LP Removals';
    case 'reserve_delta':
      return 'Pool Reserve Drop (may include price)';
    case 'reserve_heuristic':
      return 'Reserve Depth Heuristic';
    default:
      return 'Unavailable';
  }
}

export function computePortfolioInsights(
  portfolio: PortfolioExitValueResponse,
): PortfolioInsightsSummary {
  const paperUsd = Math.max(0, Number.isFinite(portfolio.totalPaperValueUsd) ? portfolio.totalPaperValueUsd : 0);
  const realUsd = Math.max(0, Number.isFinite(portfolio.totalRealExitValueUsd) ? portfolio.totalRealExitValueUsd : 0);
  const totalLossUsd = Math.max(0, roundTo(paperUsd - realUsd, 2));
  const haircutPct =
    paperUsd > 0 && Number.isFinite(portfolio.liquidityHaircutPct)
      ? Math.min(100, Math.max(0, portfolio.liquidityHaircutPct))
      : paperUsd > 0
        ? Math.min(100, Math.max(0, roundTo(((paperUsd - realUsd) / paperUsd) * 100, 1)))
        : 0;
  const recoverablePct = paperUsd > 0 ? roundTo(Math.max(0, 100 - haircutPct), 1) : 100;

  let trappedLossUsd = 0;
  let slippageLossUsd = 0;
  let trappedCount = 0;
  let drainedCount = 0;
  let highImpactCount = 0;
  let healthyCount = 0;

  let topSplitCandidate: TokenExitBreakdown | null = null;
  let topNonUrgentSplitCandidate: TokenExitBreakdown | null = null;
  let topDrainedToken: TokenExitBreakdown | null = null;
  let topTrappedToken: TokenExitBreakdown | null = null;
  let topUrgentExitToken: TokenExitBreakdown | null = null;

  for (const token of portfolio.tokens) {
    const trapped = isTokenTrappedSafe(token);
    const drained = isTokenDrained(token);
    const collapsed = Boolean(token.primaryPool?.isPriceCollapsed);
    const tokenLoss = Math.max(
      0,
      Number.isFinite(token.lossUsd)
        ? token.lossUsd
        : token.paperValueUsd - token.realExitValueUsd,
    );

    if (trapped) {
      trappedCount += 1;
      trappedLossUsd += tokenLoss;
      if (!topTrappedToken || tokenLoss > topTrappedToken.lossUsd) {
        topTrappedToken = token;
      }
    } else {
      slippageLossUsd += tokenLoss;
      if ((drained || collapsed) && token.realExitValueUsd > 0) {
        if (
          !topUrgentExitToken ||
          token.realExitValueUsd > topUrgentExitToken.realExitValueUsd
        ) {
          topUrgentExitToken = token;
        }
      }
      if (token.status === 'HIGH_IMPACT' || token.priceImpactPct >= 0.05) {
        highImpactCount += 1;
        if (!topSplitCandidate || tokenLoss > topSplitCandidate.lossUsd) {
          topSplitCandidate = token;
        }
        if (
          !drained &&
          !collapsed &&
          (!topNonUrgentSplitCandidate ||
            tokenLoss > topNonUrgentSplitCandidate.lossUsd)
        ) {
          topNonUrgentSplitCandidate = token;
        }
      } else {
        healthyCount += 1;
      }
    }

    if (drained) {
      drainedCount += 1;
      if (
        !topDrainedToken ||
        (token.primaryPool?.recentRemoveUsd ?? 0) >
          (topDrainedToken.primaryPool?.recentRemoveUsd ?? 0)
      ) {
        topDrainedToken = token;
      }
    }
  }

  trappedLossUsd = roundTo(trappedLossUsd, 2);
  slippageLossUsd = roundTo(slippageLossUsd, 2);

  // Align components so trapped + slippage sums cleanly to totalLossUsd
  const componentSum = trappedLossUsd + slippageLossUsd;
  if (totalLossUsd > 0 && componentSum > 0 && Math.abs(componentSum - totalLossUsd) > 0.05) {
    const scale = totalLossUsd / componentSum;
    trappedLossUsd = roundTo(trappedLossUsd * scale, 2);
    slippageLossUsd = roundTo(Math.max(0, totalLossUsd - trappedLossUsd), 2);
  } else if (totalLossUsd === 0) {
    trappedLossUsd = 0;
    slippageLossUsd = 0;
  }

  let grade: PortfolioGrade = 'A';
  let gradeLabel = 'Highly Liquid';
  let score = 100;

  if (paperUsd <= 0) {
    grade = 'A';
    gradeLabel = 'No Exposure';
    score = 100;
  } else {
    const rawScore = Math.round(
      Math.max(
        0,
        Math.min(
          100,
          100 - haircutPct * 0.9 - drainedCount * 6 - trappedCount * 3,
        ),
      ),
    );
    score = rawScore;
    if (haircutPct >= 60 || (paperUsd > 0 && realUsd <= 0)) {
      grade = 'F';
      gradeLabel = 'Severe Exit Trap';
    } else if (haircutPct >= 35) {
      grade = 'D';
      gradeLabel = 'Heavy Round-Trip Impact';
    } else if (haircutPct >= 15 || drainedCount > 0) {
      grade = 'C';
      gradeLabel = 'Moderate Exit Friction';
    } else if (haircutPct >= 5 || trappedCount > 0) {
      grade = 'B';
      gradeLabel = 'Mild Slippage';
    } else {
      grade = 'A';
      gradeLabel = 'Highly Liquid';
    }
  }

  let summarySentence = '';
  if (paperUsd <= 0) {
    summarySentence =
      'No priced token exposure was found in this wallet, so there is $0 exit slippage risk.';
  } else if (totalLossUsd < 1 || haircutPct < 0.5) {
    summarySentence = `Your wallet shows ${formatCompactUsdInline(paperUsd)} and virtually all of it (${formatCompactUsdInline(realUsd)}) can actually be cashed out today with minimal pool impact.`;
  } else {
    const parts: string[] = [];
    if (trappedLossUsd > 1) {
      parts.push(
        `${formatCompactUsdInline(trappedLossUsd)} is stuck in ${trappedCount} trapped token${trappedCount === 1 ? '' : 's'} with no liquid route`,
      );
    }
    if (slippageLossUsd > 1) {
      parts.push(
        `${formatCompactUsdInline(slippageLossUsd)} would be lost to thin-pool slippage`,
      );
    }
    const detailSentence = parts.length > 0 ? ` ${parts.join(' and ')}.` : '';
    summarySentence = `Your wallet displays ${formatCompactUsdInline(paperUsd)}, but selling everything right now only yields ${formatCompactUsdInline(realUsd)} (${recoverablePct.toFixed(1)}%).${detailSentence}`;
  }

  const insights: PortfolioInsightItem[] = [];

  if (topSplitCandidate && topSplitCandidate.lossUsd >= 10) {
    insights.push({
      id: `split-${topSplitCandidate.mint}`,
      severity: 'warn',
      title: `Split ${topSplitCandidate.symbol} to cut slippage`,
      description: `Selling 100% of ${topSplitCandidate.symbol} at once loses ${formatCompactUsdInline(topSplitCandidate.lossUsd)} (${(topSplitCandidate.priceImpactPct * 100).toFixed(1)}% impact). Splitting into smaller tranches preserves more cash.`,
      tokenMint: topSplitCandidate.mint,
      actionType: 'smart-split',
      actionLabel: 'Simulate Split',
    });
  }

  if (topDrainedToken && topDrainedToken.primaryPool) {
    const removed = topDrainedToken.primaryPool.recentRemoveUsd;
    insights.push({
      id: `drain-${topDrainedToken.mint}`,
      severity: 'critical',
      title: `${topDrainedToken.symbol} pool recently drained`,
      description:
        removed > 0
          ? `${formatCompactUsdInline(removed)} in liquidity was removed from ${topDrainedToken.primaryPool.dex} recently, leaving only ${formatCompactUsdInline(topDrainedToken.primaryPool.reserveInUsd)} in the pool.`
          : `Abnormal liquidity removal was detected on ${topDrainedToken.primaryPool.dex}. Inspect pool events before trading.`,
      tokenMint: topDrainedToken.mint,
      actionType: 'drain',
      actionLabel: 'Inspect Drain',
    });
  }

  if (topTrappedToken) {
    insights.push({
      id: `trapped-${topTrappedToken.mint}`,
      severity: 'critical',
      title: `${trappedCount} trapped position${trappedCount === 1 ? '' : 's'} ($0 real exit)`,
      description: `${topTrappedToken.symbol} shows ${formatCompactUsdInline(topTrappedToken.paperValueUsd)} on paper, but Jupiter found no viable exit below 95% impact.`,
      tokenMint: topTrappedToken.mint,
      actionType: 'trace',
      actionLabel: 'View Trace',
    });
  }

  if (insights.length === 0) {
    insights.push({
      id: 'healthy-portfolio',
      severity: 'good',
      title: 'Clean exit liquidity across your holdings',
      description:
        'No drained pools or severe slippage traps were found. Click Trace on any row to inspect exact prices and swap routes.',
    });
  }

  let verdictHeadline = '';
  if (paperUsd <= 0) {
    verdictHeadline =
      'No priced token balances found — $0 exit slippage risk.';
  } else if (topUrgentExitToken) {
    const reasonWord = topUrgentExitToken.primaryPool?.isPriceCollapsed
      ? 'collapsing'
      : 'draining';
    verdictHeadline = `You can actually get ${formatCompactUsdInline(realUsd)} of your ${formatCompactUsdInline(paperUsd)} — ${topUrgentExitToken.symbol} is ${reasonWord}: exit now.`;
  } else if (topTrappedToken && topSplitCandidate) {
    verdictHeadline = `You can actually get ${formatCompactUsdInline(realUsd)} of your ${formatCompactUsdInline(paperUsd)} — ${topTrappedToken.symbol} is trapped ($0 exit) and ${topSplitCandidate.symbol} needs a split exit.`;
  } else if (topSplitCandidate) {
    verdictHeadline = `You can actually get ${formatCompactUsdInline(realUsd)} of your ${formatCompactUsdInline(paperUsd)} — split ${topSplitCandidate.symbol} to cut slippage.`;
  } else if (topTrappedToken) {
    verdictHeadline = `You can actually get ${formatCompactUsdInline(realUsd)} of your ${formatCompactUsdInline(paperUsd)} — ${trappedCount} trapped token${trappedCount === 1 ? '' : 's'} cannot be sold.`;
  } else {
    verdictHeadline = `You can actually get ${formatCompactUsdInline(realUsd)} of your ${formatCompactUsdInline(paperUsd)} — liquidity is healthy across all positions.`;
  }

  const rawActions: Array<Omit<RankedVerdictAction, 'rank'>> = [];
  const seenKeys = new Set<string>();
  const pushAction = (item: Omit<RankedVerdictAction, 'rank'>) => {
    const dedupeKey = `${item.tokenMint ?? 'none'}:${item.actionType ?? item.verb}`;
    if (seenKeys.has(dedupeKey) || rawActions.length >= 3) return;
    seenKeys.add(dedupeKey);
    rawActions.push(item);
  };

  if (topUrgentExitToken) {
    const pool = topUrgentExitToken.primaryPool;
    const reasonText = pool?.isPriceCollapsed
      ? `Price collapsed${pool.priceDrop24hPct ? ` -${pool.priceDrop24hPct.toFixed(1)}%` : ''} · ${formatCompactUsdInline(topUrgentExitToken.realExitValueUsd)} executable`
      : `Pool draining${pool?.recentRemoveUsd ? ` (-${formatCompactUsdInline(pool.recentRemoveUsd)})` : ''} · ${formatCompactUsdInline(topUrgentExitToken.realExitValueUsd)} executable`;
    pushAction({
      id: `verdict-exit-${topUrgentExitToken.mint}`,
      urgency: 'urgent',
      verb: 'Exit Now',
      title: `Exit ${topUrgentExitToken.symbol} now`,
      subtitle: reasonText,
      tokenMint: topUrgentExitToken.mint,
      actionType: 'exit-now',
    });
  }

  const splitPick =
    topNonUrgentSplitCandidate && topNonUrgentSplitCandidate.lossUsd >= 10
      ? topNonUrgentSplitCandidate
      : !topUrgentExitToken && topSplitCandidate && topSplitCandidate.lossUsd >= 10
        ? topSplitCandidate
        : null;

  if (splitPick) {
    pushAction({
      id: `verdict-split-${splitPick.mint}`,
      urgency: 'warn',
      verb: 'Split Exit',
      title: `Split ${splitPick.symbol} exit`,
      subtitle: `Cut ${(splitPick.priceImpactPct * 100).toFixed(1)}% impact (-${formatCompactUsdInline(splitPick.lossUsd)} vs spot)`,
      tokenMint: splitPick.mint,
      actionType: 'smart-split',
    });
  }

  if (
    topDrainedToken &&
    topDrainedToken.primaryPool &&
    topDrainedToken.mint !== topUrgentExitToken?.mint
  ) {
    const removed = topDrainedToken.primaryPool.recentRemoveUsd;
    pushAction({
      id: `verdict-drain-${topDrainedToken.mint}`,
      urgency: 'urgent',
      verb: 'Inspect Drain',
      title: `Inspect ${topDrainedToken.symbol} pool`,
      subtitle:
        removed > 0
          ? `${formatCompactUsdInline(removed)} LP removed on ${topDrainedToken.primaryPool.dex}`
          : `Abnormal drain detected on ${topDrainedToken.primaryPool.dex}`,
      tokenMint: topDrainedToken.mint,
      actionType: 'drain',
    });
  }

  if (topTrappedToken) {
    pushAction({
      id: `verdict-trapped-${topTrappedToken.mint}`,
      urgency: 'info',
      verb: 'View Trace',
      title: `${topTrappedToken.symbol} trapped ($0 exit)`,
      subtitle: `${formatCompactUsdInline(topTrappedToken.paperValueUsd)} paper · no liquid route <95% impact`,
      tokenMint: topTrappedToken.mint,
      actionType: 'trace',
    });
  }

  if (rawActions.length === 0) {
    pushAction({
      id: 'verdict-hold-healthy',
      urgency: 'good',
      verb: 'Hold',
      title: 'Hold or exit anytime',
      subtitle: 'Deep pool liquidity with minimal slippage across your holdings.',
    });
  }

  const rankedActions: RankedVerdictAction[] = rawActions.map((item, index) => ({
    ...item,
    rank: (index + 1) as 1 | 2 | 3,
  }));

  return {
    grade,
    gradeLabel,
    score,
    recoverablePct,
    haircutPct,
    trappedLossUsd,
    slippageLossUsd,
    trappedCount,
    drainedCount,
    highImpactCount,
    healthyCount,
    summarySentence,
    verdictHeadline,
    insights: insights.slice(0, 3),
    rankedActions,
  };
}

export function simulateWhatIfExit(
  token: TokenExitBreakdown,
  sellPctInput: number,
  realCurve?: ExitCurvePoint[],
): WhatIfSimulationResult {
  const sellPct = Math.min(100, Math.max(1, Math.round(sellPctInput)));
  const fraction = sellPct / 100;
  const tokensToSell = token.uiBalance * fraction;
  const paperUsd = Math.max(0, token.paperValueUsd);
  const chunkPaperUsd = roundTo(paperUsd * fraction, 2);
  const trapped = isTokenTrappedSafe(token);

  if (trapped && (!realCurve || realCurve.every((p) => !p.routeAvailable))) {
    return {
      sellPct,
      tokensToSell,
      chunkPaperUsd,
      expectedCashUsd: 0,
      priceImpactPct: 1,
      slippageLossUsd: chunkPaperUsd,
      equivalentFullExitUsd: 0,
      savedVsDumpUsd: 0,
      isTrapped: true,
    };
  }

  let impactPct = Math.min(0.95, Math.max(0, token.priceImpactPct));

  if (realCurve && realCurve.length >= 2) {
    const sorted = [...realCurve].sort((a, b) => a.sellPct - b.sellPct);
    const exact = sorted.find((p) => p.sellPct === sellPct);
    if (exact) {
      if (!exact.routeAvailable || exact.priceImpactPct > TRAPPED_PRICE_IMPACT_THRESHOLD) {
        return {
          sellPct,
          tokensToSell,
          chunkPaperUsd,
          expectedCashUsd: 0,
          priceImpactPct: 1,
          slippageLossUsd: chunkPaperUsd,
          equivalentFullExitUsd: 0,
          savedVsDumpUsd: 0,
          isTrapped: true,
        };
      }
      impactPct = Math.min(0.95, Math.max(0, exact.priceImpactPct));
      const expectedCashUsd = roundTo(exact.expectedOutUsd, 2);
      const equivalentFullExitUsd = roundTo(expectedCashUsd / fraction, 2);
      const savedVsDumpUsd = Math.max(
        0,
        roundTo(equivalentFullExitUsd - token.realExitValueUsd, 2),
      );
      return {
        sellPct,
        tokensToSell,
        chunkPaperUsd,
        expectedCashUsd,
        priceImpactPct: impactPct,
        slippageLossUsd: Math.max(0, roundTo(chunkPaperUsd - expectedCashUsd, 2)),
        equivalentFullExitUsd,
        savedVsDumpUsd,
        isTrapped: false,
      };
    }

    // Extrapolate smoothly from (0%, 0 impact) when sellPct < smallest curve point
    if (sellPct < sorted[0].sellPct) {
      const first = sorted[0];
      if (!first.routeAvailable || first.priceImpactPct > TRAPPED_PRICE_IMPACT_THRESHOLD) {
        return {
          sellPct,
          tokensToSell,
          chunkPaperUsd,
          expectedCashUsd: 0,
          priceImpactPct: 1,
          slippageLossUsd: chunkPaperUsd,
          equivalentFullExitUsd: 0,
          savedVsDumpUsd: 0,
          isTrapped: true,
        };
      }
      const ratio = sellPct / Math.max(1, first.sellPct);
      const firstImpact = Math.min(0.95, Math.max(0, first.priceImpactPct));
      impactPct = roundTo(firstImpact * ratio, 4);
      const firstChunkPaper = paperUsd * (first.sellPct / 100);
      const firstProceedsRatio =
        firstChunkPaper > 0 ? first.expectedOutUsd / firstChunkPaper : 1 - firstImpact;
      const proceedsRatio = Math.max(0, 1 - (1 - firstProceedsRatio) * ratio);
      const expectedCashUsd = roundTo(chunkPaperUsd * proceedsRatio, 2);
      const equivalentFullExitUsd = roundTo(expectedCashUsd / fraction, 2);
      const savedVsDumpUsd = Math.max(
        0,
        roundTo(equivalentFullExitUsd - token.realExitValueUsd, 2),
      );
      return {
        sellPct,
        tokensToSell,
        chunkPaperUsd,
        expectedCashUsd,
        priceImpactPct: impactPct,
        slippageLossUsd: Math.max(0, roundTo(chunkPaperUsd - expectedCashUsd, 2)),
        equivalentFullExitUsd,
        savedVsDumpUsd,
        isTrapped: false,
      };
    }

    // Interpolate between curve neighbors
    let lower = sorted[0];
    let upper = sorted[sorted.length - 1];
    for (let i = 0; i < sorted.length - 1; i += 1) {
      if (sellPct >= sorted[i].sellPct && sellPct <= sorted[i + 1].sellPct) {
        lower = sorted[i];
        upper = sorted[i + 1];
        break;
      }
    }

    if (
      !lower.routeAvailable ||
      !upper.routeAvailable ||
      lower.priceImpactPct > TRAPPED_PRICE_IMPACT_THRESHOLD ||
      upper.priceImpactPct > TRAPPED_PRICE_IMPACT_THRESHOLD
    ) {
      return {
        sellPct,
        tokensToSell,
        chunkPaperUsd,
        expectedCashUsd: 0,
        priceImpactPct: 1,
        slippageLossUsd: chunkPaperUsd,
        equivalentFullExitUsd: 0,
        savedVsDumpUsd: 0,
        isTrapped: true,
      };
    }

    const span = Math.max(1, upper.sellPct - lower.sellPct);
    const t = Math.min(1, Math.max(0, (sellPct - lower.sellPct) / span));
    const rawImpact =
      lower.priceImpactPct + (upper.priceImpactPct - lower.priceImpactPct) * t;
    if (rawImpact > TRAPPED_PRICE_IMPACT_THRESHOLD) {
      return {
        sellPct,
        tokensToSell,
        chunkPaperUsd,
        expectedCashUsd: 0,
        priceImpactPct: 1,
        slippageLossUsd: chunkPaperUsd,
        equivalentFullExitUsd: 0,
        savedVsDumpUsd: 0,
        isTrapped: true,
      };
    }
    impactPct = Math.min(0.95, Math.max(0, rawImpact));

    const lowerChunkPaper = paperUsd * (lower.sellPct / 100);
    const upperChunkPaper = paperUsd * (upper.sellPct / 100);
    const lowerProceedsRatio =
      lowerChunkPaper > 0 ? lower.expectedOutUsd / lowerChunkPaper : 1 - lower.priceImpactPct;
    const upperProceedsRatio =
      upperChunkPaper > 0 ? upper.expectedOutUsd / upperChunkPaper : 1 - upper.priceImpactPct;
    const proceedsRatio = Math.max(
      0,
      lowerProceedsRatio + (upperProceedsRatio - lowerProceedsRatio) * t,
    );
    const expectedCashUsd = roundTo(chunkPaperUsd * proceedsRatio, 2);
    const equivalentFullExitUsd = roundTo(expectedCashUsd / fraction, 2);
    const savedVsDumpUsd = Math.max(
      0,
      roundTo(equivalentFullExitUsd - token.realExitValueUsd, 2),
    );
    return {
      sellPct,
      tokensToSell,
      chunkPaperUsd,
      expectedCashUsd,
      priceImpactPct: roundTo(impactPct, 4),
      slippageLossUsd: Math.max(0, roundTo(chunkPaperUsd - expectedCashUsd, 2)),
      equivalentFullExitUsd,
      savedVsDumpUsd,
      isTrapped: false,
    };
  } else {
    const singleSideReserve = Math.max(0, token.primaryPool?.reserveInUsd ?? 0) / 2;
    const anchor =
      impactPct <= 0.0001 && singleSideReserve > 0 && paperUsd > 0
        ? Math.min(0.95, paperUsd / (singleSideReserve + paperUsd))
        : impactPct;

    if (anchor > 0.0001) {
      const k = anchor / Math.max(0.001, 1 - anchor);
      impactPct = Math.min(0.95, Math.max(0, (k * fraction) / (1 + k * fraction)));
    }
  }

  const expectedCashUsd = roundTo(chunkPaperUsd * (1 - impactPct), 2);
  const equivalentFullExitUsd = roundTo(expectedCashUsd / fraction, 2);
  const savedVsDumpUsd = Math.max(
    0,
    roundTo(equivalentFullExitUsd - token.realExitValueUsd, 2),
  );

  return {
    sellPct,
    tokensToSell,
    chunkPaperUsd,
    expectedCashUsd,
    priceImpactPct: roundTo(impactPct, 4),
    slippageLossUsd: Math.max(0, roundTo(chunkPaperUsd - expectedCashUsd, 2)),
    equivalentFullExitUsd,
    savedVsDumpUsd,
    isTrapped: false,
  };
}

function escapeCsvField(value: string | number | boolean | undefined): string {
  const str = value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatTokenRouteSummary(token: TokenExitBreakdown): string {
  const trace = token.quoteTrace;
  if (!trace) {
    return token.routeFound ? 'Jupiter Swap V2' : 'No route';
  }
  if (trace.source === 'usdc_direct') {
    return 'Direct USDC (1:1)';
  }
  if (trace.source === 'none' || !token.routeFound) {
    return 'No liquid route';
  }
  if (trace.hops.length === 0) {
    return `${token.symbol} -> ${trace.outputSymbol}`;
  }
  const chain = [
    token.symbol,
    ...trace.hops.map(
      (h) => `${h.dexLabel} -> ${h.outputSymbol ?? trace.outputSymbol}`,
    ),
  ];
  return chain.join(' via ');
}

export function buildAuditCsv(portfolio: PortfolioExitValueResponse): string {
  const headers = [
    'Symbol',
    'Name',
    'Mint',
    'Balance',
    'SpotPriceUsd',
    'PriceSource',
    'PaperValueUsd',
    'RealExitValueUsd',
    'LossUsd',
    'HaircutPct',
    'PriceImpactPct',
    'Status',
    'RouteSummary',
    'PrimaryDex',
    'PoolReserveUsd',
    'PoolDrained',
    'RecentRemoveUsd',
  ];

  const rows = portfolio.tokens.map((token) =>
    [
      token.symbol,
      token.name,
      token.mint,
      token.uiBalance,
      token.spotPriceUsd,
      formatPriceSourceLabel(token.priceSource),
      token.paperValueUsd,
      token.realExitValueUsd,
      token.lossUsd,
      token.haircutPct,
      roundTo(token.priceImpactPct * 100, 2),
      token.statusLabel,
      formatTokenRouteSummary(token),
      token.primaryPool?.dex ?? '',
      token.primaryPool?.reserveInUsd ?? '',
      token.primaryPool?.isDrained ?? false,
      token.primaryPool?.recentRemoveUsd ?? 0,
    ]
      .map(escapeCsvField)
      .join(','),
  );

  return [headers.join(','), ...rows].join('\n');
}

export function buildAuditJson(portfolio: PortfolioExitValueResponse): string {
  const insights = computePortfolioInsights(portfolio);
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      walletAddress: portfolio.walletAddress,
      scannedAt: portfolio.scannedAt,
      dataSource: portfolio.dataSource ?? 'live',
      summary: {
        totalPaperValueUsd: portfolio.totalPaperValueUsd,
        totalRealExitValueUsd: portfolio.totalRealExitValueUsd,
        totalLossUsd: portfolio.totalLossUsd,
        liquidityHaircutPct: portfolio.liquidityHaircutPct,
        grade: insights.grade,
        gradeLabel: insights.gradeLabel,
        score: insights.score,
        trappedLossUsd: insights.trappedLossUsd,
        slippageLossUsd: insights.slippageLossUsd,
        summarySentence: insights.summarySentence,
      },
      scanTrace: portfolio.scanTrace ?? null,
      tokens: portfolio.tokens.map((t) => ({
        symbol: t.symbol,
        name: t.name,
        mint: t.mint,
        uiBalance: t.uiBalance,
        spotPriceUsd: t.spotPriceUsd,
        priceSource: t.priceSource ?? 'none',
        formulaPaperValue: `${t.uiBalance} * ${t.spotPriceUsd} = ${t.paperValueUsd}`,
        paperValueUsd: t.paperValueUsd,
        realExitValueUsd: t.realExitValueUsd,
        lossUsd: t.lossUsd,
        haircutPct: t.haircutPct,
        priceImpactPct: roundTo(t.priceImpactPct * 100, 2),
        status: t.statusLabel,
        quoteTrace: t.quoteTrace ?? null,
        primaryPool: t.primaryPool ?? null,
      })),
    },
    null,
    2,
  );
}

export function loadRecentWallets(): RecentWalletEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(RECENT_WALLETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentWalletEntry =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as RecentWalletEntry).address === 'string' &&
          typeof (item as RecentWalletEntry).scannedAt === 'string',
      )
      .slice(0, MAX_RECENT_WALLETS);
  } catch {
    return [];
  }
}

export function saveRecentWallet(entry: RecentWalletEntry): RecentWalletEntry[] {
  const current = loadRecentWallets();
  const next = [
    entry,
    ...current.filter((item) => item.address !== entry.address),
  ].slice(0, MAX_RECENT_WALLETS);

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(
        RECENT_WALLETS_STORAGE_KEY,
        JSON.stringify(next),
      );
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }
  return next;
}

export function clearRecentWallets(): RecentWalletEntry[] {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(RECENT_WALLETS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return [];
}
