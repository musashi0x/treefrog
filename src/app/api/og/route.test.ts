import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { DEMO_MINT_ADDRESSES } from '@/lib/demo-wallets';
import * as redisModule from '@/lib/redis';
import { RedisCacheClient } from '@/lib/redis';
import { DEMO_WALLET_PRESETS } from '@/lib/types';

describe('GET /api/og', () => {
  const originalHelius = process.env.HELIUS_API_KEY;
  let redisSpy: ReturnType<typeof spyOn> | null = null;

  beforeEach(() => {
    delete process.env.HELIUS_API_KEY;
    redisSpy = spyOn(redisModule, 'getRedisCache').mockReturnValue(
      new RedisCacheClient(null),
    );
  });

  afterEach(() => {
    redisSpy?.mockRestore();
    redisSpy = null;
    if (originalHelius === undefined) {
      delete process.env.HELIUS_API_KEY;
    } else {
      process.env.HELIUS_API_KEY = originalHelius;
    }
  });

  it('returns 200 image/png for a valid demo wallet and supports download=1 header', async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/og?wallet=${DEMO_WALLET_PRESETS[0].address}&download=1`,
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('image/png');
    expect(res.headers.get('content-disposition')).toContain(
      'attachment; filename="treefrog-exit-report-',
    );
    const bytes = new Uint8Array(await res.arrayBuffer());
    // PNG magic signature: 89 50 4E 47
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50);
    expect(bytes[2]).toBe(0x4e);
    expect(bytes[3]).toBe(0x47);
  });

  it('falls back cleanly to branded Treefrog PNG when wallet is invalid or missing', async () => {
    const req = new NextRequest('http://localhost:3000/api/og?wallet=not-valid');
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('image/png');
    expect(res.headers.get('content-disposition')).toBeNull();
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes.length).toBeGreaterThan(500);
  });

  it('returns 200 image/png for a valid Token Mode / Blink mint query', async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/og?mint=${DEMO_MINT_ADDRESSES.FROGWIF}&size=5000`,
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

  it('uses the rendered wallet slug for download filename when both wallet and mint are supplied', async () => {
    const wallet = DEMO_WALLET_PRESETS[0].address;
    const req = new NextRequest(
      `http://localhost:3000/api/og?wallet=${wallet}&mint=${DEMO_MINT_ADDRESSES.FROGWIF}&download=1`,
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toBe(
      `attachment; filename="treefrog-exit-report-${wallet.slice(0, 6)}.png"`,
    );
  });
});
