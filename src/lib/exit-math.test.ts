import { describe, expect, it } from 'bun:test';
import {
  aggregatePortfolioExitValue,
  buildSmartSplitResponse,
  computeAmmImpactCurvePoints,
  computeFractionRawAmount,
  computeLiquidityHaircutPct,
  computePaperValueUsd,
  computeSmartSplitIntervalMinutes,
  computeSplitChunkRawAmount,
  isTrappedExit,
  sortTokensByLossDesc,
  toPoolDrainSummary,
  valuateTokenExit,
} from './exit-math';
import { SOL_MINT, USDC_MINT, type TokenExitBreakdown } from './types';

describe('exit-math core formulas', () => {
  it('computes Paper Value_i = Balance_i * Spot Price USD_i and handles non-positive values', () => {
    expect(computePaperValueUsd(1000, 0.25)).toBe(250);
    expect(computePaperValueUsd(0, 10)).toBe(0);
    expect(computePaperValueUsd(100, 0)).toBe(0);
    expect(computePaperValueUsd(-5, 10)).toBe(0);
    expect(computePaperValueUsd(Number.NaN, 10)).toBe(0);
  });

  it('guards Liquidity Haircut (%) against Paper Value === 0 without NaN or Infinity', () => {
    expect(computeLiquidityHaircutPct(0, 0)).toBe(0);
    expect(computeLiquidityHaircutPct(0, 50)).toBe(0);
    expect(computeLiquidityHaircutPct(12400, 4100)).toBe(66.9);
    expect(computeLiquidityHaircutPct(500, 500)).toBe(0);
    expect(computeLiquidityHaircutPct(500, 0)).toBe(100);
  });

  it('values USDC directly without self-swap (Real Exit = Paper, priceImpactPct = 0)', () => {
    const usdc = valuateTokenExit({
      mint: USDC_MINT,
      symbol: 'USDC',
      name: 'USD Coin',
      tokenProgram: 'spl-token',
      decimals: 6,
      rawBalance: '1500000000',
      uiBalance: 1500,
      spotPriceUsd: 1,
      // Even if a caller omitted quote, USDC never self-swaps
    });

    expect(usdc.paperValueUsd).toBe(1500);
    expect(usdc.realExitValueUsd).toBe(1500);
    expect(usdc.priceImpactPct).toBe(0);
    expect(usdc.lossUsd).toBe(0);
    expect(usdc.haircutPct).toBe(0);
    expect(usdc.routeFound).toBe(true);
    expect(usdc.status).toBe('LIQUID');
  });

  it('values native SOL / WSOL in USD without marking it illiquid', () => {
    const solNoQuote = valuateTokenExit({
      mint: SOL_MINT,
      symbol: 'SOL',
      name: 'Solana',
      tokenProgram: 'spl-token',
      decimals: 9,
      rawBalance: '2000000000',
      uiBalance: 2,
      spotPriceUsd: 180,
    });

    expect(solNoQuote.paperValueUsd).toBe(360);
    expect(solNoQuote.realExitValueUsd).toBe(360);
    expect(solNoQuote.status).toBe('LIQUID');
    expect(solNoQuote.routeFound).toBe(true);

    const solWithQuote = valuateTokenExit({
      mint: SOL_MINT,
      symbol: 'SOL',
      name: 'Solana',
      tokenProgram: 'spl-token',
      decimals: 9,
      rawBalance: '2000000000',
      uiBalance: 2,
      spotPriceUsd: 180,
      quote: { routeFound: true, outUsd: 359.5, priceImpactPct: 0.0014 },
    });

    expect(solWithQuote.realExitValueUsd).toBe(359.5);
    expect(solWithQuote.priceImpactPct).toBe(0.0014);
    expect(solWithQuote.status).toBe('LIQUID');
  });

  it('overrides Real Exit Value to $0 and ILLIQUID_TRAPPED for NO_ROUTE and priceImpactPct > 0.95, keeping 0.95 valid', () => {
    expect(isTrappedExit(false, 0)).toBe(true);
    expect(isTrappedExit(true, 0.9501)).toBe(true);
    expect(isTrappedExit(true, 0.95)).toBe(false);

    const noRouteToken = valuateTokenExit({
      mint: 'NoRouteMint11111111111111111111111111111111',
      symbol: 'DEAD',
      name: 'Dead Token',
      tokenProgram: 'spl-token',
      decimals: 6,
      rawBalance: '5000000000',
      uiBalance: 5000,
      spotPriceUsd: 0.4,
      quote: { routeFound: false, outUsd: 0, priceImpactPct: 1 },
    });

    expect(noRouteToken.paperValueUsd).toBe(2000);
    expect(noRouteToken.realExitValueUsd).toBe(0);
    expect(noRouteToken.lossUsd).toBe(2000);
    expect(noRouteToken.haircutPct).toBe(100);
    expect(noRouteToken.status).toBe('ILLIQUID_TRAPPED');
    expect(noRouteToken.statusLabel).toBe('Trapped / No Route');

    const extremeImpactToken = valuateTokenExit({
      mint: 'HighImpactMint11111111111111111111111111111',
      symbol: 'RUG',
      name: 'Rugged Token',
      tokenProgram: 'token-2022',
      decimals: 9,
      rawBalance: '100000000000',
      uiBalance: 100,
      spotPriceUsd: 10,
      quote: { routeFound: true, outUsd: 40, priceImpactPct: 0.96 },
    });

    expect(extremeImpactToken.realExitValueUsd).toBe(0);
    expect(extremeImpactToken.status).toBe('ILLIQUID_TRAPPED');

    const boundaryValidToken = valuateTokenExit({
      mint: 'BoundaryMint1111111111111111111111111111111',
      symbol: 'EDGE',
      name: 'Boundary Token',
      tokenProgram: 'spl-token',
      decimals: 6,
      rawBalance: '1000000000',
      uiBalance: 1000,
      spotPriceUsd: 1,
      quote: { routeFound: true, outUsd: 50, priceImpactPct: 0.95 },
    });

    expect(boundaryValidToken.realExitValueUsd).toBe(50);
    expect(boundaryValidToken.status).toBe('HIGH_IMPACT');
    expect(boundaryValidToken.routeFound).toBe(true);
  });

  it('aggregates portfolio totals and sorts breakdown rows by lossUsd descending', () => {
    const tokens: TokenExitBreakdown[] = [
      valuateTokenExit({
        mint: USDC_MINT,
        symbol: 'USDC',
        name: 'USD Coin',
        tokenProgram: 'spl-token',
        decimals: 6,
        rawBalance: '1000000000',
        uiBalance: 1000,
        spotPriceUsd: 1,
      }),
      valuateTokenExit({
        mint: 'MemeMint11111111111111111111111111111111111',
        symbol: 'MEME',
        name: 'Heavy Meme',
        tokenProgram: 'spl-token',
        decimals: 6,
        rawBalance: '11400000000',
        uiBalance: 11400,
        spotPriceUsd: 1,
        quote: { routeFound: true, outUsd: 3100, priceImpactPct: 0.728 },
      }),
    ];

    const sorted = sortTokensByLossDesc(tokens);
    expect(sorted[0].symbol).toBe('MEME');
    expect(sorted[1].symbol).toBe('USDC');

    const summary = aggregatePortfolioExitValue({
      walletAddress: 'GBMXAXAcXDtuGmJwpXUuHQZ34KwhoXDNi7obP3Adkwyj',
      tokens,
      totalFungibleTokensFound: 28,
    });

    expect(summary.totalPaperValueUsd).toBe(12400);
    expect(summary.totalRealExitValueUsd).toBe(4100);
    expect(summary.totalLossUsd).toBe(8300);
    expect(summary.liquidityHaircutPct).toBe(66.9);
    expect(summary.analyzedTokenCount).toBe(2);
    expect(summary.totalFungibleTokensFound).toBe(28);
    expect(summary.truncated).toBe(true);
    expect(summary.tokens[0].symbol).toBe('MEME');
  });

  it('handles empty wallet cleanly without NaN', () => {
    const empty = aggregatePortfolioExitValue({
      walletAddress: 'GBMXAXAcXDtuGmJwpXUuHQZ34KwhoXDNi7obP3Adkwyj',
      tokens: [],
      totalFungibleTokensFound: 0,
    });

    expect(empty.totalPaperValueUsd).toBe(0);
    expect(empty.totalRealExitValueUsd).toBe(0);
    expect(empty.totalLossUsd).toBe(0);
    expect(empty.liquidityHaircutPct).toBe(0);
    expect(empty.truncated).toBe(false);
  });
});

describe('exit-math Smart Split formulas', () => {
  it('computes interval clamping [5, 60] and Volume24h <= 0 -> 60 and 1x -> 0', () => {
    // 1x is always 0
    expect(computeSmartSplitIntervalMinutes(1, 5000, 10000)).toBe(0);
    // Volume24h <= 0 clamps cleanly to 60 without divide-by-zero
    expect(computeSmartSplitIntervalMinutes(4, 1000, 0)).toBe(60);
    expect(computeSmartSplitIntervalMinutes(10, 500, -100)).toBe(60);
    // Mid-range: chunkUsd=1000, volume24h=28800 (20/min) -> (1000/20)*0.5 = 25 min
    expect(computeSmartSplitIntervalMinutes(4, 1000, 28800)).toBe(25);
    // Lower clamp: huge volume -> 5 min
    expect(computeSmartSplitIntervalMinutes(10, 100, 10_000_000)).toBe(5);
    // Upper clamp: tiny volume -> 60 min
    expect(computeSmartSplitIntervalMinutes(4, 5000, 1440)).toBe(60);
  });

  it('computes integer chunkRawAmount safely with BigInt', () => {
    expect(computeSplitChunkRawAmount('1000000000', 1)).toBe('1000000000');
    expect(computeSplitChunkRawAmount('1000000000', 4)).toBe('250000000');
    expect(computeSplitChunkRawAmount('1000000000', 10)).toBe('100000000');
    expect(computeSplitChunkRawAmount('0', 4)).toBe('0');
  });

  it('builds 1x/4x/10x options with USD savings and handles trapped tokens', () => {
    const res = buildSmartSplitResponse({
      inputMint: 'MemeMint11111111111111111111111111111111111',
      rawBalance: '10000000000',
      decimals: 6,
      spotPriceUsd: 1,
      volume24hUsd: 144000, // $100 / min
      quotes: [
        { splits: 1, routeFound: true, perChunkOutUsd: 4000, priceImpactPct: 0.6 },
        { splits: 4, routeFound: true, perChunkOutUsd: 1625, priceImpactPct: 0.35 },
        { splits: 10, routeFound: true, perChunkOutUsd: 780, priceImpactPct: 0.22 },
      ],
    });

    expect(res.paperValueUsd).toBe(10000);
    expect(res.recommendedSplits).toBe(10);
    expect(res.options[0].totalExpectedOutUsd).toBe(4000);
    expect(res.options[0].intervalMinutes).toBe(0);
    expect(res.options[0].savingsUsdVsSingle).toBe(0);

    expect(res.options[1].totalExpectedOutUsd).toBe(6500);
    expect(res.options[1].savingsUsdVsSingle).toBe(2500);
    // chunkUsd=2500, vol/min=100 => (2500/100)*0.5 = 12.5
    expect(res.options[1].intervalMinutes).toBe(12.5);

    expect(res.options[2].totalExpectedOutUsd).toBe(7800);
    expect(res.options[2].savingsUsdVsSingle).toBe(3800);
    // chunkUsd=1000, vol/min=100 => (1000/100)*0.5 = 5
    expect(res.options[2].intervalMinutes).toBe(5);

    const trapped = buildSmartSplitResponse({
      inputMint: 'DeadMint11111111111111111111111111111111111',
      rawBalance: '1000000000',
      decimals: 6,
      spotPriceUsd: 1,
      volume24hUsd: 0,
      quotes: [
        { splits: 1, routeFound: false, perChunkOutUsd: 0, priceImpactPct: 1 },
        { splits: 4, routeFound: true, perChunkOutUsd: 5, priceImpactPct: 0.97 },
        { splits: 10, routeFound: false, perChunkOutUsd: 0, priceImpactPct: 1 },
      ],
    });

    expect(trapped.recommendedSplits).toBe(1);
    for (const opt of trapped.options) {
      expect(opt.routeAvailable).toBe(false);
      expect(opt.totalExpectedOutUsd).toBe(0);
      expect(opt.savingsUsdVsSingle).toBe(0);
    }
    expect(trapped.options[1].intervalMinutes).toBe(60);
  });

  it('sets PoolDrainSummary.summaryLabel to "Recently Drained" when drained', () => {
    const drained = toPoolDrainSummary({
      poolAddress: 'PoolDrain1111111111111111111111111111111111',
      dex: 'PumpSwap',
      status: 'Liquidity Drained',
      isDrained: true,
      drainSeverity: 'CRITICAL',
      detectionMethod: 'liquidity_events',
      reserveInUsd: 1200,
      reserveUsd: 1200,
      volume24hUsd: 4000,
      recentRemoveCount: 2,
      recentRemoveTotalUsd: 50000,
      events: [],
      cacheHit: false,
      checkedAt: '2026-12-03T00:00:00.000Z',
    });

    expect(drained.summaryLabel).toBe('Recently Drained');

    const healthy = toPoolDrainSummary({
      poolAddress: 'PoolHealthy11111111111111111111111111111111',
      dex: 'Raydium',
      status: 'Healthy',
      isDrained: false,
      drainSeverity: 'NONE',
      detectionMethod: 'none',
      reserveInUsd: 250000,
      reserveUsd: 250000,
      volume24hUsd: 120000,
      recentRemoveCount: 0,
      recentRemoveTotalUsd: 0,
      events: [],
      cacheHit: false,
      checkedAt: '2026-12-03T00:00:00.000Z',
    });

    expect(healthy.summaryLabel).toBeUndefined();
  });

  it('computes BigInt bag fractions and monotonic AMM impact curve sparklines', () => {
    expect(computeFractionRawAmount('1000000', 10)).toBe('100000');
    expect(computeFractionRawAmount('1000000', 25)).toBe('250000');
    expect(computeFractionRawAmount('1000000', 50)).toBe('500000');
    expect(computeFractionRawAmount('1000000', 75)).toBe('750000');
    expect(computeFractionRawAmount('1000000', 100)).toBe('1000000');
    expect(computeFractionRawAmount('0', 50)).toBe('0');

    const curve = computeAmmImpactCurvePoints({
      paperValueUsd: 5000,
      realExitValueUsd: 2500,
      priceImpactPct: 0.5,
      reserveInUsd: 10000,
      routeFound: true,
    });
    expect(curve).toHaveLength(5);
    expect(curve[0].sellPct).toBe(10);
    expect(curve[4].sellPct).toBe(100);
    expect(curve[0].impactPct).toBeLessThan(curve[4].impactPct);
    expect(curve[4].impactPct).toBeCloseTo(0.5, 2);

    const trappedCurve = computeAmmImpactCurvePoints({
      paperValueUsd: 5000,
      realExitValueUsd: 0,
      priceImpactPct: 1,
      routeFound: false,
    });
    expect(trappedCurve.every((pt) => pt.impactPct === 1 && pt.proceedsPct === 0)).toBe(true);
  });

  it('forwards 5-point curveQuotes and dataSource cleanly', () => {
    const split = buildSmartSplitResponse({
      inputMint: 'MemeMint11111111111111111111111111111111111',
      rawBalance: '1000000000',
      decimals: 6,
      spotPriceUsd: 1,
      volume24hUsd: 20000,
      quotes: [
        { splits: 1, routeFound: true, perChunkOutUsd: 500, priceImpactPct: 0.5 },
        { splits: 4, routeFound: true, perChunkOutUsd: 200, priceImpactPct: 0.2 },
        { splits: 10, routeFound: true, perChunkOutUsd: 90, priceImpactPct: 0.1 },
      ],
      curveQuotes: [
        { sellPct: 10, rawAmount: '100000000', routeFound: true, outUsd: 90, priceImpactPct: 0.1 },
        { sellPct: 25, rawAmount: '250000000', routeFound: true, outUsd: 200, priceImpactPct: 0.2 },
        { sellPct: 50, rawAmount: '500000000', routeFound: true, outUsd: 340, priceImpactPct: 0.32 },
        { sellPct: 75, rawAmount: '750000000', routeFound: true, outUsd: 430, priceImpactPct: 0.42 },
        { sellPct: 100, rawAmount: '1000000000', routeFound: true, outUsd: 500, priceImpactPct: 0.5 },
      ],
    });
    expect(split.curve).toHaveLength(5);
    expect(split.curve?.map((c) => c.sellPct)).toEqual([10, 25, 50, 75, 100]);

    const agg = aggregatePortfolioExitValue({
      walletAddress: 'Wallet1111111111111111111111111111111111111',
      tokens: [],
      totalFungibleTokensFound: 0,
      dataSource: 'demo_fallback',
    });
    expect(agg.dataSource).toBe('demo_fallback');
  });
});
