import { describe, expect, it } from 'bun:test';
import {
  aggregatePortfolioExitValue,
  assessPriceCollapse,
  buildSmartSplitResponse,
  computeAmmImpactCurvePoints,
  computeExitRiskAssessment,
  computeFractionRawAmount,
  computeLiquidityHaircutPct,
  computeOhlcvRiskParams,
  computePaperValueUsd,
  computeSmartSplitIntervalMinutes,
  computeSplitChunkRawAmount,
  isTrappedExit,
  sortTokensByLossDesc,
  toPoolDrainSummary,
  usdToRawBalance,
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

  it('computes CoinGecko Exit Risk score from security, holders, and pool drain signals', () => {
    const critical = computeExitRiskAssessment({
      security: {
        gtScore: 32,
        top10HolderPct: 68,
        mintAuthorityActive: true,
        freezeAuthorityActive: true,
        source: 'coingecko_token_info',
      },
      primaryPool: {
        poolAddress: 'Pool111111111111111111111111111111111111111',
        dex: 'PumpSwap',
        reserveInUsd: 4500,
        volume24hUsd: 12000,
        isDrained: true,
        drainSeverity: 'CRITICAL',
        recentRemoveUsd: 140000,
        detectionMethod: 'liquidity_events',
      },
      status: 'ILLIQUID_TRAPPED',
      routeFound: false,
      priceImpactPct: 1,
    });

    expect(critical.score).toBe(100);
    expect(critical.level).toBe('CRITICAL');
    expect(critical.provider).toBe('CoinGecko');
    expect(critical.factors.length).toBe(6);

    const low = computeExitRiskAssessment({
      security: {
        gtScore: 82,
        top10HolderPct: 14,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
        source: 'coingecko_token_info',
      },
      primaryPool: {
        poolAddress: 'Pool222222222222222222222222222222222222222',
        dex: 'Raydium',
        reserveInUsd: 500000,
        volume24hUsd: 250000,
        isDrained: false,
        drainSeverity: 'NONE',
        recentRemoveUsd: 0,
        detectionMethod: 'reserve_delta',
      },
      status: 'LIQUID',
      routeFound: true,
      priceImpactPct: 0.01,
    });

    expect(low.score).toBe(0);
    expect(low.level).toBe('LOW');

    const usdcToken = valuateTokenExit({
      mint: USDC_MINT,
      symbol: 'USDC',
      name: 'USD Coin',
      tokenProgram: 'spl-token',
      decimals: 6,
      rawBalance: '1000000',
      uiBalance: 1,
      spotPriceUsd: 1,
    });
    expect(usdcToken.exitRisk).toBeUndefined();
  });

  it('assesses price collapse from 24h change and OHLCV candles independently of LP drain', () => {
    expect(assessPriceCollapse({ priceChange24hPct: -62.4 })).toEqual({
      isPriceCollapsed: true,
      priceCollapseSeverity: 'CRITICAL',
      priceDrop24hPct: 62.4,
    });

    expect(
      assessPriceCollapse({
        priceChange24hPct: 2.1,
        ohlcv24h: [
          { timestamp: 1000, open: 0.01, high: 0.012, low: 0.008, close: 0.009, volumeUsd: 1000 },
          { timestamp: 2000, open: 0.009, high: 0.009, low: 0.004, close: 0.0045, volumeUsd: 2000 },
        ],
      }),
    ).toEqual({
      isPriceCollapsed: true,
      priceCollapseSeverity: 'CRITICAL',
      priceDrop24hPct: 55,
    });

    const riskWithCollapseOnly = computeExitRiskAssessment({
      primaryPool: {
        poolAddress: 'Pool333333333333333333333333333333333333333',
        dex: 'PumpSwap',
        reserveInUsd: 40000,
        volume24hUsd: 250000,
        isDrained: false,
        drainSeverity: 'NONE',
        recentRemoveUsd: 0,
        detectionMethod: 'liquidity_events',
        isPriceCollapsed: true,
        priceCollapseSeverity: 'CRITICAL',
        priceDrop24hPct: 73.8,
      },
      status: 'HIGH_IMPACT',
      routeFound: true,
      priceImpactPct: 0.24,
    });

    const drainFactor = riskWithCollapseOnly.factors.find((f) => f.id === 'pool_drain');
    const collapseFactor = riskWithCollapseOnly.factors.find((f) => f.id === 'price_collapse');
    expect(drainFactor?.points).toBe(0);
    expect(drainFactor?.detail).toBe('No LP withdrawals (24h)');
    expect(collapseFactor?.points).toBe(20);
    expect(collapseFactor?.detail).toContain('-73.8%');
  });

  it('recommends Exit Now (1x) when CoinGecko OHLCV decay exceeds slippage saved, and Split 10x on stable tokens', () => {
    const baseQuotes = [
      { splits: 1 as const, routeFound: true, perChunkOutUsd: 4935, priceImpactPct: 0.25 },
      { splits: 4 as const, routeFound: true, perChunkOutUsd: 1320, priceImpactPct: 0.08 },
      { splits: 10 as const, routeFound: true, perChunkOutUsd: 631.2, priceImpactPct: 0.04 },
    ];

    // Collapsing -74% over 14h -> 10x raw slippage savings ~$1,377, but waiting decay dominates
    const crashingOhlcv = Array.from({ length: 15 }, (_, h) => {
      const close = 0.001 * (1 - (0.74 * h) / 14);
      return {
        timestamp: 1_764_700_000_000 + h * 3_600_000,
        open: close * 1.03,
        high: close * 1.05,
        low: close * 0.96,
        close,
        volumeUsd: 100_000,
      };
    });

    const exitNow = buildSmartSplitResponse({
      inputMint: 'CrashMint1111111111111111111111111111111111',
      rawBalance: '1000000000000',
      decimals: 6,
      spotPriceUsd: 0.0065,
      volume24hUsd: 5_000, // thin volume -> 60m intervals (~9h total window)
      quotes: baseQuotes,
      ohlcv24h: crashingOhlcv,
      isDrained: true,
    });

    expect(exitNow.recommendedSplits).toBe(1);
    expect(exitNow.timeRisk?.verdict).toBe('EXIT_NOW');
    expect(exitNow.timeRisk?.provider).toBe('CoinGecko');
    expect(exitNow.timeRisk?.reason).toContain("Don't split — exit now");
    expect(exitNow.timeRisk?.reason).toContain('expected decay');
    expect(exitNow.options[2].timeRiskCostUsd ?? 0).toBeGreaterThan(
      exitNow.options[2].savingsUsdVsSingle,
    );
    expect(exitNow.options[2].netSavingsUsdVsSingle ?? 0).toBeLessThan(0);

    // Positive-drift, high-volatility, non-drained token -> uses "volatility risk" instead of "expected decay"
    const volatilePositiveOhlcv = Array.from({ length: 15 }, (_, h) => {
      const base = 0.0065 * (1 + 0.04 * h);
      const swing = h % 2 === 0 ? 1.35 : 0.72;
      const close = base * swing;
      return {
        timestamp: 1_764_700_000_000 + h * 3_600_000,
        open: base,
        high: Math.max(base, close) * 1.05,
        low: Math.min(base, close) * 0.95,
        close,
        volumeUsd: 100_000,
      };
    });

    const volatileExitNow = buildSmartSplitResponse({
      inputMint: 'VolMint111111111111111111111111111111111111',
      rawBalance: '1000000000000',
      decimals: 6,
      spotPriceUsd: 0.0065,
      volume24hUsd: 5_000,
      quotes: baseQuotes,
      ohlcv24h: volatilePositiveOhlcv,
      isDrained: false,
    });

    expect(volatileExitNow.recommendedSplits).toBe(1);
    expect(volatileExitNow.timeRisk?.verdict).toBe('EXIT_NOW');
    expect(volatileExitNow.timeRisk?.hourlyDriftPct ?? -1).toBeGreaterThanOrEqual(0);
    expect(volatileExitNow.timeRisk?.reason).toContain('volatility risk');
    expect(volatileExitNow.timeRisk?.reason).not.toContain('expected decay');

    // Flat/stable OHLCV -> Split 10x stays recommended with positive net savings
    const stableOhlcv = Array.from({ length: 15 }, (_, h) => ({
      timestamp: 1_764_700_000_000 + h * 3_600_000,
      open: 0.0065,
      high: 0.00655,
      low: 0.00645,
      close: 0.0065,
      volumeUsd: 100_000,
    }));

    const split10 = buildSmartSplitResponse({
      inputMint: 'StableMint111111111111111111111111111111111',
      rawBalance: '1000000000',
      decimals: 6,
      spotPriceUsd: 0.0065,
      volume24hUsd: 500_000,
      quotes: baseQuotes,
      ohlcv24h: stableOhlcv,
      isDrained: false,
    });

    expect(split10.recommendedSplits).toBe(10);
    expect(split10.timeRisk?.verdict).toBe('SPLIT_10X');
    expect(split10.options[2].netSavingsUsdVsSingle ?? 0).toBeGreaterThan(0);
  });

  it('clamps negative haircutPct to 0 and prevents unpriced/stale-spot tokens from erasing real losses', () => {
    expect(computeLiquidityHaircutPct(1000, 1150)).toBe(0);

    // 4-decimal vs 2-decimal consistency: Paper $10.00 & Real $10.00 => Loss $0
    const tinySpread = valuateTokenExit({
      mint: 'TinySpreadMint',
      symbol: 'TINY',
      name: 'Tiny',
      tokenProgram: 'spl-token',
      decimals: 6,
      rawBalance: '10004000',
      uiBalance: 10.004,
      spotPriceUsd: 1,
      quote: { routeFound: true, outUsd: 9.996, priceImpactPct: 0.0008 },
    });
    expect(tinySpread.paperValueUsd).toBe(10);
    expect(tinySpread.realExitValueUsd).toBe(10);
    expect(tinySpread.lossUsd).toBe(0);

    // Unpriced token ($0 paper, $500 real) must not erase a $1000 trapped token's loss
    const trapped = valuateTokenExit({
      mint: 'TrappedMint',
      symbol: 'TRAP',
      name: 'Trap',
      tokenProgram: 'spl-token',
      decimals: 6,
      rawBalance: '1000000000',
      uiBalance: 1000,
      spotPriceUsd: 1,
      quote: { routeFound: false, outUsd: 0, priceImpactPct: 1 },
    });
    const unpriced = valuateTokenExit({
      mint: 'UnpricedMint',
      symbol: 'UNP',
      name: 'Unpriced',
      tokenProgram: 'spl-token',
      decimals: 6,
      rawBalance: '500000000',
      uiBalance: 500,
      spotPriceUsd: 0,
      quote: { routeFound: true, outUsd: 500, priceImpactPct: 0.01 },
    });
    const agg = aggregatePortfolioExitValue({
      walletAddress: 'WalletAccuracy1',
      tokens: [trapped, unpriced],
      totalFungibleTokensFound: 2,
    });
    expect(agg.totalPaperValueUsd).toBe(1000);
    expect(agg.totalRealExitValueUsd).toBe(500);
    expect(agg.totalLossUsd).toBe(1000);
    expect(agg.liquidityHaircutPct).toBe(100);
  });

  it('handles NaN decimals, microcap 53-bit overflow, and low-decimal parity in usdToRawBalance', () => {
    const nanDec = usdToRawBalance(100, 1, Number.NaN);
    expect(nanDec.rawBalance).toBe('100000000');

    const micro = usdToRawBalance(25_000, 1e-8, 6);
    expect(micro.rawBalance).toBe('2500000000000000000');

    const zeroDec = usdToRawBalance(100, 150, 0);
    expect(zeroDec.rawBalance).toBe('1');
    expect(zeroDec.uiBalance).toBe(1);
  });

  it('avoids double-rounding drift in Smart Split Time-Risk and emits trapped reason when all options are trapped', () => {
    const noDrift = buildSmartSplitResponse({
      inputMint: 'DriftFreeMint',
      rawBalance: '1000000000',
      decimals: 6,
      spotPriceUsd: 0.01,
      volume24hUsd: 50_000,
      priceChange24hPct: 5,
      quotes: [
        { splits: 1, routeFound: true, perChunkOutUsd: 9.5, priceImpactPct: 0.05 },
        { splits: 4, routeFound: true, perChunkOutUsd: 2.501, priceImpactPct: 0.02 },
        { splits: 10, routeFound: true, perChunkOutUsd: 1.004, priceImpactPct: 0.01 },
      ],
    });
    const opt10 = noDrift.options[2];
    expect(opt10.totalExpectedOutUsd).toBe(10.04);
    expect(opt10.netExpectedOutUsd).toBe(10.04);
    expect(opt10.timeRiskCostUsd).toBe(0);

    const allTrapped = buildSmartSplitResponse({
      inputMint: 'AllTrappedMint',
      rawBalance: '1000000000',
      decimals: 6,
      spotPriceUsd: 1,
      volume24hUsd: 0,
      isDrained: true,
      quotes: [
        { splits: 1, routeFound: false, perChunkOutUsd: 0, priceImpactPct: 1 },
        { splits: 4, routeFound: false, perChunkOutUsd: 0, priceImpactPct: 1 },
        { splits: 10, routeFound: false, perChunkOutUsd: 0, priceImpactPct: 1 },
      ],
    });
    expect(allTrapped.timeRisk?.reason).toContain('No viable exit route');
  });

  it('enforces CRITICAL risk floor for trapped tokens without CoinGecko metadata and aligns 0.1 impact boundary', () => {
    const trappedNoMeta = computeExitRiskAssessment({
      status: 'ILLIQUID_TRAPPED',
      routeFound: false,
      priceImpactPct: 1,
    });
    expect(trappedNoMeta.score).toBeGreaterThanOrEqual(65);
    expect(trappedNoMeta.level).toBe('CRITICAL');

    const exactTenPct = computeExitRiskAssessment({
      status: 'HIGH_IMPACT',
      routeFound: true,
      priceImpactPct: 0.1,
    });
    const depth = exactTenPct.factors.find((f) => f.id === 'liquidity_depth');
    expect(depth?.points).toBe(8);
    expect(depth?.detail).toContain('10.0%');
  });

  it('uses single-side reserve (reserve/2) for AMM fallback and normalizes OHLCV 24h span & gaps', () => {
    const pts = computeAmmImpactCurvePoints({
      paperValueUsd: 5000,
      realExitValueUsd: 5000,
      priceImpactPct: 0,
      reserveInUsd: 10_000,
      routeFound: true,
    });
    expect(pts[4].impactPct).toBeCloseTo(0.5, 3);

    const baseTs = Date.parse('2026-12-01T00:00:00Z');
    const candles = Array.from({ length: 24 }, (_, i) => ({
      timestamp: baseTs + i * 3_600_000,
      open: 1 - (i * 0.48) / 24,
      high: 1,
      low: 0.5,
      close: 1 - ((i + 1) * 0.48) / 24,
      volumeUsd: 1000,
    }));
    const risk = computeOhlcvRiskParams({ ohlcv24h: candles });
    expect(risk.hourlyDrift).toBeCloseTo(-0.02, 4);

    const gapped = computeOhlcvRiskParams({
      ohlcv24h: [
        { timestamp: baseTs, open: 1, high: 1, low: 1, close: 1, volumeUsd: 100 },
        { timestamp: baseTs + 4 * 3_600_000, open: 1, high: 1.2, low: 1, close: 1.2, volumeUsd: 100 },
      ],
    });
    expect(gapped.hourlyVolatility).toBeCloseTo(0.1, 4);
  });
});
