import { describe, expect, it } from 'bun:test';
import { buildRiskScoreSteps, findFocusStepIndex } from './calc-walkthrough';
import { DEMO_MINT_ADDRESSES, getDemoTokenGuardReport } from './demo-wallets';
import { computeExitRiskAssessment, finalizeRiskScore, RISK_RULES } from './exit-math';
import type {
  CoinGeckoTokenSecurity,
  DrainRadarResponse,
  PoolDrainSummary,
  TokenGuardReportResponse,
} from './types';

function demo(mint: string): TokenGuardReportResponse {
  const r = getDemoTokenGuardReport(mint, 1000);
  if (!r) throw new Error('missing demo');
  return r;
}

const step = (steps: ReturnType<typeof buildRiskScoreSteps>, id: string) => {
  const s = steps.find((x) => x.id === id);
  if (!s) throw new Error(`missing step ${id}`);
  return s;
};

function withPool(
  base: TokenGuardReportResponse,
  pool: Partial<PoolDrainSummary>,
  radar?: Partial<DrainRadarResponse>,
  opts: { trapped?: boolean; security?: CoinGeckoTokenSecurity } = {},
): TokenGuardReportResponse {
  const primaryPool = { ...base.primaryPool!, ...pool } as PoolDrainSummary;
  const drainRadar = radar
    ? ({ ...base.drainRadar!, ...radar } as DrainRadarResponse)
    : base.drainRadar;
  const security =
    'security' in opts ? opts.security : base.riskAssessment?.security;
  const riskAssessment = computeExitRiskAssessment({
    security,
    primaryPool,
    status: opts.trapped ? 'ILLIQUID_TRAPPED' : 'LIQUID',
    routeFound: !opts.trapped,
    priceImpactPct: 0.01,
  });
  return { ...base, primaryPool, drainRadar, riskAssessment };
}

describe('buildRiskScoreSteps', () => {
  it('emits 7 signal steps, sum, cap & level, and pool activity in order', () => {
    const steps = buildRiskScoreSteps(demo(DEMO_MINT_ADDRESSES.GHOST));
    expect(steps.map((s) => s.id)).toEqual([
      'risk-gt_score',
      'risk-top_holders',
      'risk-mint_authority',
      'risk-freeze_authority',
      'risk-pool_drain',
      'risk-price_collapse',
      'risk-liquidity_depth',
      'risk-score-sum',
      'risk-score-cap',
      'risk-pool-activity',
    ]);
  });

  it('highlights the matched GT bracket and awards its points', () => {
    const base = demo(DEMO_MINT_ADDRESSES.GHOST);
    const report = withPool(base, {}, undefined, {
      security: { ...base.riskAssessment!.security!, gtScore: 29 },
    });
    const gt = step(buildRiskScoreSteps(report), 'risk-gt_score');
    expect(gt.rules?.map((r) => r.label)).toEqual(['≥ 70', '45–70', '< 45']);
    expect(gt.rules?.find((r) => r.matched)?.label).toBe('< 45');
    expect(gt.result).toBe('25 / 25 pts');
    expect(gt.source).toBe('coingecko');
    expect(gt.why).toBeTruthy();
  });

  it('explains active mint authority as dilution risk for 15 / 15 pts', () => {
    const base = demo(DEMO_MINT_ADDRESSES.GHOST);
    const report = withPool(base, {}, undefined, {
      security: { ...base.riskAssessment!.security!, mintAuthorityActive: true },
    });
    const mint = step(buildRiskScoreSteps(report), 'risk-mint_authority');
    expect(mint.result).toBe('15 / 15 pts');
    expect(mint.why).toContain('print unlimited new tokens');
    expect(mint.rules?.find((r) => r.matched)?.label).toBe('Active');
  });

  it('marks missing security data as unavailable and notes partial scoring', () => {
    const base = demo(DEMO_MINT_ADDRESSES.GHOST);
    const report = withPool(base, {}, undefined, { security: undefined });
    const steps = buildRiskScoreSteps(report);
    expect(step(steps, 'risk-gt_score').status).toBe('unavailable');
    expect(step(steps, 'risk-top_holders').status).toBe('unavailable');
    expect(step(steps, 'risk-gt_score').result).toBe('Not scored');
    expect(step(steps, 'risk-score-sum').sentence).toContain('of 7 signals returned data');
  });

  it('shows the 140 → 100 cap for a fully maxed token', () => {
    const base = demo(DEMO_MINT_ADDRESSES.GHOST);
    const report = withPool(base, {}, undefined, {
      trapped: true,
      security: {
        source: 'coingecko_token_info',
        gtScore: 29,
        top10HolderPct: 72.8,
        mintAuthorityActive: true,
        freezeAuthorityActive: true,
      },
    });
    const steps = buildRiskScoreSteps(report);
    const sum = step(steps, 'risk-score-sum');
    expect(sum.formula).toBe('25 + 25 + 15 + 15 + 20 + 20 + 20 = 140');
    const cap = step(steps, 'risk-score-cap');
    expect(cap.formulaLines?.[0]).toBe('min(100, 140) = 100');
    expect(cap.formulaLines?.at(-1)).toBe('100 ≥ 65 → Critical Risk');
    expect(cap.result).toBe('100/100 · Critical Risk');
    expect(cap.rules?.find((r) => r.matched)?.value).toBe('Critical Risk');
  });

  it('applies the trapped floor (raw 40 → 65)', () => {
    const base = demo(DEMO_MINT_ADDRESSES.GHOST);
    const report = withPool(
      base,
      { isDrained: false, drainSeverity: 'NONE', priceChange24hPct: 0, priceDrop24hPct: 0, priceCollapseSeverity: 'NONE', isPriceCollapsed: false },
      undefined,
      {
        trapped: true,
        security: {
          source: 'coingecko_token_info',
          gtScore: 50, // 12
          top10HolderPct: 30, // 12
          mintAuthorityActive: false,
          freezeAuthorityActive: false,
        },
      },
    );
    // 12 + 12 + 0 + 0 + 0 + 0 + 20 = 44 → floor 65
    const cap = step(buildRiskScoreSteps(report), 'risk-score-cap');
    expect(report.riskAssessment?.score).toBe(65);
    expect(cap.formulaLines?.some((l) => l.includes('max(65, 44) = 65'))).toBe(true);
    expect(cap.result).toBe('65/100 · Critical Risk');
  });

  it('derives a critical LP drain from net removal ÷ reserve', () => {
    const base = demo(DEMO_MINT_ADDRESSES.RUGPEPE);
    const report = withPool(
      base,
      { isDrained: true, drainSeverity: 'CRITICAL', detectionMethod: 'liquidity_events', reserveInUsd: 25_000, recentRemoveUsd: 19_400 },
      {
        reserveInUsd: 25_000,
        events: [
          { timestamp: base.scannedAt, type: 'remove', amountUsd: 19_400 },
        ],
      },
    );
    const drain = step(buildRiskScoreSteps(report), 'risk-pool_drain');
    expect(drain.formulaLines).toContain('$19,400 ÷ $25,000 = 77.6% ≥ 45% → CRITICAL');
    expect(drain.result).toBe('20 / 20 pts');
  });

  it('derives a reserve-delta drain against the baseline', () => {
    const base = demo(DEMO_MINT_ADDRESSES.RUGPEPE);
    const report = withPool(base, {
      isDrained: true,
      drainSeverity: 'CRITICAL',
      detectionMethod: 'reserve_delta',
      reserveInUsd: 6_000,
      baselineReserveInUsd: 20_000,
      recentRemoveUsd: 0,
    });
    const drain = step(buildRiskScoreSteps(report), 'risk-pool_drain');
    expect(drain.formulaLines?.[0]).toBe(
      '($20,000 − $6,000) ÷ $20,000 = 70.0% drop ≥ 45% → CRITICAL',
    );
  });

  it('derives a candle-based price collapse', () => {
    const base = demo(DEMO_MINT_ADDRESSES.RUGPEPE);
    const t = Date.parse(base.scannedAt);
    const report = {
      ...withPool(base, {
        priceChange24hPct: undefined,
        priceDrop24hPct: 92.5,
        priceCollapseSeverity: 'CRITICAL',
        isPriceCollapsed: true,
      }),
      ohlcv24h: [
        { timestamp: t - 86_000, open: 0.004, high: 0.004, low: 0.003, close: 0.0035, volumeUsd: 1 },
        { timestamp: t, open: 0.0005, high: 0.0006, low: 0.0003, close: 0.0003, volumeUsd: 1 },
      ],
    };
    const collapse = step(buildRiskScoreSteps(report), 'risk-price_collapse');
    expect(collapse.formulaLines?.[0]).toBe(
      '24h candles: ($0.004000 − $0.000300) ÷ $0.004000 = 92.5% drop',
    );
    expect(collapse.formulaLines?.at(-1)).toBe('Larger drop used: 92.5% ≥ 50% → CRITICAL');
    expect(collapse.result).toBe('20 / 20 pts');
  });

  it('explains 24h pool activity as a not-scored context step', () => {
    const base = demo(DEMO_MINT_ADDRESSES.GHOST);
    const report = {
      ...base,
      drainRadar: { ...base.drainRadar!, txns24hBuys: 4, txns24hSells: 189 },
    };
    const act = step(buildRiskScoreSteps(report), 'risk-pool-activity');
    expect(act.status).toBe('context');
    expect(act.formula).toBe('189 sells ÷ (4 buys + 189 sells) = 97.9% sells');
    expect(act.sentence).toContain('does not change the threat score');
  });

  it('maps focus keys to the right steps', () => {
    const steps = buildRiskScoreSteps(demo(DEMO_MINT_ADDRESSES.GHOST));
    expect(steps[findFocusStepIndex(steps, 'risk-score')].id).toBe('risk-score-cap');
    expect(steps[findFocusStepIndex(steps, 'risk-mint_authority')].id).toBe(
      'risk-mint_authority',
    );
    expect(steps[findFocusStepIndex(steps, 'risk-pool-activity')].id).toBe(
      'risk-pool-activity',
    );
  });
});

describe('risk walkthrough ↔ badge parity across demo scenarios', () => {
  for (const mint of [
    DEMO_MINT_ADDRESSES.LIQFROG,
    DEMO_MINT_ADDRESSES.FROGWIF,
    DEMO_MINT_ADDRESSES.RUGPEPE,
    DEMO_MINT_ADDRESSES.GHOST,
  ]) {
    it(`step points reproduce score and level for ${mint.slice(0, 8)}`, () => {
      const report = demo(mint);
      const a = report.riskAssessment!;
      const steps = buildRiskScoreSteps(report);
      const signalSteps = steps.filter(
        (s) => s.id.startsWith('risk-') && s.rules && s.id !== 'risk-score-cap',
      );
      const raw = signalSteps
        .filter((s) => s.status !== 'unavailable')
        .reduce((sum, s) => sum + Number(s.result?.split(' / ')[0] ?? 0), 0);
      const trapped =
        a.factors.find((f) => f.id === 'liquidity_depth')?.points ===
        RISK_RULES.liquidity_depth.brackets[0].points;
      expect(finalizeRiskScore(raw, trapped)).toBe(a.score);
      expect(step(steps, 'risk-score-cap').result).toBe(`${a.score}/100 · ${a.label}`);
      for (const f of a.factors) {
        expect(step(steps, `risk-${f.id}`).result).toBe(`${f.points} / ${f.maxPoints} pts`);
      }
      const collapse = a.factors.find((f) => f.id === 'price_collapse');
      if (collapse && collapse.points > 0) {
        const pct = /-([0-9.]+)%/.exec(collapse.detail)?.[1];
        expect(pct).toBeDefined();
        expect(step(steps, 'risk-price_collapse').formulaLines?.at(-1)).toContain(`${pct}%`);
      }
    });
  }
});
