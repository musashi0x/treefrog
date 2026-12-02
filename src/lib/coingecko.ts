import { getEnv } from './env';
import { roundTo } from './exit-math';
import {
  CACHE_TTLS,
  RedisCacheClient,
  drainRadarKey,
  getRedisCache,
  poolBaselineKey,
  spotPriceKey,
  tokenPoolsKey,
} from './redis';
import {
  COINGECKO_PRICE_BATCH_SIZE,
  type DrainDetectionMethod,
  type DrainRadarResponse,
  type DrainSeverity,
  type DrainStatus,
  type LiquidityRemoveEvent,
} from './types';

export const DEFAULT_COINGECKO_BASE_URL = 'https://pro-api.coingecko.com/api/v3';
export const DEFAULT_COINGECKO_TIMEOUT_MS = 3500;
const LIQUIDITY_LOOKBACK_MS = 24 * 60 * 60 * 1000;

export interface TokenPoolInfo {
  poolAddress: string;
  dex: string;
  name?: string;
  reserveInUsd: number;
  volume24hUsd: number;
}

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface CoinGeckoClientOptions {
  apiKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: FetchLike;
  cache?: RedisCacheClient;
  nowMs?: () => number;
}

export interface SpotPriceBatchResult {
  prices: Record<string, number>;
  degraded: boolean;
  cacheHits: number;
}

export function normalizeDexName(rawDex?: string): string {
  if (!rawDex) {
    return 'Unknown DEX';
  }
  const lower = rawDex.trim().toLowerCase();
  if (lower.includes('pumpswap') || lower.includes('pump-swap') || lower.includes('pump_swap')) {
    return 'PumpSwap';
  }
  if (lower.includes('meteora') && lower.includes('damm')) {
    return 'Meteora DAMM v2';
  }
  if (lower.includes('meteora')) {
    return 'Meteora';
  }
  if (lower.includes('raydium')) {
    return 'Raydium';
  }
  if (lower.includes('orca')) {
    return 'Orca';
  }
  return rawDex.trim();
}

export function isLiquidityEventsSupportedDex(dex: string): boolean {
  const lower = dex.toLowerCase();
  return (
    lower.includes('pumpswap') ||
    lower.includes('pump-swap') ||
    lower.includes('pump_swap') ||
    (lower.includes('meteora') && lower.includes('damm'))
  );
}

function buildHeaders(apiKey: string | undefined, baseUrl: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (apiKey) {
    if (baseUrl.includes('api.coingecko.com') && !baseUrl.includes('pro-api')) {
      headers['x-cg-demo-api-key'] = apiKey;
    } else {
      headers['x-cg-pro-api-key'] = apiKey;
    }
  }
  return headers;
}

function toFiniteNumber(val: unknown): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0;
  }
  if (typeof val === 'string') {
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

interface RawPoolRecord {
  id?: string;
  attributes?: {
    address?: string;
    name?: string;
    reserve_in_usd?: string | number | null;
    volume_usd?: {
      h24?: string | number | null;
    };
  };
  relationships?: {
    dex?: {
      data?: {
        id?: string;
      };
    };
  };
}

interface RawIncludedItem {
  id?: string;
  type?: string;
  attributes?: {
    name?: string;
  };
}

function parsePoolRecord(
  record: RawPoolRecord,
  includedDexNames: Map<string, string>,
): TokenPoolInfo | null {
  const address =
    record.attributes?.address?.trim() ||
    record.id?.replace(/^solana_/, '').trim();
  if (!address) {
    return null;
  }

  const dexId = record.relationships?.dex?.data?.id;
  const dexRaw = (dexId && includedDexNames.get(dexId)) || dexId || '';
  const dex = normalizeDexName(dexRaw);

  return {
    poolAddress: address,
    dex,
    name: record.attributes?.name,
    reserveInUsd: Math.max(0, toFiniteNumber(record.attributes?.reserve_in_usd)),
    volume24hUsd: Math.max(0, toFiniteNumber(record.attributes?.volume_usd?.h24)),
  };
}

export async function fetchTokenSpotPrices(
  mints: readonly string[],
  options: CoinGeckoClientOptions = {},
): Promise<SpotPriceBatchResult> {
  const uniqueMints = Array.from(
    new Set(mints.map((m) => m.trim()).filter((m) => m.length > 0)),
  );
  const prices: Record<string, number> = {};
  if (uniqueMints.length === 0) {
    return { prices, degraded: false, cacheHits: 0 };
  }

  const env = getEnv(process.env);
  const apiKey = options.apiKey ?? env.COINGECKO_API_KEY;
  const baseUrl = (
    options.baseUrl ??
    process.env.COINGECKO_API_BASE_URL ??
    DEFAULT_COINGECKO_BASE_URL
  ).replace(/\/$/, '');
  const timeoutMs = options.timeoutMs ?? DEFAULT_COINGECKO_TIMEOUT_MS;
  const fetchImpl = options.fetchFn ?? fetch;
  const cache = options.cache ?? getRedisCache();

  const uncachedMints: string[] = [];
  let cacheHits = 0;
  let degraded = false;

  const cacheReads = await Promise.all(
    uniqueMints.map(async (mint) => {
      const res = await cache.getWithStatus<number>(spotPriceKey(mint));
      return { mint, res };
    }),
  );

  for (const { mint, res } of cacheReads) {
    if (res.degraded) {
      degraded = true;
    }
    if (res.value !== null && typeof res.value === 'number' && Number.isFinite(res.value)) {
      prices[mint] = Math.max(0, res.value);
      cacheHits += 1;
    } else {
      uncachedMints.push(mint);
    }
  }

  if (uncachedMints.length === 0) {
    return { prices, degraded, cacheHits };
  }

  if (!apiKey) {
    for (const mint of uncachedMints) {
      prices[mint] = 0;
    }
    return { prices, degraded: true, cacheHits };
  }

  // Batch in chunks of at most 30 tokens per CoinGecko Onchain request
  const chunks: string[][] = [];
  for (let i = 0; i < uncachedMints.length; i += COINGECKO_PRICE_BATCH_SIZE) {
    chunks.push(uncachedMints.slice(i, i + COINGECKO_PRICE_BATCH_SIZE));
  }

  for (const chunk of chunks) {
    const joined = encodeURIComponent(chunk.join(','));
    const url = `${baseUrl}/onchain/simple/networks/solana/token_price/${joined}`;
    try {
      const response = await fetchImpl(url, {
        method: 'GET',
        headers: buildHeaders(apiKey, baseUrl),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        degraded = true;
        for (const mint of chunk) {
          prices[mint] = 0;
        }
        continue;
      }

      const payload = (await response.json()) as {
        data?: {
          attributes?: {
            token_prices?: Record<string, string | number | null>;
          };
        };
      };

      const tokenPrices = payload.data?.attributes?.token_prices ?? {};
      const lowerLookup = new Map<string, number>();
      for (const [k, v] of Object.entries(tokenPrices)) {
        lowerLookup.set(k.toLowerCase(), Math.max(0, toFiniteNumber(v)));
      }

      await Promise.all(
        chunk.map(async (mint) => {
          const direct = tokenPrices[mint];
          const price =
            direct !== undefined && direct !== null
              ? Math.max(0, toFiniteNumber(direct))
              : (lowerLookup.get(mint.toLowerCase()) ?? 0);

          prices[mint] = price;
          const write = await cache.setWithStatus(
            spotPriceKey(mint),
            price,
            CACHE_TTLS.spot,
          );
          if (write.degraded) {
            degraded = true;
          }
        }),
      );
    } catch {
      degraded = true;
      for (const mint of chunk) {
        prices[mint] = 0;
      }
    }
  }

  return { prices, degraded, cacheHits };
}

export async function fetchTokenPools(
  mint: string,
  options: CoinGeckoClientOptions = {},
): Promise<{ pools: TokenPoolInfo[]; cacheHit: boolean; degraded: boolean }> {
  const env = getEnv(process.env);
  const apiKey = options.apiKey ?? env.COINGECKO_API_KEY;
  const baseUrl = (
    options.baseUrl ??
    process.env.COINGECKO_API_BASE_URL ??
    DEFAULT_COINGECKO_BASE_URL
  ).replace(/\/$/, '');
  const timeoutMs = options.timeoutMs ?? DEFAULT_COINGECKO_TIMEOUT_MS;
  const fetchImpl = options.fetchFn ?? fetch;
  const cache = options.cache ?? getRedisCache();

  const cached = await cache.getWithStatus<TokenPoolInfo[]>(tokenPoolsKey(mint));
  if (cached.value !== null) {
    return {
      pools: cached.value,
      cacheHit: true,
      degraded: cached.degraded,
    };
  }

  if (!apiKey) {
    return { pools: [], cacheHit: false, degraded: true };
  }

  let degraded = cached.degraded;
  const url = `${baseUrl}/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/pools`;

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: buildHeaders(apiKey, baseUrl),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      return { pools: [], cacheHit: false, degraded: true };
    }

    const payload = (await response.json()) as {
      data?: RawPoolRecord[];
      included?: RawIncludedItem[];
    };

    const includedDexNames = new Map<string, string>();
    for (const inc of payload.included ?? []) {
      if (inc.id && inc.attributes?.name) {
        includedDexNames.set(inc.id, inc.attributes.name);
      }
    }

    const pools = (payload.data ?? [])
      .map((item) => parsePoolRecord(item, includedDexNames))
      .filter((item): item is TokenPoolInfo => item !== null)
      .sort((a, b) => b.reserveInUsd - a.reserveInUsd);

    const write = await cache.setWithStatus(
      tokenPoolsKey(mint),
      pools,
      CACHE_TTLS.pools,
    );
    if (write.degraded) {
      degraded = true;
    }

    return { pools, cacheHit: false, degraded };
  } catch {
    return { pools: [], cacheHit: false, degraded: true };
  }
}

async function fetchSinglePoolInfo(
  poolAddress: string,
  baseUrl: string,
  apiKey: string,
  timeoutMs: number,
  fetchImpl: FetchLike,
): Promise<TokenPoolInfo | null> {
  const url = `${baseUrl}/onchain/networks/solana/pools/${encodeURIComponent(poolAddress)}`;
  const response = await fetchImpl(url, {
    method: 'GET',
    headers: buildHeaders(apiKey, baseUrl),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    return null;
  }
  const payload = (await response.json()) as {
    data?: RawPoolRecord;
    included?: RawIncludedItem[];
  };
  if (!payload.data) {
    return null;
  }
  const includedDexNames = new Map<string, string>();
  for (const inc of payload.included ?? []) {
    if (inc.id && inc.attributes?.name) {
      includedDexNames.set(inc.id, inc.attributes.name);
    }
  }
  return parsePoolRecord(payload.data, includedDexNames);
}

interface RawLiquidityEvent {
  id?: string;
  attributes?: {
    tx_hash?: string;
    transaction_hash?: string;
    timestamp?: string | number;
    block_timestamp?: string | number;
    type?: string;
    event_type?: string;
    amount_usd?: string | number;
    volume_usd?: string | number;
    total_usd?: string | number;
  };
}

function parseLiquidityEvents(
  items: readonly RawLiquidityEvent[],
  nowMs: number,
): LiquidityRemoveEvent[] {
  const cutoffMs = nowMs - LIQUIDITY_LOOKBACK_MS;
  const events: LiquidityRemoveEvent[] = [];

  for (const item of items) {
    const attrs = item.attributes;
    if (!attrs) {
      continue;
    }
    const rawType = (attrs.type ?? attrs.event_type ?? '').toLowerCase();
    const type: 'remove' | 'add' | null =
      rawType.includes('remove') || rawType.includes('withdraw')
        ? 'remove'
        : rawType.includes('add') || rawType.includes('deposit')
          ? 'add'
          : null;
    if (!type) {
      continue;
    }

    const rawTs = attrs.block_timestamp ?? attrs.timestamp;
    let timestampIso = new Date(nowMs).toISOString();
    let eventMs = nowMs;

    if (typeof rawTs === 'number' && Number.isFinite(rawTs)) {
      eventMs = rawTs < 1e12 ? rawTs * 1000 : rawTs;
      timestampIso = new Date(eventMs).toISOString();
    } else if (typeof rawTs === 'string' && rawTs.trim().length > 0) {
      const parsedMs = Date.parse(rawTs);
      if (Number.isFinite(parsedMs)) {
        eventMs = parsedMs;
        timestampIso = new Date(parsedMs).toISOString();
      }
    }

    if (eventMs < cutoffMs) {
      continue;
    }

    const amountUsd = Math.max(
      0,
      toFiniteNumber(attrs.amount_usd ?? attrs.total_usd ?? attrs.volume_usd),
    );

    events.push({
      txHash: attrs.tx_hash ?? attrs.transaction_hash,
      timestamp: timestampIso,
      type,
      amountUsd: roundTo(amountUsd, 2),
    });
  }

  return events;
}

export interface AssessPoolDrainParams {
  poolAddress: string;
  dex?: string;
  reserveInUsd?: number;
  volume24hUsd?: number;
  forceRefresh?: boolean;
}

export async function assessPoolDrain(
  params: AssessPoolDrainParams,
  options: CoinGeckoClientOptions = {},
): Promise<DrainRadarResponse> {
  const env = getEnv(process.env);
  const apiKey = options.apiKey ?? env.COINGECKO_API_KEY;
  const baseUrl = (
    options.baseUrl ??
    process.env.COINGECKO_API_BASE_URL ??
    DEFAULT_COINGECKO_BASE_URL
  ).replace(/\/$/, '');
  const timeoutMs = options.timeoutMs ?? DEFAULT_COINGECKO_TIMEOUT_MS;
  const fetchImpl = options.fetchFn ?? fetch;
  const cache = options.cache ?? getRedisCache();
  const nowMs = options.nowMs ?? (() => Date.now());

  if (!params.forceRefresh) {
    const cached = await cache.getWithStatus<DrainRadarResponse>(
      drainRadarKey(params.poolAddress),
    );
    if (cached.value !== null) {
      return {
        ...cached.value,
        cacheHit: true,
      };
    }
  }

  const checkedAt = new Date(nowMs()).toISOString();

  const buildUnknown = (
    dex: string,
    reserveInUsd: number,
    volume24hUsd: number,
    detectionMethod: DrainDetectionMethod,
    degraded: boolean,
  ): DrainRadarResponse => ({
    poolAddress: params.poolAddress,
    dex,
    status: 'Unknown',
    isDrained: false,
    drainSeverity: 'NONE',
    detectionMethod,
    reserveInUsd,
    reserveUsd: reserveInUsd,
    volume24hUsd,
    recentRemoveCount: 0,
    recentRemoveTotalUsd: 0,
    events: [],
    cacheHit: false,
    degraded,
    checkedAt,
  });

  if (!apiKey) {
    return buildUnknown(
      normalizeDexName(params.dex),
      params.reserveInUsd ?? 0,
      params.volume24hUsd ?? 0,
      'none',
      true,
    );
  }

  let dex = params.dex ? normalizeDexName(params.dex) : 'Unknown DEX';
  let reserveInUsd = params.reserveInUsd;
  let volume24hUsd = params.volume24hUsd;

  if (
    params.dex === undefined ||
    reserveInUsd === undefined ||
    volume24hUsd === undefined
  ) {
    try {
      const poolInfo = await fetchSinglePoolInfo(
        params.poolAddress,
        baseUrl,
        apiKey,
        timeoutMs,
        fetchImpl,
      );
      if (!poolInfo) {
        return buildUnknown(dex, reserveInUsd ?? 0, volume24hUsd ?? 0, 'none', true);
      }
      dex = params.dex ? normalizeDexName(params.dex) : poolInfo.dex;
      reserveInUsd = reserveInUsd ?? poolInfo.reserveInUsd;
      volume24hUsd = volume24hUsd ?? poolInfo.volume24hUsd;
    } catch {
      return buildUnknown(dex, reserveInUsd ?? 0, volume24hUsd ?? 0, 'none', true);
    }
  }

  const safeReserve = Math.max(0, reserveInUsd ?? 0);
  const safeVolume24h = Math.max(0, volume24hUsd ?? 0);

  if (isLiquidityEventsSupportedDex(dex)) {
    const eventsUrl = `${baseUrl}/onchain/networks/solana/pools/${encodeURIComponent(params.poolAddress)}/liquidity_events`;
    try {
      const response = await fetchImpl(eventsUrl, {
        method: 'GET',
        headers: buildHeaders(apiKey, baseUrl),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (response.ok) {
        const payload = (await response.json()) as { data?: RawLiquidityEvent[] };
        const events = parseLiquidityEvents(payload.data ?? [], nowMs());

        if (events.length > 0) {
          const removeEvents = events.filter((e) => e.type === 'remove');
          const recentRemoveCount = removeEvents.length;
          const recentRemoveTotalUsd = roundTo(
            removeEvents.reduce((sum, e) => sum + e.amountUsd, 0),
            2,
          );
          const maxSingleRemoveUsd = removeEvents.reduce(
            (max, e) => Math.max(max, e.amountUsd),
            0,
          );

          const isDrained =
            (safeReserve > 0 && recentRemoveTotalUsd >= 0.2 * safeReserve) ||
            (safeReserve < 50_000 && maxSingleRemoveUsd >= 5_000) ||
            (safeReserve === 0 && recentRemoveTotalUsd > 0);

          const drainSeverity: DrainSeverity = !isDrained
            ? 'NONE'
            : safeReserve === 0 ||
                recentRemoveTotalUsd >= 0.45 * safeReserve ||
                maxSingleRemoveUsd >= 0.35 * Math.max(1, safeReserve)
              ? 'CRITICAL'
              : 'WARNING';

          const status: DrainStatus = isDrained ? 'Liquidity Drained' : 'Healthy';
          const result: DrainRadarResponse = {
            poolAddress: params.poolAddress,
            dex,
            status,
            isDrained,
            drainSeverity,
            detectionMethod: 'liquidity_events',
            reserveInUsd: roundTo(safeReserve, 2),
            reserveUsd: roundTo(safeReserve, 2),
            volume24hUsd: roundTo(safeVolume24h, 2),
            recentRemoveCount,
            recentRemoveTotalUsd,
            events,
            cacheHit: false,
            checkedAt,
          };

          await cache.setWithStatus(
            drainRadarKey(params.poolAddress),
            result,
            CACHE_TTLS.drain,
          );
          return result;
        }
      } else {
        // Upstream error (e.g. 429 or 5xx): try reserve_delta if baseline exists, else Unknown degraded
        const fallback = await evaluateReserveDeltaFallback({
          poolAddress: params.poolAddress,
          dex,
          reserveInUsd: safeReserve,
          volume24hUsd: safeVolume24h,
          cache,
          checkedAt,
          degradedOnMissingBaseline: true,
        });
        return fallback;
      }
    } catch {
      return await evaluateReserveDeltaFallback({
        poolAddress: params.poolAddress,
        dex,
        reserveInUsd: safeReserve,
        volume24hUsd: safeVolume24h,
        cache,
        checkedAt,
        degradedOnMissingBaseline: true,
      });
    }
  }

  const fallbackResult = await evaluateReserveDeltaFallback({
    poolAddress: params.poolAddress,
    dex,
    reserveInUsd: safeReserve,
    volume24hUsd: safeVolume24h,
    cache,
    checkedAt,
    degradedOnMissingBaseline: false,
  });

  if (fallbackResult.status !== 'Unknown' && !fallbackResult.degraded) {
    await cache.setWithStatus(
      drainRadarKey(params.poolAddress),
      fallbackResult,
      CACHE_TTLS.drain,
    );
  }

  return fallbackResult;
}

async function evaluateReserveDeltaFallback(params: {
  poolAddress: string;
  dex: string;
  reserveInUsd: number;
  volume24hUsd: number;
  cache: RedisCacheClient;
  checkedAt: string;
  degradedOnMissingBaseline: boolean;
}): Promise<DrainRadarResponse> {
  const {
    poolAddress,
    dex,
    reserveInUsd,
    volume24hUsd,
    cache,
    checkedAt,
    degradedOnMissingBaseline,
  } = params;

  const baselineRead = await cache.getWithStatus<number>(
    poolBaselineKey(poolAddress),
  );

  if (baselineRead.value === null || baselineRead.value <= 0) {
    if (reserveInUsd > 0 && !baselineRead.degraded) {
      await cache.setWithStatus(
        poolBaselineKey(poolAddress),
        reserveInUsd,
        CACHE_TTLS.poolBaseline,
      );
    }

    return {
      poolAddress,
      dex,
      status: 'Unknown',
      isDrained: false,
      drainSeverity: 'NONE',
      detectionMethod: degradedOnMissingBaseline ? 'none' : 'reserve_delta',
      reserveInUsd: roundTo(reserveInUsd, 2),
      reserveUsd: roundTo(reserveInUsd, 2),
      volume24hUsd: roundTo(volume24hUsd, 2),
      recentRemoveCount: 0,
      recentRemoveTotalUsd: 0,
      events: [],
      cacheHit: false,
      degraded: baselineRead.degraded || degradedOnMissingBaseline || undefined,
      checkedAt,
    };
  }

  const baseline = baselineRead.value;
  const reserveDropRatio = (baseline - reserveInUsd) / baseline;
  const reserveDropPct = roundTo(reserveDropRatio * 100, 1);

  let status: DrainStatus = 'Healthy';
  let isDrained = false;
  let drainSeverity: DrainSeverity = 'NONE';

  if (reserveDropRatio >= 0.45) {
    status = 'Liquidity Drained';
    isDrained = true;
    drainSeverity = 'CRITICAL';
  } else if (reserveDropRatio >= 0.25) {
    status = 'Liquidity Drained';
    isDrained = true;
    drainSeverity = 'WARNING';
  } else if (reserveInUsd > baseline) {
    await cache.setWithStatus(
      poolBaselineKey(poolAddress),
      reserveInUsd,
      CACHE_TTLS.poolBaseline,
    );
  }

  return {
    poolAddress,
    dex,
    status,
    isDrained,
    drainSeverity,
    detectionMethod: 'reserve_delta',
    reserveInUsd: roundTo(reserveInUsd, 2),
    reserveUsd: roundTo(reserveInUsd, 2),
    baselineReserveInUsd: roundTo(baseline, 2),
    reserveDropPct,
    volume24hUsd: roundTo(volume24hUsd, 2),
    recentRemoveCount: 0,
    recentRemoveTotalUsd: 0,
    events: [],
    cacheHit: false,
    checkedAt,
  };
}
