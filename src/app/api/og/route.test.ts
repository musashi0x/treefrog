import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { fetchDumpPressureWithBudget } from '@/lib/dump-pressure';
import {
  buildOgCardSummary,
  formatDumpPressureOgLine,
} from '@/lib/dump-pressure-math';
import {
  DEMO_MINT_ADDRESSES,
  getDemoDumpPressure,
  getDemoTokenGuardReport,
} from '@/lib/demo-wallets';
import * as redisModule from '@/lib/redis';
import { RedisCacheClient } from '@/lib/redis';

describe('GET /api/og (Treefrog Guard Pre-Trade Safety Card)', () => {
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

  it('returns 200 image/png for a valid Token Guard mint and supports download=1 header', async () => {
    const mint = DEMO_MINT_ADDRESSES.FROGWIF;
    const req = new NextRequest(
      `http://localhost:3000/api/og?mint=${mint}&size=5000&download=1`,
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('image/png');
    expect(res.headers.get('content-disposition')).toBe(
      `attachment; filename="treefrog-guard-report-${mint.slice(0, 6)}.png"`,
    );
    const bytes = new Uint8Array(await res.arrayBuffer());
    // PNG magic signature: 89 50 4E 47
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50);
    expect(bytes[2]).toBe(0x4e);
    expect(bytes[3]).toBe(0x47);
  });

  it('returns 200 image/png for TRAP_UNSELLABLE honeypot token', async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/og?mint=${DEMO_MINT_ADDRESSES.GHOST}&size=1000`,
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('image/png');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50);
    expect(bytes[2]).toBe(0x4e);
    expect(bytes[3]).toBe(0x47);
  });

  it('falls back cleanly to branded Treefrog Guard PNG when mint is invalid or missing', async () => {
    const req = new NextRequest('http://localhost:3000/api/og?mint=not-valid');
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('image/png');
    expect(res.headers.get('content-disposition')).toBeNull();
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes.length).toBeGreaterThan(500);
  });

  it('returns 200 image/png with dump-pressure line for Active LP Drain demo', async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/og?mint=${DEMO_MINT_ADDRESSES.RUGPEPE}&size=2500`,
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('image/png');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50);
    expect(bytes[2]).toBe(0x4e);
    expect(bytes[3]).toBe(0x47);
  });

  it('formats dump-pressure line and applies capped verdict escalation in OG summary', () => {
    const dp = getDemoDumpPressure(DEMO_MINT_ADDRESSES.RUGPEPE, 2500)!;
    expect(formatDumpPressureOgLine(dp)).toBe('Top-5 dump → your exit −68%');

    const safeReport = getDemoTokenGuardReport(DEMO_MINT_ADDRESSES.LIQFROG, 1000)!;
    const escalatedSummary = buildOgCardSummary(safeReport, dp);
    expect(escalatedSummary.verdict).toBe('CAUTION');
    expect(escalatedSummary.verdictLabel).toBe('Tread Lightly · 警');
    expect(escalatedSummary.escalated).toBe(true);
    expect(escalatedSummary.dumpLine).toBe('Top-5 dump → your exit −68%');

    const hpReport = getDemoTokenGuardReport(DEMO_MINT_ADDRESSES.GHOST, 1000)!;
    const hpDp = getDemoDumpPressure(DEMO_MINT_ADDRESSES.GHOST, 1000)!;
    expect(formatDumpPressureOgLine(hpDp)).toBeNull();
    expect(formatDumpPressureOgLine(null)).toBeNull();

    const hpSummary = buildOgCardSummary(hpReport, hpDp);
    expect(hpSummary.verdict).toBe('TRAP_UNSELLABLE');
    expect(hpSummary.dumpLine).toBeNull();
  });

  it('returns null when dump-pressure fetch exceeds its time budget', async () => {
    const slowFetcher = async () => {
      await new Promise((resolve) => setTimeout(resolve, 250));
      return getDemoDumpPressure(DEMO_MINT_ADDRESSES.RUGPEPE, 2500)!;
    };
    const result = await fetchDumpPressureWithBudget(
      DEMO_MINT_ADDRESSES.RUGPEPE,
      2500,
      30,
      slowFetcher,
    );
    expect(result).toBeNull();
  });
});
