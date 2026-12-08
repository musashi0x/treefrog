import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import * as redisModule from './redis';
import { RedisCacheClient } from './redis';
import { TokenReportError, generateTokenGuardReport } from './token-report';
import { SOL_MINT, USDC_MINT } from './types';

const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const TOKEN_PRICE_USD = 0.1;

type SellReply = (sizeUsd: number, sellCallIndex: number) => Response | null;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

/**
 * A token priced at $0.10 whose round-trip loss grows linearly with size:
 * $1,000 loses 1%, $10,000 loses 10%. `sellReply` can override any sell quote.
 */
function stubUpstreams(
  sellReply: SellReply = () => null,
  walletItems: unknown[] = [],
) {
  let sellCalls = 0;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname.includes('/token_price/')) {
      return json({
        data: {
          attributes: {
            token_prices: { [MINT]: String(TOKEN_PRICE_USD), [SOL_MINT]: '180' },
          },
        },
      });
    }
    if (url.pathname.endsWith('/swap/v2/order')) {
      const inputMint = url.searchParams.get('inputMint');
      const amount = Number(url.searchParams.get('amount'));
      if (inputMint === USDC_MINT) {
        return json({
          inAmount: String(amount),
          outAmount: String(Math.round(amount / TOKEN_PRICE_USD)),
          priceImpactPct: '0.001',
        });
      }
      if (inputMint === MINT) {
        const sizeUsd = (amount * TOKEN_PRICE_USD) / 1e6;
        const override = sellReply(sizeUsd, sellCalls);
        sellCalls += 1;
        if (override) return override;
        const lossFraction = Math.min(0.9, sizeUsd / 100_000);
        return json({
          inAmount: String(amount),
          outAmount: String(Math.round(sizeUsd * (1 - lossFraction) * 1e6)),
          priceImpactPct: String(lossFraction / 2),
        });
      }
    }
    if (url.hostname.includes('helius')) {
      return json({ jsonrpc: '2.0', result: { items: walletItems } });
    }
    return json({}, 404);
  }) as unknown as typeof fetch;
}

describe('generateTokenGuardReport (live)', () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = { ...process.env };
  let redisSpy: ReturnType<typeof spyOn> | null = null;

  beforeEach(() => {
    process.env.JUPITER_API_KEY = 'test-jup-key';
    process.env.COINGECKO_API_KEY = 'test-cg-key';
    redisSpy = spyOn(redisModule, 'getRedisCache').mockReturnValue(
      new RedisCacheClient(null),
    );
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env = { ...originalEnv };
    redisSpy?.mockRestore();
    redisSpy = null;
  });

  it('reports the same Max Safe Buy thresholds whatever size is requested', async () => {
    stubUpstreams();
    for (const buyUsd of [400, 1000, 5000, 1_000_000]) {
      const report = await generateTokenGuardReport({ mint: MINT, buyUsd });
      expect(report.maxSafeBuy.at2Pct.maxBuyUsd).toBe(2000);
      expect(report.maxSafeBuy.at5Pct.maxBuyUsd).toBe(5000);
      expect(report.maxSafeBuy.at10Pct.maxBuyUsd).toBe(10000);
      expect(report.quote.buyUsd).toBe(buyUsd);
    }
  });

  it('does not call a token a trap when Jupiter fails transiently on the sell quote', async () => {
    stubUpstreams(() => json({ error: 'internal error' }, 500));

    const failure = await generateTokenGuardReport({ mint: MINT, buyUsd: 1000 }).then(
      () => null,
      (err: unknown) => err,
    );

    expect(failure).toBeInstanceOf(TokenReportError);
    expect((failure as TokenReportError).code).toBe('QUOTE_UNAVAILABLE');
    expect((failure as TokenReportError).statusCode).toBe(503);
  });

  it('recovers when the failed quote succeeds on retry', async () => {
    stubUpstreams((_size, call) =>
      call === 0 ? json({ error: 'internal error' }, 500) : null,
    );

    const report = await generateTokenGuardReport({ mint: MINT, buyUsd: 1000 });

    expect(report.verdict).toBe('SAFE');
    expect(report.maxSafeBuy.at5Pct.maxBuyUsd).toBe(5000);
  });

  it('still reports TRAP_UNSELLABLE when Jupiter answers that no sell quote exists', async () => {
    stubUpstreams(() => json({ requestId: 'r1', error: 'Failed to get quotes' }, 400));

    const report = await generateTokenGuardReport({ mint: MINT, buyUsd: 1000 });

    expect(report.verdict).toBe('TRAP_UNSELLABLE');
    expect(report.quote.sellRouteAvailable).toBe(false);
  });
  it('finds the wallet holding of the reported token even among 30 larger holdings', async () => {
    process.env.HELIUS_API_KEY = 'test-helius-key';
    const dust = Array.from({ length: 30 }, (_, idx) => ({
      id: `Dust${String(idx).padStart(2, '0')}1111111111111111111111111111111111111`,
      interface: 'FungibleToken',
      token_info: { balance: String((idx + 10) * 1_000_000_000), decimals: 6 },
    }));
    const holding = {
      id: MINT,
      interface: 'FungibleToken',
      token_info: { balance: '2000000000', decimals: 6 }, // 2,000 tokens = $200
    };
    stubUpstreams(() => null, [...dust, holding]);

    const report = await generateTokenGuardReport({
      mint: MINT,
      buyUsd: 1000,
      walletAddress: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin',
    });

    expect(report.combinedBag?.existingValueUsd).toBeCloseTo(200, 5);
  });
});
