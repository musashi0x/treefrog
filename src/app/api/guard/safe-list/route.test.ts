import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { NextRequest } from 'next/server';
import { GET } from './route';
import type { SafeListResponse } from '@/lib/types';

describe('GET /api/guard/safe-list', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.COINGECKO_API_KEY;
    delete process.env.JUPITER_API_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  for (const kind of ['trending', 'new'] as const) {
    it(`groups demo ${kind} pools with Safe and Trap entries`, async () => {
      const res = await GET(
        new NextRequest(`http://localhost/api/guard/safe-list?kind=${kind}&size=1000`),
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as SafeListResponse;
      expect(body.kind).toBe(kind);
      expect(body.sizeUsd).toBe(1000);
      expect(body.dataSource).toBe('demo_fallback');
      expect(body.groups.safe.length).toBeGreaterThan(0);
      expect(body.groups.avoid[0]?.verdict.status).toBe('TRAP_UNSELLABLE');
      expect(body.groups.unverified).toHaveLength(0);
      const total =
        body.groups.safe.length +
        body.groups.caution.length +
        body.groups.avoid.length +
        body.groups.unverified.length;
      expect(total).toBe(5);
    });
  }
});
