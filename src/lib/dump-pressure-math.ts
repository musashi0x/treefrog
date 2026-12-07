/**
 * Holder Dump Pressure — pure, client-safe math.
 *
 * Answers: "If a sell-first cohort (top holders / in-profit traders) dumps
 * before me, what is my post-buy exit worth?"
 *
 * Model (see openspec/changes/holder-dump-pressure/design.md, Decision 1):
 *   V      = cohort balance × spot                         (dump value at spot)
 *   y_pool = primaryPool.reserveUsd / 2                    (USD side of the pool)
 *   y_eff  = max(y_pool, V·(1 − i_d) / i_d)                (depth implied by the real Jupiter dump quote)
 *   y'     = max(y_eff − P, 0.1·y_eff)                     (USD depth left after the dump)
 *   p1/p0  = (y' / y_eff)²                                 (constant-product post-dump price factor)
 *   ammOut(y, v) = y·v / (y + v)                           (constant-product exit for value v)
 *   c      = min(1, baseline / ammOut(y_eff, q·p0))        (carries real fees/route losses)
 *   projected = min(baseline, ammOut(y', q·p1) · c)
 */
import {
  applyDumpPressureEscalation,
  computeDumpPressureEscalation,
  roundTo,
  usdToRawBalance,
} from './exit-math';
import type { CoinGeckoTopHolder, CoinGeckoTopTrader } from './coingecko';
import {
  DUMP_COHORT_LABELS,
  DUMP_COHORT_ORDER,
  type DumpCohortId,
  type DumpCohortQuote,
  type DumpCohortScenario,
  type DumpPressureHolder,
  type DumpPressureResponse,
  type DumpPressureUnavailableReason,
  type PortfolioDataSource,
  type TokenGuardReportResponse,
  type TrapVerdict,
} from './types';

export const SOLANA_INCINERATOR_ADDRESS = '1nc1nerator11111111111111111111111111111111';

/** Labels (from CoinGecko) that mark accounts that are not discretionary sellers. */
export const NON_DUMPING_LABEL_REGEX =
  /\blp\b|pool|vault|bonding|curve|program|authority|raydium|orca|meteora|pump|exchange|binance|okx|bybit|coinbase|kraken|gate\.io|mexc/i;

/** Well-known Solana CEX hot wallets (excluded — exchange custody, not a single seller). */
export const KNOWN_CEX_WALLETS: Readonly<Record<string, string>> = {
  '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9': 'Binance',
  '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM': 'Binance',
  H8sMJSCQxfKiFTCfDR3DUMLPwcRbM61LGFJ8N4dK3WjS: 'Coinbase',
  FWznbcNXWQuHTawe9RxvQ2LdCENssh12dsznf4RiouN5: 'Kraken',
  '5VCwKtCXgCJ6kit5FybXjvriW3xELsFDhYrPSqtJNmcD': 'OKX',
  AC5RDfQFmDS1deWZos921JfqscXdByf8BKHs5ACWjtW2: 'Bybit',
};

export const COHORT_SIZES: Readonly<Record<Exclude<DumpCohortId, 'inProfit'>, number>> = {
  top1: 1,
  top5: 5,
  top10: 10,
};
export const IN_PROFIT_COHORT_MAX = 10;
/** Post-dump USD depth floor as a fraction of effective depth (mirrors the 90% LP drain clamp). */
export const POST_DUMP_DEPTH_FLOOR = 0.1;
/** Dump impact above this (percentage points) means the cohort exhausts sell liquidity. */
export const DUMP_EXHAUSTS_IMPACT_PCT = 95;

export function getExclusionReason(
  address: string,
  label: string | undefined,
  poolAddresses: ReadonlySet<string>,
): string | undefined {
  if (poolAddresses.has(address)) return 'Liquidity pool account';
  if (address === SOLANA_INCINERATOR_ADDRESS) return 'Burn address';
  const cex = KNOWN_CEX_WALLETS[address];
  if (cex) return `Exchange wallet (${cex})`;
  if (label && NON_DUMPING_LABEL_REGEX.test(label)) {
    return /\blp\b|pool|vault|bonding|curve/i.test(label)
      ? `Liquidity account (${label})`
      : `Program / exchange account (${label})`;
  }
  return undefined;
}

/**
 * Merge top holders and top traders into one labeled list, marking accounts
 * that should never be counted as sell-first wallets.
 * Holders keep rank order; trader-only wallets are appended after holders.
 */
export function excludeNonDumpingHolders(params: {
  holders: readonly CoinGeckoTopHolder[];
  traders: readonly CoinGeckoTopTrader[];
  poolAddresses: ReadonlySet<string>;
}): DumpPressureHolder[] {
  const { holders, traders, poolAddresses } = params;
  const traderByAddress = new Map<string, CoinGeckoTopTrader>();
  for (const t of traders) {
    if (!traderByAddress.has(t.address)) traderByAddress.set(t.address, t);
  }

  const out: DumpPressureHolder[] = [];
  const seen = new Set<string>();

  for (const h of holders) {
    if (seen.has(h.address)) continue;
    seen.add(h.address);
    const trader = traderByAddress.get(h.address);
    const label = h.label ?? trader?.label ?? trader?.name;
    const excludedReason = getExclusionReason(h.address, label, poolAddresses);
    const unrealizedPnlUsd = h.unrealizedPnlUsd ?? trader?.unrealizedPnlUsd;
    out.push({
      rank: h.rank,
      address: h.address,
      ...(label ? { label } : {}),
      amountUi: h.amountUi,
      ...(h.supplyPct !== undefined ? { supplyPct: h.supplyPct } : {}),
      ...(h.valueUsd !== undefined ? { valueUsd: h.valueUsd } : {}),
      ...(unrealizedPnlUsd !== undefined ? { unrealizedPnlUsd } : {}),
      ...(h.unrealizedPnlPct !== undefined ? { unrealizedPnlPct: h.unrealizedPnlPct } : {}),
      ...(h.explorerUrl ?? trader?.explorerUrl
        ? { explorerUrl: h.explorerUrl ?? trader?.explorerUrl }
        : {}),
      excluded: excludedReason !== undefined,
      ...(excludedReason ? { excludedReason } : {}),
      source: trader ? 'both' : 'holders',
    });
  }

  let traderRank = holders.length;
  for (const t of traders) {
    if (seen.has(t.address)) continue;
    seen.add(t.address);
    traderRank += 1;
    const label = t.label ?? t.name;
    const excludedReason = getExclusionReason(t.address, label, poolAddresses);
    out.push({
      rank: traderRank,
      address: t.address,
      ...(label ? { label } : {}),
      amountUi: t.tokenBalanceUi ?? 0,
      ...(t.unrealizedPnlUsd !== undefined ? { unrealizedPnlUsd: t.unrealizedPnlUsd } : {}),
      ...(t.explorerUrl ? { explorerUrl: t.explorerUrl } : {}),
      excluded: excludedReason !== undefined,
      ...(excludedReason ? { excludedReason } : {}),
      source: 'traders',
    });
  }

  return out;
}

export interface DumpCohortMembers {
  cohortId: DumpCohortId;
  members: DumpPressureHolder[];
  tokenAmountUi: number;
  supplyPct?: number;
}

/** Build Top 1/5/10 (holders only) and In-Profit (holders ∪ traders) cohorts. */
export function buildDumpCohorts(holders: readonly DumpPressureHolder[]): DumpCohortMembers[] {
  const eligibleHolders = holders
    .filter((h) => !h.excluded && h.source !== 'traders' && h.amountUi > 0)
    .sort((a, b) => a.rank - b.rank);

  const summarize = (cohortId: DumpCohortId, members: DumpPressureHolder[]): DumpCohortMembers => {
    const tokenAmountUi = members.reduce((sum, m) => sum + m.amountUi, 0);
    const pcts = members.map((m) => m.supplyPct);
    const supplyPct = pcts.every((p) => p !== undefined)
      ? roundTo(pcts.reduce<number>((s, p) => s + (p ?? 0), 0), 4)
      : undefined;
    return {
      cohortId,
      members,
      tokenAmountUi,
      ...(supplyPct !== undefined && members.length > 0 ? { supplyPct } : {}),
    };
  };

  const cohorts: DumpCohortMembers[] = [];
  for (const id of ['top1', 'top5', 'top10'] as const) {
    cohorts.push(summarize(id, eligibleHolders.slice(0, COHORT_SIZES[id])));
  }

  const inProfit = holders
    .filter(
      (h) =>
        !h.excluded &&
        h.amountUi > 0 &&
        h.unrealizedPnlUsd !== undefined &&
        h.unrealizedPnlUsd > 0,
    )
    .sort((a, b) => (b.unrealizedPnlUsd ?? 0) - (a.unrealizedPnlUsd ?? 0))
    .slice(0, IN_PROFIT_COHORT_MAX);
  cohorts.push(summarize('inProfit', inProfit));

  return cohorts;
}

/** Convert a UI token amount to a raw base-unit string (BigInt-safe). */
export function uiAmountToRaw(amountUi: number, decimals: number): string {
  if (!Number.isFinite(amountUi) || amountUi <= 0) return '0';
  const safeDecimals = Number.isFinite(decimals) ? Math.min(18, Math.max(0, Math.round(decimals))) : 6;
  if (amountUi < 1e21) {
    const fixed = amountUi.toFixed(safeDecimals);
    const raw = BigInt(fixed.replace('.', ''));
    return (raw > 0n ? raw : 1n).toString();
  }
  return usdToRawBalance(amountUi, 1, safeDecimals).rawBalance;
}

/** Stable key of a cohort's member set, used to dedupe identical dump quotes. */
export function cohortMemberKey(members: readonly DumpPressureHolder[]): string {
  return members
    .map((m) => m.address)
    .sort()
    .join(',');
}

function ammOut(depthUsd: number, valueUsd: number): number {
  if (depthUsd <= 0 || valueUsd <= 0) return 0;
  return (depthUsd * valueUsd) / (depthUsd + valueUsd);
}

export interface DumpScenarioInput {
  quote: DumpCohortQuote;
  spotPriceUsd: number;
  primaryPoolReserveUsd: number;
  traderTokenOutUi: number;
  baselineExitProceedsUsd: number;
}

export function computeDumpCohortScenario(input: DumpScenarioInput): DumpCohortScenario {
  const { quote } = input;
  const p0 = Math.max(0, Number.isFinite(input.spotPriceUsd) ? input.spotPriceUsd : 0);
  const yPool = Math.max(0, (Number.isFinite(input.primaryPoolReserveUsd) ? input.primaryPoolReserveUsd : 0) / 2);
  const q = Math.max(0, Number.isFinite(input.traderTokenOutUi) ? input.traderTokenOutUi : 0);
  const baseline = Math.max(
    0,
    Number.isFinite(input.baselineExitProceedsUsd) ? input.baselineExitProceedsUsd : 0,
  );
  const label = DUMP_COHORT_LABELS[quote.cohortId];
  const empty = quote.walletCount === 0 || quote.tokenAmountUi <= 0;

  if (empty || yPool <= 0 || p0 <= 0) {
    return {
      ...quote,
      label,
      empty,
      exhaustsLiquidity: false,
      effectiveDepthUsd: roundTo(yPool, 2),
      postDumpDepthUsd: roundTo(yPool, 2),
      postDumpPriceFactor: 1,
      calibrationFactor: 1,
      baselineExitProceedsUsd: roundTo(baseline, 2),
      projectedExitProceedsUsd: roundTo(baseline, 2),
      exitValueDropPct: 0,
    };
  }

  const dumpValue = quote.tokenAmountUi * p0;
  const exhaustsLiquidity = !quote.routeFound || quote.dumpImpactPct > DUMP_EXHAUSTS_IMPACT_PCT;

  let yEff = yPool;
  let yPost: number;
  if (exhaustsLiquidity) {
    yPost = POST_DUMP_DEPTH_FLOOR * yEff;
  } else {
    const i = Math.min(0.95, Math.max(1e-6, quote.dumpImpactPct / 100));
    yEff = Math.max(yPool, (dumpValue * (1 - i)) / i);
    const proceeds = Math.max(0, Math.min(quote.dumpProceedsUsd, yEff));
    yPost = Math.max(yEff - proceeds, POST_DUMP_DEPTH_FLOOR * yEff);
  }

  const priceFactor = Math.pow(yPost / yEff, 2);
  const traderValueAtSpot = q * p0;
  const baseAmm = ammOut(yEff, traderValueAtSpot);
  const calibration = baseAmm > 0 ? Math.min(1, baseline / baseAmm) : 1;
  const projected = Math.min(
    baseline,
    ammOut(yPost, traderValueAtSpot * priceFactor) * calibration,
  );
  const dropPct = baseline > 0 ? Math.min(100, Math.max(0, (1 - projected / baseline) * 100)) : 0;

  return {
    ...quote,
    label,
    empty: false,
    exhaustsLiquidity,
    effectiveDepthUsd: roundTo(yEff, 2),
    postDumpDepthUsd: roundTo(yPost, 2),
    postDumpPriceFactor: roundTo(priceFactor, 6),
    calibrationFactor: roundTo(calibration, 6),
    baselineExitProceedsUsd: roundTo(baseline, 2),
    projectedExitProceedsUsd: roundTo(Math.max(0, projected), 2),
    exitValueDropPct: roundTo(dropPct, 2),
  };
}

export function computeDumpScenarios(params: {
  quotes: readonly DumpCohortQuote[];
  spotPriceUsd: number;
  primaryPoolReserveUsd: number;
  traderTokenOutUi: number;
  baselineExitProceedsUsd: number;
}): DumpCohortScenario[] {
  const byId = new Map(params.quotes.map((q) => [q.cohortId, q]));
  return DUMP_COHORT_ORDER.flatMap((id) => {
    const quote = byId.get(id);
    if (!quote) return [];
    return [
      computeDumpCohortScenario({
        quote,
        spotPriceUsd: params.spotPriceUsd,
        primaryPoolReserveUsd: params.primaryPoolReserveUsd,
        traderTokenOutUi: params.traderTokenOutUi,
        baselineExitProceedsUsd: params.baselineExitProceedsUsd,
      }),
    ];
  });
}

// ----------------------------------------------------------------------------
// Response assembly (shared by live orchestration and demo fixtures)
// ----------------------------------------------------------------------------

export const DUMP_UNAVAILABLE_MESSAGES: Record<DumpPressureUnavailableReason, string> = {
  PLAN_UNAVAILABLE: 'Holder data requires a CoinGecko Analyst plan or above.',
  UPSTREAM_ERROR: 'Holder or quote data is temporarily unavailable. Try again shortly.',
  POOL_DEPTH_UNAVAILABLE: 'Pool depth unavailable for dump simulation.',
  BASELINE_UNSELLABLE: 'Token is already unsellable at this size — dump simulation is not meaningful.',
  NO_DEMO_DATA: 'Holder Dump Pressure needs live CoinGecko and Jupiter keys for this token.',
};

export function buildUnavailableDumpPressure(params: {
  mint: string;
  buyUsd: number;
  reason: DumpPressureUnavailableReason;
  dataSource: PortfolioDataSource;
  baselineVerdict?: TrapVerdict;
  holders?: DumpPressureHolder[];
  nowIso?: string;
}): DumpPressureResponse {
  return {
    mint: params.mint,
    buyUsd: params.buyUsd,
    available: false,
    unavailableReason: params.reason,
    unavailableMessage: DUMP_UNAVAILABLE_MESSAGES[params.reason],
    scenarios: [],
    holders: params.holders ?? [],
    ...(params.baselineVerdict ? { baselineVerdict: params.baselineVerdict } : {}),
    scannedAt: params.nowIso ?? new Date().toISOString(),
    dataSource: params.dataSource,
    cacheHit: false,
  };
}

/** Minimal slice of the guard report needed to project the trader's exit. */
export type DumpPressureBaselineReport = Pick<TokenGuardReportResponse, 'verdict' | 'quote'> & {
  token: Pick<TokenGuardReportResponse['token'], 'spotPriceUsd' | 'decimals'>;
  primaryPool?: Pick<NonNullable<TokenGuardReportResponse['primaryPool']>, 'reserveInUsd'>;
};

export function buildDumpPressureResponse(params: {
  mint: string;
  buyUsd: number;
  report: DumpPressureBaselineReport;
  holders: DumpPressureHolder[];
  quotes: readonly DumpCohortQuote[];
  holdersUpdatedAt?: string;
  dataSource: PortfolioDataSource;
  cacheHit: boolean;
  nowIso?: string;
}): DumpPressureResponse {
  const { mint, buyUsd, report, dataSource } = params;
  const reserve = report.primaryPool?.reserveInUsd ?? 0;

  if (report.verdict === 'TRAP_UNSELLABLE' || report.quote.trapped) {
    return buildUnavailableDumpPressure({
      mint, buyUsd, reason: 'BASELINE_UNSELLABLE', dataSource,
      baselineVerdict: report.verdict, holders: params.holders, nowIso: params.nowIso,
    });
  }
  if (!Number.isFinite(reserve) || reserve <= 0 || !(report.token.spotPriceUsd > 0)) {
    return buildUnavailableDumpPressure({
      mint, buyUsd, reason: 'POOL_DEPTH_UNAVAILABLE', dataSource,
      baselineVerdict: report.verdict, holders: params.holders, nowIso: params.nowIso,
    });
  }

  const scenarios = computeDumpScenarios({
    quotes: params.quotes,
    spotPriceUsd: report.token.spotPriceUsd,
    primaryPoolReserveUsd: reserve,
    traderTokenOutUi: report.quote.tokenOutUi,
    baselineExitProceedsUsd: report.quote.roundTripProceedsUsd,
  });

  return {
    mint,
    buyUsd,
    available: true,
    scenarios,
    holders: params.holders,
    traderTokenOutUi: report.quote.tokenOutUi,
    spotPriceUsd: report.token.spotPriceUsd,
    primaryPoolReserveUsd: roundTo(reserve, 2),
    baselineVerdict: report.verdict,
    escalation: computeDumpPressureEscalation(scenarios),
    ...(params.holdersUpdatedAt ? { holdersUpdatedAt: params.holdersUpdatedAt } : {}),
    scannedAt: params.nowIso ?? new Date().toISOString(),
    dataSource,
    cacheHit: params.cacheHit,
  };
}

/**
 * Deterministic AMM-consistent dump quote (used by demo fixtures and tests):
 * impact = V / (V + y), proceeds = V · (1 − impact).
 */
export function syntheticAmmDumpQuote(params: {
  cohort: DumpCohortMembers;
  spotPriceUsd: number;
  primaryPoolReserveUsd: number;
  decimals: number;
}): DumpCohortQuote {
  const { cohort } = params;
  const y = Math.max(0, params.primaryPoolReserveUsd / 2);
  const value = cohort.tokenAmountUi * params.spotPriceUsd;
  const impact = value > 0 && y > 0 ? value / (value + y) : 0;
  return {
    cohortId: cohort.cohortId,
    walletCount: cohort.members.length,
    addresses: cohort.members.map((m) => m.address),
    tokenAmountUi: roundTo(cohort.tokenAmountUi, 6),
    tokenAmountRaw: uiAmountToRaw(cohort.tokenAmountUi, params.decimals),
    ...(cohort.supplyPct !== undefined ? { supplyPct: cohort.supplyPct } : {}),
    dumpValueAtSpotUsd: roundTo(value, 2),
    dumpProceedsUsd: roundTo(value * (1 - impact), 2),
    dumpImpactPct: roundTo(impact * 100, 4),
    routeFound: cohort.members.length > 0,
  };
}

// ----------------------------------------------------------------------------
// OG Card summary helpers (pure, shared between /api/og and tests)
// ----------------------------------------------------------------------------

export function formatDumpPressureOgLine(
  dumpPressure?: DumpPressureResponse | null,
): string | null {
  if (!dumpPressure?.available) {
    return null;
  }
  const esc = computeDumpPressureEscalation(dumpPressure.scenarios);
  if (!esc.worstCohortId) {
    return null;
  }
  const label = esc.worstCohortId === 'top1' ? 'Top-1' : 'Top-5';
  return `${label} dump → your exit −${Math.round(esc.worstDropPct)}%`;
}

export function buildOgCardSummary(
  report: TokenGuardReportResponse,
  dumpPressure?: DumpPressureResponse | null,
): {
  verdict: TrapVerdict;
  verdictLabel: string;
  escalated: boolean;
  dumpLine: string | null;
} {
  const effective = applyDumpPressureEscalation({
    verdict: report.verdict,
    reasons: report.verdictReasons,
    dumpPressure,
  });
  return {
    verdict: effective.verdict,
    verdictLabel: effective.label,
    escalated: effective.escalated,
    dumpLine: formatDumpPressureOgLine(dumpPressure),
  };
}
