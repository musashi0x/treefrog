import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { NextRequest } from 'next/server';
import { POST } from './route';
import * as redisModule from '@/lib/redis';
import {
  CACHE_TTLS,
  RedisCacheClient,
  type RedisLikeClient,
  type RedisSetOptions,
} from '@/lib/redis';
import {
  DEMO_WALLET_PRESETS,
  SOL_MINT,
  USDC_MINT,
  type ApiErrorResponse,
  type PortfolioExitValueResponse,
} from '@/lib/types';

function createMemoryRedis() {
  const store = new Map<string, { value: unknown; ex?: number }>();
  const setCalls: Array<{ key: string; value: unknown; opts?: RedisSetOptions }> = [];
  const client: RedisLikeClient = {
    async get<T = unknown>(key: string) {
      return (store.get(key)?.value as T | undefined) ?? null;
    },
    async set(key: string, value: unknown, opts?: RedisSetOptions) {
      setCalls.push({ key, value, opts });
      if (opts?.nx && store.has(key)) {
        return null;
      }
      store.set(key, { value, ex: opts?.ex });
      return 'OK';
    },
    async del(...keys: string[]) {
      let deleted = 0;
      for (const key of keys) {
        if (store.delete(key)) deleted += 1;
      }
      return deleted;
    },
  };
  return {
    cache: new RedisCacheClient(client, { lockWaitMs: 300, pollIntervalMs: 25 }),
    store,
    setCalls,
  };
}

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/portfolio/exit-value', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const VALID_WALLET = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const TOKEN_A = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const TOKEN_B = 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm';
const POOL_A = '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2';
const POOL_B = '7qbRF6YsyGuLUVs6Y1q64bdVrfe4ZcUUz1JRdoVNUJnm';

describe('POST /api/portfolio/exit-value', () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = { ...process.env };
  let redisSpy: ReturnType<typeof spyOn> | null = null;

  beforeEach(() => {
    process.env.HELIUS_API_KEY = 'test-helius-key';
    process.env.COINGECKO_API_KEY = 'test-cg-key';
    process.env.JUPITER_API_KEY = 'test-jup-key';
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env = { ...originalEnv };
    redisSpy?.mockRestore();
    redisSpy = null;
  });

  it('returns 400 on invalid or empty Solana walletAddress with zero upstream calls', async () => {
    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;

    const resEmpty = await POST(makeRequest({ walletAddress: '' }));
    expect(resEmpty.status).toBe(400);
    const errEmpty = (await resEmpty.json()) as ApiErrorResponse;
    expect(errEmpty.code).toBe('INVALID_WALLET_ADDRESS');

    const resBad = await POST(makeRequest({ walletAddress: '0x12345notSolana' }));
    expect(resBad.status).toBe(400);
    const errBad = (await resBad.json()) as ApiErrorResponse;
    expect(errBad.code).toBe('INVALID_WALLET_ADDRESS');
    expect(fetchCalled).toBe(false);
  });

  it('returns 503 when HELIUS_API_KEY is missing for an arbitrary non-demo wallet', async () => {
    delete process.env.HELIUS_API_KEY;

    const res = await POST(makeRequest({ walletAddress: VALID_WALLET }));
    expect(res.status).toBe(503);
    const err = (await res.json()) as ApiErrorResponse;
    expect(err.code).toBe('MISSING_API_KEY');
  });

  it('serves deterministic Demo Wallet fallback ONLY for the 3 Demo Wallets when HELIUS_API_KEY is missing', async () => {
    delete process.env.HELIUS_API_KEY;
    const { cache } = createMemoryRedis();
    redisSpy = spyOn(redisModule, 'getRedisCache').mockReturnValue(cache);

    for (const preset of DEMO_WALLET_PRESETS) {
      const res = await POST(makeRequest({ walletAddress: preset.address }));
      expect(res.status).toBe(200);
      const data = (await res.json()) as PortfolioExitValueResponse;
      expect(data.walletAddress).toBe(preset.address);
      expect(data.tokens.length).toBeGreaterThan(0);
      expect(data.totalPaperValueUsd).toBeGreaterThan(0);
      expect(data.cacheHit).toBe(false);
      expect(data.degradedCache).toBe(false);
    }

    // Second request hits 30s Redis cache
    const cachedRes = await POST(
      makeRequest({ walletAddress: DEMO_WALLET_PRESETS[0].address }),
    );
    expect(cachedRes.status).toBe(200);
    const cachedData = (await cachedRes.json()) as PortfolioExitValueResponse;
    expect(cachedData.cacheHit).toBe(true);
  });

  it('orchestrates Helius + CoinGecko + Jupiter, sorts by lossUsd descending, handles trapped/USDC, and caches 30s with single-flight coalescing', async () => {
    const { cache, setCalls } = createMemoryRedis();
    redisSpy = spyOn(redisModule, 'getRedisCache').mockReturnValue(cache);

    let heliusCalls = 0;
    let jupiterUsdcCalls = 0;

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);

      if (url.includes('helius-rpc.com')) {
        heliusCalls += 1;
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: 'exit-value-das',
            result: {
              nativeBalance: { lamports: 2_000_000_000 }, // 2 SOL
              items: [
                {
                  id: USDC_MINT,
                  interface: 'FungibleToken',
                  token_info: { balance: '500000000', decimals: 6, symbol: 'USDC' },
                },
                {
                  id: TOKEN_A,
                  interface: 'FungibleToken',
                  content: { metadata: { name: 'Token A', symbol: 'TOKA' } },
                  token_info: { balance: '1000000000', decimals: 6, symbol: 'TOKA' },
                },
                {
                  id: TOKEN_B,
                  interface: 'FungibleToken',
                  content: { metadata: { name: 'Trapped Token B', symbol: 'TRAPB' } },
                  token_info: { balance: '1000000000', decimals: 6, symbol: 'TRAPB' },
                },
                {
                  id: 'Nft1111111111111111111111111111111111111111',
                  interface: 'V1_NFT',
                  token_info: { balance: 1, decimals: 0 },
                },
              ],
            },
          }),
          { status: 200 },
        );
      }

      if (url.includes('/onchain/simple/networks/solana/token_price/')) {
        return new Response(
          JSON.stringify({
            data: {
              attributes: {
                token_prices: {
                  [SOL_MINT]: '150',
                  [USDC_MINT]: '1',
                  [TOKEN_A]: '2.0', // $2,000 paper
                  [TOKEN_B]: '5.0', // $5,000 paper
                },
              },
            },
          }),
          { status: 200 },
        );
      }

      if (url.includes(`/tokens/${TOKEN_A}/pools`)) {
        return new Response(
          JSON.stringify({
            data: [
              {
                attributes: {
                  address: POOL_A,
                  reserve_in_usd: '10000',
                  volume_usd: { h24: '25000' },
                },
                relationships: { dex: { data: { id: 'pumpswap' } } },
              },
            ],
          }),
          { status: 200 },
        );
      }

      if (url.includes(`/tokens/${TOKEN_B}/pools`)) {
        return new Response(
          JSON.stringify({
            data: [
              {
                attributes: {
                  address: POOL_B,
                  reserve_in_usd: '500',
                  volume_usd: { h24: '100' },
                },
                relationships: { dex: { data: { id: 'pumpswap' } } },
              },
            ],
          }),
          { status: 200 },
        );
      }

      if (url.includes(`/pools/${POOL_A}/liquidity_events`)) {
        return new Response(
          JSON.stringify({
            data: [
              {
                attributes: {
                  type: 'add',
                  amount_usd: '1500',
                  timestamp: new Date().toISOString(),
                },
              },
            ],
          }),
          { status: 200 },
        );
      }

      if (url.includes(`/pools/${POOL_B}/liquidity_events`)) {
        return new Response(
          JSON.stringify({
            data: [
              {
                attributes: {
                  type: 'remove',
                  amount_usd: '12000',
                  timestamp: new Date().toISOString(),
                },
              },
            ],
          }),
          { status: 200 },
        );
      }

      if (url.includes('api.jup.ag/swap/v2/order')) {
        const parsedUrl = new URL(url);
        const inputMint = parsedUrl.searchParams.get('inputMint');
        if (inputMint === USDC_MINT) {
          jupiterUsdcCalls += 1;
        }
        if (inputMint === SOL_MINT) {
          return new Response(
            JSON.stringify({
              inputMint: SOL_MINT,
              outputMint: USDC_MINT,
              inAmount: '2000000000',
              outAmount: '300000000', // $300
              priceImpactPct: '0.0005',
            }),
            { status: 200 },
          );
        }
        if (inputMint === TOKEN_A) {
          return new Response(
            JSON.stringify({
              inputMint: TOKEN_A,
              outputMint: USDC_MINT,
              inAmount: '1000000000',
              outAmount: '1200000000', // $1,200 out vs $2,000 paper -> $800 loss
              priceImpactPct: '0.40',
            }),
            { status: 200 },
          );
        }
        if (inputMint === TOKEN_B) {
          return new Response(
            JSON.stringify({
              inputMint: TOKEN_B,
              outputMint: USDC_MINT,
              inAmount: '1000000000',
              outAmount: '100000000',
              priceImpactPct: '0.98', // > 0.95 => $0 Real Exit & ILLIQUID_TRAPPED
            }),
            { status: 200 },
          );
        }
      }

      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    // Concurrent calls should coalesce via single-flight
    const [res1, res2] = await Promise.all([
      POST(makeRequest({ walletAddress: VALID_WALLET })),
      POST(makeRequest({ walletAddress: VALID_WALLET })),
    ]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    expect(heliusCalls).toBe(1);
    expect(jupiterUsdcCalls).toBe(0);

    const data1 = (await res1.json()) as PortfolioExitValueResponse;
    expect(data1.totalFungibleTokensFound).toBe(4);
    expect(data1.truncated).toBe(false);
    // Paper = 300 (SOL) + 500 (USDC) + 2000 (A) + 5000 (B) = 7800
    expect(data1.totalPaperValueUsd).toBe(7800);
    // Real = 300 (SOL) + 500 (USDC) + 1200 (A) + 0 (B trapped) = 2000
    expect(data1.totalRealExitValueUsd).toBe(2000);
    expect(data1.totalLossUsd).toBe(5800);

    // Sorted by lossUsd descending: TOKEN_B ($5,000 loss) -> TOKEN_A ($800 loss) -> SOL/USDC ($0)
    expect(data1.tokens[0].mint).toBe(TOKEN_B);
    expect(data1.tokens[0].status).toBe('ILLIQUID_TRAPPED');
    expect(data1.tokens[0].realExitValueUsd).toBe(0);
    expect(data1.tokens[0].primaryPool?.isDrained).toBe(true);
    expect(data1.tokens[1].mint).toBe(TOKEN_A);
    expect(data1.tokens[1].lossUsd).toBe(800);

    // Portfolio cached with 30s TTL
    const portfolioWrite = setCalls.find(
      (c) => c.key === `exit:portfolio:v1:${VALID_WALLET}` && !c.opts?.nx,
    );
    expect(portfolioWrite?.opts?.ex).toBe(CACHE_TTLS.portfolio);
  });

  it('returns structured 429 error on Helius rate limit and degrades cleanly when Redis is down', async () => {
    const brokenRedis = new RedisCacheClient(null);
    redisSpy = spyOn(redisModule, 'getRedisCache').mockReturnValue(brokenRedis);

    globalThis.fetch = (async () => {
      return new Response('Rate limited', { status: 429 });
    }) as unknown as typeof fetch;

    const res429 = await POST(makeRequest({ walletAddress: VALID_WALLET }));
    expect(res429.status).toBe(429);
    const body = (await res429.json()) as ApiErrorResponse;
    expect(body.code).toBe('RATE_LIMITED');
  });

  it('reports degradedCache=true when Redis is unavailable during Demo Wallet fallback', async () => {
    delete process.env.HELIUS_API_KEY;
    const brokenRedis = new RedisCacheClient(null);
    redisSpy = spyOn(redisModule, 'getRedisCache').mockReturnValue(brokenRedis);

    const res = await POST(
      makeRequest({ walletAddress: DEMO_WALLET_PRESETS[1].address }),
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as PortfolioExitValueResponse;
    expect(data.degradedCache).toBe(true);
    expect(data.cacheHit).toBe(false);
    expect(data.dataSource).toBe('demo_fallback');
    expect(data.tokens.some((t) => t.primaryPool?.isDrained)).toBe(true);
  });

  it('falls back to Helius price_info when CoinGecko spot price is missing', async () => {
    const { cache } = createMemoryRedis();
    redisSpy = spyOn(redisModule, 'getRedisCache').mockReturnValue(cache);

    const TOKEN_HELIUS = 'HeliusPrice11111111111111111111111111111111';
    const VALID_WALLET = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('helius-rpc.com')) {
        return new Response(
          JSON.stringify({
            result: {
              items: [
                {
                  id: TOKEN_HELIUS,
                  interface: 'FungibleToken',
                  content: { metadata: { symbol: 'HELX', name: 'Helix' } },
                  token_info: {
                    symbol: 'HELX',
                    balance: '1000000000',
                    decimals: 6,
                    price_info: { price_per_token: 2 },
                  },
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/token_price/')) {
        return new Response(
          JSON.stringify({ data: { attributes: { token_prices: {} } } }),
          { status: 200 },
        );
      }
      if (url.includes('/pools')) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      if (url.includes('jup.ag/swap/v2/order')) {
        return new Response(
          JSON.stringify({
            inputMint: TOKEN_HELIUS,
            outputMint: USDC_MINT,
            inAmount: '1000000000',
            outAmount: '1500000000',
            priceImpactPct: '0.25',
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const res = await POST(makeRequest({ walletAddress: VALID_WALLET }));
    expect(res.status).toBe(200);
    const data = (await res.json()) as PortfolioExitValueResponse;
    expect(data.dataSource).toBe('live');
    expect(data.tokens[0].spotPriceUsd).toBe(2);
    expect(data.tokens[0].priceSource).toBe('helius');
    expect(data.tokens[0].paperValueUsd).toBe(2000);
    expect(data.tokens[0].realExitValueUsd).toBe(1500);
  });
});
