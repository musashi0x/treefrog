import { WALKTHROUGH_COPY as C } from '@/lib/copy';
import {
  interpolateMaxSafeBuyUsdWithTrace,
  type MaxSafeBuyTrace,
} from '@/lib/exit-math';
import { formatTokenAmount, formatUsd } from '@/lib/trace-utils';
import type {
  MaxSafeBuyThreshold,
  SwapRouteHop,
  TokenGuardReportResponse,
} from '@/lib/types';

export type WalkthroughSource = 'input' | 'jupiter' | 'coingecko' | 'calculated';

export type RoundTripFocusKey = 'sell-back' | 'round-trip-cost' | 'entry-exit-impact';
export type MaxSafeBuyFocusKey = 'msb-2' | 'msb-5' | 'msb-10';
export type WalkthroughFocusKey = RoundTripFocusKey | MaxSafeBuyFocusKey;

export interface WalkthroughStep {
  id: string;
  title: string;
  sentence: string;
  /** Formula with real values substituted, when the step is a calculation. */
  formula?: string;
  /** Headline result for this step (matches the number shown on the report). */
  result?: string;
  source: WalkthroughSource;
  status: 'ok' | 'failed';
  hops?: SwapRouteHop[];
  /** Which report numbers this step produces. */
  targetKeys: WalkthroughFocusKey[];
}

export interface MaxSafeBuySample {
  buyUsd: number;
  lossPct: number;
  trapped: boolean;
  isTarget: boolean;
}

export interface MaxSafeBuyWalkthrough {
  samples: MaxSafeBuySample[];
  steps: WalkthroughStep[];
}

const pct1 = (n: number) => `${n.toFixed(1)}%`;

function formatSolPrice(n: number): string {
  return `$${n.toFixed(2)}`;
}

function formatSolAmount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  return n >= 1 ? n.toFixed(4) : n.toFixed(6);
}

/** True when the report UI treats the position as an unsellable trap. */
export function isReportTrapped(report: TokenGuardReportResponse): boolean {
  return report.verdict === 'TRAP_UNSELLABLE' || Boolean(report.quote.trapped);
}

/** Display strings exactly as rendered by the report tiles (parity source). */
export function getTileDisplayValues(report: TokenGuardReportResponse): Record<
  RoundTripFocusKey,
  string
> & { entry: string; exit: string } {
  const q = report.quote;
  const trapped = isReportTrapped(report);
  const entry = q.buyRouteAvailable ? pct1(q.entryImpactPct) : 'No route';
  const exit = q.sellRouteAvailable ? pct1(q.exitImpactPct) : 'Trapped';
  return {
    'sell-back': trapped ? '$0' : formatUsd(q.roundTripProceedsUsd),
    'round-trip-cost': trapped ? '100.0%' : pct1(q.roundTripLossPct),
    'entry-exit-impact': `${entry} / ${exit}`,
    entry,
    exit,
  };
}

/** Display string exactly as rendered by a Max Safe Buy badge. */
export function formatThresholdBadge(t: MaxSafeBuyThreshold): string {
  return t.maxBuyUsd > 0
    ? `${t.exceedsSampledMax ? '≥' : ''}${formatUsd(t.maxBuyUsd)}`
    : '$0';
}

export function buildRoundTripSteps(
  report: TokenGuardReportResponse,
): WalkthroughStep[] {
  const q = report.quote;
  const symbol = report.token.symbol;
  const asset = q.quoteAsset;
  const trace = report.calcTrace;
  const solPrice =
    trace?.solPriceUsd && trace.solPriceUsd > 0 ? trace.solPriceUsd : undefined;
  const tiles = getTileDisplayValues(report);
  const buyStr = formatUsd(q.buyUsd);
  const tokensStr = formatTokenAmount(q.tokenOutUi);
  const steps: WalkthroughStep[] = [];

  // 1. Spend
  steps.push({
    id: 'spend',
    title: C.STEP_SPEND.title,
    sentence: C.STEP_SPEND.sentence(buyStr, asset, symbol),
    ...(asset === 'SOL'
      ? {
          formula: solPrice
            ? C.STEP_SPEND.solFormula(
                buyStr,
                formatSolPrice(solPrice),
                formatSolAmount(q.buyUsd / solPrice),
              )
            : `${buyStr} ÷ SOL price (${C.NOT_RECORDED})`,
        }
      : {}),
    result: buyStr,
    source: 'input',
    status: 'ok',
    targetKeys: [],
  });

  const allKeys: RoundTripFocusKey[] = [
    'sell-back',
    'round-trip-cost',
    'entry-exit-impact',
  ];

  // 2. Buy quote
  if (!q.buyRouteAvailable) {
    steps.push({
      id: 'buy-quote',
      title: C.STEP_BUY.title,
      sentence: C.STEP_BUY.failed(symbol, asset),
      result: C.STEP_BUY.failedResult,
      source: 'jupiter',
      status: 'failed',
      targetKeys: allKeys,
    });
    return steps;
  }

  steps.push({
    id: 'buy-quote',
    title: C.STEP_BUY.title,
    sentence: C.STEP_BUY.sentence(tokensStr, symbol, buyStr, tiles.entry),
    result: `${tokensStr} ${symbol}`,
    source: 'jupiter',
    status: 'ok',
    ...(q.buyHops?.length ? { hops: q.buyHops } : {}),
    targetKeys: ['entry-exit-impact'],
  });

  // 3. Sell-back quote (or failure)
  if (q.trapped) {
    const highImpact =
      q.exitImpactPct > 95 && q.exitImpactPct < 100;
    steps.push({
      id: 'sell-quote',
      title: C.STEP_SELL.title,
      sentence: highImpact
        ? C.STEP_SELL.failedHighImpact(pct1(q.exitImpactPct))
        : C.STEP_SELL.failedNoRoute(tokensStr, symbol),
      result: C.STEP_SELL.failedResult,
      source: 'jupiter',
      status: 'failed',
      ...(q.sellHops?.length ? { hops: q.sellHops } : {}),
      targetKeys: allKeys,
    });
    return steps;
  }

  const proceedsStr = formatUsd(q.roundTripProceedsUsd);
  const solOut =
    asset === 'SOL' && trace?.sellOutRaw
      ? Number(trace.sellOutRaw) / 1e9
      : asset === 'SOL' && solPrice
        ? q.roundTripProceedsUsd / solPrice
        : undefined;
  const sellOutLabel =
    asset === 'SOL'
      ? solOut !== undefined
        ? `${formatSolAmount(solOut)} SOL`
        : `SOL (${C.NOT_RECORDED})`
      : proceedsStr;

  steps.push({
    id: 'sell-quote',
    title: C.STEP_SELL.title,
    sentence: C.STEP_SELL.sentence(tokensStr, symbol, sellOutLabel, tiles.exit),
    result: asset === 'SOL' ? sellOutLabel : proceedsStr,
    source: 'jupiter',
    status: 'ok',
    ...(q.sellHops?.length ? { hops: q.sellHops } : {}),
    targetKeys:
      asset === 'SOL' ? ['entry-exit-impact'] : ['sell-back', 'entry-exit-impact'],
  });

  // 3b. SOL → USD conversion
  if (asset === 'SOL') {
    const solStr = solOut !== undefined ? formatSolAmount(solOut) : C.NOT_RECORDED;
    const priceStr = solPrice ? formatSolPrice(solPrice) : C.NOT_RECORDED;
    steps.push({
      id: 'sol-conversion',
      title: C.STEP_SOL.title,
      sentence: C.STEP_SOL.sentence(solStr, priceStr),
      formula: C.STEP_SOL.formula(solStr, priceStr, proceedsStr),
      result: proceedsStr,
      source: 'coingecko',
      status: 'ok',
      targetKeys: ['sell-back'],
    });
  }

  // Verdict-level trap (e.g. security-driven) even though a quote exists
  if (report.verdict === 'TRAP_UNSELLABLE') {
    steps.push({
      id: 'verdict-trap',
      title: C.STEP_VERDICT_TRAP.title,
      sentence: C.STEP_VERDICT_TRAP.sentence(
        report.verdictReasons[0] ?? report.verdictLabel,
      ),
      result: C.STEP_SELL.failedResult,
      source: 'calculated',
      status: 'failed',
      targetKeys: ['sell-back', 'round-trip-cost'],
    });
    return steps;
  }

  // 4. Loss in USD
  const lossUsdStr = formatUsd(q.roundTripLossUsd);
  steps.push({
    id: 'loss-usd',
    title: C.STEP_LOSS_USD.title,
    sentence: C.STEP_LOSS_USD.sentence,
    formula: C.STEP_LOSS_USD.formula(buyStr, proceedsStr, lossUsdStr),
    result: lossUsdStr,
    source: 'calculated',
    status: 'ok',
    targetKeys: [],
  });

  // 5. Loss %
  steps.push({
    id: 'loss-pct',
    title: C.STEP_LOSS_PCT.title,
    sentence: C.STEP_LOSS_PCT.sentence,
    formula: C.STEP_LOSS_PCT.formula(lossUsdStr, buyStr, tiles['round-trip-cost']),
    result: tiles['round-trip-cost'],
    source: 'calculated',
    status: 'ok',
    targetKeys: ['round-trip-cost'],
  });

  return steps;
}

/** Index of the last step that produces the focused number (or the last step). */
export function findFocusStepIndex(
  steps: readonly WalkthroughStep[],
  focus?: WalkthroughFocusKey,
): number {
  if (!focus) return steps.length - 1;
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    if (steps[i].targetKeys.includes(focus)) return i;
  }
  return steps.length - 1;
}

const TOLERANCES = [
  { tol: 2, key: 'msb-2', label: '2% Strict', field: 'at2Pct' },
  { tol: 5, key: 'msb-5', label: '5% Recommended', field: 'at5Pct' },
  { tol: 10, key: 'msb-10', label: '10% Aggressive', field: 'at10Pct' },
] as const;

function toleranceSentence(
  trace: MaxSafeBuyTrace,
  tolStr: string,
): { sentence: string; formula?: string } {
  const T = C.STEP_TOLERANCE;
  switch (trace.reason) {
    case 'interpolated': {
      const lo = trace.lower!;
      const hi = trace.upper!;
      const loUsd = formatUsd(lo.buyUsd);
      const hiUsd = formatUsd(hi.buyUsd);
      const loPct = pct1(lo.lossPct);
      const hiPct = pct1(hi.lossPct);
      return {
        sentence: T.interpolated(tolStr, loUsd, loPct, hiUsd, hiPct),
        formula: T.interpolatedFormula(
          loUsd,
          tolStr.replace('%', ''),
          lo.lossPct.toFixed(1),
          hi.lossPct.toFixed(1),
          hiUsd,
          formatUsd(trace.maxBuyUsd),
        ),
      };
    }
    case 'first-exceeds':
      return {
        sentence: T.firstExceeds(
          tolStr,
          formatUsd(trace.upper?.buyUsd ?? 0),
          pct1(trace.upper?.lossPct ?? 100),
        ),
      };
    case 'trapped-next':
      return {
        sentence: T.trappedNext(
          formatUsd(trace.lower?.buyUsd ?? 0),
          formatUsd(trace.upper?.buyUsd ?? 0),
        ),
      };
    case 'exceeds-sampled-max':
      return {
        sentence: T.exceedsSampledMax(
          tolStr,
          formatUsd(trace.lower?.buyUsd ?? 0),
          pct1(trace.lower?.lossPct ?? 0),
        ),
      };
    case 'no-route':
    default:
      return { sentence: T.noRoute };
  }
}

export function buildMaxSafeBuySteps(
  report: TokenGuardReportResponse,
): MaxSafeBuyWalkthrough {
  const samples: MaxSafeBuySample[] = [...report.curve]
    .filter((pt) => Number.isFinite(pt.buyUsd) && pt.buyUsd > 0)
    .sort((a, b) => a.buyUsd - b.buyUsd)
    .map((pt) => {
      const trapped = pt.trapped || !pt.sellRouteAvailable;
      return {
        buyUsd: pt.buyUsd,
        lossPct: trapped ? 100 : pt.roundTripLossPct,
        trapped,
        isTarget: Math.abs(pt.buyUsd - report.buyUsd) < 0.01,
      };
    });

  const steps: WalkthroughStep[] = [
    {
      id: 'samples',
      title: C.STEP_SAMPLES.title,
      sentence: C.STEP_SAMPLES.sentence(samples.length),
      result: `${samples.length} sizes`,
      source: 'jupiter',
      status: 'ok',
      targetKeys: [],
    },
  ];

  for (const { tol, key, label, field } of TOLERANCES) {
    const trace = interpolateMaxSafeBuyUsdWithTrace(report.curve, tol);
    const { sentence, formula } = toleranceSentence(trace, `${tol}%`);
    const threshold = report.maxSafeBuy[field];
    steps.push({
      id: key,
      title: C.STEP_TOLERANCE.title(label),
      sentence,
      ...(formula ? { formula } : {}),
      result: formatThresholdBadge(threshold),
      source: 'calculated',
      status: threshold.maxBuyUsd > 0 ? 'ok' : 'failed',
      targetKeys: [key],
    });
  }

  return { samples, steps };
}
