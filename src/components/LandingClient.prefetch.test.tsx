import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentType } from 'react';
import { WalletContext, type WalletContextState } from '@solana/wallet-adapter-react';
import { WalletModalContext } from '@solana/wallet-adapter-react-ui';
import { ThemeProvider } from '@/components/ThemeProvider';
import { DEMO_MINT_ADDRESSES, getDemoTokenGuardReport } from '@/lib/demo-wallets';
import { clearGuardReportCache } from '@/lib/guard-report-cache';

const ORIGINAL_FETCH = globalThis.fetch;
const routerPrefetch = mock(() => {});

let LandingClient: ComponentType;
let reportRequests: Array<{ mint: string; buyUsd: number; intent?: string }>;

beforeAll(async () => {
  const realNav = await import('next/navigation');
  mock.module('next/navigation', () => ({
    ...realNav,
    useRouter: () => ({
      replace: () => {},
      push: () => {},
      back: () => {},
      forward: () => {},
      refresh: () => {},
      prefetch: routerPrefetch,
    }),
  }));
  ({ LandingClient } = await import('./LandingClient'));
});

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  routerPrefetch.mockClear();
  clearGuardReportCache();
});

afterAll(() => {
  mock.restore();
});

const WALLET_CONTEXT: WalletContextState = {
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
  sendTransaction: async () => 'sig',
  signTransaction: undefined,
  signAllTransactions: undefined,
  signMessage: undefined,
  signIn: undefined,
};

function renderLanding() {
  reportRequests = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('/api/guard/report')) {
      const body = JSON.parse(String(init?.body));
      reportRequests.push(body);
      return Response.json(getDemoTokenGuardReport(body.mint, body.buyUsd));
    }
    if (url.startsWith('/api/tokens/discovery')) {
      return Response.json({ kind: 'trending', pools: [], dataSource: 'demo_fallback', cacheHit: false });
    }
    return Response.json({}, { status: 404 });
  }) as unknown as typeof fetch;

  render(
    <ThemeProvider>
      <WalletContext.Provider value={WALLET_CONTEXT}>
        <WalletModalContext.Provider value={{ visible: false, setVisible: () => {} }}>
          <LandingClient />
        </WalletModalContext.Provider>
      </WalletContext.Provider>
    </ThemeProvider>,
  );
}

describe('LandingClient report prefetch', () => {
  it('starts the report as soon as a valid mint is in the box, before the button is pressed', async () => {
    renderLanding();

    fireEvent.change(screen.getByLabelText('Solana token mint address'), {
      target: { value: DEMO_MINT_ADDRESSES.LIQFROG },
    });

    await waitFor(() =>
      expect(reportRequests).toEqual([
        { mint: DEMO_MINT_ADDRESSES.LIQFROG, buyUsd: 5000, intent: 'prefetch' },
      ]),
    );
    expect(routerPrefetch).toHaveBeenCalledWith(
      `/token/${DEMO_MINT_ADDRESSES.LIQFROG}?size=5000`,
    );
  });

  it('starts nothing while the text is not a token address', async () => {
    renderLanding();

    fireEvent.change(screen.getByLabelText('Solana token mint address'), {
      target: { value: 'not-a-mint' },
    });
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(reportRequests).toEqual([]);
  });

  it('starts a training scroll report when the visitor presses its card', () => {
    renderLanding();

    fireEvent.pointerDown(screen.getAllByTestId(/^demo-scenario-/)[0]);

    expect(reportRequests).toHaveLength(1);
  });
});
