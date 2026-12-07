import { describe, expect, it } from 'bun:test';
import {
  SOLANA_INCINERATOR_ADDRESS,
  buildDumpCohorts,
  cohortMemberKey,
  computeDumpCohortScenario,
  excludeNonDumpingHolders,
  uiAmountToRaw,
} from './dump-pressure-math';
import type { CoinGeckoTopHolder, CoinGeckoTopTrader } from './coingecko';
import type { DumpCohortQuote } from './types';

function holder(rank: number, address: string, amountUi: number, extra: Partial<CoinGeckoTopHolder> = {}): CoinGeckoTopHolder {
  return { rank, address, amountUi, supplyPct: amountUi / 10_000, ...extra };
}

function quote(partial: Partial<DumpCohortQuote>): DumpCohortQuote {
  return {
    cohortId: 'top5',
    walletCount: 5,
    addresses: [],
    tokenAmountUi: 50_000,
    tokenAmountRaw: '50000000000',
    dumpValueAtSpotUsd: 50_000,
    dumpProceedsUsd: 30_000,
    dumpImpactPct: 40,
    routeFound: true,
    ...partial,
  };
}

describe('excludeNonDumpingHolders', () => {
  it('excludes pool accounts, incinerator, LP labels and CEX wallets', () => {
    const holders = [
      holder(1, 'POOL1', 9000),
      holder(2, SOLANA_INCINERATOR_ADDRESS, 8000),
      holder(3, 'LPVAULT', 7000, { label: 'LP' }),
      holder(4, '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM', 6000, { label: 'Wallet 3' }),
      holder(5, 'WHALE', 5000),
    ];
    const out = excludeNonDumpingHolders({
      holders,
      traders: [],
      poolAddresses: new Set(['POOL1']),
    });
    expect(out.map((h) => h.excluded)).toEqual([true, true, true, true, false]);
    expect(out[0].excludedReason).toBe('Liquidity pool account');
    expect(out[1].excludedReason).toBe('Burn address');
    expect(out[2].excludedReason).toContain('Liquidity account');
    expect(out[3].excludedReason).toContain('Binance');
  });

  it('dedupes by address and appends trader-only wallets with source tags', () => {
    const holders = [holder(1, 'A', 100, { unrealizedPnlUsd: undefined })];
    const traders: CoinGeckoTopTrader[] = [
      { address: 'A', tokenBalanceUi: 90, unrealizedPnlUsd: 500 },
      { address: 'T', tokenBalanceUi: 40, unrealizedPnlUsd: 900 },
      { address: 'T', tokenBalanceUi: 40, unrealizedPnlUsd: 900 },
    ];
    const out = excludeNonDumpingHolders({ holders, traders, poolAddresses: new Set() });
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ address: 'A', source: 'both', amountUi: 100, unrealizedPnlUsd: 500 });
    expect(out[1]).toMatchObject({ address: 'T', source: 'traders', amountUi: 40, rank: 2 });
  });
});

describe('buildDumpCohorts', () => {
  it('builds Top 1/5/10 from eligible holders and In-Profit from holders ∪ traders', () => {
    const holders = [
      holder(1, 'LP', 9000, { label: 'LP' }),
      ...Array.from({ length: 12 }, (_, i) =>
        holder(i + 2, `H${i}`, 1000 - i * 10, { unrealizedPnlUsd: i % 2 === 0 ? 100 * (i + 1) : -50 }),
      ),
    ];
    const traders: CoinGeckoTopTrader[] = [{ address: 'TR', tokenBalanceUi: 300, unrealizedPnlUsd: 99_999 }];
    const merged = excludeNonDumpingHolders({ holders, traders, poolAddresses: new Set() });
    const cohorts = buildDumpCohorts(merged);
    const byId = Object.fromEntries(cohorts.map((c) => [c.cohortId, c]));

    expect(byId.top1.members.map((m) => m.address)).toEqual(['H0']);
    expect(byId.top5.members).toHaveLength(5);
    expect(byId.top10.members).toHaveLength(10);
    expect(byId.top5.members.some((m) => m.address === 'LP')).toBe(false);
    expect(byId.top1.tokenAmountUi).toBe(1000);
    expect(byId.inProfit.members[0].address).toBe('TR');
    expect(byId.inProfit.members.every((m) => (m.unrealizedPnlUsd ?? 0) > 0)).toBe(true);
    expect(byId.inProfit.members.length).toBeLessThanOrEqual(10);
  });

  it('returns empty cohorts when nobody is eligible', () => {
    const merged = excludeNonDumpingHolders({
      holders: [holder(1, 'LP', 9000, { label: 'LP' })],
      traders: [],
      poolAddresses: new Set(),
    });
    const cohorts = buildDumpCohorts(merged);
    expect(cohorts.every((c) => c.members.length === 0 && c.tokenAmountUi === 0)).toBe(true);
  });

  it('cohortMemberKey is order-independent', () => {
    const merged = excludeNonDumpingHolders({
      holders: [holder(1, 'B', 10), holder(2, 'A', 5)],
      traders: [],
      poolAddresses: new Set(),
    });
    expect(cohortMemberKey(merged)).toBe(cohortMemberKey([...merged].reverse()));
  });
});

describe('uiAmountToRaw', () => {
  it('converts UI amounts to raw base units', () => {
    expect(uiAmountToRaw(1.5, 6)).toBe('1500000');
    expect(uiAmountToRaw(127559166.264013, 6)).toBe('127559166264013');
    expect(uiAmountToRaw(0, 6)).toBe('0');
  });
});

describe('computeDumpCohortScenario', () => {
  const base = {
    spotPriceUsd: 1,
    primaryPoolReserveUsd: 200_000,
    traderTokenOutUi: 1000,
    baselineExitProceedsUsd: 990,
  };

  it('matches a hand-computed fixture', () => {
    const s = computeDumpCohortScenario({ ...base, quote: quote({}) });
    // implied depth 50k·0.6/0.4 = 75k < pool side 100k → y_eff = 100k
    const yEff = 100_000;
    const yPost = yEff - 30_000;
    const pf = (yPost / yEff) ** 2;
    const c = 990 / ((yEff * 1000) / (yEff + 1000));
    const v1 = 1000 * pf;
    const projected = ((yPost * v1) / (yPost + v1)) * c;
    expect(s.effectiveDepthUsd).toBe(100_000);
    expect(s.postDumpDepthUsd).toBe(70_000);
    expect(s.postDumpPriceFactor).toBeCloseTo(pf, 5);
    expect(s.projectedExitProceedsUsd).toBeCloseTo(projected, 2);
    expect(s.exitValueDropPct).toBeCloseTo((1 - projected / 990) * 100, 2);
    expect(s.exhaustsLiquidity).toBe(false);
  });

  it('uses quote-implied depth when it exceeds the primary pool', () => {
    const s = computeDumpCohortScenario({
      ...base,
      quote: quote({ dumpImpactPct: 10, dumpProceedsUsd: 45_000 }),
    });
    expect(s.effectiveDepthUsd).toBe(450_000);
  });

  it('a negligible dump keeps the exit near baseline', () => {
    const s = computeDumpCohortScenario({
      ...base,
      quote: quote({ tokenAmountUi: 1, dumpValueAtSpotUsd: 1, dumpProceedsUsd: 0.99, dumpImpactPct: 0.001 }),
    });
    expect(s.exitValueDropPct).toBeLessThan(0.1);
    expect(s.projectedExitProceedsUsd).toBeLessThanOrEqual(990);
  });

  it('drop grows monotonically with cohort size', () => {
    const drops = [10_000, 30_000, 60_000, 120_000].map((amt) => {
      const impact = (amt / (amt + 100_000)) * 100;
      return computeDumpCohortScenario({
        ...base,
        quote: quote({
          tokenAmountUi: amt,
          dumpValueAtSpotUsd: amt,
          dumpImpactPct: impact,
          dumpProceedsUsd: amt * (1 - impact / 100),
        }),
      }).exitValueDropPct;
    });
    for (let i = 1; i < drops.length; i += 1) {
      expect(drops[i]).toBeGreaterThan(drops[i - 1]);
    }
  });

  it('no sell route floors post-dump depth at 10%', () => {
    const s = computeDumpCohortScenario({
      ...base,
      quote: quote({ routeFound: false, dumpProceedsUsd: 0, dumpImpactPct: 100 }),
    });
    expect(s.exhaustsLiquidity).toBe(true);
    expect(s.postDumpDepthUsd).toBe(10_000);
    expect(s.postDumpPriceFactor).toBeCloseTo(0.01, 6);
    expect(s.exitValueDropPct).toBeGreaterThan(98);
  });

  it('empty cohort has zero drop', () => {
    const s = computeDumpCohortScenario({
      ...base,
      quote: quote({ walletCount: 0, tokenAmountUi: 0 }),
    });
    expect(s.empty).toBe(true);
    expect(s.exitValueDropPct).toBe(0);
    expect(s.projectedExitProceedsUsd).toBe(990);
  });
});
