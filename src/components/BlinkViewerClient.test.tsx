import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { type ComponentType, type ReactNode } from 'react';
import {
  ConnectionContext,
  WalletContext,
  type WalletContextState,
} from '@solana/wallet-adapter-react';
import { WalletModalContext } from '@solana/wallet-adapter-react-ui';
import {
  type Connection,
  Keypair,
  MessageV0,
  PublicKey,
  TransactionInstruction,
  VersionedTransaction,
} from '@solana/web3.js';
import { Toaster } from '@/components/ui/Toaster';
import { DEMO_MINT_ADDRESSES } from '@/lib/demo-wallets';
import {
  type ActionGetResponse,
  buildBlinkPagePath,
  buildSolanaActionUri,
} from '@/lib/solana-actions';

const routerReplace = mock(() => {});
const ORIGINAL_FETCH = globalThis.fetch;

let BlinkViewerClient: ComponentType<{
  initialMint?: string;
  initialSizeUsd: number;
}>;

beforeAll(async () => {
  const realNav = await import('next/navigation');
  mock.module('next/navigation', () => ({
    ...realNav,
    useRouter: () => ({
      replace: routerReplace,
      push: () => {},
      back: () => {},
      forward: () => {},
      refresh: () => {},
      prefetch: () => {},
    }),
  }));
  ({ BlinkViewerClient } = await import('./BlinkViewerClient'));
});

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  routerReplace.mockClear();
});

afterAll(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

function buildSampleUnsignedTxBase64(): string {
  const payer = Keypair.generate().publicKey;
  const msg = MessageV0.compile({
    payerKey: payer,
    instructions: [
      new TransactionInstruction({
        keys: [],
        programId: PublicKey.default,
        data: Buffer.alloc(0),
      }),
    ],
    recentBlockhash: '11111111111111111111111111111111',
  });
  const tx = new VersionedTransaction(msg);
  return Buffer.from(tx.serialize()).toString('base64');
}

function renderWithWallet(
  ui: ReactNode,
  walletOverrides: Partial<WalletContextState> = {},
) {
  const walletContext: WalletContextState = {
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
    sendTransaction: async () => 'sig-mock',
    signTransaction: undefined,
    signAllTransactions: undefined,
    signMessage: undefined,
    signIn: undefined,
    ...walletOverrides,
  };

  return render(
    <ConnectionContext.Provider value={{ connection: {} as Connection }}>
      <WalletContext.Provider value={walletContext}>
        <WalletModalContext.Provider
          value={{ visible: false, setVisible: () => {} }}
        >
          <Toaster>{ui}</Toaster>
        </WalletModalContext.Provider>
      </WalletContext.Provider>
    </ConnectionContext.Provider>,
  );
}

describe('Solana Actions Blink helpers & BlinkViewerClient', () => {
  it('builds self-hosted /blink paths and solana-action URIs', () => {
    const mint = DEMO_MINT_ADDRESSES.LIQFROG;
    expect(buildBlinkPagePath()).toBe('/blink');
    expect(buildBlinkPagePath(mint, 1000)).toBe(`/blink?mint=${mint}&size=1000`);
    expect(buildSolanaActionUri('https://treefrog.app/', mint, 1000)).toBe(
      `solana-action:https://treefrog.app/api/actions/guard?mint=${mint}&size=1000`,
    );
  });

  it('loads a viable Safe Entry Blink card and executes a Buy Safe Max transaction', async () => {
    const mint = DEMO_MINT_ADDRESSES.LIQFROG;
    const payer = Keypair.generate().publicKey;
    const txBase64 = buildSampleUnsignedTxBase64();
    const sendTransaction = mock(async () => '5mockBlinkSignature1111111111');
    let seenPostAccount: string | null = null;

    const actionPayload: ActionGetResponse = {
      type: 'action',
      icon: `/api/og?mint=${mint}&size=1000`,
      title: 'LIQFROG: 1.4% Round-Trip Cost · Max Safe Buy $5,000',
      description: 'Safe Entry on $1,000 buy (Entry 0.7% + Exit 0.7%)',
      label: 'Buy Safe Max ($5,000)',
      links: {
        actions: [
          {
            type: 'transaction',
            label: 'Buy Safe Max ($5,000)',
            href: `/api/actions/guard?mint=${mint}&usd=5000&asset=USDC`,
          },
          {
            type: 'transaction',
            label: 'Split Entry (4x · $250/tranche)',
            href: `/api/actions/guard?mint=${mint}&usd=250&splits=4&asset=USDC`,
          },
        ],
      },
    };

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if ((init?.method ?? 'GET').toUpperCase() === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { account?: string };
        seenPostAccount = body.account ?? null;
        return new Response(
          JSON.stringify({
            type: 'transaction',
            transaction: txBase64,
            message: 'Safe Buy $5,000 USDC (0.7% entry impact) via Treefrog Guard',
          }),
          { status: 200 },
        );
      }
      expect(url).toContain(`/api/actions/guard?mint=${mint}&size=1000`);
      return new Response(JSON.stringify(actionPayload), { status: 200 });
    }) as unknown as typeof fetch;

    renderWithWallet(
      <BlinkViewerClient initialMint={mint} initialSizeUsd={1000} />,
      {
        connected: true,
        publicKey: payer,
        sendTransaction,
      },
    );

    await waitFor(() => {
      expect(screen.getByTestId('blink-card-title').textContent).toContain('LIQFROG');
    });

    fireEvent.click(screen.getByTestId('blink-action-btn-0'));

    await waitFor(() => {
      expect(screen.getByTestId('blink-exec-success').textContent).toContain(
        'Safe Buy $5,000 USDC',
      );
    });
    expect<string | null>(seenPostAccount).toBe(payer.toBase58());
    expect(sendTransaction).toHaveBeenCalledTimes(1);
  });

  it('renders a blocked warning banner for TRAP_UNSELLABLE tokens', async () => {
    const mint = DEMO_MINT_ADDRESSES.GHOST;
    const trapPayload: ActionGetResponse = {
      type: 'action',
      icon: `/api/og?mint=${mint}&size=1000`,
      title: 'GHOST: TRAP_UNSELLABLE ($0 Executable Exit)',
      description: 'WARNING: Simulated $1,000 buy has 100% Round-Trip Cost.',
      label: 'Blocked — Unsellable Trap',
      disabled: true,
      error: {
        message: 'GHOST is unsellable / trapped ($0 executable exit). One-click buy is blocked.',
      },
    };

    globalThis.fetch = (async () =>
      new Response(JSON.stringify(trapPayload), { status: 200 })) as unknown as typeof fetch;

    renderWithWallet(
      <BlinkViewerClient initialMint={mint} initialSizeUsd={1000} />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('blink-disabled-alert').textContent).toContain(
        'Blocked — Unsellable Trap',
      );
    });
    expect(screen.queryByTestId('blink-action-btn-0')).toBeNull();
  });

  it('prompts the user to connect a wallet when executing without a wallet', async () => {
    const mint = DEMO_MINT_ADDRESSES.LIQFROG;
    const actionPayload: ActionGetResponse = {
      type: 'action',
      icon: `/api/og?mint=${mint}&size=1000`,
      title: 'LIQFROG: 1.4% Round-Trip Cost · Max Safe Buy $5,000',
      description: 'Safe Entry on $1,000 buy',
      label: 'Buy Safe Max ($5,000)',
      links: {
        actions: [
          {
            type: 'transaction',
            label: 'Buy Safe Max ($5,000)',
            href: `/api/actions/guard?mint=${mint}&usd=5000&asset=USDC`,
          },
        ],
      },
    };

    globalThis.fetch = (async () =>
      new Response(JSON.stringify(actionPayload), { status: 200 })) as unknown as typeof fetch;

    renderWithWallet(
      <BlinkViewerClient initialMint={mint} initialSizeUsd={1000} />,
      { connected: false, publicKey: null },
    );

    await waitFor(() => {
      expect(screen.getByTestId('blink-action-btn-0')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('blink-action-btn-0'));

    await waitFor(() => {
      expect(screen.getByTestId('blink-exec-error').textContent).toContain(
        'Connect a Solana wallet',
      );
    });
  });
});
