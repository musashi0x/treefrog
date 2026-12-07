import { describe, expect, it, mock } from 'bun:test';
import { NextRequest } from 'next/server';
import { buildUnavailableDumpPressure } from '@/lib/dump-pressure-math';

// Plan-gated path: CoinGecko 401/403 surfaces as HTTP 200 available:false PLAN_UNAVAILABLE.
mock.module('@/lib/dump-pressure', () => ({
  computeDumpPressure: async ({ mint, buyUsd }: { mint: string; buyUsd: number }) =>
    buildUnavailableDumpPressure({ mint, buyUsd, reason: 'PLAN_UNAVAILABLE', dataSource: 'live' }),
}));

describe('GET /api/guard/dump-pressure (plan-gated)', () => {
  it('returns 200 with PLAN_UNAVAILABLE', async () => {
    const { GET } = await import('./route');
    const res = await GET(
      new NextRequest(
        'http://localhost/api/guard/dump-pressure?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263&size=1000',
      ),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.available).toBe(false);
    expect(body.unavailableReason).toBe('PLAN_UNAVAILABLE');
    expect(body.unavailableMessage).toContain('Analyst');
  });
});
