import { describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen, within } from '@testing-library/react';
import {
  LiquidityEventTimeline,
  OhlcvSparkline,
} from '@/components/ui/DrainRadarCharts';
import {
  ExitImpactCurveChart,
  RoundTripCurveChart,
} from '@/components/ui/ExitCurveChart';
import { PortfolioValueFlow } from '@/components/ui/PortfolioValueFlow';
import { ScanPipelineTracker } from '@/components/ui/ScanPipelineTracker';
import { SwapRouteDiagram } from '@/components/ui/SwapRouteDiagram';
import { TokenTracePanel } from '@/components/ui/TokenTracePanel';
import { LpDrainStressTester } from '@/components/ui/WhatIfExitSlider';
import { DEMO_MINT_ADDRESSES, getDemoTokenGuardReport } from '@/lib/demo-wallets';
import {
  type DrainRadarResponse,
  type PortfolioExitValueResponse,
  type TokenExitBreakdown,
  USDC_MINT,
} from '@/lib/types';

const SAMPLE_TOKEN: TokenExitBreakdown = {
  mint: 'FrogMint11111111111111111111111111111111111',
  symbol: 'FROGWIF',
  name: 'Frog Wif Hat',
  tokenProgram: 'spl-token',
  decimals: 6,
  rawBalance: '4100000000000',
  uiBalance: 4_100_000,
  spotPriceUsd: 0.002,
  priceSource: 'coingecko',
  paperValueUsd: 8200,
  realExitValueUsd: 1850,
  lossUsd: 6350,
  haircutPct: 77.4,
  priceImpactPct: 0.774,
  routeFound: true,
  status: 'HIGH_IMPACT',
  statusLabel: 'High Price Impact',
  primaryPool: {
    poolAddress: 'PoolFrog11111111111111111111111111111111111',
    dex: 'PumpSwap',
    reserveInUsd: 12000,
    volume24hUsd: 24000,
    isDrained: false,
    drainSeverity: 'WARNING',
    recentRemoveUsd: 0,
    detectionMethod: 'liquidity_events',
  },
  quoteTrace: {
    outputMint: USDC_MINT,
    outputSymbol: 'USDC',
    source: 'jupiter_v2',
    hops: [
      {
        ammKey: 'PoolFrog11111111111111111111111111111111111',
        dexLabel: 'PumpSwap',
        inputMint: 'FrogMint11111111111111111111111111111111111',
        outputMint: 'So11111111111111111111111111111111111111112',
        inputSymbol: 'FROGWIF',
        outputSymbol: 'SOL',
        percent: 100,
      },
      {
        dexLabel: 'Orca Whirlpool',
        inputMint: 'So11111111111111111111111111111111111111112',
        outputMint: USDC_MINT,
        inputSymbol: 'SOL',
        outputSymbol: 'USDC',
        percent: 100,
      },
    ],
  },
};

const TRAPPED_TOKEN: TokenExitBreakdown = {
  mint: 'TrapMint11111111111111111111111111111111111',
  symbol: 'GHOST',
  name: 'Ghost Protocol',
  tokenProgram: 'token-2022',
  decimals: 6,
  rawBalance: '100000000000',
  uiBalance: 100_000,
  spotPriceUsd: 0.02,
  priceSource: 'coingecko',
  paperValueUsd: 2000,
  realExitValueUsd: 0,
  lossUsd: 2000,
  haircutPct: 100,
  priceImpactPct: 1,
  routeFound: false,
  status: 'ILLIQUID_TRAPPED',
  statusLabel: 'Trapped / No Route',
  quoteTrace: {
    outputMint: USDC_MINT,
    outputSymbol: 'USDC',
    source: 'none',
    hops: [],
  },
};

describe('Visual Tracing Components', () => {
  it('renders live scan pipeline tracker while scanning and expands stage timings after completion', () => {
    const { rerender } = render(<ScanPipelineTracker isScanning={true} />);
    expect(screen.getByTestId('scan-pipeline-live')).toBeTruthy();
    expect(screen.getByText('Discover Tokens')).toBeTruthy();
    expect(screen.getByText('Exit Quotes')).toBeTruthy();

    rerender(
      <ScanPipelineTracker
        isScanning={false}
        scanTrace={{
          totalDurationMs: 420,
          stages: [
            {
              id: 'discover',
              label: 'Discover Tokens',
              provider: 'Helius DAS',
              durationMs: 110,
              count: 4,
              detail: '4 balances loaded',
              status: 'ok',
            },
            {
              id: 'pricing',
              label: 'Spot Pricing',
              provider: 'CoinGecko Onchain',
              durationMs: 95,
              count: 4,
              detail: '4 spot prices fetched',
              status: 'ok',
            },
          ],
        }}
      />,
    );

    expect(screen.getByTestId('scan-pipeline-trace')).toBeTruthy();
    fireEvent.click(screen.getByTestId('toggle-pipeline-trace'));
    const grid = screen.getByTestId('pipeline-stages-grid');
    expect(within(grid).getByText('Helius DAS')).toBeTruthy();
    expect(within(grid).getByText('110ms')).toBeTruthy();
  });

  it('renders PortfolioValueFlow waterfall, health grade, and triggers action focus callback', () => {
    const onFocusToken = mock(() => {});
    const portfolio: PortfolioExitValueResponse = {
      walletAddress: 'G5DWbYaRv3JnhWNAWKH3JxHqxSg7gqy221saYTa93R39',
      scannedAt: '2026-12-03T12:00:00.000Z',
      cacheHit: false,
      degradedCache: false,
      totalPaperValueUsd: 10200,
      totalRealExitValueUsd: 1850,
      totalLossUsd: 8350,
      liquidityHaircutPct: 81.9,
      totalFungibleTokensFound: 2,
      analyzedTokenCount: 2,
      truncated: false,
      tokens: [SAMPLE_TOKEN, TRAPPED_TOKEN],
    };

    render(
      <PortfolioValueFlow portfolio={portfolio} onFocusToken={onFocusToken} />,
    );

    expect(screen.getByTestId('portfolio-health-grade').textContent).toContain('F');
    expect(screen.getByTestId('value-loss-waterfall')).toBeTruthy();
    expect(screen.getByTestId('plain-english-summary').textContent).toContain(
      '$10,200',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Simulate Split' }));
    expect(onFocusToken).toHaveBeenCalledWith(SAMPLE_TOKEN.mint, 'smart-split');
  });

  it('switches TokenTracePanel tabs and updates What-If slider calculations live', () => {
    const onClose = mock(() => {});
    const onSelectSmartSplit = mock(() => {});

    render(
      <TokenTracePanel
        token={SAMPLE_TOKEN}
        onClose={onClose}
        onSelectSmartSplit={onSelectSmartSplit}
      />,
    );

    // Default tab: Math & Route
    const mathTab = screen.getByTestId('trace-tab-math');
    expect(mathTab.textContent).toContain('4,100,000 FROGWIF × $0.002000');
    expect(mathTab.textContent).toContain('PumpSwap');
    expect(mathTab.textContent).toContain('Orca Whirlpool');

    // Switch to What-If Simulator
    fireEvent.click(screen.getByRole('tab', { name: /What-If Simulator/ }));
    const slider = screen.getByTestId('what-if-range') as HTMLInputElement;
    const impact25 = screen.getByTestId('what-if-impact').textContent;

    fireEvent.change(slider, { target: { value: '100' } });
    const impact100 = screen.getByTestId('what-if-impact').textContent;
    expect(impact100).not.toBe(impact25);
    expect(screen.getByTestId('what-if-cash-out').textContent).toBe('$1,853.20');

    // Switch to Pool Health
    fireEvent.click(screen.getByRole('tab', { name: /Pool Health/ }));
    expect(screen.getByTestId('trace-tab-pool').textContent).toContain('PumpSwap');
  });

  it('renders SwapRouteDiagram for multi-hop, parallel split stages, displayOutUsd, and trapped tokens', () => {
    const { rerender } = render(<SwapRouteDiagram token={SAMPLE_TOKEN} />);
    const sequentialDiagram = screen.getByTestId('swap-route-diagram');
    expect(sequentialDiagram.textContent).toContain('PumpSwap');
    expect(sequentialDiagram.textContent).toContain('2 hops');
    expect(
      within(sequentialDiagram).getByTestId('route-intermediate-0').textContent,
    ).toBe('SOL');

    // Parallel split legs sharing (SOL -> USDC) group into 1 stage without inserting intermediate USDC
    const parallelSplitToken: TokenExitBreakdown = {
      ...SAMPLE_TOKEN,
      symbol: 'SOL',
      mint: 'So11111111111111111111111111111111111111112',
      uiBalance: 10,
      realExitValueUsd: 1790,
      quoteTrace: {
        outputMint: USDC_MINT,
        outputSymbol: 'USDC',
        source: 'jupiter_v2',
        hops: [
          {
            ammKey: 'AmmGoonFi11111111111111111111111111111111111',
            dexLabel: 'GoonFi V2',
            inputMint: 'So11111111111111111111111111111111111111112',
            outputMint: USDC_MINT,
            inputSymbol: 'SOL',
            outputSymbol: 'USDC',
            percent: 39.38,
          },
          {
            ammKey: 'AmmQuantum1111111111111111111111111111111111',
            dexLabel: 'Quantum',
            inputMint: 'So11111111111111111111111111111111111111112',
            outputMint: USDC_MINT,
            inputSymbol: 'SOL',
            outputSymbol: 'USDC',
            percent: 60.62,
          },
        ],
      },
    };

    rerender(
      <SwapRouteDiagram token={parallelSplitToken} displayOutUsd={1805.4} />,
    );
    const splitDiagram = screen.getByTestId('swap-route-diagram');
    expect(splitDiagram.textContent).toContain('1 hop · 2 venues');
    expect(
      within(splitDiagram).getByTestId('route-split-stage-0').textContent,
    ).toContain('GoonFi V2');
    expect(
      within(splitDiagram).getByTestId('route-split-stage-0').textContent,
    ).toContain('39%');
    expect(
      within(splitDiagram).getByTestId('route-split-stage-0').textContent,
    ).toContain('Quantum');
    expect(
      within(splitDiagram).getByTestId('route-split-stage-0').textContent,
    ).toContain('61%');
    expect(within(splitDiagram).queryByTestId('route-intermediate-0')).toBeNull();
    expect(
      within(splitDiagram).getByTestId('swap-route-output-usd').textContent,
    ).toBe('$1,805.40 (USDC)');

    rerender(<SwapRouteDiagram token={TRAPPED_TOKEN} />);
    expect(screen.getByTestId('swap-route-diagram').textContent).toContain(
      'No Liquid Route',
    );
  });

  it('renders Pool Health status strip, KPI metrics, OHLCV sparkline, and empty/populated LP event timelines', () => {
    const drainEmptyEvents: DrainRadarResponse = {
      poolAddress: SAMPLE_TOKEN.primaryPool!.poolAddress,
      dex: 'PumpSwap',
      status: 'Healthy',
      isDrained: false,
      drainSeverity: 'NONE',
      detectionMethod: 'reserve_delta',
      reserveInUsd: 210122.68,
      reserveUsd: 210122.68,
      volume24hUsd: 84500,
      recentRemoveCount: 0,
      recentRemoveTotalUsd: 0,
      events: [],
      cacheHit: false,
      txns24hBuys: 310,
      txns24hSells: 190,
      ohlcv24h: [
        { timestamp: 1764720000000, open: 0.0014, high: 0.001695, low: 0.00138, close: 0.0014, volumeUsd: 12000 },
        { timestamp: 1764723600000, open: 0.0014, high: 0.0016, low: 0.00132, close: 0.00132, volumeUsd: 9800 },
      ],
      checkedAt: '2026-12-03T12:00:00.000Z',
    };

    const { rerender } = render(
      <TokenTracePanel
        token={SAMPLE_TOKEN}
        initialTab="pool"
        drainInspection={drainEmptyEvents}
        onClose={() => {}}
      />,
    );

    const poolTab = screen.getByTestId('trace-tab-pool');
    expect(poolTab.textContent).toContain('Pool Healthy');
    expect(poolTab.textContent).toContain('PumpSwap');
    expect(poolTab.textContent).toContain('$210,122.68');
    expect(poolTab.textContent).toContain('$84,500');
    expect(poolTab.textContent).toContain('310B / 190S');
    expect(poolTab.textContent).toContain('Pool Reserve Drop');
    expect(within(poolTab).getByLabelText('View PumpSwap pool on Solscan')).toBeTruthy();
    expect(within(poolTab).getByTestId('drain-ohlcv-sparkline')).toBeTruthy();
    expect(within(poolTab).getByTestId('drain-event-timeline-empty')).toBeTruthy();

    const drainWithEvents: DrainRadarResponse = {
      ...drainEmptyEvents,
      status: 'Liquidity Drained',
      isDrained: true,
      drainSeverity: 'CRITICAL',
      detectionMethod: 'liquidity_events',
      recentRemoveCount: 1,
      recentRemoveTotalUsd: 18500,
      events: [
        {
          txHash: '5x7k9mN2pQrStUvWxYz1234567890AbCdEfGhIjKlMnOpQrStUvWxYz',
          timestamp: '2026-12-03T11:30:00.000Z',
          type: 'remove',
          amountUsd: 18500,
        },
      ],
    };

    rerender(
      <TokenTracePanel
        token={SAMPLE_TOKEN}
        initialTab="pool"
        drainInspection={drainWithEvents}
        onClose={() => {}}
      />,
    );

    expect(poolTab.textContent).toContain('Liquidity Drained');
    expect(poolTab.textContent).toContain('-$18,500');
    expect(within(poolTab).getByTestId('drain-event-timeline')).toBeTruthy();
  });

  it('explains reserve drop without contradicting LP withdrawals when detectionMethod is reserve_delta', () => {
    const { container } = render(
      <LiquidityEventTimeline
        events={[]}
        detectionMethod="reserve_delta"
        isDrained={true}
        reserveDropPct={48.5}
      />,
    );

    expect(container.textContent).not.toContain('No abnormal LP withdrawals detected');
    expect(container.textContent).toContain('No per-tx LP event feed for this DEX');
    expect(container.textContent).toContain('48.5%');
  });

  it('uses balanced 3-col grid for 5 Exit Risk factors and 4-col grid for 4 factors in TokenTracePanel', () => {
    const baseFactors = [
      { id: 'gt_score' as const, label: 'GT', detail: '70/100', points: 0, maxPoints: 25, severity: 'ok' as const },
      { id: 'top_holders' as const, label: 'Holders', detail: '20%', points: 0, maxPoints: 25, severity: 'ok' as const },
      { id: 'mint_authority' as const, label: 'Mint', detail: 'Renounced', points: 0, maxPoints: 15, severity: 'ok' as const },
      { id: 'freeze_authority' as const, label: 'Freeze', detail: 'Renounced', points: 0, maxPoints: 15, severity: 'ok' as const },
      { id: 'pool_drain' as const, label: 'Drain', detail: 'Healthy', points: 0, maxPoints: 20, severity: 'ok' as const },
    ];

    const { rerender } = render(
      <TokenTracePanel
        token={{
          ...SAMPLE_TOKEN,
          exitRisk: {
            score: 0,
            level: 'LOW',
            label: 'Low Risk',
            provider: 'CoinGecko',
            factors: baseFactors,
          },
        }}
        onClose={() => {}}
      />,
    );

    const grid5 = screen.getByTestId('exit-risk-factors-grid');
    expect(grid5.className).toContain('lg:grid-cols-3');
    expect(grid5.className).not.toContain('lg:grid-cols-4');

    rerender(
      <TokenTracePanel
        token={{
          ...SAMPLE_TOKEN,
          exitRisk: {
            score: 0,
            level: 'LOW',
            label: 'Low Risk',
            provider: 'CoinGecko',
            factors: baseFactors.slice(0, 4),
          },
        }}
        onClose={() => {}}
      />,
    );

    const grid4 = screen.getByTestId('exit-risk-factors-grid');
    expect(grid4.className).toContain('lg:grid-cols-4');
  });

  it('does not show -$0 or No LP drain on reserve_delta drained pools and shows Unknown for unknown pool status in TokenTracePanel', () => {
    const reserveDeltaToken: TokenExitBreakdown = {
      ...SAMPLE_TOKEN,
      primaryPool: {
        ...SAMPLE_TOKEN.primaryPool!,
        status: 'Liquidity Drained',
        isDrained: true,
        drainSeverity: 'CRITICAL',
        recentRemoveUsd: 0,
        detectionMethod: 'reserve_delta',
        reserveDropPct: 52.3,
      },
    };

    const { rerender } = render(
      <TokenTracePanel
        token={reserveDeltaToken}
        initialTab="math"
        onClose={() => {}}
      />,
    );

    const mathTab = screen.getByTestId('trace-tab-math');
    expect(mathTab.textContent).not.toContain('-$0');
    expect(mathTab.textContent).toContain('52.3%');

    rerender(
      <TokenTracePanel
        key="pool-reserve-delta"
        token={reserveDeltaToken}
        initialTab="pool"
        onClose={() => {}}
      />,
    );
    const poolTab = screen.getByTestId('trace-tab-pool');
    expect(poolTab.textContent).toContain('Reserve drop (no LP feed)');
    expect(poolTab.textContent).not.toContain('No LP drain');

    const unknownPoolToken: TokenExitBreakdown = {
      ...SAMPLE_TOKEN,
      primaryPool: {
        ...SAMPLE_TOKEN.primaryPool!,
        status: 'Unknown',
        isDrained: false,
        drainSeverity: 'NONE',
        detectionMethod: 'none',
      },
    };
    rerender(
      <TokenTracePanel
        key="pool-unknown"
        token={unknownPoolToken}
        initialTab="pool"
        onClose={() => {}}
      />,
    );
    expect(screen.getByTestId('trace-tab-pool').textContent).toContain(
      'Drain Status: Unknown',
    );
    expect(screen.getByTestId('trace-tab-pool').textContent).not.toContain(
      'Pool Healthy',
    );
  });

  it('formats micro-cap prices without collapsing to $0.000000 and sorts unsorted OHLCV candles chronologically', () => {
    render(
      <OhlcvSparkline
        candles={[
          // Deliberately newest-first to verify chronological sorting
          { timestamp: 2000, open: 0.0000004, high: 0.0000005, low: 0.0000003, close: 0.0000004, volumeUsd: 1000 },
          { timestamp: 1000, open: 0.0000002, high: 0.0000003, low: 0.0000002, close: 0.0000002, volumeUsd: 1000 },
        ]}
      />,
    );

    const spark = screen.getByTestId('drain-ohlcv-sparkline');
    expect(spark.textContent).not.toContain('$0.000000');
    // Chronological: 0.0000002 -> 0.0000004 is +100.0%, NOT -50.0%
    expect(spark.textContent).toContain('+100.0%');
  });

  it('plots ExitImpactCurveChart X-axis proportionally to sellPct', () => {
    render(
      <ExitImpactCurveChart
        selectedSplits={4}
        paperValueUsd={10000}
        curve={[
          { sellPct: 10, rawAmount: '10', expectedOutUsd: 950, priceImpactPct: 0.05, routeAvailable: true },
          { sellPct: 25, rawAmount: '25', expectedOutUsd: 2200, priceImpactPct: 0.12, routeAvailable: true },
          { sellPct: 50, rawAmount: '50', expectedOutUsd: 4000, priceImpactPct: 0.2, routeAvailable: true },
          { sellPct: 75, rawAmount: '75', expectedOutUsd: 5250, priceImpactPct: 0.3, routeAvailable: true },
          { sellPct: 100, rawAmount: '100', expectedOutUsd: 6000, priceImpactPct: 0.4, routeAvailable: true },
        ]}
      />,
    );

    const chart = screen.getByTestId('exit-impact-curve');
    const circles = Array.from(chart.querySelectorAll('circle')).filter(
      (c) => c.getAttribute('fill') !== 'none',
    );
    expect(circles).toHaveLength(5);
    const xs = circles.map((c) => Number(c.getAttribute('cx')));
    const gap10to25 = xs[1] - xs[0];
    const gap25to50 = xs[2] - xs[1];
    // 15pp gap must be strictly narrower than 25pp gap (ratio 15/25 = 0.6)
    expect(gap10to25).toBeLessThan(gap25to50 * 0.7);
  });

  it('renders RoundTripCurveChart and updates LpDrainStressSlider across 25% / 50% / 75% and unavailable reserve states', () => {
    const report = getDemoTokenGuardReport(DEMO_MINT_ADDRESSES.FROGWIF, 5000)!;
    const onSelectBuyUsd = mock(() => {});

    render(
      <RoundTripCurveChart
        curve={report.curve}
        activeBuyUsd={report.buyUsd}
        maxSafeBuy={report.maxSafeBuy}
        onSelectBuyUsd={onSelectBuyUsd}
      />,
    );

    const rtChart = screen.getByTestId('round-trip-curve-chart');
    expect(rtChart.textContent).toContain('Round-Trip Cost');
    expect(screen.getByTestId('round-trip-curve-readout')).toBeTruthy();

    fireEvent.click(screen.getByTestId(`round-trip-node-${report.curve[0].buyUsd}`));
    expect(onSelectBuyUsd).toHaveBeenCalledWith(report.curve[0].buyUsd);

    const { rerender } = render(
      <LpDrainStressTester
        symbol={report.token.symbol}
        positionUsd={report.buyUsd}
        quote={report.quote}
        stressSummary={report.lpDrainStress}
      />,
    );

    expect(screen.getByTestId('lp-drain-stress-tester')).toBeTruthy();
    const reserveAt50 = screen.getByTestId('lp-drain-post-reserve').textContent;

    fireEvent.click(screen.getByTestId('lp-drain-preset-75'));
    const reserveAt75 = screen.getByTestId('lp-drain-post-reserve').textContent;
    expect(reserveAt75).not.toBe(reserveAt50);
    expect(screen.getByTestId('lp-drain-stress-tester').textContent).toContain('75%');

    // Continuous range slider from 0% to 90%
    fireEvent.change(screen.getByTestId('lp-drain-range'), {
      target: { value: '90' },
    });
    expect(screen.getByTestId('lp-drain-verdict-badge').textContent).toContain('90%');

    // ...in 1% steps, so any drain between the presets can be explored
    const range = screen.getByTestId('lp-drain-range') as HTMLInputElement;
    expect(range.step).toBe('1');
    fireEvent.change(range, { target: { value: '37' } });
    expect(screen.getByTestId('lp-drain-verdict-badge').textContent).toContain('37%');

    rerender(
      <LpDrainStressTester
        symbol={report.token.symbol}
        positionUsd={report.buyUsd}
        quote={report.quote}
        stressSummary={{
          available: false,
          baselineReserveUsd: 0,
          presets: [],
          unavailableReason: 'No pool reserve returned.',
        }}
      />,
    );

    expect(screen.getByTestId('lp-drain-stress-unavailable').textContent).toContain(
      'Pool depth unavailable for stress test',
    );
  });
});
