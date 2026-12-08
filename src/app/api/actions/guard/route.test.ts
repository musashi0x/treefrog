import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { NextRequest } from 'next/server';
import {
  GET as GET_ACTIONS_JSON,
  OPTIONS as OPTIONS_ACTIONS_JSON,
} from '@/app/actions.json/route';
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
import { SOL_MINT, USDC_MINT } from '@/lib/types';

const TEST_ACCOUNT = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const TEST_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';

describe('Solana Actions /api/actions/guard & /actions.json', () => {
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

  it('serves /actions.json and OPTIONS with Solana Actions CORS and spec headers mapped to /api/actions/guard', async () => {
    const jsonRes = GET_ACTIONS_JSON();
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers.get('access-control-allow-origin')).toBe('*');
    expect(jsonRes.headers.get('x-action-version')).toBe(ACTION_SPEC_VERSION);
    expect(jsonRes.headers.get('x-blockchain-ids')).toBe(SOLANA_MAINNET_CHAIN_ID);
    const body = (await jsonRes.json()) as {
      rules: Array<{ pathPattern: string; apiPath: string }>;
    };
    expect(body.rules.some((r) => r.apiPath.includes('/api/actions/guard'))).toBe(
      true,
    );

    const optActions = OPTIONS_ACTIONS_JSON();
    expect(optActions.status).toBe(200);
    expect(optActions.headers.get('access-control-allow-origin')).toBe('*');

    const optGuard = OPTIONS();
    expect(optGuard.status).toBe(200);
    expect(optGuard.headers.get('x-action-version')).toBe(ACTION_SPEC_VERSION);
  });

  it('returns Safe Entry Check Blink cards for viable tokens and disabled cards for TRAP_UNSELLABLE tokens', async () => {
    delete process.env.COINGECKO_API_KEY;
    delete process.env.JUPITER_API_KEY;

    // Bare GET returns mint-input Action card
    const bareReq = new NextRequest('https://treefrog.app/api/actions/guard');
    const bareRes = await GET(bareReq);
    expect(bareRes.status).toBe(200);
    const bareData = (await bareRes.json()) as ActionGetResponse;
    expect(bareData.type).toBe('action');
    expect(bareData.title).toContain('Treefrog Guard');
    expect(bareData.links?.actions[0].parameters?.[0].name).toBe('mint');
    expect(bareData.links?.actions[0].href).toContain('mode=check');

    // Action chaining: POST ?mode=check resolves inline Safe Entry card
    const checkReq = new NextRequest(
      'http://localhost:3005/api/actions/guard?mode=check&size=1000',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', host: 'localhost:3005' },
        body: JSON.stringify({
          account: TEST_ACCOUNT,
          data: { mint: DEMO_MINT_ADDRESSES.LIQFROG },
        }),
      },
    );
    const checkRes = await POST(checkReq);
    expect(checkRes.status).toBe(200);
    const checkData = (await checkRes.json()) as ActionPostResponse;
    expect(checkData.type).toBe('post');
    expect(checkData.links?.next.type).toBe('inline');
    expect(checkData.links?.next.action.title).toContain('LIQFROG');
    expect(checkData.links?.next.action.icon.startsWith('http://localhost:3005/api/og')).toBe(
      true,
    );

    // Viable demo token (LIQFROG) exposes Buy Safe Max & Split Entry (4x)
    const liqReq = new NextRequest(
      `https://treefrog.app/api/actions/guard?mint=${DEMO_MINT_ADDRESSES.LIQFROG}&size=1000`,
    );
    const liqRes = await GET(liqReq);
    expect(liqRes.status).toBe(200);
    const liqData = (await liqRes.json()) as ActionGetResponse;
    expect(liqData.disabled).toBeUndefined();
    expect(liqData.title).toContain('LIQFROG');
    expect(liqData.title).toContain('Round-Trip Cost');
    expect(liqData.title).toContain('Max Safe Buy');
    expect(liqData.icon).toContain(
      `/api/og?mint=${DEMO_MINT_ADDRESSES.LIQFROG}&size=1000`,
    );
    expect(liqData.links?.actions).toHaveLength(3);
    expect(liqData.links?.actions[0].label).toContain('Buy Safe Max');
    expect(liqData.links?.actions[1].label).toContain('Split Entry (4x');

    // Unsellable honeypot demo token (GHOST) returns disabled warning card
    const ghostReq = new NextRequest(
      `https://treefrog.app/api/actions/guard?mint=${DEMO_MINT_ADDRESSES.GHOST}&size=1000`,
    );
    const ghostRes = await GET(ghostReq);
    expect(ghostRes.status).toBe(200);
    const ghostData = (await ghostRes.json()) as ActionGetResponse;
    expect(ghostData.disabled).toBe(true);
    expect(ghostData.title).toContain('TRAP_UNSELLABLE');
    expect(ghostData.label).toContain('Blocked');
    expect(ghostData.error?.message).toContain('unsellable');
  });

  it('POST builds non-custodial Safe Buy transaction and rejects TRAP_UNSELLABLE mints', async () => {
    process.env.COINGECKO_API_KEY = 'test-cg-key';
    process.env.JUPITER_API_KEY = 'test-jup-key';

    let seenBuyAmount: string | null = null;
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
        const inputMint = parsed.searchParams.get('inputMint');
        const outputMint = parsed.searchParams.get('outputMint');
        if (inputMint === USDC_MINT && outputMint === TEST_MINT) {
          seenBuyAmount = parsed.searchParams.get('amount');
          return new Response(
            JSON.stringify({
              inputMint: USDC_MINT,
              outputMint: TEST_MINT,
              inAmount: seenBuyAmount,
              outAmount: '50000000000',
              priceImpactPct: '0.015',
              transaction: 'AQIDBAUGBwg=',
            }),
            { status: 200 },
          );
        }
        // Viable sell-back verification
        return new Response(
          JSON.stringify({
            inputMint: TEST_MINT,
            outputMint: USDC_MINT,
            inAmount: '50000000000',
            outAmount: '242000000',
            priceImpactPct: '0.017',
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const req = new NextRequest(
      `https://treefrog.app/api/actions/guard?mint=${TEST_MINT}&usd=250&splits=4&asset=USDC`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account: TEST_ACCOUNT }),
      },
    );
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect<string | null>(seenBuyAmount).toBe('250000000'); // $250 USDC (6 dec)
    const data = (await res.json()) as ActionPostResponse;
    expect(data.type).toBe('transaction');
    expect(data.transaction).toBe('AQIDBAUGBwg=');
    expect(data.message).toContain('Split Entry (4x');

    // Honeypot sell-back NO_ROUTE -> 422 blocked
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
        if (parsed.searchParams.get('inputMint') === USDC_MINT) {
          return new Response(
            JSON.stringify({
              inputMint: USDC_MINT,
              outputMint: TEST_MINT,
              inAmount: '250000000',
              outAmount: '50000000000',
              priceImpactPct: '0.01',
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

    const trapReq = new NextRequest(
      `https://treefrog.app/api/actions/guard?mint=${TEST_MINT}&usd=250&asset=USDC`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account: TEST_ACCOUNT }),
      },
    );
    const trapRes = await POST(trapReq);
    expect(trapRes.status).toBe(422);
    const trapErr = (await trapRes.json()) as ActionErrorResponse;
    expect(trapErr.message).toContain('TRAP_UNSELLABLE');
  });
  it('POST refuses to build a Safe Buy when the sell-back check itself could not be completed', async () => {
    process.env.COINGECKO_API_KEY = 'test-cg-key';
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
        if (parsed.searchParams.get('inputMint') === USDC_MINT) {
          return new Response(
            JSON.stringify({
              inputMint: USDC_MINT,
              outputMint: TEST_MINT,
              inAmount: '250000000',
              outAmount: '50000000000',
              priceImpactPct: '0.01',
              transaction: 'AQIDBAUGBwg=',
            }),
            { status: 200 },
          );
        }
        // Jupiter is down for the sell-back quote: sellability is unknown, not proven.
        return new Response(JSON.stringify({ error: 'internal error' }), { status: 500 });
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const res = await POST(
      new NextRequest(
        `https://treefrog.app/api/actions/guard?mint=${TEST_MINT}&usd=250&asset=USDC`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ account: TEST_ACCOUNT }),
        },
      ),
    );

    expect(res.status).toBe(503);
    const body = (await res.json()) as { transaction?: string; message?: string };
    expect(body.transaction).toBeUndefined();
    expect(body.message).toContain('sell');
  });
  it('GET never builds links from a spoofed X-Forwarded-Host header', async () => {
    const res = await GET(
      new NextRequest(
        `https://treefrog.app/api/actions/guard?mint=${DEMO_MINT_ADDRESSES.LIQFROG}&size=1000`,
        { headers: { host: 'treefrog.app', 'x-forwarded-host': 'evil.example' } },
      ),
    );
    const data = (await res.json()) as ActionGetResponse;

    expect(JSON.stringify(data)).not.toContain('evil.example');
    expect(data.icon.startsWith('https://treefrog.app/api/og')).toBe(true);
    expect(data.links?.actions[0].href.startsWith('https://treefrog.app/')).toBe(true);
  });

  it('GET accepts a forwarded host only when it is the configured app host', async () => {
    process.env.NEXT_PUBLIC_APP_URL = 'https://treefrog.app';
    const res = await GET(
      new NextRequest(
        `http://10.0.0.5:3000/api/actions/guard?mint=${DEMO_MINT_ADDRESSES.LIQFROG}&size=1000`,
        {
          headers: {
            host: '10.0.0.5:3000',
            'x-forwarded-host': 'treefrog.app',
            'x-forwarded-proto': 'https',
          },
        },
      ),
    );
    const data = (await res.json()) as ActionGetResponse;

    expect(data.icon.startsWith('https://treefrog.app/api/og')).toBe(true);
  });

  it('GET offers no "Buy Safe Max" button when no sampled size is safe', async () => {
    const res = await GET(
      new NextRequest(
        `https://treefrog.app/api/actions/guard?mint=${DEMO_MINT_ADDRESSES.RUGPEPE}&size=1000`,
      ),
    );
    const data = (await res.json()) as ActionGetResponse;
    const labels = (data.links?.actions ?? []).map((action) => action.label);

    expect(data.title).toContain('No Safe Buy Size');
    expect(data.label).not.toContain('Buy Safe Max');
    expect(labels.some((label) => label.includes('Buy Safe Max'))).toBe(false);
    expect(labels.some((label) => label.includes('Split Entry'))).toBe(false);
    expect(labels).toHaveLength(1);
    expect(data.links?.actions[0].href).toContain('usd={usd}');
  });
  it('GET quotes the same Max Safe Buy amount in the title and on the button', async () => {
    const res = await GET(
      new NextRequest(
        `https://treefrog.app/api/actions/guard?mint=${DEMO_MINT_ADDRESSES.DAMMDOG}&size=1000`,
      ),
    );
    const data = (await res.json()) as ActionGetResponse;

    // The 5% threshold is $58.77: never round a safety cap up.
    expect(data.title).toContain('Max Safe Buy $58');
    expect(data.links?.actions[0].label).toBe('Buy Safe Max ($58)');
    expect(data.links?.actions[0].href).toContain('usd=58&');
  });
});
