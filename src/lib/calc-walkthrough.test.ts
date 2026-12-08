import { describe, expect, it } from 'bun:test';
import {
  buildMaxSafeBuySteps,
  buildRoundTripSteps,
  findFocusStepIndex,
  formatThresholdBadge,
  getTileDisplayValues,
} from './calc-walkthrough';
import { WALKTHROUGH_COPY } from './copy';
import { DEMO_MINT_ADDRESSES, getDemoTokenGuardReport } from './demo-wallets';
import { computeRoundTripQuotePoint } from './exit-math';
import type { TokenGuardReportResponse } from './types';

function demo(mint: string, buyUsd = 1000): TokenGuardReportResponse {
  const report = getDemoTokenGuardReport(mint, buyUsd);
  if (!report) throw new Error(`no demo report for ${mint}`);
  return report;
}

function liquidReport(): TokenGuardReportResponse {
  const base = demo(DEMO_MINT_ADDRESSES.LIQFROG, 500);
  const quote = computeRoundTripQuotePoint({
    buyUsd: 500,
    buyRouteAvailable: true,
    sellRouteAvailable: true,
    tokenOutRaw: '1200000000000',
    tokenOutUi: 1_200_000,
    entryImpactFraction: 0.004,
    exitImpactFraction: 0.008,
    sellProceedsUsd: 488.1,
    quoteAsset: 'USDC',
    buyHops: [
      {
        dexLabel: 'Raydium',
        inputMint: 'a',
        outputMint: 'b',
        inputSymbol: 'USDC',
        outputSymbol: 'LIQFROG',
        percent: 100,
      },
    ],
  });
  return { ...base, verdict: 'SAFE', quote };
}

describe('buildRoundTripSteps', () => {
  it('walks a liquid token through spend → buy → sell → loss $ → loss %', () => {
    const report = liquidReport();
    const steps = buildRoundTripSteps(report);
    expect(steps.map((s) => s.id)).toEqual([
      'spend',
      'buy-quote',
      'sell-quote',
      'loss-usd',
      'loss-pct',
    ]);
    expect(steps.every((s) => s.status === 'ok')).toBe(true);
    expect(steps[1].source).toBe('jupiter');
    expect(steps[1].hops?.[0].dexLabel).toBe('Raydium');
    expect(steps[3].formula).toBe('$500 − $488.10 = $11.90');
    expect(steps[4].formula).toBe('$11.90 ÷ $500 × 100 = 2.4%');
    expect(steps[4].result).toBe(getTileDisplayValues(report)['round-trip-cost']);
  });

  it('focuses the step that produced each clicked number', () => {
    const steps = buildRoundTripSteps(liquidReport());
    expect(steps[findFocusStepIndex(steps, 'sell-back')].id).toBe('sell-quote');
    expect(steps[findFocusStepIndex(steps, 'round-trip-cost')].id).toBe('loss-pct');
    expect(steps[findFocusStepIndex(steps, 'entry-exit-impact')].id).toBe(
      'sell-quote',
    );
  });

  it('stops at a failed sell step when no sell route exists (honeypot)', () => {
    const report = demo(DEMO_MINT_ADDRESSES.GHOST);
    const steps = buildRoundTripSteps(report);
    const last = steps[steps.length - 1];
    expect(last.id).toBe('sell-quote');
    expect(last.status).toBe('failed');
    expect(last.sentence).toContain('100% loss');
    expect(steps.find((s) => s.id === 'loss-usd')).toBeUndefined();
  });

  it('explains a >95% exit-impact trap', () => {
    const base = liquidReport();
    const quote = computeRoundTripQuotePoint({
      buyUsd: 500,
      buyRouteAvailable: true,
      sellRouteAvailable: true,
      tokenOutRaw: '1000',
      tokenOutUi: 1000,
      entryImpactFraction: 0.1,
      exitImpactFraction: 0.97,
      sellProceedsUsd: 10,
      quoteAsset: 'USDC',
    });
    const steps = buildRoundTripSteps({ ...base, quote, verdict: 'TRAP_UNSELLABLE' });
    const last = steps[steps.length - 1];
    expect(last.status).toBe('failed');
    expect(last.sentence).toContain('97.0%');
    expect(last.sentence).toContain('95%');
  });

  it('stops at the buy step when no buy route exists', () => {
    const base = liquidReport();
    const quote = computeRoundTripQuotePoint({
      buyUsd: 500,
      buyRouteAvailable: false,
      sellRouteAvailable: false,
      tokenOutRaw: '0',
      tokenOutUi: 0,
      entryImpactFraction: 1,
      exitImpactFraction: 1,
      sellProceedsUsd: 0,
      quoteAsset: 'USDC',
    });
    const steps = buildRoundTripSteps({ ...base, quote });
    expect(steps.map((s) => s.id)).toEqual(['spend', 'buy-quote']);
    expect(steps[1].status).toBe('failed');
  });

  it('adds a SOL → USD conversion step for SOL fallback routes', () => {
    const base = liquidReport();
    const quote = { ...base.quote, quoteAsset: 'SOL' as const };
    const steps = buildRoundTripSteps({
      ...base,
      quote,
      calcTrace: {
        quotedAt: base.scannedAt,
        solPriceUsd: 150,
        sellOutRaw: String(Math.round((488.1 / 150) * 1e9)),
      },
    });
    const conv = steps.find((s) => s.id === 'sol-conversion');
    expect(conv).toBeDefined();
    expect(conv?.source).toBe('coingecko');
    expect(conv?.formula).toBe('3.2540 SOL × $150.00 = $488.10');
    expect(steps[findFocusStepIndex(steps, 'sell-back')].id).toBe('sol-conversion');
  });

  it('shows "not recorded" when calcTrace is missing on a SOL route', () => {
    const base = liquidReport();
    const { calcTrace: _omit, ...rest } = base;
    void _omit;
    const steps = buildRoundTripSteps({
      ...rest,
      quote: { ...base.quote, quoteAsset: 'SOL' },
    });
    const conv = steps.find((s) => s.id === 'sol-conversion');
    expect(conv?.formula).toContain(WALKTHROUGH_COPY.NOT_RECORDED);
    expect(steps[0].formula).toContain(WALKTHROUGH_COPY.NOT_RECORDED);
  });
});

describe('buildMaxSafeBuySteps', () => {
  it('reproduces the interpolation example with substituted values', () => {
    const base = liquidReport();
    const mk = (buyUsd: number, lossPct: number) =>
      computeRoundTripQuotePoint({
        buyUsd,
        buyRouteAvailable: true,
        sellRouteAvailable: true,
        tokenOutRaw: '1',
        tokenOutUi: 1,
        entryImpactFraction: 0,
        exitImpactFraction: 0,
        sellProceedsUsd: buyUsd * (1 - lossPct / 100),
        quoteAsset: 'USDC',
      });
    // $5,000 is the user's own size, not an anchor: it is listed but never used to derive a threshold.
    const curve = [mk(250, 1), mk(1000, 3), mk(2500, 7), mk(5000, 4), mk(10000, 12)];
    const report: TokenGuardReportResponse = {
      ...base,
      curve,
      maxSafeBuy: {
        ...base.maxSafeBuy,
        at5Pct: { tolerancePct: 5, maxBuyUsd: 1750, exceedsSampledMax: false },
      },
    };
    const { samples, steps } = buildMaxSafeBuySteps(report);
    expect(samples).toHaveLength(5);
    const five = steps.find((s) => s.id === 'msb-5');
    expect(five?.formula).toBe(
      '$1,000 + (5 − 3.0) ÷ (7.0 − 3.0) × ($2,500 − $1,000) = $1,750',
    );
    expect(five?.result).toBe('$1,750');
  });

  it('explains a threshold estimated below the smallest tested size', () => {
    const report = demo(DEMO_MINT_ADDRESSES.FROGWIF);
    const { steps } = buildMaxSafeBuySteps(report);
    const five = steps.find((s) => s.id === 'msb-5');

    expect(five?.sentence).toContain('cautious estimate');
    expect(five?.formula).toBe(
      '$250 − (7.3 − 5) ÷ (22.6 − 7.3) × ($1,000 − $250) = $135.29',
    );
    expect(five?.status).toBe('ok');
  });

  it('explains a threshold above the sampled range with "≥"', () => {
    const report = demo(DEMO_MINT_ADDRESSES.LIQFROG);
    const { steps } = buildMaxSafeBuySteps(report);
    const ten = steps.find((s) => s.id === 'msb-10');
    if (report.maxSafeBuy.at10Pct.exceedsSampledMax) {
      expect(ten?.result?.startsWith('≥')).toBe(true);
      expect(ten?.sentence).toContain('at least');
    }
  });
});

describe('walkthrough ↔ report parity across demo scenarios', () => {
  const mints = [
    DEMO_MINT_ADDRESSES.LIQFROG,
    DEMO_MINT_ADDRESSES.FROGWIF,
    DEMO_MINT_ADDRESSES.RUGPEPE,
    DEMO_MINT_ADDRESSES.GHOST,
  ];

  for (const mint of mints) {
    it(`matches tile and badge strings for ${mint.slice(0, 8)}`, () => {
      const report = demo(mint, 1000);
      const tiles = getTileDisplayValues(report);
      const steps = buildRoundTripSteps(report);

      const sellStep = steps[findFocusStepIndex(steps, 'sell-back')];
      const costStep = steps[findFocusStepIndex(steps, 'round-trip-cost')];
      if (sellStep.status === 'failed') {
        expect(tiles['sell-back']).toBe('$0');
        expect(tiles['round-trip-cost']).toBe('100.0%');
        expect(sellStep.sentence).toContain('100% loss');
      } else {
        expect(sellStep.result).toBe(tiles['sell-back']);
        expect(costStep.result).toBe(tiles['round-trip-cost']);
      }

      const { steps: msbSteps } = buildMaxSafeBuySteps(report);
      expect(msbSteps.find((s) => s.id === 'msb-2')?.result).toBe(
        formatThresholdBadge(report.maxSafeBuy.at2Pct),
      );
      expect(msbSteps.find((s) => s.id === 'msb-5')?.result).toBe(
        formatThresholdBadge(report.maxSafeBuy.at5Pct),
      );
      expect(msbSteps.find((s) => s.id === 'msb-10')?.result).toBe(
        formatThresholdBadge(report.maxSafeBuy.at10Pct),
      );
    });
  }
});
