import {
  assessPoolDrain,
  fetchTokenInfo,
  fetchTokenPools,
  fetchTokenSpotPrices,
} from '@/lib/coingecko';
import { TRAP_VERDICT_LABELS } from '@/lib/copy';
import { getDemoTokenGuardReport } from '@/lib/demo-wallets';
import { getEnv } from '@/lib/env';
import {
  classifyTrapVerdict,
  computeRoundTripQuotePoint,
  roundTo,
  toPoolDrainSummary,
} from '@/lib/exit-math';
import { quoteRoundTrip } from '@/lib/jupiter';
import { snapScanSize } from '@/lib/quick-verdict-groups';
import { getRedisCache } from '@/lib/redis';
import {
  SOL_MINT,
  USDC_MINT,
  type DiscoveredSolanaPool,
  type PoolDrainSummary,
  type QuickVerdictResult,
  type QuickVerdictUnverifiedReason,
} from '@/lib/types';

export const QUICK_VERDICT_TTL_SECONDS = 60;

export { groupQuickVerdicts, snapScanSize } from '@/lib/quick-verdict-groups';

const UNVERIFIED_REASON_COPY: Record<QuickVerdictUnverifiedReason, string> = {
  RATE_LIMITED: 'Quote provider rate-limited this scan — retry in a moment.',
  TIMEOUT: 'Quote request timed out — retry to verify.',
  UPSTREAM_ERROR: 'Quote provider error — retry to verify.',
  NO_DEMO_DATA: 'No demo data for this token — live API keys required to verify.',
};

export function quickVerdictCacheKey(mint: string, sizeUsd: number): string {
  return `guard:quick:v1:${mint}:${Math.round(sizeUsd)}`;
}

export interface QuickVerdictDeps {
  quoteRoundTrip: typeof quoteRoundTrip;
  fetchTokenInfo: typeof fetchTokenInfo;
  fetchTokenSpotPrices: typeof fetchTokenSpotPrices;
  fetchTokenPools: typeof fetchTokenPools;
  assessPoolDrain: typeof assessPoolDrain;
}

const defaultDeps: QuickVerdictDeps = {
  quoteRoundTrip,
  fetchTokenInfo,
  fetchTokenSpotPrices,
  fetchTokenPools,
  assessPoolDrain,
};

function buildUnverified(
  mint: string,
  sizeUsd: number,
  reason: QuickVerdictUnverifiedReason,
  dataSource: QuickVerdictResult['dataSource'],
): QuickVerdictResult {
  return {
    mint,
    sizeUsd,
    status: 'UNVERIFIED',
    label: 'Unverified',
    topReason: UNVERIFIED_REASON_COPY[reason],
    unverifiedReason: reason,
    dataSource,
    cacheHit: false,
    scannedAt: new Date().toISOString(),
  };
}

export function computeDemoQuickVerdict(
  mint: string,
  sizeUsd: number,
): QuickVerdictResult {
  const report = getDemoTokenGuardReport(mint, sizeUsd);
  if (!report) {
    return buildUnverified(mint, sizeUsd, 'NO_DEMO_DATA', 'demo_fallback');
  }
  return {
    mint,
    sizeUsd,
    status: report.verdict,
    label: report.verdictLabel,
    roundTripLossPct: roundTo(report.quote.roundTripLossPct, 2),
    topReason: report.verdictReasons[0] ?? report.verdictLabel,
    dataSource: 'demo_fallback',
    cacheHit: false,
    scannedAt: report.scannedAt,
  };
}

async function resolvePrimaryPool(
  mint: string,
  pool: DiscoveredSolanaPool | undefined,
  deps: QuickVerdictDeps,
): Promise<PoolDrainSummary | undefined> {
  try {
    let params: Parameters<typeof assessPoolDrain>[0] | undefined;
    if (pool) {
      params = {
        poolAddress: pool.poolAddress,
        dex: pool.dex,
        reserveInUsd: pool.reserveInUsd,
        volume24hUsd: pool.volume24hUsd,
        poolCreatedAt: pool.poolCreatedAt,
        priceChange24hPct: pool.priceChange24hPct,
      };
    } else {
      const top = (await deps.fetchTokenPools(mint)).pools[0];
      if (top) {
        params = {
          poolAddress: top.poolAddress,
          dex: top.dex,
          reserveInUsd: top.reserveInUsd,
          volume24hUsd: top.volume24hUsd,
          poolCreatedAt: top.poolCreatedAt,
          priceChange24hPct: top.priceChange24hPct,
          txns24hBuys: top.txns24hBuys,
          txns24hSells: top.txns24hSells,
          fdvUsd: top.fdvUsd,
        };
      }
    }
    if (!params) return undefined;
    return toPoolDrainSummary(await deps.assessPoolDrain(params));
  } catch {
    return undefined;
  }
}

/** Live quick verdict without caching. Exported for tests. */
export async function computeLiveQuickVerdict(
  params: { mint: string; sizeUsd: number; pool?: DiscoveredSolanaPool },
  deps: QuickVerdictDeps = defaultDeps,
): Promise<QuickVerdictResult> {
  const { mint, sizeUsd, pool } = params;

  if (mint === USDC_MINT) {
    return {
      mint,
      sizeUsd,
      status: 'SAFE',
      label: TRAP_VERDICT_LABELS.SAFE,
      roundTripLossPct: 0,
      topReason: 'USDC is the quote asset — no round-trip cost.',
      dataSource: 'live',
      cacheHit: false,
      scannedAt: new Date().toISOString(),
    };
  }

  const [spot, info, primaryPool] = await Promise.all([
    deps.fetchTokenSpotPrices([SOL_MINT]).catch(() => null),
    deps.fetchTokenInfo(mint).catch(() => null),
    resolvePrimaryPool(mint, pool, deps),
  ]);
  const solPriceUsd = spot?.prices[SOL_MINT] ?? 0;

  const rt = await deps.quoteRoundTrip({ mint, buyUsd: sizeUsd, solPriceUsd });

  // Transport failure ≠ verdict. Never classify a scan that didn't complete.
  if (rt.degradedError) {
    return buildUnverified(mint, sizeUsd, rt.degradedError, 'live');
  }

  const quote = computeRoundTripQuotePoint({
    buyUsd: sizeUsd,
    buyRouteAvailable: rt.buyRouteFound,
    sellRouteAvailable: rt.sellRouteFound && !rt.unsellable,
    tokenOutRaw: rt.buyOutAmount,
    tokenOutUi: 0,
    entryImpactFraction: rt.entryImpactPct,
    exitImpactFraction: rt.exitImpactPct,
    sellProceedsUsd: rt.sellOutUsd,
    quoteAsset: rt.legAsset,
  });

  const { verdict, label, reasons } = classifyTrapVerdict({
    quote,
    primaryPool,
    security: info?.security ?? undefined,
  });

  return {
    mint,
    sizeUsd,
    status: verdict,
    label,
    roundTripLossPct: roundTo(quote.roundTripLossPct, 2),
    topReason: reasons[0] ?? label,
    dataSource: 'live',
    cacheHit: false,
    scannedAt: new Date().toISOString(),
  };
}

/**
 * Quick Trap Verdict for a mint at a snapped buy size.
 * Live results (except UNVERIFIED) are cached per mint + size for 60s.
 */
export async function computeQuickVerdict(params: {
  mint: string;
  sizeUsd: number;
  pool?: DiscoveredSolanaPool;
  forceRefresh?: boolean;
}): Promise<QuickVerdictResult> {
  const mint = params.mint.trim();
  const sizeUsd = snapScanSize(params.sizeUsd);
  const env = getEnv(process.env);

  if (!env.COINGECKO_API_KEY || !env.JUPITER_API_KEY) {
    return computeDemoQuickVerdict(mint, sizeUsd);
  }

  const cache = getRedisCache();
  const result = await cache.withSingleFlight<QuickVerdictResult>({
    cacheKey: quickVerdictCacheKey(mint, sizeUsd),
    ttlSeconds: QUICK_VERDICT_TTL_SECONDS,
    forceRefresh: params.forceRefresh,
    shouldCache: (value) =>
      value.dataSource === 'live' && value.status !== 'UNVERIFIED',
    fetcher: () => computeLiveQuickVerdict({ mint, sizeUsd, pool: params.pool }),
  });

  return { ...result.value, cacheHit: result.cacheHit };
}
