import { describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { type TokenExitBreakdown, USDC_MINT } from '@/lib/types';
import { TokenExitTable } from '@/components/TokenExitTable';

const LIQUID_USDC: TokenExitBreakdown = {
  mint: USDC_MINT,
  symbol: 'USDC',
  name: 'USD Coin',
  tokenProgram: 'spl-token',
  decimals: 6,
  rawBalance: '1500000000',
  uiBalance: 1500,
  spotPriceUsd: 1,
  paperValueUsd: 1500,
  realExitValueUsd: 1500,
  lossUsd: 0,
  haircutPct: 0,
  priceImpactPct: 0,
  routeFound: true,
  status: 'LIQUID',
  statusLabel: 'Liquid',
};

const DRAINED_MEME: TokenExitBreakdown = {
  mint: 'MemeDrain1111111111111111111111111111111111',
  symbol: 'RUGX',
  name: 'Rugged Meme',
  tokenProgram: 'spl-token',
  decimals: 6,
  rawBalance: '500000000000',
  uiBalance: 500000,
  spotPriceUsd: 0.01,
  paperValueUsd: 5000,
  realExitValueUsd: 2100,
  lossUsd: 2900,
  haircutPct: 58,
  priceImpactPct: 0.584,
  routeFound: true,
  status: 'HIGH_IMPACT',
  statusLabel: 'High Impact',
  primaryPool: {
    poolAddress: 'PoolPumpSwap1111111111111111111111111111111',
    dex: 'PumpSwap',
    reserveInUsd: 12000,
    volume24hUsd: 45000,
    status: 'Liquidity Drained',
    isDrained: true,
    drainSeverity: 'CRITICAL',
    recentRemoveUsd: 18500,
    detectionMethod: 'liquidity_events',
    summaryLabel: 'Recently Drained',
  },
};

const TRAPPED_TOKEN: TokenExitBreakdown = {
  mint: 'Trapped111111111111111111111111111111111111',
  symbol: 'TRAP',
  name: 'Trapped Token',
  tokenProgram: 'token-2022',
  decimals: 9,
  rawBalance: '1000000000000',
  uiBalance: 1000,
  spotPriceUsd: 8,
  paperValueUsd: 8000,
  realExitValueUsd: 0,
  lossUsd: 8000,
  haircutPct: 100,
  priceImpactPct: 0.99,
  routeFound: false,
  status: 'ILLIQUID_TRAPPED',
  statusLabel: 'Trapped / No Route',
  primaryPool: {
    poolAddress: 'PoolMeteora11111111111111111111111111111111',
    dex: 'Meteora DAMM v2',
    reserveInUsd: 250,
    volume24hUsd: 0,
    status: 'Healthy',
    isDrained: false,
    drainSeverity: 'NONE',
    recentRemoveUsd: 0,
    detectionMethod: 'liquidity_events',
  },
};

describe('TokenExitTable', () => {
  it('renders 5 columns and sorts rows by USD haircut descending by default', () => {
    render(
      <TokenExitTable
        tokens={[LIQUID_USDC, DRAINED_MEME, TRAPPED_TOKEN]}
        onSelectSmartSplit={() => {}}
        onSelectExitNow={() => {}}
      />,
    );

    expect(screen.getByText('Token & Balance')).toBeTruthy();
    expect(screen.getByText('Paper vs. Exit')).toBeTruthy();
    expect(screen.getByText('Pool & Drain Status')).toBeTruthy();
    expect(screen.getByText('Liquidity Status')).toBeTruthy();
    expect(screen.getByText('Actions')).toBeTruthy();

    const rows = screen.getAllByTestId(/^token-row-/);
    expect(rows.length).toBe(3);
    // Highest lossUsd ($8,000 TRAPPED_TOKEN) -> $2,900 DRAINED_MEME -> $0 LIQUID_USDC
    expect(rows[0].getAttribute('data-testid')).toBe(
      `token-row-${TRAPPED_TOKEN.mint}`,
    );
    expect(rows[1].getAttribute('data-testid')).toBe(
      `token-row-${DRAINED_MEME.mint}`,
    );
    expect(rows[2].getAttribute('data-testid')).toBe(
      `token-row-${LIQUID_USDC.mint}`,
    );
  });

  it('displays Liquidity Drained, Recently Drained, DEX, and pool liquidity', () => {
    render(
      <TokenExitTable
        tokens={[DRAINED_MEME]}
        onSelectSmartSplit={() => {}}
        onSelectExitNow={() => {}}
      />,
    );

    const row = screen.getByTestId(`token-row-${DRAINED_MEME.mint}`);
    expect(within(row).getByText('PumpSwap')).toBeTruthy();
    expect(within(row).getByText('Liquidity: $12,000')).toBeTruthy();
    expect(within(row).getByText('Liquidity Drained')).toBeTruthy();
    expect(within(row).getByText(/Recently Drained/)).toBeTruthy();
    expect(within(row).getByText('Impact -58.4%')).toBeTruthy();
  });

  it('never hides trapped tokens, renders Trapped / No Route + $0 Real Exit, and disables swaps', () => {
    const onSmartSplit = mock(() => {});
    const onExitNow = mock(() => {});

    render(
      <TokenExitTable
        tokens={[TRAPPED_TOKEN]}
        onSelectSmartSplit={onSmartSplit}
        onSelectExitNow={onExitNow}
      />,
    );

    const row = screen.getByTestId(`token-row-${TRAPPED_TOKEN.mint}`);
    expect(within(row).getByText('Trapped / No Route')).toBeTruthy();
    expect(within(row).getByText('$0 Real Exit')).toBeTruthy();

    const splitBtn = within(row).getByRole('button', {
      name: 'Smart Split',
    }) as HTMLButtonElement;
    const exitBtn = within(row).getByRole('button', {
      name: 'Exit Now',
    }) as HTMLButtonElement;
    expect(splitBtn.disabled).toBe(true);
    expect(exitBtn.disabled).toBe(true);

    fireEvent.click(splitBtn);
    fireEvent.click(exitBtn);
    expect(onSmartSplit).toHaveBeenCalledTimes(0);
    expect(onExitNow).toHaveBeenCalledTimes(0);
  });

  it('fires Smart Split, Exit Now, and Drain Radar callbacks on actionable tokens', () => {
    const onSmartSplit = mock(() => {});
    const onExitNow = mock(() => {});
    const onInspectDrain = mock(() => {});

    render(
      <TokenExitTable
        tokens={[DRAINED_MEME]}
        onSelectSmartSplit={onSmartSplit}
        onSelectExitNow={onExitNow}
        onInspectDrain={onInspectDrain}
      />,
    );

    const row = screen.getByTestId(`token-row-${DRAINED_MEME.mint}`);
    fireEvent.click(within(row).getByRole('button', { name: 'Smart Split' }));
    fireEvent.click(within(row).getByRole('button', { name: 'Exit Now' }));
    fireEvent.click(within(row).getByRole('button', { name: 'Drain Radar' }));

    expect(onSmartSplit).toHaveBeenCalledWith(DRAINED_MEME);
    expect(onExitNow).toHaveBeenCalledWith(DRAINED_MEME);
    expect(onInspectDrain).toHaveBeenCalledWith(
      DRAINED_MEME,
      DRAINED_MEME.primaryPool,
    );
  });

  it('renders empty-wallet notice and skeleton states cleanly', () => {
    const { rerender } = render(
      <TokenExitTable
        tokens={[]}
        isLoading={true}
        onSelectSmartSplit={() => {}}
        onSelectExitNow={() => {}}
      />,
    );
    expect(screen.getByTestId('token-table-skeleton')).toBeTruthy();

    rerender(
      <TokenExitTable
        tokens={[]}
        isLoading={false}
        onSelectSmartSplit={() => {}}
        onSelectExitNow={() => {}}
      />,
    );
    expect(screen.getByTestId('empty-wallet-notice')).toBeTruthy();
    expect(
      screen.getByText('No fungible tokens found in this wallet'),
    ).toBeTruthy();
  });

  it('filters tokens by chip counts and resets from no-match state', () => {
    const { rerender } = render(
      <TokenExitTable
        tokens={[LIQUID_USDC, DRAINED_MEME, TRAPPED_TOKEN]}
        onSelectSmartSplit={() => {}}
        onSelectExitNow={() => {}}
      />,
    );

    expect(screen.getByTestId('filter-chip-all').textContent).toContain('3');
    expect(screen.getByTestId('filter-chip-trapped').textContent).toContain('1');
    expect(screen.getByTestId('filter-chip-drained').textContent).toContain('1');
    expect(screen.getByTestId('filter-chip-healthy').textContent).toContain('1');

    fireEvent.click(screen.getByTestId('filter-chip-trapped'));
    let rows = screen.getAllByTestId(/^token-row-/);
    expect(rows.length).toBe(1);
    expect(rows[0].getAttribute('data-testid')).toBe(
      `token-row-${TRAPPED_TOKEN.mint}`,
    );

    fireEvent.click(screen.getByTestId('filter-chip-drained'));
    rows = screen.getAllByTestId(/^token-row-/);
    expect(rows.length).toBe(1);
    expect(rows[0].getAttribute('data-testid')).toBe(
      `token-row-${DRAINED_MEME.mint}`,
    );

    // No-match state when filtering to drained on a wallet with only healthy tokens
    rerender(
      <TokenExitTable
        tokens={[LIQUID_USDC]}
        onSelectSmartSplit={() => {}}
        onSelectExitNow={() => {}}
      />,
    );
    fireEvent.click(screen.getByTestId('filter-chip-drained'));
    expect(screen.getByTestId('filter-empty-state')).toBeTruthy();

    fireEvent.click(screen.getByTestId('filter-empty-reset'));
    expect(screen.getByTestId(`token-row-${LIQUID_USDC.mint}`)).toBeTruthy();
  });

  it('toggles sort direction on Price Impact header and exposes aria-sort', () => {
    render(
      <TokenExitTable
        tokens={[LIQUID_USDC, DRAINED_MEME, TRAPPED_TOKEN]}
        onSelectSmartSplit={() => {}}
        onSelectExitNow={() => {}}
      />,
    );

    const priceImpactBtn = screen.getByRole('button', {
      name: /^Price Impact$/,
    });
    const colHeader = priceImpactBtn.closest('th');
    expect(colHeader).toBeTruthy();

    // First click -> descending (0.99 TRAP -> 0.584 MEME -> 0 USDC)
    fireEvent.click(priceImpactBtn);
    expect(colHeader?.getAttribute('aria-sort')).toBe('descending');
    let rows = screen.getAllByTestId(/^token-row-/);
    expect(rows[0].getAttribute('data-testid')).toBe(
      `token-row-${TRAPPED_TOKEN.mint}`,
    );
    expect(rows[2].getAttribute('data-testid')).toBe(
      `token-row-${LIQUID_USDC.mint}`,
    );

    // Second click -> ascending (0 USDC -> 0.584 MEME -> 0.99 TRAP)
    fireEvent.click(priceImpactBtn);
    expect(colHeader?.getAttribute('aria-sort')).toBe('ascending');
    rows = screen.getAllByTestId(/^token-row-/);
    expect(rows[0].getAttribute('data-testid')).toBe(
      `token-row-${LIQUID_USDC.mint}`,
    );
    expect(rows[2].getAttribute('data-testid')).toBe(
      `token-row-${TRAPPED_TOKEN.mint}`,
    );
  });

  it('exposes accessible Paper vs. Exit sort buttons with aria-pressed and clears col 2 aria-sort when sorting by Token & Balance', () => {
    render(
      <TokenExitTable
        tokens={[LIQUID_USDC, DRAINED_MEME, TRAPPED_TOKEN]}
        onSelectSmartSplit={() => {}}
        onSelectExitNow={() => {}}
      />,
    );

    const paperBtn = screen.getByRole('button', { name: /^Paper Value$/ });
    const exitBtn = screen.getByRole('button', { name: /^Real Exit Value$/ });
    const haircutBtn = screen.getByRole('button', { name: /^Haircut$/ });
    const impactBtn = screen.getByRole('button', { name: /^Price Impact$/ });
    const col2Header = haircutBtn.closest('th');

    expect(col2Header).toBeTruthy();
    expect(paperBtn.closest('th')).toBe(col2Header);
    expect(exitBtn.closest('th')).toBe(col2Header);
    expect(impactBtn.closest('th')).toBe(col2Header);

    // Default sort is Haircut descending
    expect(haircutBtn.getAttribute('aria-pressed')).toBe('true');
    expect(paperBtn.getAttribute('aria-pressed')).toBe('false');
    expect(exitBtn.getAttribute('aria-pressed')).toBe('false');
    expect(impactBtn.getAttribute('aria-pressed')).toBe('false');
    expect(col2Header?.getAttribute('aria-sort')).toBe('descending');

    // Activate Real Exit Value -> updates aria-pressed
    fireEvent.click(exitBtn);
    expect(exitBtn.getAttribute('aria-pressed')).toBe('true');
    expect(haircutBtn.getAttribute('aria-pressed')).toBe('false');
    expect(col2Header?.getAttribute('aria-sort')).toBe('descending');

    // Activate Paper Value -> updates aria-pressed
    fireEvent.click(paperBtn);
    expect(paperBtn.getAttribute('aria-pressed')).toBe('true');
    expect(exitBtn.getAttribute('aria-pressed')).toBe('false');

    // Sort by Token & Balance -> clears Col 2 aria-sort to 'none'
    const symbolBtn = screen.getByRole('button', { name: /Token & Balance/ });
    const col1Header = symbolBtn.closest('th');
    fireEvent.click(symbolBtn);
    expect(col1Header?.getAttribute('aria-sort')).toBe('ascending');
    expect(col2Header?.getAttribute('aria-sort')).toBe('none');
    expect(paperBtn.getAttribute('aria-pressed')).toBe('false');
  });

  it('renders mobile stacked cards with trapped/drained badges and action buttons', () => {
    render(
      <TokenExitTable
        tokens={[DRAINED_MEME, TRAPPED_TOKEN]}
        onSelectSmartSplit={() => {}}
        onSelectExitNow={() => {}}
      />,
    );

    const drainedCard = screen.getByTestId(`token-card-${DRAINED_MEME.mint}`);
    expect(within(drainedCard).getByText('Liquidity Drained')).toBeTruthy();
    expect(
      within(drainedCard).getByRole('button', { name: 'Smart Split' }),
    ).toBeTruthy();
    expect(
      within(drainedCard).getByRole('button', { name: 'Exit Now' }),
    ).toBeTruthy();

    const trappedCard = screen.getByTestId(`token-card-${TRAPPED_TOKEN.mint}`);
    expect(within(trappedCard).getByText('Trapped / No Route')).toBeTruthy();
    const trappedSplit = within(trappedCard).getByRole('button', {
      name: 'Smart Split',
    }) as HTMLButtonElement;
    expect(trappedSplit.disabled).toBe(true);
  });

  it('expands inline Drain Radar detail under matching row and collapses on close', async () => {
    const onCloseDrain = mock(() => {});
    const drainDetail = {
      poolAddress: DRAINED_MEME.primaryPool!.poolAddress,
      dex: 'PumpSwap',
      status: 'Liquidity Drained' as const,
      isDrained: true,
      drainSeverity: 'CRITICAL' as const,
      detectionMethod: 'liquidity_events' as const,
      reserveInUsd: 12000,
      reserveUsd: 12000,
      volume24hUsd: 45000,
      recentRemoveCount: 3,
      recentRemoveTotalUsd: 18500,
      events: [
        {
          txHash: 'demoRem1',
          timestamp: '2026-12-03T00:00:00.000Z',
          type: 'remove' as const,
          amountUsd: 18500,
        },
      ],
      poolCreatedAt: '2026-12-01T00:00:00.000Z',
      priceChange24hPct: -48.5,
      txns24hBuys: 20,
      txns24hSells: 180,
      ohlcv24h: [
        { timestamp: 1764720000000, open: 0.01, high: 0.011, low: 0.008, close: 0.009, volumeUsd: 10000 },
        { timestamp: 1764723600000, open: 0.009, high: 0.009, low: 0.004, close: 0.005, volumeUsd: 15000 },
      ],
      cacheHit: false,
      checkedAt: '2026-12-03T00:00:00.000Z',
    };

    const { rerender } = render(
      <TokenExitTable
        tokens={[DRAINED_MEME]}
        onSelectSmartSplit={() => {}}
        onSelectExitNow={() => {}}
        drainInspection={drainDetail}
        onCloseDrain={onCloseDrain}
      />,
    );

    const detail = screen.getByTestId('drain-radar-detail');
    expect(detail.textContent).toContain('$12,000');
    expect(detail.textContent).toContain('$45,000');
    expect(detail.textContent).toContain('3 ($18,500)');
    expect(detail.textContent).toContain('liquidity_events');
    expect(within(detail).getByTestId('drain-pool-signals')).toBeTruthy();
    expect(within(detail).getByTestId('drain-ohlcv-sparkline')).toBeTruthy();
    expect(within(detail).getByTestId('drain-event-timeline')).toBeTruthy();
    expect(screen.getAllByTestId('row-impact-sparkline').length).toBeGreaterThan(0);

    const closeButtons = screen.getAllByRole('button', {
      name: 'Close drain radar detail',
    });
    fireEvent.click(closeButtons[0]);
    expect(onCloseDrain).toHaveBeenCalledTimes(1);

    rerender(
      <TokenExitTable
        tokens={[DRAINED_MEME]}
        onSelectSmartSplit={() => {}}
        onSelectExitNow={() => {}}
        drainInspection={null}
        onCloseDrain={onCloseDrain}
      />,
    );
    await waitFor(() => {
      expect(screen.queryByTestId('drain-radar-detail')).toBeNull();
    });
  });

  it('filters tokens by search input and expands inline Visual Trace panel', () => {
    render(
      <TokenExitTable
        tokens={[LIQUID_USDC, DRAINED_MEME, TRAPPED_TOKEN]}
        onSelectSmartSplit={() => {}}
        onSelectExitNow={() => {}}
      />,
    );

    const searchInput = screen.getByTestId('token-search-input');
    fireEvent.change(searchInput, { target: { value: 'RUGX' } });

    const rows = screen.getAllByTestId(/^token-row-/);
    expect(rows.length).toBe(1);
    expect(rows[0].getAttribute('data-testid')).toBe(
      `token-row-${DRAINED_MEME.mint}`,
    );

    fireEvent.click(screen.getByTestId(`trace-btn-${DRAINED_MEME.mint}`));
    expect(
      screen.getAllByTestId(`token-trace-panel-${DRAINED_MEME.mint}`).length,
    ).toBeGreaterThan(0);
  });

  it('elevates Exit Now and shows Exit now recommended for drained or collapsing rows while keeping Split recommended for healthy high-impact rows', () => {
    const healthyHighImpact: TokenExitBreakdown = {
      mint: 'HealthyHigh11111111111111111111111111111111',
      symbol: 'HIGH',
      name: 'High Impact Token',
      tokenProgram: 'spl-token',
      decimals: 6,
      rawBalance: '500000000000',
      uiBalance: 500000,
      spotPriceUsd: 0.01,
      paperValueUsd: 5000,
      realExitValueUsd: 3250,
      lossUsd: 1750,
      haircutPct: 35,
      priceImpactPct: 0.35,
      routeFound: true,
      status: 'HIGH_IMPACT',
      statusLabel: 'High Price Impact',
      primaryPool: {
        poolAddress: 'PoolHigh11111111111111111111111111111111111',
        dex: 'PumpSwap',
        reserveInUsd: 24000,
        volume24hUsd: 80000,
        status: 'Healthy',
        isDrained: false,
        drainSeverity: 'NONE',
        recentRemoveUsd: 0,
        detectionMethod: 'liquidity_events',
        isPriceCollapsed: false,
      },
    };

    const collapsedToken: TokenExitBreakdown = {
      ...healthyHighImpact,
      mint: 'Collapsed11111111111111111111111111111111111',
      symbol: 'DROP',
      lossUsd: 2500,
      primaryPool: {
        ...healthyHighImpact.primaryPool!,
        poolAddress: 'PoolDrop11111111111111111111111111111111111',
        isPriceCollapsed: true,
        priceCollapseSeverity: 'CRITICAL',
        priceDrop24hPct: 72.4,
      },
    };

    render(
      <TokenExitTable
        tokens={[DRAINED_MEME, collapsedToken, healthyHighImpact]}
        onSelectSmartSplit={() => {}}
        onSelectExitNow={() => {}}
      />,
    );

    const drainedRow = screen.getByTestId(`token-row-${DRAINED_MEME.mint}`);
    expect(within(drainedRow).getByText('Exit now recommended')).toBeTruthy();
    expect(within(drainedRow).queryByText('Split recommended')).toBeNull();
    expect(
      within(drainedRow).getByRole('button', { name: 'Exit Now' }).className,
    ).toContain('border-loss');
    expect(
      within(drainedRow).getByRole('button', { name: 'Smart Split' }).className,
    ).toContain('text-fg-muted');

    const collapsedRow = screen.getByTestId(`token-row-${collapsedToken.mint}`);
    expect(within(collapsedRow).getByText('Exit now recommended')).toBeTruthy();
    expect(
      within(collapsedRow).getByRole('button', { name: 'Exit Now' }).className,
    ).toContain('border-loss');

    const healthyRow = screen.getByTestId(
      `token-row-${healthyHighImpact.mint}`,
    );
    expect(within(healthyRow).getByText('Split recommended')).toBeTruthy();
    const highImpactBadge = within(healthyRow).getByText('High Impact');
    expect(highImpactBadge.className).toContain('whitespace-nowrap');
    expect(
      within(healthyRow).getByRole('button', { name: 'Smart Split' }).className,
    ).toContain('border-accent');
  });

  it('colors healthy <5% price impact in green (text-gain) and sets id on mobile cards', () => {
    const lowImpactToken: TokenExitBreakdown = {
      ...LIQUID_USDC,
      mint: 'LowImp1111111111111111111111111111111111111',
      symbol: 'LOWI',
      priceImpactPct: 0.012, // 1.2%
    };

    render(
      <TokenExitTable
        tokens={[lowImpactToken]}
        onSelectSmartSplit={() => {}}
        onSelectExitNow={() => {}}
      />,
    );

    const row = screen.getByTestId(`token-row-${lowImpactToken.mint}`);
    const impactLabel = within(row).getByText('Impact -1.2%');
    expect(impactLabel.className).toContain('text-gain');
    expect(impactLabel.className).not.toContain('text-warn');

    const mobileCard = screen.getByTestId(`token-card-${lowImpactToken.mint}`);
    expect(mobileCard.getAttribute('id')).toBe(`token-card-${lowImpactToken.mint}`);
  });

  it('renders color-coded Recoverable-% micro-bars and token report links to /token/[mint]', () => {
    const moderateHaircutToken: TokenExitBreakdown = {
      ...DRAINED_MEME,
      mint: 'Moderate11111111111111111111111111111111111',
      symbol: 'MODX',
      paperValueUsd: 1000,
      realExitValueUsd: 750,
      lossUsd: 250,
      haircutPct: 25,
      priceImpactPct: 0.25,
      primaryPool: {
        ...DRAINED_MEME.primaryPool!,
        isDrained: false,
        drainSeverity: 'NONE',
        status: 'Healthy',
      },
    };

    render(
      <TokenExitTable
        tokens={[LIQUID_USDC, moderateHaircutToken, DRAINED_MEME, TRAPPED_TOKEN]}
        onSelectSmartSplit={() => {}}
        onSelectExitNow={() => {}}
      />,
    );

    // Recoverable-% micro-bars color-coded by recovery ratio
    const usdcBar = screen.getByTestId(`recoverable-bar-${LIQUID_USDC.mint}`);
    expect(usdcBar.textContent).toContain('100%');
    expect(usdcBar.innerHTML).toContain('bg-gain');

    const modBar = screen.getByTestId(`recoverable-bar-${moderateHaircutToken.mint}`);
    expect(modBar.textContent).toContain('75%');
    expect(modBar.innerHTML).toContain('bg-warn');

    const trappedBar = screen.getByTestId(`recoverable-bar-${TRAPPED_TOKEN.mint}`);
    expect(trappedBar.textContent).toContain('0%');
    expect(trappedBar.innerHTML).toContain('bg-loss');

    // Token symbol links directly to /token/[mint]
    const reportLink = screen.getByTestId(
      `token-report-link-${DRAINED_MEME.mint}`,
    ) as HTMLAnchorElement;
    expect(reportLink.getAttribute('href')).toBe(`/token/${DRAINED_MEME.mint}`);
    expect(reportLink.textContent).toContain('RUGX');
  });
});
