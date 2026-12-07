import { getEnv } from './env';
import { assessPriceCollapse, roundTo } from './exit-math';
import {
  CACHE_TTLS,
  RedisCacheClient,
  discoveryPoolsKey,
  drainRadarKey,
  getRedisCache,
  poolBaselineKey,
  poolOhlcvKey,
  spotPriceKey,
  tokenInfoKey,
  tokenMetaKey,
  tokenPoolsKey,
} from './redis';
import {
  COINGECKO_PRICE_BATCH_SIZE,
  DRAIN_RULES,
  SOL_MINT,
  USDC_MINT,
  type CoinGeckoTokenSecurity,
  type DiscoveredSolanaPool,
  type DiscoveryPoolKind,
  type DrainDetectionMethod,
  type DrainRadarResponse,
  type DrainSeverity,
  type DrainStatus,
  type LiquidityRemoveEvent,
  type OhlcvCandle,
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
  poolCreatedAt?: string;
  priceChange24hPct?: number;
  txns24hBuys?: number;
  txns24hSells?: number;
  fdvUsd?: number;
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
  forceRefresh?: boolean;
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

function toOptionalFiniteNumber(val: unknown): number | undefined {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : undefined;
  }
  if (typeof val === 'string' && val.trim().length > 0) {
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

interface RawPoolRecord {
  id?: string;
  attributes?: {
    address?: string;
    name?: string;
    pool_created_at?: string | null;
    fdv_usd?: string | number | null;
    reserve_in_usd?: string | number | null;
    base_token_price_usd?: string | number | null;
    volume_usd?: {
      h24?: string | number | null;
    };
    price_change_percentage?: {
      m5?: string | number | null;
      h1?: string | number | null;
      h6?: string | number | null;
      h24?: string | number | null;
    };
    transactions?: {
      h24?: {
        buys?: number | string | null;
        sells?: number | string | null;
        buyers?: number | string | null;
        sellers?: number | string | null;
      };
    };
  };
  relationships?: {
    dex?: {
      data?: {
        id?: string;
      };
    };
    base_token?: {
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
    address?: string;
    symbol?: string;
    decimals?: number | string | null;
    image_url?: string | null;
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

  const poolCreatedAt = record.attributes?.pool_created_at?.trim() || undefined;
  const priceChange24hPct = toOptionalFiniteNumber(
    record.attributes?.price_change_percentage?.h24,
  );
  const buysRaw = toOptionalFiniteNumber(record.attributes?.transactions?.h24?.buys);
  const sellsRaw = toOptionalFiniteNumber(record.attributes?.transactions?.h24?.sells);
  const fdvRaw = toOptionalFiniteNumber(record.attributes?.fdv_usd);

  return {
    poolAddress: address,
    dex,
    name: record.attributes?.name,
    reserveInUsd: Math.max(0, toFiniteNumber(record.attributes?.reserve_in_usd)),
    volume24hUsd: Math.max(0, toFiniteNumber(record.attributes?.volume_usd?.h24)),
    ...(poolCreatedAt ? { poolCreatedAt } : {}),
    ...(priceChange24hPct !== undefined
      ? { priceChange24hPct: roundTo(priceChange24hPct, 2) }
      : {}),
    ...(buysRaw !== undefined ? { txns24hBuys: Math.max(0, Math.round(buysRaw)) } : {}),
    ...(sellsRaw !== undefined ? { txns24hSells: Math.max(0, Math.round(sellsRaw)) } : {}),
    ...(fdvRaw !== undefined && fdvRaw >= 0 ? { fdvUsd: roundTo(fdvRaw, 2) } : {}),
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

  if (options.forceRefresh) {
    uncachedMints.push(...uniqueMints);
  } else {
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

  let degraded = false;
  if (!options.forceRefresh) {
    const cached = await cache.getWithStatus<TokenPoolInfo[]>(tokenPoolsKey(mint));
    if (cached.value !== null) {
      return {
        pools: cached.value,
        cacheHit: true,
        degraded: cached.degraded,
      };
    }
    degraded = cached.degraded;
  }

  if (!apiKey) {
    return { pools: [], cacheHit: false, degraded: true };
  }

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
    kind?: string;
    type?: string;
    event_type?: string;
    volume_in_usd?: string | number;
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
    const rawType = (attrs.kind ?? attrs.type ?? attrs.event_type ?? '').toLowerCase();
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
    let timestampIso: string | null = null;
    let eventMs: number | null = null;

    if (typeof rawTs === 'number' && Number.isFinite(rawTs)) {
      eventMs = rawTs < 1e12 ? rawTs * 1000 : rawTs;
      timestampIso = new Date(eventMs).toISOString();
    } else if (typeof rawTs === 'string' && rawTs.trim().length > 0) {
      const trimmedTs = rawTs.trim();
      if (/^\d+(\.\d+)?$/.test(trimmedTs)) {
        const numericTs = Number(trimmedTs);
        if (Number.isFinite(numericTs)) {
          eventMs = numericTs < 1e12 ? numericTs * 1000 : numericTs;
          timestampIso = new Date(eventMs).toISOString();
        }
      } else {
        const parsedMs = Date.parse(trimmedTs);
        if (Number.isFinite(parsedMs)) {
          eventMs = parsedMs;
          timestampIso = new Date(parsedMs).toISOString();
        }
      }
    }

    if (eventMs === null || timestampIso === null || eventMs < cutoffMs) {
      continue;
    }

    const amountUsd = Math.max(
      0,
      toFiniteNumber(
        attrs.volume_in_usd ?? attrs.amount_usd ?? attrs.total_usd ?? attrs.volume_usd,
      ),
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
  poolCreatedAt?: string;
  priceChange24hPct?: number;
  txns24hBuys?: number;
  txns24hSells?: number;
  fdvUsd?: number;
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

  let dex = params.dex ? normalizeDexName(params.dex) : 'Unknown DEX';
  let reserveInUsd = params.reserveInUsd;
  let volume24hUsd = params.volume24hUsd;
  let poolCreatedAt = params.poolCreatedAt;
  let priceChange24hPct = params.priceChange24hPct;
  let txns24hBuys = params.txns24hBuys;
  let txns24hSells = params.txns24hSells;
  let fdvUsd = params.fdvUsd;

  const extraPoolFields = () => {
    const collapse =
      priceChange24hPct !== undefined
        ? assessPriceCollapse({ priceChange24hPct })
        : undefined;
    return {
      ...(poolCreatedAt ? { poolCreatedAt } : {}),
      ...(priceChange24hPct !== undefined ? { priceChange24hPct } : {}),
      ...(collapse ?? {}),
      ...(txns24hBuys !== undefined ? { txns24hBuys } : {}),
      ...(txns24hSells !== undefined ? { txns24hSells } : {}),
      ...(fdvUsd !== undefined ? { fdvUsd } : {}),
    };
  };

  const buildUnknown = (
    targetDex: string,
    targetReserve: number,
    targetVolume: number,
    detectionMethod: DrainDetectionMethod,
    degraded: boolean,
  ): DrainRadarResponse => ({
    poolAddress: params.poolAddress,
    dex: targetDex,
    status: 'Unknown',
    isDrained: false,
    drainSeverity: 'NONE',
    detectionMethod,
    reserveInUsd: targetReserve,
    reserveUsd: targetReserve,
    volume24hUsd: targetVolume,
    recentRemoveCount: 0,
    recentRemoveTotalUsd: 0,
    events: [],
    cacheHit: false,
    degraded,
    ...extraPoolFields(),
    checkedAt,
  });

  if (!apiKey) {
    return buildUnknown(
      dex,
      params.reserveInUsd ?? 0,
      params.volume24hUsd ?? 0,
      'none',
      true,
    );
  }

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
      poolCreatedAt = poolCreatedAt ?? poolInfo.poolCreatedAt;
      priceChange24hPct = priceChange24hPct ?? poolInfo.priceChange24hPct;
      txns24hBuys = txns24hBuys ?? poolInfo.txns24hBuys;
      txns24hSells = txns24hSells ?? poolInfo.txns24hSells;
      fdvUsd = fdvUsd ?? poolInfo.fdvUsd;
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
        const removeEvents = events.filter((e) => e.type === 'remove');
        const addEvents = events.filter((e) => e.type === 'add');
        const recentRemoveCount = removeEvents.length;
        const recentRemoveTotalUsd = roundTo(
          removeEvents.reduce((sum, e) => sum + e.amountUsd, 0),
          2,
        );
        const recentAddTotalUsd = roundTo(
          addEvents.reduce((sum, e) => sum + e.amountUsd, 0),
          2,
        );
        const netRemoveTotalUsd = Math.max(
          0,
          roundTo(recentRemoveTotalUsd - recentAddTotalUsd, 2),
        );
        const maxSingleRemoveUsd = removeEvents.reduce(
          (max, e) => Math.max(max, e.amountUsd),
          0,
        );

        const isDrained =
          events.length > 0 &&
          netRemoveTotalUsd > 0 &&
          ((safeReserve > 0 &&
            netRemoveTotalUsd >= DRAIN_RULES.drainedNetRemoveRatio * safeReserve) ||
            (safeReserve < DRAIN_RULES.smallPoolReserveUsd &&
              maxSingleRemoveUsd >= DRAIN_RULES.smallPoolSingleRemoveUsd &&
              netRemoveTotalUsd >= DRAIN_RULES.smallPoolSingleRemoveUsd) ||
            (safeReserve === 0 && netRemoveTotalUsd > 0));

        const drainSeverity: DrainSeverity = !isDrained
          ? 'NONE'
          : safeReserve === 0 ||
              netRemoveTotalUsd >= DRAIN_RULES.criticalNetRemoveRatio * safeReserve ||
              (maxSingleRemoveUsd >=
                DRAIN_RULES.criticalSingleRemoveRatio * Math.max(1, safeReserve) &&
                netRemoveTotalUsd >=
                  DRAIN_RULES.criticalSingleRemoveRatio * Math.max(1, safeReserve))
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
          ...extraPoolFields(),
          checkedAt,
        };

        await cache.setWithStatus(
          drainRadarKey(params.poolAddress),
          result,
          CACHE_TTLS.drain,
        );
        return result;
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
        return { ...fallback, ...extraPoolFields() };
      }
    } catch {
      const fallback = await evaluateReserveDeltaFallback({
        poolAddress: params.poolAddress,
        dex,
        reserveInUsd: safeReserve,
        volume24hUsd: safeVolume24h,
        cache,
        checkedAt,
        degradedOnMissingBaseline: true,
      });
      return { ...fallback, ...extraPoolFields() };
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

  const enrichedFallback: DrainRadarResponse = {
    ...fallbackResult,
    ...extraPoolFields(),
  };

  if (enrichedFallback.status !== 'Unknown' && !enrichedFallback.degraded) {
    await cache.setWithStatus(
      drainRadarKey(params.poolAddress),
      enrichedFallback,
      CACHE_TTLS.drain,
    );
  }

  return enrichedFallback;
}

export async function fetchPoolOhlcv24h(
  poolAddress: string,
  options: CoinGeckoClientOptions & { forceRefresh?: boolean } = {},
): Promise<{ candles: OhlcvCandle[]; cacheHit: boolean; degraded: boolean }> {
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

  if (!options.forceRefresh) {
    const cached = await cache.getWithStatus<OhlcvCandle[]>(
      poolOhlcvKey(poolAddress),
    );
    if (cached.value !== null) {
      return {
        candles: cached.value,
        cacheHit: true,
        degraded: cached.degraded,
      };
    }
  }

  if (!apiKey) {
    return { candles: [], cacheHit: false, degraded: true };
  }

  const url = `${baseUrl}/onchain/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/hour?aggregate=1&limit=24`;
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: buildHeaders(apiKey, baseUrl),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      return { candles: [], cacheHit: false, degraded: true };
    }

    const payload = (await response.json()) as {
      data?: {
        attributes?: {
          ohlcv_list?: Array<Array<number | string>>;
        };
      };
    };

    const rawList = payload.data?.attributes?.ohlcv_list ?? [];
    const candles: OhlcvCandle[] = [];
    for (const row of rawList) {
      if (!Array.isArray(row) || row.length < 6) {
        continue;
      }
      const ts = toFiniteNumber(row[0]);
      const open = toFiniteNumber(row[1]);
      const high = toFiniteNumber(row[2]);
      const low = toFiniteNumber(row[3]);
      const close = toFiniteNumber(row[4]);
      const volumeUsd = Math.max(0, toFiniteNumber(row[5]));
      if (ts <= 0 || close <= 0) {
        continue;
      }
      candles.push({
        timestamp: ts < 1e12 ? ts * 1000 : ts,
        open,
        high,
        low,
        close,
        volumeUsd: roundTo(volumeUsd, 2),
      });
    }

    candles.sort((a, b) => a.timestamp - b.timestamp);

    const write = await cache.setWithStatus(
      poolOhlcvKey(poolAddress),
      candles,
      CACHE_TTLS.poolOhlcv,
    );

    return {
      candles,
      cacheHit: false,
      degraded: write.degraded,
    };
  } catch {
    return { candles: [], cacheHit: false, degraded: true };
  }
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

  if (reserveDropRatio >= DRAIN_RULES.criticalReserveDropRatio) {
    status = 'Liquidity Drained';
    isDrained = true;
    drainSeverity = 'CRITICAL';
  } else if (reserveDropRatio >= DRAIN_RULES.warningReserveDropRatio) {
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

interface RawTokenInfoPayload {
  data?: {
    attributes?: {
      gt_score?: number | string | null;
      mint_authority?: string | boolean | null;
      freeze_authority?: string | boolean | null;
      holders?: {
        count?: number | string | null;
        top_10?: number | string | null;
        distribution_percentage?: {
          top_10?: number | string | null;
        } | null;
      } | null;
    };
  };
}

function parseAuthorityFlag(val: unknown): boolean | undefined {
  if (typeof val === 'boolean') {
    return val;
  }
  if (typeof val === 'string') {
    const normalized = val.trim().toLowerCase();
    if (!normalized || normalized === 'no' || normalized === 'false' || normalized === 'none' || normalized === 'null') {
      return false;
    }
    return true;
  }
  return undefined;
}

export function parseCoinGeckoTokenInfo(
  payload: RawTokenInfoPayload,
): CoinGeckoTokenSecurity | null {
  const attrs = payload.data?.attributes;
  if (!attrs) {
    return null;
  }

  const gtScore = toOptionalFiniteNumber(attrs.gt_score);
  const holderCount = toOptionalFiniteNumber(attrs.holders?.count);
  const top10HolderPct = toOptionalFiniteNumber(
    attrs.holders?.distribution_percentage?.top_10 ?? attrs.holders?.top_10,
  );
  const mintAuthorityActive = parseAuthorityFlag(attrs.mint_authority);
  const freezeAuthorityActive = parseAuthorityFlag(attrs.freeze_authority);

  if (
    gtScore === undefined &&
    holderCount === undefined &&
    top10HolderPct === undefined &&
    mintAuthorityActive === undefined &&
    freezeAuthorityActive === undefined
  ) {
    return null;
  }

  return {
    ...(gtScore !== undefined ? { gtScore: roundTo(gtScore, 1) } : {}),
    ...(holderCount !== undefined ? { holderCount: Math.round(holderCount) } : {}),
    ...(top10HolderPct !== undefined
      ? { top10HolderPct: roundTo(top10HolderPct, 1) }
      : {}),
    ...(mintAuthorityActive !== undefined ? { mintAuthorityActive } : {}),
    ...(freezeAuthorityActive !== undefined ? { freezeAuthorityActive } : {}),
    source: 'coingecko_token_info',
  };
}

export async function fetchTokenInfo(
  mint: string,
  options: CoinGeckoClientOptions = {},
): Promise<{
  security: CoinGeckoTokenSecurity | null;
  cacheHit: boolean;
  degraded: boolean;
}> {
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

  let degraded = false;
  if (!options.forceRefresh) {
    const cached = await cache.getWithStatus<{
      security: CoinGeckoTokenSecurity | null;
    }>(tokenInfoKey(mint));
    if (cached.value !== null) {
      return {
        security: cached.value.security,
        cacheHit: true,
        degraded: cached.degraded,
      };
    }
    degraded = cached.degraded;
  }

  if (!apiKey) {
    return { security: null, cacheHit: false, degraded: true };
  }

  const url = `${baseUrl}/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/info`;

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: buildHeaders(apiKey, baseUrl),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      return {
        security: null,
        cacheHit: false,
        degraded: response.status !== 404,
      };
    }

    const payload = (await response.json()) as RawTokenInfoPayload;
    const security = parseCoinGeckoTokenInfo(payload);

    const write = await cache.setWithStatus(
      tokenInfoKey(mint),
      { security },
      CACHE_TTLS.tokenInfo,
    );
    if (write.degraded) {
      degraded = true;
    }

    return { security, cacheHit: false, degraded };
  } catch {
    return { security: null, cacheHit: false, degraded: true };
  }
}

export interface TokenMetadataInfo {
  mint: string;
  symbol: string;
  name: string;
  decimals?: number;
  logoUri?: string;
  priceUsd?: number;
}

export async function fetchTokenMetadata(
  mint: string,
  options: CoinGeckoClientOptions = {},
): Promise<{
  metadata: TokenMetadataInfo | null;
  cacheHit: boolean;
  degraded: boolean;
}> {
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

  const cached = await cache.getWithStatus<{
    metadata: TokenMetadataInfo | null;
  }>(tokenMetaKey(mint));
  if (cached.value !== null) {
    return {
      metadata: cached.value.metadata,
      cacheHit: true,
      degraded: cached.degraded,
    };
  }

  if (!apiKey) {
    return { metadata: null, cacheHit: false, degraded: true };
  }

  let degraded = cached.degraded;
  const url = `${baseUrl}/onchain/networks/solana/tokens/${encodeURIComponent(mint)}`;

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: buildHeaders(apiKey, baseUrl),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      return {
        metadata: null,
        cacheHit: false,
        degraded: response.status !== 404,
      };
    }

    const payload = (await response.json()) as {
      data?: {
        attributes?: {
          address?: string;
          symbol?: string;
          name?: string;
          decimals?: number | string | null;
          image_url?: string | null;
          price_usd?: string | number | null;
        };
      };
    };

    const attrs = payload.data?.attributes;
    if (!attrs) {
      return { metadata: null, cacheHit: false, degraded };
    }

    const rawDecimals = toOptionalFiniteNumber(attrs.decimals);
    const rawPrice = toOptionalFiniteNumber(attrs.price_usd);
    const metadata: TokenMetadataInfo = {
      mint: attrs.address?.trim() || mint,
      symbol: attrs.symbol?.trim() || mint.slice(0, 6),
      name: attrs.name?.trim() || attrs.symbol?.trim() || 'Solana Token',
      ...(rawDecimals !== undefined
        ? { decimals: Math.min(18, Math.max(0, Math.round(rawDecimals))) }
        : {}),
      ...(attrs.image_url?.trim() ? { logoUri: attrs.image_url.trim() } : {}),
      ...(rawPrice !== undefined && rawPrice > 0 ? { priceUsd: rawPrice } : {}),
    };

    const write = await cache.setWithStatus(
      tokenMetaKey(mint),
      { metadata },
      CACHE_TTLS.tokenMeta,
    );
    if (write.degraded) {
      degraded = true;
    }

    return { metadata, cacheHit: false, degraded };
  } catch {
    return { metadata: null, cacheHit: false, degraded: true };
  }
}

export async function fetchDiscoveryPools(
  kind: DiscoveryPoolKind,
  options: CoinGeckoClientOptions = {},
): Promise<{
  pools: DiscoveredSolanaPool[];
  cacheHit: boolean;
  degraded: boolean;
}> {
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

  const cached = await cache.getWithStatus<DiscoveredSolanaPool[]>(
    discoveryPoolsKey(kind),
  );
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
  const endpoint = kind === 'new' ? 'new_pools' : 'trending_pools';
  const url = `${baseUrl}/onchain/networks/solana/${endpoint}?include=base_token,dex`;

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
    const includedTokens = new Map<string, RawIncludedItem['attributes']>();
    for (const inc of payload.included ?? []) {
      if (!inc.id) continue;
      if (inc.type === 'token') {
        includedTokens.set(inc.id, inc.attributes);
      } else if (inc.attributes?.name) {
        includedDexNames.set(inc.id, inc.attributes.name);
      }
    }

    const seenMints = new Set<string>();
    const pools: DiscoveredSolanaPool[] = [];

    for (const item of payload.data ?? []) {
      const base = parsePoolRecord(item, includedDexNames);
      if (!base) continue;

      const baseTokenId = item.relationships?.base_token?.data?.id;
      const tokenAttrs = baseTokenId ? includedTokens.get(baseTokenId) : undefined;
      const mint =
        tokenAttrs?.address?.trim() ||
        baseTokenId?.replace(/^solana_/, '').trim() ||
        '';
      if (
        !mint ||
        mint === SOL_MINT ||
        mint === USDC_MINT ||
        seenMints.has(mint)
      ) {
        continue;
      }
      seenMints.add(mint);

      const rawPrice = toOptionalFiniteNumber(
        item.attributes?.base_token_price_usd,
      );
      const rawDecimals = toOptionalFiniteNumber(tokenAttrs?.decimals);
      const nameParts = base.name?.split('/')[0]?.trim();

      pools.push({
        poolAddress: base.poolAddress,
        mint,
        symbol: tokenAttrs?.symbol?.trim() || nameParts || mint.slice(0, 6),
        name:
          tokenAttrs?.name?.trim() ||
          tokenAttrs?.symbol?.trim() ||
          nameParts ||
          'Solana Token',
        ...(tokenAttrs?.image_url?.trim()
          ? { logoUri: tokenAttrs.image_url.trim() }
          : {}),
        decimals:
          rawDecimals !== undefined
            ? Math.min(18, Math.max(0, Math.round(rawDecimals)))
            : 6,
        dex: base.dex,
        priceUsd: rawPrice !== undefined && rawPrice > 0 ? rawPrice : 0,
        reserveInUsd: roundTo(base.reserveInUsd, 2),
        volume24hUsd: roundTo(base.volume24hUsd, 2),
        ...(base.priceChange24hPct !== undefined
          ? { priceChange24hPct: base.priceChange24hPct }
          : {}),
        ...(base.poolCreatedAt ? { poolCreatedAt: base.poolCreatedAt } : {}),
      });

      if (pools.length >= 8) {
        break;
      }
    }

    if (pools.length > 0) {
      const write = await cache.setWithStatus(
        discoveryPoolsKey(kind),
        pools,
        CACHE_TTLS.discoveryPools,
      );
      if (write.degraded) {
        degraded = true;
      }
    }

    return { pools, cacheHit: false, degraded };
  } catch {
    return { pools: [], cacheHit: false, degraded: true };
  }
}

// ----------------------------------------------------------------------------
// Holder Dump Pressure — Top Holders & Top Traders (Analyst plan endpoints)
// ----------------------------------------------------------------------------

export type CoinGeckoHolderDataErrorCode = 'PLAN_UNAVAILABLE' | 'UPSTREAM_ERROR';

export class CoinGeckoHolderDataError extends Error {
  readonly code: CoinGeckoHolderDataErrorCode;
  readonly status?: number;

  constructor(code: CoinGeckoHolderDataErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'CoinGeckoHolderDataError';
    this.code = code;
    this.status = status;
  }
}

export interface CoinGeckoTopHolder {
  rank: number;
  address: string;
  label?: string;
  amountUi: number;
  supplyPct?: number;
  valueUsd?: number;
  averageBuyPriceUsd?: number;
  unrealizedPnlUsd?: number;
  unrealizedPnlPct?: number;
  realizedPnlUsd?: number;
  explorerUrl?: string;
}

export interface CoinGeckoTopTrader {
  address: string;
  name?: string;
  label?: string;
  type?: string;
  tokenBalanceUi?: number;
  realizedPnlUsd?: number;
  unrealizedPnlUsd?: number;
  averageBuyPriceUsd?: number;
  totalBuyUsd?: number;
  totalSellUsd?: number;
  explorerUrl?: string;
}

export interface TopHoldersResult {
  holders: CoinGeckoTopHolder[];
  lastUpdatedAt?: string;
}

interface RawTopHolder {
  rank?: number | string | null;
  address?: string | null;
  label?: string | null;
  amount?: string | number | null;
  percentage?: string | number | null;
  value?: string | number | null;
  average_buy_price_usd?: string | number | null;
  unrealized_pnl_usd?: string | number | null;
  unrealized_pnl_percentage?: string | number | null;
  realized_pnl_usd?: string | number | null;
  explorer_url?: string | null;
}

interface RawTopTrader {
  address?: string | null;
  name?: string | null;
  label?: string | null;
  type?: string | null;
  token_balance?: string | number | null;
  realized_pnl_usd?: string | number | null;
  unrealized_pnl_usd?: string | number | null;
  average_buy_price_usd?: string | number | null;
  total_buy_usd?: string | number | null;
  total_sell_usd?: string | number | null;
  explorer_url?: string | null;
}

interface RawHoldersPayload {
  data?: {
    attributes?: {
      last_updated_at?: string | null;
      holders?: RawTopHolder[] | null;
    };
  };
}

interface RawTradersPayload {
  data?: {
    attributes?: {
      traders?: RawTopTrader[] | null;
    };
  };
}

function optionalTrimmed(val: string | null | undefined): string | undefined {
  const trimmed = typeof val === 'string' ? val.trim() : '';
  return trimmed.length > 0 ? trimmed : undefined;
}

export function parseTopHoldersPayload(payload: RawHoldersPayload): TopHoldersResult {
  const rawHolders = payload?.data?.attributes?.holders ?? [];
  const holders: CoinGeckoTopHolder[] = [];
  rawHolders.forEach((raw, index) => {
    const address = optionalTrimmed(raw?.address);
    if (!address) return;
    const amountUi = Math.max(0, toFiniteNumber(raw.amount));
    const rank = toOptionalFiniteNumber(raw.rank);
    const holder: CoinGeckoTopHolder = {
      rank: rank !== undefined ? Math.round(rank) : index + 1,
      address,
      amountUi,
    };
    const label = optionalTrimmed(raw.label);
    if (label) holder.label = label;
    const supplyPct = toOptionalFiniteNumber(raw.percentage);
    if (supplyPct !== undefined) holder.supplyPct = supplyPct;
    const valueUsd = toOptionalFiniteNumber(raw.value);
    if (valueUsd !== undefined) holder.valueUsd = valueUsd;
    const avgBuy = toOptionalFiniteNumber(raw.average_buy_price_usd);
    if (avgBuy !== undefined) holder.averageBuyPriceUsd = avgBuy;
    const upnl = toOptionalFiniteNumber(raw.unrealized_pnl_usd);
    if (upnl !== undefined) holder.unrealizedPnlUsd = upnl;
    const upnlPct = toOptionalFiniteNumber(raw.unrealized_pnl_percentage);
    if (upnlPct !== undefined) holder.unrealizedPnlPct = upnlPct;
    const rpnl = toOptionalFiniteNumber(raw.realized_pnl_usd);
    if (rpnl !== undefined) holder.realizedPnlUsd = rpnl;
    const explorerUrl = optionalTrimmed(raw.explorer_url);
    if (explorerUrl) holder.explorerUrl = explorerUrl;
    holders.push(holder);
  });
  holders.sort((a, b) => a.rank - b.rank);
  const lastUpdatedAt = optionalTrimmed(payload?.data?.attributes?.last_updated_at);
  return { holders, ...(lastUpdatedAt ? { lastUpdatedAt } : {}) };
}

export function parseTopTradersPayload(payload: RawTradersPayload): CoinGeckoTopTrader[] {
  const rawTraders = payload?.data?.attributes?.traders ?? [];
  const traders: CoinGeckoTopTrader[] = [];
  for (const raw of rawTraders) {
    const address = optionalTrimmed(raw?.address);
    if (!address) continue;
    const trader: CoinGeckoTopTrader = { address };
    const name = optionalTrimmed(raw.name);
    if (name) trader.name = name;
    const label = optionalTrimmed(raw.label);
    if (label) trader.label = label;
    const type = optionalTrimmed(raw.type);
    if (type) trader.type = type;
    const balance = toOptionalFiniteNumber(raw.token_balance);
    if (balance !== undefined) trader.tokenBalanceUi = Math.max(0, balance);
    const rpnl = toOptionalFiniteNumber(raw.realized_pnl_usd);
    if (rpnl !== undefined) trader.realizedPnlUsd = rpnl;
    const upnl = toOptionalFiniteNumber(raw.unrealized_pnl_usd);
    if (upnl !== undefined) trader.unrealizedPnlUsd = upnl;
    const avgBuy = toOptionalFiniteNumber(raw.average_buy_price_usd);
    if (avgBuy !== undefined) trader.averageBuyPriceUsd = avgBuy;
    const buyUsd = toOptionalFiniteNumber(raw.total_buy_usd);
    if (buyUsd !== undefined) trader.totalBuyUsd = buyUsd;
    const sellUsd = toOptionalFiniteNumber(raw.total_sell_usd);
    if (sellUsd !== undefined) trader.totalSellUsd = sellUsd;
    const explorerUrl = optionalTrimmed(raw.explorer_url);
    if (explorerUrl) trader.explorerUrl = explorerUrl;
    traders.push(trader);
  }
  return traders;
}

async function fetchHolderDataJson<T>(
  path: string,
  options: CoinGeckoClientOptions,
): Promise<T> {
  const env = getEnv(process.env);
  const apiKey = options.apiKey ?? env.COINGECKO_API_KEY;
  const baseUrl = (
    options.baseUrl ??
    process.env.COINGECKO_API_BASE_URL ??
    DEFAULT_COINGECKO_BASE_URL
  ).replace(/\/$/, '');
  const timeoutMs = options.timeoutMs ?? DEFAULT_COINGECKO_TIMEOUT_MS;
  const fetchImpl = options.fetchFn ?? fetch;

  if (!apiKey) {
    throw new CoinGeckoHolderDataError('UPSTREAM_ERROR', 'COINGECKO_API_KEY is not configured.');
  }

  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl}${path}`, {
      method: 'GET',
      headers: buildHeaders(apiKey, baseUrl),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new CoinGeckoHolderDataError(
      'UPSTREAM_ERROR',
      error instanceof Error ? error.message : 'CoinGecko request failed.',
    );
  }

  if (response.status === 401 || response.status === 403) {
    throw new CoinGeckoHolderDataError(
      'PLAN_UNAVAILABLE',
      'Holder data requires a CoinGecko Analyst plan or above.',
      response.status,
    );
  }
  if (!response.ok) {
    throw new CoinGeckoHolderDataError(
      'UPSTREAM_ERROR',
      `CoinGecko responded with HTTP ${response.status}.`,
      response.status,
    );
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new CoinGeckoHolderDataError('UPSTREAM_ERROR', 'Invalid CoinGecko JSON payload.');
  }
}

export async function fetchTokenTopHolders(
  mint: string,
  options: CoinGeckoClientOptions = {},
): Promise<TopHoldersResult> {
  const payload = await fetchHolderDataJson<RawHoldersPayload>(
    `/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/top_holders?holders=40&include_pnl_details=true`,
    options,
  );
  return parseTopHoldersPayload(payload);
}

export async function fetchTokenTopTraders(
  mint: string,
  options: CoinGeckoClientOptions = {},
): Promise<CoinGeckoTopTrader[]> {
  let payload: RawTradersPayload;
  try {
    payload = await fetchHolderDataJson<RawTradersPayload>(
      `/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/top_traders?traders=50&sort=token_balance_desc`,
      options,
    );
  } catch (error) {
    // Large / older tokens can return 404 (no trader index) — treat as no traders.
    if (error instanceof CoinGeckoHolderDataError && error.status === 404) {
      return [];
    }
    throw error;
  }
  return parseTopTradersPayload(payload);
}
