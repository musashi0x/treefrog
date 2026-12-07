import { Redis } from '@upstash/redis';
import { getEnv, validateServerEnv } from './env';

export const CACHE_TTLS = {
  spot: 60,
  pools: 60,
  drain: 120,
  portfolio: 30,
  lock: 10,
  poolBaseline: 86400, // 24 hours
  smartSplit: 30,
  poolOhlcv: 120,
  tokenInfo: 300,
  discoveryPools: 60,
  tokenMeta: 300,
  dumpPressure: 60,
} as const;

export const REDIS_OP_TIMEOUT_MS = 800;
export const DEFAULT_LOCK_POLL_INTERVAL_MS = 150;
export const DEFAULT_LOCK_WAIT_MS = 1950;

export function spotPriceKey(mint: string): string {
  return `exit:spot:v1:${mint}`;
}

export function tokenPoolsKey(mint: string): string {
  return `exit:pools:v1:${mint}`;
}

export function drainRadarKey(poolAddress: string): string {
  return `exit:drain:v1:${poolAddress}`;
}

export function portfolioKey(walletAddress: string): string {
  return `exit:portfolio:v1:${walletAddress}`;
}

export function lockKey(cacheKey: string): string {
  return `exit:lock:v1:${cacheKey}`;
}

export function poolBaselineKey(poolAddress: string): string {
  return `exit:pool-baseline:v1:${poolAddress}`;
}

export function smartSplitKey(
  inputMint: string,
  rawBalance: string,
  variant?: string,
): string {
  const base = `exit:smart-split:v1:${inputMint}:${rawBalance}`;
  return variant ? `${base}:${variant}` : base;
}

export function poolOhlcvKey(poolAddress: string): string {
  return `exit:pool-ohlcv:v1:${poolAddress}`;
}

export function tokenInfoKey(mint: string): string {
  return `exit:token-info:v1:${mint}`;
}

export function discoveryPoolsKey(kind: 'trending' | 'new'): string {
  return `exit:discovery-pools:v1:${kind}`;
}

export function tokenMetaKey(mint: string): string {
  return `exit:token-meta:v1:${mint}`;
}

export function dumpPressureKey(mint: string): string {
  return `exit:dump:v1:${mint}`;
}

export interface RedisSetOptions {
  ex?: number;
  nx?: boolean;
}

export interface RedisLikeClient {
  get<T = unknown>(key: string): Promise<T | null>;
  set(
    key: string,
    value: unknown,
    opts?: RedisSetOptions,
  ): Promise<string | null | undefined | unknown>;
  del(...keys: string[]): Promise<number>;
}

export interface CacheReadResult<T> {
  value: T | null;
  degraded: boolean;
}

export interface CacheWriteResult {
  ok: boolean;
  degraded: boolean;
}

export interface SingleFlightResult<T> {
  value: T;
  cacheHit: boolean;
  degradedCache: boolean;
}

export interface SingleFlightOptions<T> {
  cacheKey: string;
  ttlSeconds: number;
  forceRefresh?: boolean;
  lockTtlSeconds?: number;
  lockWaitMs?: number;
  pollIntervalMs?: number;
  shouldCache?: (value: T) => boolean;
  fetcher: () => Promise<T>;
}

export interface RedisCacheOptions {
  timeoutMs?: number;
  lockWaitMs?: number;
  pollIntervalMs?: number;
  enableMemoryFallback?: boolean;
}

export function isPlaceholderRedisConfig(
  url?: string,
  token?: string,
): boolean {
  const normalizedUrl = url?.trim().toLowerCase() ?? '';
  const normalizedToken = token?.trim().toLowerCase() ?? '';
  if (!normalizedUrl || !normalizedToken) {
    return true;
  }
  return (
    normalizedUrl.includes('example-redis.upstash.io') ||
    normalizedToken.startsWith('your_')
  );
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Redis ${label} timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class RedisCacheClient {
  private readonly client: RedisLikeClient | null;
  private readonly timeoutMs: number;
  private readonly defaultLockWaitMs: number;
  private readonly defaultPollIntervalMs: number;
  private readonly enableMemoryFallback: boolean;
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly memoryFallback = new Map<
    string,
    { value: unknown; expiresAt: number }
  >();

  constructor(
    client: RedisLikeClient | null,
    options: RedisCacheOptions = {},
  ) {
    this.client = client;
    this.timeoutMs = options.timeoutMs ?? REDIS_OP_TIMEOUT_MS;
    this.defaultLockWaitMs = options.lockWaitMs ?? DEFAULT_LOCK_WAIT_MS;
    this.defaultPollIntervalMs =
      options.pollIntervalMs ?? DEFAULT_LOCK_POLL_INTERVAL_MS;
    this.enableMemoryFallback =
      options.enableMemoryFallback ?? process.env.NODE_ENV !== 'test';
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  private readMemoryFallback<T>(key: string): T | null {
    if (!this.enableMemoryFallback) {
      return null;
    }
    const entry = this.memoryFallback.get(key);
    if (!entry) {
      return null;
    }
    if (Date.now() >= entry.expiresAt) {
      this.memoryFallback.delete(key);
      return null;
    }
    return entry.value as T;
  }

  private writeMemoryFallback(
    key: string,
    value: unknown,
    ttlSeconds: number,
  ): void {
    if (!this.enableMemoryFallback || ttlSeconds <= 0) {
      return;
    }
    this.memoryFallback.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async getWithStatus<T>(key: string): Promise<CacheReadResult<T>> {
    if (!this.client) {
      return {
        value: this.readMemoryFallback<T>(key),
        degraded: true,
      };
    }
    try {
      const value = await withTimeout(
        this.client.get<T>(key),
        this.timeoutMs,
        `GET ${key}`,
      );
      return { value: value ?? null, degraded: false };
    } catch {
      return {
        value: this.readMemoryFallback<T>(key),
        degraded: true,
      };
    }
  }

  async get<T>(key: string): Promise<T | null> {
    const res = await this.getWithStatus<T>(key);
    return res.value;
  }

  async setWithStatus(
    key: string,
    value: unknown,
    ttlSeconds: number,
  ): Promise<CacheWriteResult> {
    if (!this.client) {
      this.writeMemoryFallback(key, value, ttlSeconds);
      return { ok: false, degraded: true };
    }
    try {
      await withTimeout(
        this.client.set(key, value, { ex: ttlSeconds }),
        this.timeoutMs,
        `SET ${key}`,
      );
      return { ok: true, degraded: false };
    } catch {
      this.writeMemoryFallback(key, value, ttlSeconds);
      return { ok: false, degraded: true };
    }
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<boolean> {
    const res = await this.setWithStatus(key, value, ttlSeconds);
    return res.ok;
  }

  async del(key: string): Promise<boolean> {
    this.memoryFallback.delete(key);
    if (!this.client) {
      return false;
    }
    try {
      await withTimeout(
        this.client.del(key),
        this.timeoutMs,
        `DEL ${key}`,
      );
      return true;
    } catch {
      return false;
    }
  }

  async acquireLock(
    key: string,
    token: string,
    ttlSeconds: number = CACHE_TTLS.lock,
  ): Promise<{ acquired: boolean; degraded: boolean }> {
    if (!this.client) {
      return { acquired: false, degraded: true };
    }
    try {
      const result = await withTimeout(
        this.client.set(key, token, { nx: true, ex: ttlSeconds }),
        this.timeoutMs,
        `SETNX ${key}`,
      );
      const acquired =
        result === 'OK' || result === true || result === 1;
      return { acquired, degraded: false };
    } catch {
      return { acquired: false, degraded: true };
    }
  }

  async releaseLock(key: string, token: string): Promise<void> {
    if (!this.client) {
      return;
    }
    try {
      const current = await withTimeout(
        this.client.get<string>(key),
        this.timeoutMs,
        `GET_LOCK ${key}`,
      );
      if (current === token) {
        await withTimeout(
          this.client.del(key),
          this.timeoutMs,
          `DEL_LOCK ${key}`,
        );
      }
    } catch {
      // Ignore release failures; lock expires safely via short TTL.
    }
  }

  async withSingleFlight<T>(
    options: SingleFlightOptions<T>,
  ): Promise<SingleFlightResult<T>> {
    const {
      cacheKey,
      ttlSeconds,
      forceRefresh = false,
      lockTtlSeconds = CACHE_TTLS.lock,
      lockWaitMs = this.defaultLockWaitMs,
      pollIntervalMs = this.defaultPollIntervalMs,
      shouldCache,
      fetcher,
    } = options;

    if (!forceRefresh) {
      const cached = await this.getWithStatus<T>(cacheKey);
      if (cached.value !== null) {
        return {
          value: cached.value,
          cacheHit: true,
          degradedCache: cached.degraded,
        };
      }
    }

    const existingPromise = this.inFlight.get(cacheKey) as
      | Promise<SingleFlightResult<T>>
      | undefined;
    if (existingPromise) {
      const leaderResult = await existingPromise;
      return {
        value: leaderResult.value,
        cacheHit: true,
        degradedCache: leaderResult.degradedCache,
      };
    }

    const leaderPromise = (async (): Promise<SingleFlightResult<T>> => {
      // Re-check cache once inside leader in case a peer populated just before entry
      if (!forceRefresh) {
        const recheck = await this.getWithStatus<T>(cacheKey);
        if (recheck.value !== null) {
          return {
            value: recheck.value,
            cacheHit: true,
            degradedCache: recheck.degraded,
          };
        }
      }

      const distributedLockKey = lockKey(cacheKey);
      const token = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const lockAttempt = await this.acquireLock(
        distributedLockKey,
        token,
        lockTtlSeconds,
      );

      if (lockAttempt.degraded) {
        const value = await fetcher();
        if (!shouldCache || shouldCache(value)) {
          this.writeMemoryFallback(cacheKey, value, ttlSeconds);
        }
        return {
          value,
          cacheHit: false,
          degradedCache: true,
        };
      }

      if (lockAttempt.acquired) {
        try {
          const value = await fetcher();
          if (shouldCache && !shouldCache(value)) {
            return {
              value,
              cacheHit: false,
              degradedCache: false,
            };
          }
          const write = await this.setWithStatus(cacheKey, value, ttlSeconds);
          return {
            value,
            cacheHit: false,
            degradedCache: write.degraded,
          };
        } finally {
          await this.releaseLock(distributedLockKey, token);
        }
      }

      // Another process/isolate holds the distributed lock:
      // If forceRefresh was requested, avoid returning a pre-existing stale cache entry.
      if (!forceRefresh) {
        const deadline = Date.now() + lockWaitMs;
        while (Date.now() < deadline) {
          await sleep(pollIntervalMs);
          const polled = await this.getWithStatus<T>(cacheKey);
          if (polled.degraded) {
            const value = await fetcher();
            return {
              value,
              cacheHit: false,
              degradedCache: true,
            };
          }
          if (polled.value !== null) {
            return {
              value: polled.value,
              cacheHit: true,
              degradedCache: false,
            };
          }
        }
      }

      // Lock holder timed out or crashed: execute live fallback cleanly
      const value = await fetcher();
      if (shouldCache && !shouldCache(value)) {
        return {
          value,
          cacheHit: false,
          degradedCache: false,
        };
      }
      const write = await this.setWithStatus(cacheKey, value, ttlSeconds);
      return {
        value,
        cacheHit: false,
        degradedCache: write.degraded,
      };
    })();

    this.inFlight.set(cacheKey, leaderPromise);
    try {
      return await leaderPromise;
    } finally {
      this.inFlight.delete(cacheKey);
    }
  }
}

let cachedSingletonUrl: string | undefined;
let cachedSingletonToken: string | undefined;
let cachedSingletonClient: RedisCacheClient | undefined;

export function createRedisClientFromEnv(
  source: Record<string, string | undefined> = process.env,
): RedisCacheClient {
  const validation = validateServerEnv(source);
  const env = getEnv(source);

  if (
    !validation.redisConfigured ||
    !env.UPSTASH_REDIS_REST_URL ||
    !env.UPSTASH_REDIS_REST_TOKEN ||
    isPlaceholderRedisConfig(
      env.UPSTASH_REDIS_REST_URL,
      env.UPSTASH_REDIS_REST_TOKEN,
    )
  ) {
    return new RedisCacheClient(null);
  }

  const redis = new Redis({
    url: env.UPSTASH_REDIS_REST_URL,
    token: env.UPSTASH_REDIS_REST_TOKEN,
  });

  return new RedisCacheClient(redis as unknown as RedisLikeClient);
}

export function getRedisCache(): RedisCacheClient {
  const env = getEnv(process.env);
  if (
    cachedSingletonClient &&
    cachedSingletonUrl === env.UPSTASH_REDIS_REST_URL &&
    cachedSingletonToken === env.UPSTASH_REDIS_REST_TOKEN
  ) {
    return cachedSingletonClient;
  }

  cachedSingletonUrl = env.UPSTASH_REDIS_REST_URL;
  cachedSingletonToken = env.UPSTASH_REDIS_REST_TOKEN;
  cachedSingletonClient = createRedisClientFromEnv(process.env);
  return cachedSingletonClient;
}
