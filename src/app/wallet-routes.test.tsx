import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import {
  WalletContext,
  type WalletContextState,
} from '@solana/wallet-adapter-react';
import { WalletModalContext } from '@solana/wallet-adapter-react-ui';
import { PublicKey } from '@solana/web3.js';
import { DEMO_WALLET_PRESETS } from '@/lib/types';
import { saveRecentWallet } from '@/lib/trace-utils';

class RedirectError extends Error {
  url: string;
  constructor(url: string) {
    super(`NEXT_REDIRECT:${url}`);
    this.url = url;
  }
}

class NotFoundError extends Error {
  constructor() {
    super('NEXT_NOT_FOUND');
  }
}

const pushMock = mock<(href: string) => void>(() => {});
const redirectMock = mock((url: string): never => {
  throw new RedirectError(url);
});
const notFoundMock = mock((): never => {
  throw new NotFoundError();
});

mock.module('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
    replace: mock(() => {}),
    back: mock(() => {}),
    prefetch: mock(async () => {}),
    refresh: mock(() => {}),
  }),
  redirect: redirectMock,
  notFound: notFoundMock,
}));

const { default: HomePage } = await import('@/app/page');
const { default: WalletDetailPage, generateMetadata } = await import(
  '@/app/wallet/[address]/page'
);
const { LandingClient } = await import('@/components/LandingClient');
const { DashboardClient } = await import('@/components/DashboardClient');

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

const VALID_ADDR = DEMO_WALLET_PRESETS[0].address;
const OTHER_ADDR = DEMO_WALLET_PRESETS[1].address;

describe('HomePage and /wallet/[address] routing', () => {
  beforeEach(() => {
    pushMock.mockClear();
    redirectMock.mockClear();
    notFoundMock.mockClear();
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('redirects /?wallet=<valid> to /wallet/<valid>', async () => {
    let caught: unknown;
    try {
      await HomePage({
        searchParams: Promise.resolve({ wallet: VALID_ADDR }),
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(RedirectError);
    expect((caught as RedirectError).url).toBe(`/wallet/${VALID_ADDR}`);
    expect(redirectMock).toHaveBeenCalledWith(`/wallet/${VALID_ADDR}`);
  });

  it('renders LandingClient without redirecting when ?wallet= is omitted', async () => {
    const element = await HomePage({
      searchParams: Promise.resolve({}),
    });

    expect(redirectMock).not.toHaveBeenCalled();
    expect(element.type).toBe(LandingClient);
    expect(element.props).toEqual({ invalidWalletParam: undefined });
  });

  it('renders LandingClient with invalidWalletParam when ?wallet= is invalid', async () => {
    const element = await HomePage({
      searchParams: Promise.resolve({ wallet: 'invalid-addr' }),
    });

    expect(redirectMock).not.toHaveBeenCalled();
    expect(element.type).toBe(LandingClient);
    expect(element.props).toEqual({ invalidWalletParam: 'invalid-addr' });
  });

  it('calls notFound() on /wallet/[address] for an invalid address', async () => {
    let caught: unknown;
    try {
      await WalletDetailPage({
        params: Promise.resolve({ address: 'not-a-valid-wallet' }),
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(NotFoundError);
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  it('renders DashboardClient on /wallet/[address] for a valid address', async () => {
    const element = await WalletDetailPage({
      params: Promise.resolve({ address: VALID_ADDR }),
    });

    expect(notFoundMock).not.toHaveBeenCalled();
    expect(element.type).toBe(DashboardClient);
    expect(element.props).toEqual({ walletAddress: VALID_ADDR });
  });

  it('generates per-wallet metadata for valid addresses and fallback title for invalid', async () => {
    const validMeta = await generateMetadata({
      params: Promise.resolve({ address: VALID_ADDR }),
    });
    const shortWallet = `${VALID_ADDR.slice(0, 4)}...${VALID_ADDR.slice(-4)}`;
    expect(validMeta.title).toBe(`Exit Report ${shortWallet}`);
    expect(validMeta.alternates?.canonical).toBe(`/wallet/${VALID_ADDR}`);
    expect(validMeta.openGraph?.url).toBe(`/wallet/${VALID_ADDR}`);
    expect(validMeta.openGraph?.images).toEqual([
      {
        url: `/api/og?wallet=${encodeURIComponent(VALID_ADDR)}`,
        width: 1200,
        height: 630,
        alt: `Treefrog Exit Report for ${shortWallet}`,
      },
    ]);

    const invalidMeta = await generateMetadata({
      params: Promise.resolve({ address: 'bad-address' }),
    });
    expect(invalidMeta).toEqual({ title: 'Invalid Wallet' });
  });
});

describe('LandingClient', () => {
  beforeEach(() => {
    pushMock.mockClear();
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('renders scanner input, all 5 Demo Wallets as /wallet/ links, and recent wallets with Clear', () => {
    saveRecentWallet({
      address: OTHER_ADDR,
      paperValueUsd: 1200,
      realExitValueUsd: 800,
      haircutPct: 33.3,
      grade: 'C',
      scannedAt: '2026-12-03T12:00:00.000Z',
    });

    renderWithWallet(<LandingClient />);

    expect(screen.getByLabelText('Solana wallet address')).toBeTruthy();

    const demoSection = screen.getByTestId('landing-demo-wallets');
    const demoLinks = demoSection.querySelectorAll('a');
    expect(demoLinks).toHaveLength(DEMO_WALLET_PRESETS.length);
    DEMO_WALLET_PRESETS.forEach((preset, idx) => {
      expect(demoLinks[idx].getAttribute('href')).toBe(
        `/wallet/${preset.address}`,
      );
    });

    const recentSection = screen.getByTestId('landing-recent-wallets');
    expect(recentSection.textContent).toContain('C');
    expect(recentSection.textContent).toContain('$1,200');
    expect(recentSection.textContent).toContain('$800');
    const recentLink = recentSection.querySelector('a');
    expect(recentLink?.getAttribute('href')).toBe(`/wallet/${OTHER_ADDR}`);

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.queryByTestId('landing-recent-wallets')).toBeNull();
  });

  it('shows inline alert for invalid address and navigates on valid submit', () => {
    renderWithWallet(<LandingClient />);

    const input = screen.getByLabelText('Solana wallet address');
    const submitBtn = screen.getByRole('button', { name: 'Scan Exit Value' });

    fireEvent.change(input, { target: { value: 'invalid-pubkey' } });
    fireEvent.click(submitBtn);

    expect(pushMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain(
      'Invalid Solana wallet address',
    );

    fireEvent.change(input, { target: { value: `  ${VALID_ADDR}  ` } });
    fireEvent.click(submitBtn);

    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith(`/wallet/${VALID_ADDR}`);
  });

  it('navigates via Scan Connected when a Solana wallet is connected', () => {
    const pubkey = new PublicKey(VALID_ADDR);
    renderWithWallet(<LandingClient />, {
      connected: true,
      publicKey: pubkey,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Scan Connected' }));
    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith(`/wallet/${VALID_ADDR}`);
  });
});
