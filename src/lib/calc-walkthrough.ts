import { RISK_WALKTHROUGH_COPY as R, WALKTHROUGH_COPY as C } from '@/lib/copy';
import {
  DUMP_PRESSURE_RULES,
  PRICE_COLLAPSE_RULES,
  RISK_FACTOR_ORDER,
  RISK_LEVEL_BANDS,
  RISK_RULES,
  RISK_SCORE_CAP,
  RISK_TRAPPED_FLOOR,
  type RiskFactorId,
} from '@/lib/exit-math';
import {
  anchorCurvePoints,
  interpolateMaxSafeBuyUsdWithTrace,
  type MaxSafeBuyTrace,
} from '@/lib/guard-curve';
import { formatSpotPrice, formatTokenAmount, formatUsd } from '@/lib/trace-utils';
import {
  DRAIN_RULES,
  type DumpCohortId,
  type DumpPressureResponse,
  type ExitRiskFactor,
  type MaxSafeBuyThreshold,
  type SwapRouteHop,
  type TokenGuardReportResponse,
} from '@/lib/types';

export type WalkthroughSource = 'input' | 'jupiter' | 'coingecko' | 'calculated';

export type RoundTripFocusKey = 'sell-back' | 'round-trip-cost' | 'entry-exit-impact';
export type MaxSafeBuyFocusKey = 'msb-2' | 'msb-5' | 'msb-10';
export type RiskFocusKey =
  | `risk-${RiskFactorId}`
  | 'risk-score'
  | 'risk-pool-activity';
export type WalkthroughFocusKey =
  | RoundTripFocusKey
  | MaxSafeBuyFocusKey
  | RiskFocusKey;

export type WalkthroughStepStatus = 'ok' | 'failed' | 'unavailable' | 'context';

export interface WalkthroughRuleRow {
  /** Condition, e.g. "≥ 70". */
  label: string;
  /** Outcome, e.g. "12 pts" or "Critical Risk". */
  value: string;
  matched: boolean;
}

export interface WalkthroughStep {
  id: string;
  title: string;
  sentence: string;
  /** Formula with real values substituted, when the step is a calculation. */
  formula?: string;
  /** Multi-line inner math (rendered one line per row). */
  formulaLines?: string[];
  /** Scoring rule table, with the matched bracket flagged. */
  rules?: WalkthroughRuleRow[];
  /** Optional "why it matters" explanation. */
  why?: string;
  /** Headline result for this step (matches the number shown on the report). */
  result?: string;
  source: WalkthroughSource;
  status: WalkthroughStepStatus;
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
    case 'extrapolated-below-min': {
      const lo = trace.lower!;
      const hi = trace.upper!;
      const loUsd = formatUsd(lo.buyUsd);
      const hiUsd = formatUsd(hi.buyUsd);
      return {
        sentence: T.extrapolatedBelowMin(
          tolStr,
          loUsd,
          pct1(lo.lossPct),
          hiUsd,
          pct1(hi.lossPct),
        ),
        formula: T.extrapolatedBelowMinFormula(
          loUsd,
          lo.lossPct.toFixed(1),
          tolStr.replace('%', ''),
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

  const anchorCurve = anchorCurvePoints(report.curve);
  for (const { tol, key, label, field } of TOLERANCES) {
    const trace = interpolateMaxSafeBuyUsdWithTrace(anchorCurve, tol);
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

/* -------------------------------------------------------------------------- */
/* Risk score walkthrough                                                      */
/* -------------------------------------------------------------------------- */

const pctAny = (n: number) => `${n.toFixed(1)}%`;

function ruleRows(
  rule: { brackets: readonly { label: string; points: number }[] },
  matchedPoints?: number,
): WalkthroughRuleRow[] {
  let matchedUsed = false;
  return rule.brackets.map((b) => {
    const matched = !matchedUsed && matchedPoints !== undefined && b.points === matchedPoints;
    if (matched) matchedUsed = true;
    return { label: b.label, value: `${b.points} pts`, matched };
  });
}

function drainFormulaLines(report: TokenGuardReportResponse): {
  value: string;
  lines: string[];
} | null {
  const pool = report.primaryPool;
  if (!pool) return null;
  const radar = report.drainRadar;
  const D = R.SIGNALS.pool_drain;
  const severity = pool.isDrained ? pool.drainSeverity : 'NONE';
  const verdict = (s: string) =>
    s === 'CRITICAL' ? 'CRITICAL' : s === 'WARNING' ? 'WARNING (drained)' : 'no drain';

  if (pool.detectionMethod === 'liquidity_events' && radar) {
    const removed = radar.events
      .filter((e) => e.type === 'remove')
      .reduce((sum, e) => sum + e.amountUsd, 0);
    const added = radar.events
      .filter((e) => e.type === 'add')
      .reduce((sum, e) => sum + e.amountUsd, 0);
    const net = Math.max(0, removed - added);
    const maxSingle = radar.events
      .filter((e) => e.type === 'remove')
      .reduce((max, e) => Math.max(max, e.amountUsd), 0);
    const reserve = Math.max(0, radar.reserveInUsd);
    const lines = [D.eventsLine(formatUsd(removed), formatUsd(added), formatUsd(net))];

    if (reserve <= 0) {
      lines.push(`Reserve is $0 → ${verdict(severity)}`);
    } else {
      const ratioPct = (net / reserve) * 100;
      const ratioStr = `${formatUsd(net)} ÷ ${formatUsd(reserve)} = ${pctAny(ratioPct)}`;
      const critPct = DRAIN_RULES.criticalNetRemoveRatio * 100;
      const drainPct = DRAIN_RULES.drainedNetRemoveRatio * 100;
      const singleCrit =
        maxSingle >= DRAIN_RULES.criticalSingleRemoveRatio * reserve &&
        net >= DRAIN_RULES.criticalSingleRemoveRatio * reserve;
      const smallPool =
        reserve < DRAIN_RULES.smallPoolReserveUsd &&
        maxSingle >= DRAIN_RULES.smallPoolSingleRemoveUsd &&
        net >= DRAIN_RULES.smallPoolSingleRemoveUsd;

      if (severity === 'CRITICAL' && ratioPct >= critPct) {
        lines.push(`${ratioStr} ≥ ${critPct}% → CRITICAL`);
      } else if (severity === 'CRITICAL' && singleCrit) {
        lines.push(ratioStr);
        lines.push(
          `Largest single removal ${formatUsd(maxSingle)} ≥ ${DRAIN_RULES.criticalSingleRemoveRatio * 100}% of reserve → CRITICAL`,
        );
      } else if (severity === 'WARNING' && ratioPct >= drainPct) {
        lines.push(`${ratioStr} ≥ ${drainPct}% → WARNING (drained)`);
      } else if (severity === 'WARNING' && smallPool) {
        lines.push(ratioStr);
        lines.push(
          `Pool < ${formatUsd(DRAIN_RULES.smallPoolReserveUsd)} and a single removal of ${formatUsd(maxSingle)} ≥ ${formatUsd(DRAIN_RULES.smallPoolSingleRemoveUsd)} → WARNING (drained)`,
        );
      } else if (severity === 'NONE' && ratioPct < drainPct) {
        lines.push(`${ratioStr} < ${drainPct}% → no drain`);
      } else {
        lines.push(ratioStr);
        lines.push(`Drain Radar verdict: ${verdict(severity)}`);
      }
    }
    return { value: D.eventsValue(formatUsd(net)), lines };
  }

  if (pool.detectionMethod === 'reserve_delta' && pool.baselineReserveInUsd) {
    const baseline = pool.baselineReserveInUsd;
    const reserve = pool.reserveInUsd;
    const dropPct = ((baseline - reserve) / baseline) * 100;
    const critPct = DRAIN_RULES.criticalReserveDropRatio * 100;
    const warnPct = DRAIN_RULES.warningReserveDropRatio * 100;
    const base = D.deltaLine(formatUsd(baseline), formatUsd(reserve), pctAny(dropPct));
    const line =
      severity === 'CRITICAL' && dropPct >= critPct
        ? `${base} ≥ ${critPct}% → CRITICAL`
        : severity === 'WARNING' && dropPct >= warnPct
          ? `${base} ≥ ${warnPct}% → WARNING (drained)`
          : severity === 'NONE' && dropPct < warnPct
            ? `${base} < ${warnPct}% → no drain`
            : `${base} → ${verdict(severity)}`;
    return { value: D.deltaValue(pctAny(Math.max(0, dropPct))), lines: [line] };
  }

  return {
    value: D.heuristicValue(formatUsd(pool.reserveInUsd)),
    lines: [`Drain Radar verdict: ${verdict(severity)}`],
  };
}

function collapseFormulaLines(
  report: TokenGuardReportResponse,
  factor: ExitRiskFactor,
): { value: string; lines: string[] } {
  const P = R.SIGNALS.price_collapse;
  const pool = report.primaryPool;
  const lines: string[] = [];
  // Mirror computeExitRiskAssessment: candles only count when the pool carries
  // a precomputed collapse (live Drain Radar = max(24h change, candle drop));
  // otherwise only the reported 24h change is scored.
  const candlesUsed =
    pool?.priceCollapseSeverity !== undefined && pool?.priceDrop24hPct !== undefined;
  let candleDrop = 0;
  const candles = candlesUsed ? (report.ohlcv24h ?? report.drainRadar?.ohlcv24h ?? []) : [];
  if (candles.length >= 2) {
    const sorted = [...candles].sort((a, b) => a.timestamp - b.timestamp);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const firstPrice = first.open > 0 ? first.open : first.close;
    if (firstPrice > 0 && last.close > 0) {
      candleDrop = Math.max(0, ((firstPrice - last.close) / firstPrice) * 100);
      lines.push(
        P.candleLine(formatSpotPrice(firstPrice), formatSpotPrice(last.close), pctAny(candleDrop)),
      );
    }
  }
  const change = pool?.priceChange24hPct;
  const changeDrop = change !== undefined && change < 0 ? Math.abs(change) : 0;
  if (change !== undefined) {
    lines.push(
      change < 0 ? P.changeLine(pctAny(changeDrop)) : `CoinGecko 24h price change: +${pctAny(change)}`,
    );
  }
  const used = candlesUsed ? (pool?.priceDrop24hPct ?? 0) : Math.round(changeDrop * 10) / 10;
  const crit = PRICE_COLLAPSE_RULES.criticalDropPct;
  const warn = PRICE_COLLAPSE_RULES.warningDropPct;
  const verdict =
    factor.points >= RISK_RULES.price_collapse.brackets[0].points
      ? `≥ ${crit}% → CRITICAL`
      : factor.points > 0
        ? `≥ ${warn}% → WARNING`
        : `< ${warn}% → no collapse`;
  lines.push(
    `${candlesUsed ? P.usedLine(pctAny(used)) : P.usedSingleLine(pctAny(used))} ${verdict}`,
  );
  return {
    value: factor.points > 0 ? P.value(pctAny(used)) : P.noDropValue,
    lines,
  };
}

function signalValueAndLines(
  id: RiskFactorId,
  report: TokenGuardReportResponse,
  factor: ExitRiskFactor,
): { value: string; lines?: string[]; source: WalkthroughSource } {
  const sec = report.riskAssessment?.security;
  const S = R.SIGNALS;
  switch (id) {
    case 'gt_score':
      return { value: S.gt_score.value((sec?.gtScore ?? 0).toFixed(1)), source: 'coingecko' };
    case 'top_holders':
      return {
        value: S.top_holders.value(pctAny(sec?.top10HolderPct ?? 0)),
        source: 'coingecko',
      };
    case 'mint_authority':
      return {
        value: S.mint_authority.value(Boolean(sec?.mintAuthorityActive)),
        source: 'coingecko',
      };
    case 'freeze_authority':
      return {
        value: S.freeze_authority.value(Boolean(sec?.freezeAuthorityActive)),
        source: 'coingecko',
      };
    case 'pool_drain': {
      const d = drainFormulaLines(report);
      return { value: d?.value ?? factor.detail, lines: d?.lines, source: 'coingecko' };
    }
    case 'price_collapse': {
      const c = collapseFormulaLines(report, factor);
      return { value: c.value, lines: c.lines, source: 'coingecko' };
    }
    case 'liquidity_depth': {
      const L = S.liquidity_depth;
      const pts = factor.points;
      const rule = RISK_RULES.liquidity_depth.brackets;
      if (pts === rule[0].points) return { value: L.trappedValue, source: 'jupiter' };
      if (pts === rule[1].points)
        return {
          value: L.thinValue(formatUsd(report.primaryPool?.reserveInUsd ?? 0)),
          source: 'coingecko',
        };
      if (pts === rule[2].points)
        return { value: L.impactValue(pctAny(report.quote.exitImpactPct)), source: 'jupiter' };
      return { value: L.deepValue, source: 'jupiter' };
    }
    default:
      return { value: factor.detail, source: 'calculated' };
  }
}

/** Builds the risk score walkthrough: 7 signals → sum → cap & level → activity. */
export function buildRiskScoreSteps(
  report: TokenGuardReportResponse,
): WalkthroughStep[] {
  const assessment = report.riskAssessment;
  const factors = assessment?.factors ?? [];
  const steps: WalkthroughStep[] = [];

  for (const id of RISK_FACTOR_ORDER) {
    const rule = RISK_RULES[id];
    const copy = R.SIGNALS[id];
    const factor = factors.find((f) => f.id === id);
    const focus = `risk-${id}` as const;
    if (!factor) {
      steps.push({
        id: `risk-${id}`,
        title: copy.title,
        sentence: R.UNAVAILABLE_SENTENCE(
          id === 'pool_drain' || id === 'price_collapse' ? 'Drain Radar' : 'CoinGecko',
        ),
        why: copy.why,
        rules: ruleRows(rule),
        result: R.UNAVAILABLE_RESULT,
        source: 'coingecko',
        status: 'unavailable',
        targetKeys: [focus],
      });
      continue;
    }
    const { value, lines, source } = signalValueAndLines(id, report, factor);
    steps.push({
      id: `risk-${id}`,
      title: copy.title,
      sentence: value,
      why: copy.why,
      ...(lines && lines.length > 0 ? { formulaLines: lines } : {}),
      rules: ruleRows(rule, factor.points),
      result: R.POINTS_RESULT(factor.points, factor.maxPoints),
      source,
      status: factor.severity === 'danger' ? 'failed' : 'ok',
      targetKeys: [focus],
    });
  }

  if (assessment) {
    const scored = RISK_FACTOR_ORDER.map((id) => factors.find((f) => f.id === id)).filter(
      (f): f is ExitRiskFactor => Boolean(f),
    );
    const raw = scored.reduce((sum, f) => sum + f.points, 0);
    const partial = scored.length < RISK_FACTOR_ORDER.length;
    steps.push({
      id: 'risk-score-sum',
      title: R.STEP_SUM.title,
      sentence:
        R.STEP_SUM.sentence(scored.length) + (partial ? R.STEP_SUM.partial(scored.length) : ''),
      formula: `${scored.map((f) => f.points).join(' + ') || '0'} = ${raw}`,
      result: `${raw} pts`,
      source: 'calculated',
      status: 'ok',
      targetKeys: [],
    });

    const depth = factors.find((f) => f.id === 'liquidity_depth');
    const trapped = depth?.points === RISK_RULES.liquidity_depth.brackets[0].points;
    const lines: string[] = [];
    const capped = Math.min(RISK_SCORE_CAP, raw);
    lines.push(R.STEP_CAP.capLine(raw, capped));
    if (trapped && capped < RISK_TRAPPED_FLOOR) {
      lines.push(R.STEP_CAP.floorLine(raw, Math.max(RISK_TRAPPED_FLOOR, capped)));
    }
    const score = assessment.score;
    const band =
      RISK_LEVEL_BANDS.find((b) => b.level === assessment.level) ?? RISK_LEVEL_BANDS[0];
    const bandIdx = RISK_LEVEL_BANDS.indexOf(band);
    const upper = bandIdx > 0 ? RISK_LEVEL_BANDS[bandIdx - 1].min : undefined;
    const bandText =
      upper === undefined ? `≥ ${band.min}` : band.min === 0 ? `< ${upper}` : `in ${band.min}–${upper - 1}`;
    lines.push(R.STEP_CAP.levelLine(score, bandText, assessment.label));
    steps.push({
      id: 'risk-score-cap',
      title: R.STEP_CAP.title,
      sentence: R.STEP_CAP.sentence,
      formulaLines: lines,
      rules: RISK_LEVEL_BANDS.map((b, i) => ({
        label:
          i === 0
            ? `Score ≥ ${b.min}`
            : b.min === 0
              ? `Score < ${RISK_LEVEL_BANDS[i - 1].min}`
              : `Score ${b.min}–${RISK_LEVEL_BANDS[i - 1].min - 1}`,
        value: b.label,
        matched: b.level === assessment.level,
      })),
      result: `${score}/100 · ${assessment.label}`,
      source: 'calculated',
      status: assessment.level === 'CRITICAL' || assessment.level === 'HIGH' ? 'failed' : 'ok',
      targetKeys: ['risk-score'],
    });
  }

  const buys = report.drainRadar?.txns24hBuys ?? report.primaryPool?.txns24hBuys;
  const sells = report.drainRadar?.txns24hSells ?? report.primaryPool?.txns24hSells;
  if (typeof buys === 'number' || typeof sells === 'number') {
    const b = buys ?? 0;
    const s = sells ?? 0;
    const total = b + s;
    const sellPct = total > 0 ? (s / total) * 100 : 0;
    const A = R.STEP_ACTIVITY;
    const mood = sellPct >= 70 ? A.heavySell : sellPct <= 30 && total > 0 ? A.heavyBuy : A.balanced;
    steps.push({
      id: 'risk-pool-activity',
      title: A.title,
      sentence: `${mood} ${A.notScored}`,
      formula: A.formula(s, b, pctAny(sellPct)),
      result: `${b} buys / ${s} sells`,
      source: 'coingecko',
      status: 'context',
      targetKeys: ['risk-pool-activity'],
    });
  }

  return steps;
}

// ----------------------------------------------------------------------------
// Holder Dump Pressure walkthrough
// ----------------------------------------------------------------------------

export function buildDumpPressureSteps(
  dp: DumpPressureResponse,
  cohortId: DumpCohortId,
): WalkthroughStep[] {
  if (!dp.available) {
    return [
      {
        id: 'dump-unavailable',
        title: 'Dump simulation unavailable',
        sentence: dp.unavailableMessage ?? 'Holder Dump Pressure is unavailable for this token.',
        source: 'coingecko',
        status: 'unavailable',
        targetKeys: [],
      },
    ];
  }
  const s = dp.scenarios.find((x) => x.cohortId === cohortId);
  if (!s) return [];

  const p0 = dp.spotPriceUsd ?? 0;
  const reserve = dp.primaryPoolReserveUsd ?? 0;
  const q = dp.traderTokenOutUi ?? 0;
  const excludedCount = dp.holders.filter((h) => h.excluded).length;
  const iFrac = Math.min(0.95, Math.max(1e-6, s.dumpImpactPct / 100));
  const impliedDepth = (s.dumpValueAtSpotUsd * (1 - iFrac)) / iFrac;
  const steps: WalkthroughStep[] = [];

  steps.push({
    id: 'dump-cohort',
    title: `${s.label} cohort balance`,
    sentence: s.empty
      ? `No eligible wallets in the ${s.label} cohort after filtering ${excludedCount} non-trading account(s).`
      : `${s.walletCount} wallet(s) hold ${formatTokenAmount(s.tokenAmountUi)} tokens${
          s.supplyPct !== undefined ? ` (${s.supplyPct.toFixed(2)}% of supply)` : ''
        }. ${excludedCount} LP / burn / exchange account(s) were excluded first.`,
    formula: s.empty
      ? undefined
      : `V = ${formatTokenAmount(s.tokenAmountUi)} × ${formatSpotPrice(p0)} = ${formatUsd(s.dumpValueAtSpotUsd)}`,
    why: 'These are the wallets that could sell before you. Pool vaults and burn addresses are not sellers.',
    result: s.empty ? '$0' : formatUsd(s.dumpValueAtSpotUsd),
    source: 'coingecko',
    status: s.empty ? 'unavailable' : 'ok',
    targetKeys: [],
  });
  if (s.empty) return steps;

  steps.push({
    id: 'dump-quote',
    title: 'Real dump quote',
    sentence: s.routeFound && !s.exhaustsLiquidity
      ? `Selling the whole cohort balance on Jupiter returns ${formatUsd(s.dumpProceedsUsd)} with ${s.dumpImpactPct.toFixed(1)}% price impact.`
      : 'The cohort balance cannot be sold without exhausting liquidity (no route or > 95% impact).',
    result: s.routeFound && !s.exhaustsLiquidity
      ? `${formatUsd(s.dumpProceedsUsd)} · ${s.dumpImpactPct.toFixed(1)}% impact`
      : 'Exhausts liquidity',
    source: 'jupiter',
    status: s.routeFound && !s.exhaustsLiquidity ? 'ok' : 'failed',
    targetKeys: [],
  });

  steps.push({
    id: 'dump-depth',
    title: 'Effective market depth',
    sentence: 'We infer how deep the market really is from the dump quote, and never assume less than the primary pool.',
    formula: s.exhaustsLiquidity
      ? `y_eff = pool reserve / 2 = ${formatUsd(reserve)} / 2 = ${formatUsd(s.effectiveDepthUsd)}`
      : `y_eff = max(${formatUsd(reserve)} / 2, ${formatUsd(s.dumpValueAtSpotUsd)} × (1 − ${iFrac.toFixed(4)}) / ${iFrac.toFixed(4)}) = max(${formatUsd(reserve / 2)}, ${formatUsd(impliedDepth)})`,
    result: formatUsd(s.effectiveDepthUsd),
    source: 'calculated',
    status: 'ok',
    targetKeys: [],
  });

  steps.push({
    id: 'dump-post-pool',
    title: 'Pool after they sell',
    sentence: `USD liquidity left after the dump, and the new price under a constant-product pool.`,
    formulaLines: [
      s.exhaustsLiquidity
        ? `y' = 10% × ${formatUsd(s.effectiveDepthUsd)} = ${formatUsd(s.postDumpDepthUsd)}`
        : `y' = max(${formatUsd(s.effectiveDepthUsd)} − ${formatUsd(s.dumpProceedsUsd)}, 10% × y_eff) = ${formatUsd(s.postDumpDepthUsd)}`,
      `price factor = (y' / y_eff)² = (${formatUsd(s.postDumpDepthUsd)} / ${formatUsd(s.effectiveDepthUsd)})² = ${s.postDumpPriceFactor.toFixed(4)}`,
    ],
    result: `Price → ${(s.postDumpPriceFactor * 100).toFixed(1)}% of spot`,
    source: 'calculated',
    status: 'ok',
    targetKeys: [],
  });

  const valueAfter = q * p0 * s.postDumpPriceFactor;
  steps.push({
    id: 'dump-your-exit',
    title: 'Your exit after the dump',
    sentence: `You sell your ${formatTokenAmount(q)} tokens into the smaller pool at the lower price. A calibration factor carries over the real fees and routing losses from your own quote.`,
    formulaLines: [
      `value at new price = ${formatTokenAmount(q)} × ${formatSpotPrice(p0)} × ${s.postDumpPriceFactor.toFixed(4)} = ${formatUsd(valueAfter)}`,
      `exit = y' × v / (y' + v) × c, with c = ${s.calibrationFactor.toFixed(4)}`,
      `= ${formatUsd(s.projectedExitProceedsUsd)} vs ${formatUsd(s.baselineExitProceedsUsd)} today`,
    ],
    why: 'This is an estimate: concentrated-liquidity pools can behave differently from a constant-product curve.',
    result: `−${s.exitValueDropPct.toFixed(1)}% exit value`,
    source: 'calculated',
    status: 'ok',
    targetKeys: [],
  });

  const outcome = dp.escalation?.outcome ?? 'none';
  steps.push({
    id: 'dump-escalation',
    title: 'Verdict rule',
    sentence: `Only the Top 1 and Top 5 cohorts can change the verdict. The worst of them drops your exit by ${(
      dp.escalation?.worstDropPct ?? 0
    ).toFixed(1)}%.`,
    rules: [
      {
        label: `≥ ${DUMP_PRESSURE_RULES.escalateDropPct}%`,
        value: 'Verdict steps up one level (max High Risk)',
        matched: outcome === 'escalate',
      },
      {
        label: `≥ ${DUMP_PRESSURE_RULES.infoDropPct}%`,
        value: 'Warning added, verdict unchanged',
        matched: outcome === 'info',
      },
      {
        label: `< ${DUMP_PRESSURE_RULES.infoDropPct}%`,
        value: 'No change',
        matched: outcome === 'none',
      },
    ],
    result: dp.escalation?.reason ?? 'No change',
    source: 'calculated',
    status: 'ok',
    targetKeys: [],
  });

  return steps;
}
