import { describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen, within } from '@testing-library/react';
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
    summaryLabel: 'Rút thanh khoản gần đây',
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

  it('displays Liquidity Drained, Rút thanh khoản gần đây, DEX, and pool liquidity', () => {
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
    expect(within(row).getByText(/Rút thanh khoản gần đây/)).toBeTruthy();
    expect(within(row).getByText('Impact -58.4%')).toBeTruthy();
  });

  it('never hides trapped tokens, renders Trapped / No Route + Kẹt thanh khoản + $0 Real Exit, and disables swaps', () => {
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
    expect(within(row).getByText('Kẹt thanh khoản')).toBeTruthy();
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
});
