import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { NextRequest } from 'next/server';
import { GET, OPTIONS, POST } from './route';
import { DEMO_MINT_ADDRESSES } from '@/lib/demo-wallets';
import * as redisModule from '@/lib/redis';
import { RedisCacheClient } from '@/lib/redis';
import {
  ACTION_SPEC_VERSION,
  type ActionGetResponse,
  type ActionPostResponse,
} from '@/lib/solana-actions';

const TEST_ACCOUNT = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';

describe('Solana Actions /api/actions/exit (delegates to Treefrog Guard Safe Entry Blink)', () => {
  const originalEnv = { ...process.env };
  let redisSpy: ReturnType<typeof spyOn> | null = null;

  beforeEach(() => {
    delete process.env.COINGECKO_API_KEY;
    delete process.env.JUPITER_API_KEY;
    redisSpy = spyOn(redisModule, 'getRedisCache').mockReturnValue(
      new RedisCacheClient(null),
    );
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    redisSpy?.mockRestore();
    redisSpy = null;
  });

  it('returns Treefrog Guard Safe Entry Check cards and CORS headers on GET/OPTIONS/POST', async () => {
    const optRes = OPTIONS();
    expect(optRes.status).toBe(200);
    expect(optRes.headers.get('x-action-version')).toBe(ACTION_SPEC_VERSION);

    const getReq = new NextRequest(
      `https://treefrog.app/api/actions/exit?mint=${DEMO_MINT_ADDRESSES.LIQFROG}&size=1000`,
    );
    const getRes = await GET(getReq);
    expect(getRes.status).toBe(200);
    const card = (await getRes.json()) as ActionGetResponse;
    expect(card.title).toContain('LIQFROG');
    expect(card.title).toContain('Round-Trip Cost');
    expect(card.links?.actions[0].label).toContain('Buy Safe Max');

    const checkReq = new NextRequest(
      'https://treefrog.app/api/actions/exit?mode=check&size=1000',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          account: TEST_ACCOUNT,
          data: { mint: DEMO_MINT_ADDRESSES.GHOST },
        }),
      },
    );
    const checkRes = await POST(checkReq);
    expect(checkRes.status).toBe(200);
    const chained = (await checkRes.json()) as ActionPostResponse;
    expect(chained.links?.next.action.disabled).toBe(true);
    expect(chained.links?.next.action.title).toContain('TRAP_UNSELLABLE');
  });
});
