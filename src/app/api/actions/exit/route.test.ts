import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { NextRequest } from 'next/server';
import { GET as GET_ACTIONS_JSON, OPTIONS as OPTIONS_ACTIONS_JSON } from '@/app/actions.json/route';
import { GET, OPTIONS, POST } from './route';
import { DEMO_MINT_ADDRESSES } from '@/lib/demo-wallets';
import * as redisModule from '@/lib/redis';
import { RedisCacheClient } from '@/lib/redis';
import {
  ACTION_SPEC_VERSION,
  SOLANA_MAINNET_CHAIN_ID,
  type ActionErrorResponse,
  type ActionGetResponse,
  type ActionPostResponse,
} from '@/lib/solana-actions';
import { DEMO_WALLET_PRESETS, SOL_MINT } from '@/lib/types';

const TEST_ACCOUNT = DEMO_WALLET_PRESETS[0].address;
const TEST_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';

describe('Solana Actions /api/actions/exit & /actions.json', () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = { ...process.env };
  let redisSpy: ReturnType<typeof spyOn> | null = null;

  beforeEach(() => {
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

  it('serves /actions.json and OPTIONS with Solana Actions CORS and spec headers', async () => {
    const jsonRes = GET_ACTIONS_JSON();
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers.get('access-control-allow-origin')).toBe('*');
    expect(jsonRes.headers.get('x-action-version')).toBe(ACTION_SPEC_VERSION);
    expect(jsonRes.headers.get('x-blockchain-ids')).toBe(SOLANA_MAINNET_CHAIN_ID);
    const body = (await jsonRes.json()) as { rules: Array<{ pathPattern: string; apiPath: string }> };
    expect(body.rules.some((r) => r.apiPath.includes('/api/actions/exit'))).toBe(true);

    const optActions = OPTIONS_ACTIONS_JSON();
    expect(optActions.status).toBe(200);
    expect(optActions.headers.get('access-control-allow-origin')).toBe('*');

    const optExit = OPTIONS();
    expect(optExit.status).toBe(200);
    expect(optExit.headers.get('x-action-version')).toBe(ACTION_SPEC_VERSION);
  });

  it('returns parameter-input Blink card when mint is omitted and token exit Blink card when mint is provided', async () => {
    delete process.env.COINGECKO_API_KEY;
    delete process.env.JUPITER_API_KEY;

    const bareReq = new NextRequest('https://treefrog.app/api/actions/exit');
    const bareRes = await GET(bareReq);
    expect(bareRes.status).toBe(200);
    const bareData = (await bareRes.json()) as ActionGetResponse;
    expect(bareData.type).toBe('action');
    expect(bareData.links?.actions[0].parameters?.[0].name).toBe('mint');
    expect(bareData.links?.actions[0].href).toContain('mode=check');

    // Localhost origin preserves http:// instead of forcing https://
    const localReq = new NextRequest(
      `http://localhost:3005/api/actions/exit?mint=${DEMO_MINT_ADDRESSES.FROGWIF}&size=5000`,
      { headers: { host: 'localhost:3005' } },
    );
    const localRes = await GET(localReq);
    const localData = (await localRes.json()) as ActionGetResponse;
    expect(localData.icon.startsWith('http://localhost:3005/api/og')).toBe(true);

    // Action chaining: POST ?mode=check resolves inline token Blink card
    const checkReq = new NextRequest(
      'http://localhost:3005/api/actions/exit?mode=check&size=5000',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', host: 'localhost:3005' },
        body: JSON.stringify({
          account: TEST_ACCOUNT,
          data: { mint: DEMO_MINT_ADDRESSES.FROGWIF },
        }),
      },
    );
    const checkRes = await POST(checkReq);
    expect(checkRes.status).toBe(200);
    const checkData = (await checkRes.json()) as ActionPostResponse;
    expect(checkData.type).toBe('post');
    expect(checkData.links?.next.type).toBe('inline');
    expect(checkData.links?.next.action.title).toContain('FROGWIF');

    // Actionable demo token (FROGWIF)
    const frogReq = new NextRequest(
      `https://treefrog.app/api/actions/exit?mint=${DEMO_MINT_ADDRESSES.FROGWIF}&size=5000`,
    );
    const frogRes = await GET(frogReq);
    expect(frogRes.status).toBe(200);
    expect(frogRes.headers.get('x-blockchain-ids')).toBe(SOLANA_MAINNET_CHAIN_ID);
    const frogData = (await frogRes.json()) as ActionGetResponse;
    expect(frogData.disabled).toBeUndefined();
    expect(frogData.title).toContain('FROGWIF');
    expect(frogData.title).toContain('Real Exit');
    expect(frogData.description).toContain('CoinGecko Risk');
    expect(frogData.icon).toContain(`/api/og?mint=${DEMO_MINT_ADDRESSES.FROGWIF}&size=5000`);
    expect(frogData.links?.actions).toHaveLength(3);
    expect(frogData.links?.actions[0].label).toBe('Exit 100% Now');

    // Trapped demo token (GHOST)
    const ghostReq = new NextRequest(
      `https://treefrog.app/api/actions/exit?mint=${DEMO_MINT_ADDRESSES.GHOST}&size=5000`,
    );
    const ghostRes = await GET(ghostReq);
    const ghostData = (await ghostRes.json()) as ActionGetResponse;
    expect(ghostData.disabled).toBe(true);
    expect(ghostData.label).toContain('Trapped');
  });

  it('POST builds a non-custodial swap transaction for the connected account balance and pct', async () => {
    process.env.HELIUS_API_KEY = 'test-helius-key';
    process.env.COINGECKO_API_KEY = 'test-cg-key';
    process.env.JUPITER_API_KEY = 'test-jup-key';

    let jupiterAmountSeen: string | null = null;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('mainnet.helius-rpc.com')) {
        return new Response(
          JSON.stringify({
            result: {
              nativeBalance: { lamports: 1_000_000_000, price_per_sol: 150 },
              items: [
                {
                  id: TEST_MINT,
                  interface: 'FungibleToken',
                  content: { metadata: { symbol: 'BONK', name: 'Bonk' } },
                  token_info: {
                    symbol: 'BONK',
                    balance: '200000000',
                    decimals: 5,
                    token_program: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
                  },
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
            data: { attributes: { token_prices: { [SOL_MINT]: '150' } } },
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.jup.ag/swap/v2/order')) {
        const parsed = new URL(url);
        jupiterAmountSeen = parsed.searchParams.get('amount');
        return new Response(
          JSON.stringify({
            inAmount: jupiterAmountSeen,
            outAmount: '125000000',
            priceImpactPct: '0.04',
            transaction: 'AQIDBAUGBwg=',
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const req = new NextRequest(
      `https://treefrog.app/api/actions/exit?mint=${TEST_MINT}&pct=25`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account: TEST_ACCOUNT }),
      },
    );

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect<string | null>(jupiterAmountSeen).toBe('50000000'); // 25% of 200,000,000
    const data = (await res.json()) as ActionPostResponse;
    expect(data.type).toBe('transaction');
    expect(data.transaction).toBe('AQIDBAUGBwg=');
    expect(data.message).toContain('Exit 25%');

    // Wallet holding 0 of another mint -> 400 ActionErrorResponse
    const emptyMintReq = new NextRequest(
      `https://treefrog.app/api/actions/exit?mint=${DEMO_MINT_ADDRESSES.FROGWIF}&pct=100`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account: TEST_ACCOUNT }),
      },
    );
    const emptyRes = await POST(emptyMintReq);
    expect(emptyRes.status).toBe(400);
    const emptyErr = (await emptyRes.json()) as ActionErrorResponse;
    expect(emptyErr.message).toContain('0 balance');
  });

  it('POST rejects malformed amount query params with 400 and supports SOL fallback when USDC route is absent', async () => {
    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;

    const badAmountReq = new NextRequest(
      `https://treefrog.app/api/actions/exit?mint=${TEST_MINT}&amount=10.5`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account: TEST_ACCOUNT }),
      },
    );
    const badRes = await POST(badAmountReq);
    expect(badRes.status).toBe(400);
    expect(fetchCalled).toBe(false);

    process.env.JUPITER_API_KEY = 'test-jup-key';
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/onchain/simple/networks/solana/token_price/')) {
        return new Response(
          JSON.stringify({
            data: { attributes: { token_prices: { [SOL_MINT]: '150' } } },
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.jup.ag/swap/v2/order')) {
        const parsed = new URL(url);
        const outputMint = parsed.searchParams.get('outputMint');
        if (outputMint === SOL_MINT) {
          return new Response(
            JSON.stringify({
              inputMint: TEST_MINT,
              outputMint: SOL_MINT,
              inAmount: '50000000',
              outAmount: '1000000000',
              priceImpactPct: '0.02',
              transaction: 'AQIDBAUGBwg=',
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ errorCode: 'NO_ROUTE' }), {
          status: 404,
        });
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const solFallbackReq = new NextRequest(
      `https://treefrog.app/api/actions/exit?mint=${TEST_MINT}&amount=50000000`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account: TEST_ACCOUNT }),
      },
    );
    const solRes = await POST(solFallbackReq);
    expect(solRes.status).toBe(200);
    const solBody = (await solRes.json()) as ActionPostResponse;
    expect(solBody.message).toContain('SOL');
    expect(solBody.message).toContain('50000000 base units');
  });
});
