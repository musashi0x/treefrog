/**
 * Holder Dump Pressure — server orchestration.
 *
 * Fetches CoinGecko top holders / top traders + token pools, builds sell-first
 * cohorts, quotes each cohort's dump on Jupiter (size-independent, cached per
 * mint for 60s), then projects the trader's exit for the requested buy size.
 */
import {
  CoinGeckoHolderDataError,
  fetchTokenPools,
  fetchTokenSpotPrices,
  fetchTokenTopHolders,
  fetchTokenTopTraders,
  type CoinGeckoTopTrader,
  type TokenPoolInfo,
  type TopHoldersResult,
} from './coingecko';
import { getDemoDumpPressure, isGuardDemoMint } from './demo-wallets';
import {
  buildDumpCohorts,
  buildDumpPressureResponse,
  buildUnavailableDumpPressure,
  cohortMemberKey,
  excludeNonDumpingHolders,
  uiAmountToRaw,
  type DumpCohortMembers,
  type DumpPressureBaselineReport,
} from './dump-pressure-math';
import { getEnv } from './env';
import { roundTo } from './exit-math';
import { mapWithConcurrency, quoteTokenExitToUsd, type JupiterOrderQuoteResult } from './jupiter';
import { CACHE_TTLS, dumpPressureKey, getRedisCache, type RedisCacheClient } from './redis';
import { generateTokenGuardReport } from './token-report';
import {
  SOL_MINT,
  type DumpCohortQuote,
  type DumpPressureHolder,
  type DumpPressureResponse,
  type DumpPressureUnavailableReason,
  type TokenGuardReportResponse,
} from './types';

export const DUMP_QUOTE_CONCURRENCY = 2;

export interface DumpPressureInputs {
  holders: DumpPressureHolder[];
  quotes: DumpCohortQuote[];
  holdersUpdatedAt?: string;
}

export type DumpPressureInputsResult =
  | ({ ok: true } & DumpPressureInputs)
  | { ok: false; reason: Extract<DumpPressureUnavailableReason, 'PLAN_UNAVAILABLE' | 'UPSTREAM_ERROR'> };

export interface DumpPressureDeps {
  generateReport: (p: { mint: string; buyUsd: number }) => Promise<TokenGuardReportResponse>;
  fetchHolders: (mint: string) => Promise<TopHoldersResult>;
  fetchTraders: (mint: string) => Promise<CoinGeckoTopTrader[]>;
  fetchPools: (mint: string) => Promise<TokenPoolInfo[]>;
  fetchSolPriceUsd: () => Promise<number>;
  quoteExit: (p: { inputMint: string; amount: string; solPriceUsd: number }) => Promise<JupiterOrderQuoteResult>;
  cache: RedisCacheClient;
  hasLiveKeys: () => boolean;
}

function defaultDeps(): DumpPressureDeps {
  return {
    generateReport: (p) => generateTokenGuardReport(p),
    fetchHolders: (mint) => fetchTokenTopHolders(mint),
    fetchTraders: (mint) => fetchTokenTopTraders(mint),
    fetchPools: async (mint) => (await fetchTokenPools(mint)).pools,
    fetchSolPriceUsd: async () => (await fetchTokenSpotPrices([SOL_MINT])).prices[SOL_MINT] ?? 0,
    quoteExit: (p) => quoteTokenExitToUsd(p, { concurrency: DUMP_QUOTE_CONCURRENCY }),
    cache: getRedisCache(),
    hasLiveKeys: () => {
      const env = getEnv(process.env);
      return Boolean(env.COINGECKO_API_KEY && env.JUPITER_API_KEY);
    },
  };
}

function toCohortQuote(
  cohort: DumpCohortMembers,
  decimals: number,
  spotPriceUsd: number,
  result?: JupiterOrderQuoteResult,
): DumpCohortQuote {
  const routeFound = Boolean(result?.routeFound) && !result?.trapped;
  return {
    cohortId: cohort.cohortId,
    walletCount: cohort.members.length,
    addresses: cohort.members.map((m) => m.address),
    tokenAmountUi: roundTo(cohort.tokenAmountUi, 6),
    tokenAmountRaw: uiAmountToRaw(cohort.tokenAmountUi, decimals),
    ...(cohort.supplyPct !== undefined ? { supplyPct: cohort.supplyPct } : {}),
    dumpValueAtSpotUsd: roundTo(cohort.tokenAmountUi * spotPriceUsd, 2),
    dumpProceedsUsd: routeFound ? roundTo(result?.outUsd ?? 0, 2) : 0,
    dumpImpactPct: result ? roundTo(Math.min(1, Math.max(0, result.priceImpactPct)) * 100, 4) : 0,
    routeFound,
  };
}

/** Size-independent inputs: holders, cohorts and cohort dump quotes. */
export async function loadDumpPressureInputs(
  params: { mint: string; decimals: number; spotPriceUsd: number },
  deps: DumpPressureDeps,
): Promise<DumpPressureInputsResult> {
  const { mint, decimals, spotPriceUsd } = params;
  // All three are required: without the pool list, pool vaults would be counted as
  // whales that can dump. Settle every call so a plan gate is reported as such even
  // when another call happens to fail first.
  const [holdersSettled, tradersSettled, poolsSettled] = await Promise.allSettled([
    deps.fetchHolders(mint),
    deps.fetchTraders(mint),
    deps.fetchPools(mint),
  ]);
  if (
    holdersSettled.status === 'rejected' ||
    tradersSettled.status === 'rejected' ||
    poolsSettled.status === 'rejected'
  ) {
    const planGated = [holdersSettled, tradersSettled, poolsSettled].some(
      (settled) =>
        settled.status === 'rejected' &&
        settled.reason instanceof CoinGeckoHolderDataError &&
        settled.reason.code === 'PLAN_UNAVAILABLE',
    );
    return { ok: false, reason: planGated ? 'PLAN_UNAVAILABLE' : 'UPSTREAM_ERROR' };
  }
  const holdersResult: TopHoldersResult = holdersSettled.value;
  const traders: CoinGeckoTopTrader[] = tradersSettled.value;
  const pools: TokenPoolInfo[] = poolsSettled.value;

  const holders = excludeNonDumpingHolders({
    holders: holdersResult.holders,
    traders,
    poolAddresses: new Set(pools.map((p) => p.poolAddress)),
  });
  const cohorts = buildDumpCohorts(holders);

  // Dedupe identical member sets (e.g. Top 10 == Top 5 when only 5 are eligible).
  const uniqueByKey = new Map<string, DumpCohortMembers>();
  for (const c of cohorts) {
    if (c.members.length === 0) continue;
    const key = cohortMemberKey(c.members);
    if (!uniqueByKey.has(key)) uniqueByKey.set(key, c);
  }

  let solPriceUsd = 0;
  try {
    solPriceUsd = await deps.fetchSolPriceUsd();
  } catch {
    solPriceUsd = 0;
  }

  let quoteByKey: Map<string, JupiterOrderQuoteResult>;
  try {
    const entries = Array.from(uniqueByKey.entries());
    const results = await mapWithConcurrency(entries, DUMP_QUOTE_CONCURRENCY, async ([, c]) =>
      deps.quoteExit({
        inputMint: mint,
        amount: uiAmountToRaw(c.tokenAmountUi, decimals),
        solPriceUsd,
      }),
    );
    if (results.some((r) => r.degradedError)) {
      return { ok: false, reason: 'UPSTREAM_ERROR' };
    }
    quoteByKey = new Map(entries.map(([key], i) => [key, results[i]]));
  } catch {
    return { ok: false, reason: 'UPSTREAM_ERROR' };
  }

  const quotes = cohorts.map((c) =>
    toCohortQuote(
      c,
      decimals,
      spotPriceUsd,
      c.members.length > 0 ? quoteByKey.get(cohortMemberKey(c.members)) : undefined,
    ),
  );

  return {
    ok: true,
    holders,
    quotes,
    ...(holdersResult.lastUpdatedAt ? { holdersUpdatedAt: holdersResult.lastUpdatedAt } : {}),
  };
}

export async function computeDumpPressure(
  params: { mint: string; buyUsd: number; forceRefresh?: boolean },
  depsOverride: Partial<DumpPressureDeps> = {},
): Promise<DumpPressureResponse> {
  const deps: DumpPressureDeps = { ...defaultDeps(), ...depsOverride };
  const { mint, buyUsd, forceRefresh = false } = params;

  const demoOrUnavailable = () =>
    getDemoDumpPressure(mint, buyUsd) ??
    buildUnavailableDumpPressure({ mint, buyUsd, reason: 'NO_DEMO_DATA', dataSource: 'demo_fallback' });

  if (!deps.hasLiveKeys() || isGuardDemoMint(mint)) {
    return demoOrUnavailable();
  }

  let report: TokenGuardReportResponse;
  try {
    report = await deps.generateReport({ mint, buyUsd });
  } catch {
    return buildUnavailableDumpPressure({ mint, buyUsd, reason: 'UPSTREAM_ERROR', dataSource: 'live' });
  }
  if (report.dataSource === 'demo_fallback') {
    return demoOrUnavailable();
  }

  const baseline: DumpPressureBaselineReport = report;
  // Short-circuit before spending upstream calls when the projection is meaningless.
  if (report.verdict === 'TRAP_UNSELLABLE' || report.quote.trapped) {
    return buildUnavailableDumpPressure({
      mint, buyUsd, reason: 'BASELINE_UNSELLABLE', dataSource: 'live', baselineVerdict: report.verdict,
    });
  }
  if (!report.primaryPool || !(report.primaryPool.reserveInUsd > 0)) {
    return buildUnavailableDumpPressure({
      mint, buyUsd, reason: 'POOL_DEPTH_UNAVAILABLE', dataSource: 'live', baselineVerdict: report.verdict,
    });
  }

  const inputs = await deps.cache.withSingleFlight<DumpPressureInputsResult>({
    cacheKey: dumpPressureKey(mint),
    ttlSeconds: CACHE_TTLS.dumpPressure,
    forceRefresh,
    shouldCache: (v) => v.ok,
    fetcher: () =>
      loadDumpPressureInputs(
        { mint, decimals: report.token.decimals, spotPriceUsd: report.token.spotPriceUsd },
        deps,
      ),
  });

  if (!inputs.value.ok) {
    return buildUnavailableDumpPressure({
      mint, buyUsd, reason: inputs.value.reason, dataSource: 'live', baselineVerdict: report.verdict,
    });
  }

  return buildDumpPressureResponse({
    mint,
    buyUsd,
    report: baseline,
    holders: inputs.value.holders,
    quotes: inputs.value.quotes,
    ...(inputs.value.holdersUpdatedAt ? { holdersUpdatedAt: inputs.value.holdersUpdatedAt } : {}),
    dataSource: 'live',
    cacheHit: inputs.cacheHit,
  });
}

export const OG_DUMP_PRESSURE_BUDGET_MS = 1500;

export async function fetchDumpPressureWithBudget(
  mint: string,
  buyUsd: number,
  budgetMs = OG_DUMP_PRESSURE_BUDGET_MS,
  fetcher: (params: {
    mint: string;
    buyUsd: number;
  }) => Promise<DumpPressureResponse> = computeDumpPressure,
): Promise<DumpPressureResponse | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), budgetMs);
  });
  const fetchPromise = fetcher({ mint, buyUsd }).catch(() => null);
  try {
    return await Promise.race([fetchPromise, timeoutPromise]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
