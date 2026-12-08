import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { DEMO_MINT_ADDRESSES, GUARD_DEMO_SCENARIOS } from '@/lib/demo-wallets';
import type { DumpPressureResponse } from '@/lib/types';

const scenario = (id: string) => GUARD_DEMO_SCENARIOS.find((s) => s.id === id)!;

describe('GET /api/guard/dump-pressure', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.COINGECKO_API_KEY;
    delete process.env.JUPITER_API_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('rejects an invalid mint with 400 INVALID_MINT', async () => {
    const res = await GET(new NextRequest('http://localhost/api/guard/dump-pressure?mint=nope'));
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('INVALID_MINT');
  });

  it('rejects a size that is not a number or is out of range with 400 INVALID_SIZE', async () => {
    const mint = DEMO_MINT_ADDRESSES.LIQFROG;
    for (const size of ['abc', '-5', '0', '5', '10000001', 'Infinity', '']) {
      const res = await GET(
        new NextRequest(
          `http://localhost/api/guard/dump-pressure?mint=${mint}&size=${size}`,
        ),
      );
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code: string }).code).toBe('INVALID_SIZE');
    }
  });

  it('defaults to a $1,000 buy when no size is given', async () => {
    const res = await GET(
      new NextRequest(
        `http://localhost/api/guard/dump-pressure?mint=${DEMO_MINT_ADDRESSES.LIQFROG}`,
      ),
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as { buyUsd: number }).buyUsd).toBe(1000);
  });

  it('returns the demo fixture without keys (exact size, not snapped)', async () => {
    const lp = scenario('active-lp-drain');
    const res = await GET(
      new NextRequest(`http://localhost/api/guard/dump-pressure?mint=${lp.mint}&size=2500`),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as DumpPressureResponse;
    expect(body.available).toBe(true);
    expect(body.buyUsd).toBe(2500);
    expect(body.dataSource).toBe('demo_fallback');
    expect(body.scenarios).toHaveLength(4);
    expect(body.escalation?.outcome).toBe('escalate');
  });

  it('returns 200 available:false BASELINE_UNSELLABLE for the honeypot demo', async () => {
    const hp = scenario('unsellable-honeypot');
    const res = await GET(new NextRequest(`http://localhost/api/guard/dump-pressure?mint=${hp.mint}`));
    expect(res.status).toBe(200);
    const body = (await res.json()) as DumpPressureResponse;
    expect(body.available).toBe(false);
    expect(body.unavailableReason).toBe('BASELINE_UNSELLABLE');
  });

  it('returns NO_DEMO_DATA for a non-demo mint without keys', async () => {
    const res = await GET(
      new NextRequest(
        'http://localhost/api/guard/dump-pressure?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
      ),
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as DumpPressureResponse).unavailableReason).toBe('NO_DEMO_DATA');
  });
});
