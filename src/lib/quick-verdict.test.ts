import { describe, expect, it } from 'bun:test';
import { DEMO_MINT_ADDRESSES } from '@/lib/demo-wallets';
import {
  computeDemoQuickVerdict,
  computeLiveQuickVerdict,
  type QuickVerdictDeps,
} from '@/lib/quick-verdict';
import {
  groupQuickVerdicts,
  parseScanSize,
  snapScanSize,
} from '@/lib/quick-verdict-groups';
import type { JupiterRoundTripQuoteResult } from '@/lib/jupiter';
import type { QuickVerdictResult, QuickVerdictStatus } from '@/lib/types';

const MINT = 'So11111111111111111111111111111111111111112'.replace('So1', 'Ab1');

function rt(
  overrides: Partial<JupiterRoundTripQuoteResult> = {},
): JupiterRoundTripQuoteResult {
  return {
    buyUsd: 1000,
    legAsset: 'USDC',
    buyRouteFound: true,
    sellRouteFound: true,
    trapped: false,
    unsellable: false,
    buyInAmount: '1000000000',
    buyOutAmount: '5000000000',
    sellOutAmount: '990000000',
    sellOutUsd: 990,
    roundTripLossUsd: 10,
    roundTripLossPct: 0.01,
    entryImpactPct: 0.005,
    exitImpactPct: 0.005,
    ...overrides,
  };
}

function deps(quote: JupiterRoundTripQuoteResult): QuickVerdictDeps {
  return {
    quoteRoundTrip: async () => quote,
    fetchTokenInfo: async () => ({
      security: {
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
        top10HolderPct: 10,
        source: 'coingecko_token_info',
      },
      cacheHit: false,
      degraded: false,
    }),
    fetchTokenSpotPrices: async () => ({
      prices: {},
      degraded: false,
      cacheHits: 0,
    }),
    fetchTokenPools: async () => ({ pools: [], cacheHit: false, degraded: false }),
    assessPoolDrain: async () => {
      throw new Error('not used');
    },
  } as unknown as QuickVerdictDeps;
}

function v(status: QuickVerdictStatus, cost?: number, mint: string = status): QuickVerdictResult {
  return {
    mint,
    sizeUsd: 1000,
    status,
    label: status,
    ...(cost !== undefined ? { roundTripLossPct: cost } : {}),
    topReason: '',
    dataSource: 'live',
    cacheHit: false,
    scannedAt: '',
  };
}

describe('snapScanSize / parseScanSize', () => {
  it('snaps to the nearest preset', () => {
    expect(snapScanSize(3200)).toBe(5000);
    expect(snapScanSize(700)).toBe(500);
    expect(snapScanSize(800)).toBe(1000);
    expect(snapScanSize(50_000)).toBe(10000);
    expect(snapScanSize(10)).toBe(500);
  });

  it('falls back to $1,000 for invalid input', () => {
    expect(snapScanSize(Number.NaN)).toBe(1000);
    expect(snapScanSize(-5)).toBe(1000);
    expect(parseScanSize(null)).toBe(1000);
    expect(parseScanSize('abc')).toBe(1000);
    expect(parseScanSize('2500')).toBe(2500);
  });
});

describe('groupQuickVerdicts', () => {
  it('groups and sorts entries', () => {
    const entries = [
      v('HIGH_RISK', 20, 'h20'),
      v('SAFE', 3, 's3'),
      v('UNVERIFIED', undefined, 'u1'),
      v('TRAP_UNSELLABLE', 100, 'trap'),
      v('SAFE', 1, 's1'),
      v('HIGH_RISK', 40, 'h40'),
      v('CAUTION', 7, 'c7'),
    ];
    const groups = groupQuickVerdicts(entries, (e) => e);
    expect(groups.safe.map((e) => e.mint)).toEqual(['s1', 's3']);
    expect(groups.caution.map((e) => e.mint)).toEqual(['c7']);
    expect(groups.avoid.map((e) => e.mint)).toEqual(['trap', 'h40', 'h20']);
    expect(groups.unverified.map((e) => e.mint)).toEqual(['u1']);
  });
});

describe('computeLiveQuickVerdict', () => {
  it('classifies a liquid round trip as SAFE', async () => {
    const res = await computeLiveQuickVerdict({ mint: MINT, sizeUsd: 1000 }, deps(rt()));
    expect(res.status).toBe('SAFE');
    expect(res.roundTripLossPct).toBeCloseTo(1, 1);
  });

  it('returns UNVERIFIED on transport errors instead of a verdict', async () => {
    const res = await computeLiveQuickVerdict(
      { mint: MINT, sizeUsd: 1000 },
      deps(
        rt({
          sellRouteFound: false,
          trapped: true,
          unsellable: false,
          degradedRateLimit: true,
          degradedError: 'RATE_LIMITED',
        }),
      ),
    );
    expect(res.status).toBe('UNVERIFIED');
    expect(res.unverifiedReason).toBe('RATE_LIMITED');
    expect(res.roundTripLossPct).toBeUndefined();
  });

  it('returns TRAP_UNSELLABLE when the sell route definitively fails', async () => {
    const res = await computeLiveQuickVerdict(
      { mint: MINT, sizeUsd: 1000 },
      deps(
        rt({
          sellRouteFound: false,
          trapped: true,
          unsellable: true,
          sellOutUsd: 0,
          exitImpactPct: 1,
        }),
      ),
    );
    expect(res.status).toBe('TRAP_UNSELLABLE');
  });
});

describe('computeDemoQuickVerdict', () => {
  it('uses the curated demo profiles', () => {
    expect(computeDemoQuickVerdict(DEMO_MINT_ADDRESSES.LIQFROG, 1000).status).toBe('SAFE');
    expect(computeDemoQuickVerdict(DEMO_MINT_ADDRESSES.GHOST, 1000).status).toBe(
      'TRAP_UNSELLABLE',
    );
    expect(computeDemoQuickVerdict(DEMO_MINT_ADDRESSES.TAILX, 1000).status).toBe(
      'UNVERIFIED',
    );
  });
});
