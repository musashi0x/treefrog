import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { DEMO_MINT_ADDRESSES } from '@/lib/demo-wallets';
import type { QuickVerdictResult } from '@/lib/types';

describe('GET /api/guard/quick-verdict', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.COINGECKO_API_KEY;
    delete process.env.JUPITER_API_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('rejects an invalid mint with 400 INVALID_MINT', async () => {
    const res = await GET(
      new NextRequest('http://localhost/api/guard/quick-verdict?mint=nope'),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('INVALID_MINT');
  });

  it('returns a snapped demo verdict', async () => {
    const res = await GET(
      new NextRequest(
        `http://localhost/api/guard/quick-verdict?mint=${DEMO_MINT_ADDRESSES.LIQFROG}&size=3200`,
      ),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as QuickVerdictResult;
    expect(body.sizeUsd).toBe(5000);
    expect(body.dataSource).toBe('demo_fallback');
    expect(body.status).not.toBe('UNVERIFIED');
  });
});
