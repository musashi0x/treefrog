import { describe, expect, it } from 'bun:test';
import {
  buildAuditCsv,
  buildAuditJson,
  computePortfolioInsights,
  formatCompactUsd,
  formatSpotPrice,
  getExitRiskGridColsClass,
  isTokenDrained,
  simulateWhatIfExit,
} from './trace-utils';
import {
  type PortfolioExitValueResponse,
  type TokenExitBreakdown,
  USDC_MINT,
} from './types';

function makeToken(
  overrides: Partial<TokenExitBreakdown> = {},
): TokenExitBreakdown {
  return {
    mint: 'TokenMint11111111111111111111111111111111111',
    symbol: 'FROG',
    name: 'Frog Coin',
    tokenProgram: 'spl-token',
    decimals: 6,
    rawBalance: '1000000000000',
    uiBalance: 1_000_000,
    spotPriceUsd: 0.01,
    priceSource: 'coingecko',
    paperValueUsd: 10_000,
    realExitValueUsd: 4_000,
    lossUsd: 6_000,
    haircutPct: 60,
    priceImpactPct: 0.6,
    routeFound: true,
    status: 'HIGH_IMPACT',
    statusLabel: 'High Price Impact',
    primaryPool: {
      poolAddress: 'Pool111111111111111111111111111111111111111',
      dex: 'PumpSwap',
      reserveInUsd: 15_000,
      volume24hUsd: 40_000,
      isDrained: false,
      drainSeverity: 'NONE',
      recentRemoveUsd: 0,
      detectionMethod: 'liquidity_events',
    },
    quoteTrace: {
      outputMint: USDC_MINT,
      outputSymbol: 'USDC',
      source: 'jupiter_v2',
      hops: [
        {
          dexLabel: 'PumpSwap',
          inputMint: 'TokenMint11111111111111111111111111111111111',
          outputMint: USDC_MINT,
          inputSymbol: 'FROG',
          outputSymbol: 'USDC',
          percent: 100,
        },
      ],
    },
    ...overrides,
  };
}

function makePortfolio(
  tokens: TokenExitBreakdown[],
): PortfolioExitValueResponse {
  const totalPaperValueUsd = tokens.reduce((sum, t) => sum + t.paperValueUsd, 0);
  const totalRealExitValueUsd = tokens.reduce(
    (sum, t) => sum + t.realExitValueUsd,
    0,
  );
  const totalLossUsd = Math.max(0, totalPaperValueUsd - totalRealExitValueUsd);
  const liquidityHaircutPct =
    totalPaperValueUsd > 0 ? (totalLossUsd / totalPaperValueUsd) * 100 : 0;

  return {
    walletAddress: 'G5DWbYaRv3JnhWNAWKH3JxHqxSg7gqy221saYTa93R39',
    scannedAt: '2026-12-03T12:00:00.000Z',
    cacheHit: false,
    degradedCache: false,
    dataSource: 'live',
    totalPaperValueUsd,
    totalRealExitValueUsd,
    totalLossUsd,
    liquidityHaircutPct,
    totalFungibleTokensFound: tokens.length,
    analyzedTokenCount: tokens.length,
    truncated: false,
    tokens,
  };
}

describe('trace-utils', () => {
  it('assigns Grade A for liquid portfolios and Grade F for severe traps', () => {
    const usdc = makeToken({
      mint: USDC_MINT,
      symbol: 'USDC',
      name: 'USD Coin',
      paperValueUsd: 5000,
      realExitValueUsd: 5000,
      lossUsd: 0,
      haircutPct: 0,
      priceImpactPct: 0,
      status: 'LIQUID',
      statusLabel: 'Liquid',
      primaryPool: undefined,
    });

    const gradeA = computePortfolioInsights(makePortfolio([usdc]));
    expect(gradeA.grade).toBe('A');
    expect(gradeA.gradeLabel).toBe('Highly Liquid');
    expect(gradeA.insights[0].severity).toBe('good');

    const trapped = makeToken({
      symbol: 'RUG, "Token"',
      paperValueUsd: 8000,
      realExitValueUsd: 0,
      lossUsd: 8000,
      haircutPct: 100,
      priceImpactPct: 1,
      routeFound: false,
      status: 'ILLIQUID_TRAPPED',
      statusLabel: 'Trapped / No Route',
      primaryPool: {
        poolAddress: 'PoolDrain1111111111111111111111111111111111',
        dex: 'PumpSwap',
        reserveInUsd: 300,
        volume24hUsd: 100,
        isDrained: true,
        drainSeverity: 'CRITICAL',
        recentRemoveUsd: 45000,
        detectionMethod: 'liquidity_events',
      },
    });
    const highImpact = makeToken({
      mint: 'HighImpact1111111111111111111111111111111111',
      symbol: 'SLIP',
      paperValueUsd: 2000,
      realExitValueUsd: 1100,
      lossUsd: 900,
      haircutPct: 45,
      priceImpactPct: 0.45,
    });

    const gradeF = computePortfolioInsights(makePortfolio([trapped, highImpact]));
    expect(gradeF.grade).toBe('F');
    expect(gradeF.trappedLossUsd).toBe(8000);
    expect(gradeF.slippageLossUsd).toBe(900);
    expect(gradeF.drainedCount).toBe(1);
    expect(gradeF.insights.some((i) => i.actionType === 'smart-split')).toBe(true);
    expect(gradeF.insights.some((i) => i.actionType === 'drain')).toBe(true);
    expect(gradeF.insights.some((i) => i.actionType === 'trace')).toBe(true);
  });

  it('simulates What-If exits using AMM curve fallback and real interpolated curves', () => {
    const token = makeToken();
    const sim10 = simulateWhatIfExit(token, 10);
    const sim100 = simulateWhatIfExit(token, 100);

    expect(sim10.sellPct).toBe(10);
    expect(sim10.priceImpactPct).toBeLessThan(sim100.priceImpactPct);
    expect(sim10.savedVsDumpUsd).toBeGreaterThan(0);
    expect(sim100.expectedCashUsd).toBe(4000);

    const interpolated = simulateWhatIfExit(token, 50, [
      { sellPct: 10, rawAmount: '1', expectedOutUsd: 880, priceImpactPct: 0.12, routeAvailable: true },
      { sellPct: 50, rawAmount: '5', expectedOutUsd: 3250, priceImpactPct: 0.35, routeAvailable: true },
      { sellPct: 100, rawAmount: '10', expectedOutUsd: 4000, priceImpactPct: 0.6, routeAvailable: true },
    ]);
    expect(interpolated.expectedCashUsd).toBe(3250);
    expect(interpolated.priceImpactPct).toBe(0.35);
    expect(interpolated.equivalentFullExitUsd).toBe(6500);
    expect(interpolated.savedVsDumpUsd).toBe(2500);
  });

  it('builds valid RFC-4180 CSV and JSON audit exports', () => {
    const token = makeToken({ name: 'Frog, "Wif" Hat' });
    const portfolio = makePortfolio([token]);

    const csv = buildAuditCsv(portfolio);
    const lines = csv.split('\n');
    expect(lines.length).toBe(2);
    expect(lines[0]).toContain('Symbol,Name,Mint,Balance,SpotPriceUsd');
    expect(lines[1]).toContain('"Frog, ""Wif"" Hat"');
    expect(lines[1]).toContain('CoinGecko Onchain');

    const json = JSON.parse(buildAuditJson(portfolio));
    expect(json.walletAddress).toBe(portfolio.walletAddress);
    expect(json.summary.totalPaperValueUsd).toBe(10000);
    expect(json.tokens[0].formulaPaperValue).toContain('1000000 * 0.01 = 10000');
  });

  it('formats microcap spot prices without rounding down to $0.00', () => {
    expect(formatSpotPrice(180.5)).toBe('$180.50');
    expect(formatSpotPrice(0.0024)).toBe('$0.002400');
    expect(formatSpotPrice(0.000018)).toBe('$1.80e-5');
    expect(formatSpotPrice(0)).toBe('$0.00');
  });

  it('produces verdictHeadline and rankedActions prioritizing collapsing/draining exits, splits, and healthy holds', () => {
    const collapsing = makeToken({
      mint: 'CollapseMint1111111111111111111111111111111',
      symbol: 'CLAUDIA',
      paperValueUsd: 6500,
      realExitValueUsd: 4900,
      lossUsd: 1600,
      haircutPct: 24.6,
      priceImpactPct: 0.24,
      primaryPool: {
        poolAddress: 'PoolC11111111111111111111111111111111111111',
        dex: 'PumpSwap',
        reserveInUsd: 40000,
        volume24hUsd: 500000,
        isDrained: false,
        drainSeverity: 'NONE',
        recentRemoveUsd: 0,
        detectionMethod: 'liquidity_events',
        isPriceCollapsed: true,
        priceCollapseSeverity: 'CRITICAL',
        priceDrop24hPct: 73.8,
      },
    });
    const splitSecond = makeToken({
      mint: 'SplitMint2222222222222222222222222222222222',
      symbol: 'BONKCAT',
      paperValueUsd: 3000,
      realExitValueUsd: 2100,
      lossUsd: 900,
      haircutPct: 30,
      priceImpactPct: 0.3,
    });

    const urgentVerdict = computePortfolioInsights(
      makePortfolio([collapsing, splitSecond]),
    );
    expect(urgentVerdict.verdictHeadline).toContain('CLAUDIA is collapsing: exit now');
    expect(urgentVerdict.rankedActions[0].rank).toBe(1);
    expect(urgentVerdict.rankedActions[0].verb).toBe('Exit Now');
    expect(urgentVerdict.rankedActions[0].actionType).toBe('exit-now');
    expect(urgentVerdict.rankedActions[1].verb).toBe('Split Exit');

    const healthy = computePortfolioInsights(
      makePortfolio([
        makeToken({
          mint: USDC_MINT,
          symbol: 'USDC',
          paperValueUsd: 5000,
          realExitValueUsd: 5000,
          lossUsd: 0,
          haircutPct: 0,
          priceImpactPct: 0,
          status: 'LIQUID',
          statusLabel: 'Liquid',
          primaryPool: undefined,
        }),
      ]),
    );
    expect(healthy.verdictHeadline).toContain('liquidity is healthy');
    expect(healthy.rankedActions).toHaveLength(1);
    expect(healthy.rankedActions[0].verb).toBe('Hold');
  });

  it('formats compact USD reserves and picks balanced Exit Risk grid column classes', () => {
    expect(formatCompactUsd(0)).toBe('$0');
    expect(formatCompactUsd(850)).toBe('$850');
    expect(formatCompactUsd(149_800)).toBe('$149.8k');
    expect(formatCompactUsd(593_442.02)).toBe('$593.4k');
    expect(formatCompactUsd(999_990)).toBe('$1M');
    expect(formatCompactUsd(1_200_000)).toBe('$1.2M');
    expect(formatCompactUsd(2_500_000_000)).toBe('$2.5B');
    expect(formatCompactUsd(-149_800)).toBe('-$149.8k');

    expect(getExitRiskGridColsClass(3)).toBe('sm:grid-cols-2 lg:grid-cols-3');
    expect(getExitRiskGridColsClass(5)).toBe('sm:grid-cols-2 lg:grid-cols-3');
    expect(getExitRiskGridColsClass(6)).toBe('sm:grid-cols-2 lg:grid-cols-3');
    expect(getExitRiskGridColsClass(4)).toBe('sm:grid-cols-2 lg:grid-cols-4');
    expect(getExitRiskGridColsClass(7)).toBe('sm:grid-cols-2 lg:grid-cols-4');
  });

  it('prevents fake cash on trapped curve intervals, extrapolates sellPct < 10%, and avoids trailing double-period', () => {
    const token = makeToken({
      paperValueUsd: 5000,
      realExitValueUsd: 0,
      lossUsd: 5000,
      priceImpactPct: 1,
      routeFound: false,
      status: 'ILLIQUID_TRAPPED',
      statusLabel: 'Trapped / No Route',
    });

    const partialCurve = [
      { sellPct: 10 as const, rawAmount: '100', expectedOutUsd: 400, priceImpactPct: 0.2, routeAvailable: true },
      { sellPct: 25 as const, rawAmount: '250', expectedOutUsd: 750, priceImpactPct: 0.4, routeAvailable: true },
      { sellPct: 50 as const, rawAmount: '500', expectedOutUsd: 0, priceImpactPct: 1, routeAvailable: false },
      { sellPct: 75 as const, rawAmount: '750', expectedOutUsd: 0, priceImpactPct: 1, routeAvailable: false },
      { sellPct: 100 as const, rawAmount: '1000', expectedOutUsd: 0, priceImpactPct: 1, routeAvailable: false },
    ];

    // 90% lies between trapped 75% and 100% -> must remain trapped with $0 cash
    const sim90 = simulateWhatIfExit(token, 90, partialCurve);
    expect(sim90.isTrapped).toBe(true);
    expect(sim90.expectedCashUsd).toBe(0);

    // 5% is below smallest curve point (10%) -> extrapolates half of 10% impact (0.1), not flat 0.2
    const sim5 = simulateWhatIfExit(token, 5, partialCurve);
    expect(sim5.isTrapped).toBe(false);
    expect(sim5.priceImpactPct).toBeCloseTo(0.1, 3);
    expect(sim5.expectedCashUsd).toBeGreaterThan(200);

    // isTokenDrained works on both TokenExitBreakdown and PoolDrainSummary
    expect(isTokenDrained({ isDrained: true })).toBe(true);
    expect(isTokenDrained({ status: 'Liquidity Drained' })).toBe(true);
    expect(isTokenDrained({ drainSeverity: 'CRITICAL' })).toBe(true);
    expect(isTokenDrained({ primaryPool: { isDrained: true } })).toBe(true);
    expect(isTokenDrained({ isDrained: false, status: 'Healthy' })).toBe(false);

    // summarySentence has no trailing ". ." when totalLossUsd >= 1 but sub-components <= 1
    const smallLossPortfolio = makePortfolio([
      makeToken({
        paperValueUsd: 100,
        realExitValueUsd: 98.5,
        lossUsd: 0.75,
        haircutPct: 1.5,
        priceImpactPct: 0.015,
        status: 'LIQUID',
        statusLabel: 'Liquid',
        primaryPool: undefined,
      }),
      makeToken({
        mint: 'TrappedSmallMint',
        symbol: 'SMAL',
        paperValueUsd: 0.75,
        realExitValueUsd: 0,
        lossUsd: 0.75,
        haircutPct: 100,
        priceImpactPct: 1,
        routeFound: false,
        status: 'ILLIQUID_TRAPPED',
        statusLabel: 'Trapped / No Route',
        primaryPool: undefined,
      }),
    ]);
    const insights = computePortfolioInsights(smallLossPortfolio);
    expect(insights.summarySentence).not.toContain('. .');
  });
});
