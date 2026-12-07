import { describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import {
  WalletContext,
  type WalletContextState,
} from '@solana/wallet-adapter-react';
import { WalletModalContext } from '@solana/wallet-adapter-react-ui';
import { PublicKey } from '@solana/web3.js';
import {
  DEMO_WALLET_PRESETS,
  type PortfolioExitValueResponse,
} from '@/lib/types';
import { truncateAddress } from '@/components/ui/Address';
import { WowHeroCards } from '@/components/WowHeroCards';

function makeWalletContext(
  overrides: Partial<WalletContextState> = {},
): WalletContextState {
  return {
    autoConnect: false,
    wallets: [],
    wallet: null,
    publicKey: null,
    connecting: false,
    connected: false,
    disconnecting: false,
    select: () => {},
    connect: async () => {},
    disconnect: async () => {},
    sendTransaction: async () => 'mock-sig',
    signTransaction: undefined,
    signAllTransactions: undefined,
    signMessage: undefined,
    signIn: undefined,
    ...overrides,
  };
}

function renderWithWallet(
  ui: ReactNode,
  walletOverrides: Partial<WalletContextState> = {},
) {
  return render(
    <WalletContext.Provider value={makeWalletContext(walletOverrides)}>
      <WalletModalContext.Provider
        value={{ visible: false, setVisible: () => {} }}
      >
        {ui}
      </WalletModalContext.Provider>
    </WalletContext.Provider>,
  );
}

function makePortfolio(
  overrides: Partial<PortfolioExitValueResponse> = {},
): PortfolioExitValueResponse {
  return {
    walletAddress: DEMO_WALLET_PRESETS[0].address,
    scannedAt: '2026-12-02T12:00:00.000Z',
    cacheHit: true,
    degradedCache: false,
    totalPaperValueUsd: 12400,
    totalRealExitValueUsd: 4100,
    totalLossUsd: 8300,
    liquidityHaircutPct: 66.93548,
    totalFungibleTokensFound: 3,
    analyzedTokenCount: 3,
    truncated: false,
    tokens: [],
    ...overrides,
  };
}

describe('WowHeroCards', () => {
  it('renders Tier 1 wallet input, Connect Wallet trigger, and Mainnet Wallet address buttons without Demo text', () => {
    const onScan = mock(() => {});
    const onSelectDemo = mock(() => {});
    const onChange = mock(() => {});

    renderWithWallet(
      <WowHeroCards
        walletInput=""
        onWalletInputChange={onChange}
        onScan={onScan}
        onSelectDemo={onSelectDemo}
        portfolio={null}
        isLoading={false}
      />,
    );

    expect(screen.getByLabelText('Solana wallet address')).toBeTruthy();
    expect(screen.getByText('Connect Wallet')).toBeTruthy();
    expect(screen.getByText('Mainnet Wallets:')).toBeTruthy();
    expect(screen.queryByText(/Demo Wallets/i)).toBeNull();
    for (const preset of DEMO_WALLET_PRESETS) {
      const btn = screen.getByRole('button', {
        name: truncateAddress(preset.address),
      });
      expect(btn).toBeTruthy();
      expect(btn.getAttribute('title')).toBe(preset.address);
    }
  });

  it('submits read-only pasted wallet address and triggers mainnet wallet quick-switch click', () => {
    const onScan = mock(() => {});
    const onSelectDemo = mock(() => {});
    const onChange = mock(() => {});

    renderWithWallet(
      <WowHeroCards
        walletInput="  F63Dkgwhge5QwjbFiZ9cNKvyRvX4UhY9DVWvPQaPeSfw  "
        onWalletInputChange={onChange}
        onScan={onScan}
        onSelectDemo={onSelectDemo}
        portfolio={null}
        isLoading={false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Scan Exit Value' }));
    expect(onScan).toHaveBeenCalledTimes(1);
    expect(onScan).toHaveBeenCalledWith(
      'F63Dkgwhge5QwjbFiZ9cNKvyRvX4UhY9DVWvPQaPeSfw',
    );

    fireEvent.click(
      screen.getByRole('button', {
        name: truncateAddress(DEMO_WALLET_PRESETS[1].address),
      }),
    );
    expect(onChange).toHaveBeenCalledWith(DEMO_WALLET_PRESETS[1].address);
    expect(onSelectDemo).toHaveBeenCalledWith(DEMO_WALLET_PRESETS[1]);
  });

  it('renders Tier 2 contrasting Hero Cards with English labels and -$X (-Y% Liquidity Haircut) badge', () => {
    renderWithWallet(
      <WowHeroCards
        walletInput={DEMO_WALLET_PRESETS[0].address}
        onWalletInputChange={() => {}}
        onScan={() => {}}
        onSelectDemo={() => {}}
        portfolio={makePortfolio()}
        isLoading={false}
      />,
    );

    expect(screen.getByText('Paper Value')).toBeTruthy();
    expect(screen.getByText('$12,400')).toBeTruthy();

    expect(screen.getByText('Real Exit Value')).toBeTruthy();
    expect(screen.getByText('$4,100')).toBeTruthy();

    expect(screen.getByTestId('haircut-badge').textContent).toContain(
      '-$8,300 (-66.9% Liquidity Haircut)',
    );
    expect(screen.getByText('Real Exit vs. Liquidity Haircut')).toBeTruthy();

    const realCard = screen.getByTestId('real-exit-card');
    expect(realCard.className).toContain('border-loss');
  });

  it('renders $0 (0% Liquidity Haircut) safely when Paper Value === 0 without NaN', () => {
    renderWithWallet(
      <WowHeroCards
        walletInput={DEMO_WALLET_PRESETS[2].address}
        onWalletInputChange={() => {}}
        onScan={() => {}}
        onSelectDemo={() => {}}
        portfolio={makePortfolio({
          totalPaperValueUsd: 0,
          totalRealExitValueUsd: 0,
          totalLossUsd: 0,
          liquidityHaircutPct: 0,
        })}
        isLoading={false}
      />,
    );

    const badgeText = screen.getByTestId('haircut-badge').textContent ?? '';
    expect(badgeText).toBe('$0 (0% Liquidity Haircut)');
    expect(badgeText).not.toContain('NaN');
    expect(screen.getByTestId('real-exit-card').className).toContain(
      'border-gain',
    );
  });

  it('renders KPI counts, scan freshness indicator, and refresh callback', () => {
    const onRefresh = mock(() => {});
    const scannedAt = new Date(Date.now() - 20_000).toISOString();

    renderWithWallet(
      <WowHeroCards
        walletInput={DEMO_WALLET_PRESETS[0].address}
        onWalletInputChange={() => {}}
        onScan={() => {}}
        onSelectDemo={() => {}}
        onRefresh={onRefresh}
        portfolio={makePortfolio({
          scannedAt,
          cacheHit: true,
          analyzedTokenCount: 3,
          tokens: [
            {
              mint: 'MintA11111111111111111111111111111111111111',
              symbol: 'TRAP',
              name: 'Trapped',
              tokenProgram: 'spl-token',
              decimals: 6,
              rawBalance: '100',
              uiBalance: 1,
              spotPriceUsd: 1,
              paperValueUsd: 1,
              realExitValueUsd: 0,
              lossUsd: 1,
              haircutPct: 100,
              priceImpactPct: 1,
              routeFound: false,
              status: 'ILLIQUID_TRAPPED',
              statusLabel: 'Trapped / No Route',
              primaryPool: {
                poolAddress: 'PoolA11111111111111111111111111111111111111',
                dex: 'PumpSwap',
                reserveInUsd: 100,
                volume24hUsd: 0,
                isDrained: true,
                drainSeverity: 'CRITICAL',
                recentRemoveUsd: 1000,
                detectionMethod: 'liquidity_events',
              },
            },
          ],
        })}
        isLoading={false}
      />,
    );

    expect(screen.getByTestId('kpi-scanned-count').textContent).toBe('3');
    expect(screen.getByTestId('kpi-trapped-count').textContent).toBe('1');
    expect(screen.getByTestId('kpi-drained-count').textContent).toBe('1');

    const freshness = screen.getByTestId('scan-freshness');
    expect(freshness.textContent).toContain('Cached');
    expect(freshness.textContent).toMatch(/Scanned (20s|19s|21s) ago/);

    fireEvent.click(
      screen.getByRole('button', { name: 'Refresh portfolio scan' }),
    );
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('renders skeleton placeholders while loading initial portfolio', () => {
    renderWithWallet(
      <WowHeroCards
        walletInput={DEMO_WALLET_PRESETS[0].address}
        onWalletInputChange={() => {}}
        onScan={() => {}}
        onSelectDemo={() => {}}
        portfolio={null}
        isLoading={true}
      />,
    );

    expect(screen.getByTestId('hero-skeleton')).toBeTruthy();
  });

  it('allows scanning connected Solana wallet directly', () => {
    const onScan = mock(() => {});
    const onChange = mock(() => {});
    const pubkey = new PublicKey(DEMO_WALLET_PRESETS[0].address);

    renderWithWallet(
      <WowHeroCards
        walletInput=""
        onWalletInputChange={onChange}
        onScan={onScan}
        onSelectDemo={() => {}}
        portfolio={null}
        isLoading={false}
      />,
      {
        connected: true,
        publicKey: pubkey,
      },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Scan Connected' }));
    expect(onChange).toHaveBeenCalledWith(pubkey.toBase58());
    expect(onScan).toHaveBeenCalledWith(pubkey.toBase58());
  });

  it('renders Simulated Demo badge and Share Report controls (Share Link, X, PNG)', () => {
    renderWithWallet(
      <WowHeroCards
        walletInput={DEMO_WALLET_PRESETS[0].address}
        onWalletInputChange={() => {}}
        onScan={() => {}}
        onSelectDemo={() => {}}
        portfolio={makePortfolio({ dataSource: 'demo_fallback' })}
        isLoading={false}
      />,
    );

    expect(screen.getByTestId('data-source-badge').textContent).toContain(
      'Simulated Demo',
    );
    const brandLink = screen.getByRole('link', { name: /Treefrog/i });
    expect(brandLink.getAttribute('href')).toBe('/');

    const shareControls = screen.getByTestId('share-report-controls');
    expect(shareControls).toBeTruthy();
    expect(screen.getByTestId('share-copy-link')).toBeTruthy();
    const xLink = screen.getByTestId('share-on-x') as HTMLAnchorElement;
    expect(xLink.href).toContain('https://x.com/intent/tweet');
    expect(xLink.href).toContain(
      encodeURIComponent(`/wallet/${DEMO_WALLET_PRESETS[0].address}`),
    );
    const pngLink = screen.getByTestId('share-download-png') as HTMLAnchorElement;
    expect(pngLink.getAttribute('href')).toContain(
      `/api/og?wallet=${DEMO_WALLET_PRESETS[0].address}&download=1`,
    );
    expect(screen.getByTestId('export-audit-csv')).toBeTruthy();
    expect(screen.getByTestId('export-audit-json')).toBeTruthy();
  });

  it('toggles Portfolio Math Receipt and renders custom Recent Wallets bar', () => {
    const onScan = mock(() => {});
    const onClear = mock(() => {});

    renderWithWallet(
      <WowHeroCards
        walletInput=""
        onWalletInputChange={() => {}}
        onScan={onScan}
        onSelectDemo={() => {}}
        recentWallets={[
          {
            address: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin',
            grade: 'B',
            scannedAt: '2026-12-03T12:00:00.000Z',
          },
        ]}
        onClearRecentWallets={onClear}
        portfolio={makePortfolio({
          tokens: [
            {
              mint: 'MintA11111111111111111111111111111111111111',
              symbol: 'FROG',
              name: 'Frog',
              tokenProgram: 'spl-token',
              decimals: 6,
              rawBalance: '1000000',
              uiBalance: 1000,
              spotPriceUsd: 12.4,
              priceSource: 'coingecko',
              paperValueUsd: 12400,
              realExitValueUsd: 4100,
              lossUsd: 8300,
              haircutPct: 66.9,
              priceImpactPct: 0.669,
              routeFound: true,
              status: 'HIGH_IMPACT',
              statusLabel: 'High Price Impact',
            },
          ],
        })}
        isLoading={false}
      />,
    );

    expect(screen.getByTestId('recent-wallets-bar')).toBeTruthy();
    fireEvent.click(screen.getByText('9xQe…VFin'));
    expect(onScan).toHaveBeenCalledWith(
      '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin',
    );

    fireEvent.click(screen.getByTestId('toggle-math-receipt'));
    const receipt = screen.getByTestId('portfolio-math-receipt');
    expect(receipt.textContent).toContain('Portfolio Math Receipt');
    expect(receipt.textContent).toContain('CoinGecko Onchain');
  });

  it('renders verdict-first banner with ranked actions and collapses calculation details by default', () => {
    const onFocusToken = mock(() => {});

    renderWithWallet(
      <WowHeroCards
        walletInput={DEMO_WALLET_PRESETS[0].address}
        onWalletInputChange={() => {}}
        onScan={() => {}}
        onSelectDemo={() => {}}
        onFocusToken={onFocusToken}
        portfolio={makePortfolio({
          totalPaperValueUsd: 6533,
          totalRealExitValueUsd: 4892,
          totalLossUsd: 1641,
          liquidityHaircutPct: 25.1,
          tokens: [
            {
              mint: 'CollapseMint1111111111111111111111111111111',
              symbol: 'S-CLAUDIA',
              name: 'Santa Claudia',
              tokenProgram: 'token-2022',
              decimals: 6,
              rawBalance: '1000000',
              uiBalance: 1000,
              spotPriceUsd: 6.533,
              priceSource: 'coingecko',
              paperValueUsd: 6533,
              realExitValueUsd: 4892,
              lossUsd: 1641,
              haircutPct: 25.1,
              priceImpactPct: 0.251,
              routeFound: true,
              status: 'HIGH_IMPACT',
              statusLabel: 'High Price Impact',
              primaryPool: {
                poolAddress: 'PoolCollapse1111111111111111111111111111111',
                dex: 'PumpSwap',
                reserveInUsd: 39768,
                volume24hUsd: 2980000,
                isDrained: false,
                drainSeverity: 'NONE',
                recentRemoveUsd: 0,
                detectionMethod: 'liquidity_events',
                isPriceCollapsed: true,
                priceCollapseSeverity: 'CRITICAL',
                priceDrop24hPct: 73.8,
              },
            },
          ],
        })}
        isLoading={false}
      />,
    );

    const banner = screen.getByTestId('verdict-banner');
    expect(banner).toBeTruthy();
    expect(screen.getByTestId('verdict-headline').textContent).toContain(
      'S-CLAUDIA is collapsing: exit now',
    );

    const details = screen.getByTestId(
      'calculation-details',
    ) as HTMLDetailsElement;
    const summary = screen.getByTestId('calculation-details-summary');
    expect(details.open).toBe(false);
    expect(summary.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(summary);
    expect(details.open).toBe(true);
    expect(summary.getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(summary);
    expect(details.open).toBe(false);
    expect(summary.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: 'Exit Now' }));
    expect(onFocusToken).toHaveBeenCalledWith(
      'CollapseMint1111111111111111111111111111111',
      'exit-now',
    );
  });

  it('suppresses Live freshness pill during Simulated Demo and applies 3-tier Real Exit Value severity', () => {
    const { rerender } = renderWithWallet(
      <WowHeroCards
        walletInput={DEMO_WALLET_PRESETS[0].address}
        onWalletInputChange={() => {}}
        onScan={() => {}}
        onSelectDemo={() => {}}
        portfolio={makePortfolio({
          dataSource: 'demo_fallback',
          cacheHit: false,
          totalPaperValueUsd: 10000,
          totalRealExitValueUsd: 9790,
          totalLossUsd: 210,
          liquidityHaircutPct: 2.1,
        })}
        isLoading={false}
      />,
    );

    expect(screen.getByTestId('data-source-badge').textContent).toContain(
      'Simulated Demo',
    );
    const freshnessPill = screen.getByTestId('freshness-source-pill');
    expect(freshnessPill.textContent).toBe('Preset');
    expect(screen.getByTestId('scan-freshness').textContent).not.toContain(
      'Live',
    );
    // < 5% haircut -> healthy gain styling
    expect(screen.getByTestId('real-exit-card').className).toContain(
      'border-gain',
    );
    expect(screen.getByTestId('haircut-badge').className).toContain('text-gain');

    // Demo cached -> Cached pill
    rerender(
      <WalletContext.Provider value={makeWalletContext()}>
        <WalletModalContext.Provider
          value={{ visible: false, setVisible: () => {} }}
        >
          <WowHeroCards
            walletInput={DEMO_WALLET_PRESETS[0].address}
            onWalletInputChange={() => {}}
            onScan={() => {}}
            onSelectDemo={() => {}}
            portfolio={makePortfolio({
              dataSource: 'demo_fallback',
              cacheHit: true,
              totalPaperValueUsd: 10000,
              totalRealExitValueUsd: 9050,
              totalLossUsd: 950,
              liquidityHaircutPct: 9.5,
            })}
            isLoading={false}
          />
        </WalletModalContext.Provider>
      </WalletContext.Provider>,
    );

    expect(screen.getByTestId('freshness-source-pill').textContent).toBe(
      'Cached',
    );
    // 5%-15% haircut -> amber warn styling
    expect(screen.getByTestId('real-exit-card').className).toContain(
      'border-warn',
    );
    expect(screen.getByTestId('haircut-badge').className).toContain('text-warn');

    // Live uncached -> Live pill + >=15% loss styling
    rerender(
      <WalletContext.Provider value={makeWalletContext()}>
        <WalletModalContext.Provider
          value={{ visible: false, setVisible: () => {} }}
        >
          <WowHeroCards
            walletInput={DEMO_WALLET_PRESETS[0].address}
            onWalletInputChange={() => {}}
            onScan={() => {}}
            onSelectDemo={() => {}}
            portfolio={makePortfolio({
              dataSource: 'live',
              cacheHit: false,
              totalPaperValueUsd: 10000,
              totalRealExitValueUsd: 3310,
              totalLossUsd: 6690,
              liquidityHaircutPct: 66.9,
            })}
            isLoading={false}
          />
        </WalletModalContext.Provider>
      </WalletContext.Provider>,
    );

    expect(screen.getByTestId('data-source-badge').textContent).toContain(
      'Live On-Chain · Mainnet',
    );
    expect(screen.getByTestId('freshness-source-pill').textContent).toBe('Live');
    expect(screen.getByTestId('real-exit-card').className).toContain(
      'border-loss',
    );
    expect(screen.getByTestId('haircut-badge').className).toContain('text-loss');
  });

  it('surfaces the Recoverable vs. Haircut proportion bar outside collapsed calculation-details and tones down degradedCache chrome', () => {
    renderWithWallet(
      <WowHeroCards
        walletInput={DEMO_WALLET_PRESETS[0].address}
        onWalletInputChange={() => {}}
        onScan={() => {}}
        onSelectDemo={() => {}}
        portfolio={makePortfolio({
          degradedCache: true,
        })}
        isLoading={false}
      />,
    );

    const details = screen.getByTestId(
      'calculation-details',
    ) as HTMLDetailsElement;
    const proportionBar = screen.getByTestId('hero-proportion-bar');
    expect(details.open).toBe(false);
    expect(details.contains(proportionBar)).toBe(false);
    expect(screen.getByTestId('haircut-bar-recoverable')).toBeTruthy();
    expect(screen.getByTestId('haircut-bar-loss')).toBeTruthy();

    // Discreet Direct indicator replaces noisy Degraded cache / Redis fallback banner
    expect(screen.getByText('Direct')).toBeTruthy();
    expect(screen.queryByText('Degraded cache')).toBeNull();
    expect(screen.queryByText(/shared Redis cache unavailable/i)).toBeNull();
  });
});
