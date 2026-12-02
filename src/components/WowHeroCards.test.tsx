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
  it('renders Tier 1 wallet input, Connect Wallet trigger, and all 3 Demo Wallet buttons', () => {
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
    expect(screen.getByRole('button', { name: 'Heavy Meme Bag' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Drained Liquidity Pool' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Long-Tail Portfolio' }),
    ).toBeTruthy();
  });

  it('submits read-only pasted wallet address and triggers demo preset click', () => {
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
      screen.getByRole('button', { name: 'Drained Liquidity Pool' }),
    );
    expect(onChange).toHaveBeenCalledWith(DEMO_WALLET_PRESETS[1].address);
    expect(onSelectDemo).toHaveBeenCalledWith(DEMO_WALLET_PRESETS[1]);
  });

  it('renders Tier 2 contrasting Hero Cards with Vietnamese labels and -$X (-Y% Liquidity Haircut) badge', () => {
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
    expect(screen.getByText('Trên giấy')).toBeTruthy();
    expect(screen.getByText('$12,400')).toBeTruthy();

    expect(screen.getByText('Real Exit Value')).toBeTruthy();
    expect(screen.getByText('Bán được thật')).toBeTruthy();
    expect(screen.getByText('$4,100')).toBeTruthy();

    expect(screen.getByTestId('haircut-badge').textContent).toContain(
      '-$8,300 (-66.9% Liquidity Haircut)',
    );
    expect(screen.getByText('Hao hụt thanh khoản')).toBeTruthy();

    const realCard = screen.getByTestId('real-exit-card');
    expect(realCard.className).toContain('border-orange-500');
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
      'border-emerald-500',
    );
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
});
