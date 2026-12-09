import { afterEach, describe, expect, it, mock } from 'bun:test';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { type ReactNode } from 'react';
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
import { GUARD_TERMS } from '@/lib/copy';
import {
  DEMO_MINT_ADDRESSES,
  getDemoTokenGuardReport,
} from '@/lib/demo-wallets';
import {
  SOL_MINT,
  USDC_MINT,
  type SwapTxResponse,
} from '@/lib/types';
import { SmartSplitDrawer } from '@/components/SmartSplitDrawer';
import { Toaster } from '@/components/ui/Toaster';

const ORIGINAL_FETCH = globalThis.fetch;

afterEach(() => {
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
  connectionOverrides: Partial<Connection> = {},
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
    sendTransaction: async () => 'sig-default',
    signTransaction: undefined,
    signAllTransactions: undefined,
    signMessage: undefined,
    signIn: undefined,
    ...walletOverrides,
  };

  return render(
    <ConnectionContext.Provider
      value={{ connection: connectionOverrides as unknown as Connection }}
    >
      <WalletContext.Provider value={walletContext}>
        <WalletModalContext.Provider
          value={{ visible: false, setVisible: () => {} }}
        >
          {ui}
        </WalletModalContext.Provider>
      </WalletContext.Provider>
    </ConnectionContext.Provider>,
  );
}

const HIGH_RISK_REPORT = getDemoTokenGuardReport(
  DEMO_MINT_ADDRESSES.FROGWIF,
  5000,
)!;

const SAFE_REPORT = getDemoTokenGuardReport(
  DEMO_MINT_ADDRESSES.LIQFROG,
  1000,
)!;

const NO_SAFE_SIZE_REPORT = getDemoTokenGuardReport(
  DEMO_MINT_ADDRESSES.RUGPEPE,
  1000,
)!;

const TRAP_REPORT = getDemoTokenGuardReport(
  DEMO_MINT_ADDRESSES.GHOST,
  1000,
)!;

describe('SmartSplitDrawer (Safe-Sized Buy & Smart Split Entry)', () => {
  it('opens as an unrolled scroll like the other dialogs, not a side drawer', () => {
    renderWithWallet(
      <SmartSplitDrawer
        report={HIGH_RISK_REPORT}
        mode="split-entry"
        onClose={() => {}}
      />,
    );

    const dialog = screen.getByTestId('smart-split-drawer');
    expect(dialog.contains(screen.getByTestId('secret-scroll-roller-top'))).toBe(true);
    expect(
      screen.getByTestId('secret-scroll-viewport').contains(screen.getByTestId('split-option-4x')),
    ).toBe(true);
  });

  it('renders 1x, 4x, and 10x Smart Split Entry options with intervals and savings callouts', () => {
    renderWithWallet(
      <SmartSplitDrawer
        report={HIGH_RISK_REPORT}
        mode="split-entry"
        onClose={() => {}}
      />,
    );

    expect(screen.getByTestId('split-option-1x')).toBeTruthy();
    expect(screen.getByTestId('split-option-4x')).toBeTruthy();
    expect(screen.getByTestId('split-option-10x')).toBeTruthy();
    expect(screen.getByTestId('split-option-1x').textContent).toContain(
      'Now (1 tx)',
    );
    expect(screen.getByTestId('savings-4x').textContent).toContain('saved vs 1x');
    expect(screen.getByTestId('savings-10x').textContent).toContain('saved vs 1x');
  });

  it('supports Safe-Sized Buy with USDC/SOL selector and posts buy swap-tx payload', async () => {
    const unsignedBase64 = buildSampleUnsignedTxBase64();
    let capturedBody: Record<string, unknown> | null = null;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/api/exit/swap-tx')) {
        capturedBody = JSON.parse(String(init?.body ?? '{}'));
        return new Response(
          JSON.stringify({
            unsignedTransactionBase64: unsignedBase64,
            inputMint: SOL_MINT,
            outputMint: HIGH_RISK_REPORT.token.mint,
            inAmount: '5000000000',
            outAmount: '100000000000',
            expectedOutUsd: 900,
            priceImpactPct: 0.04,
          } satisfies SwapTxResponse),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const sendTransactionMock = mock(async (tx: VersionedTransaction) => {
      expect(tx).toBeInstanceOf(VersionedTransaction);
      return 'safe-buy-sig-1';
    });
    const pubkey = Keypair.generate().publicKey;

    renderWithWallet(
      <Toaster>
        <SmartSplitDrawer
          report={HIGH_RISK_REPORT}
          mode="safe-buy"
          solPriceUsd={200}
          onClose={() => {}}
        />
      </Toaster>,
      {
        connected: true,
        publicKey: pubkey,
        sendTransaction: sendTransactionMock,
      },
    );

    // Switch input asset to SOL
    fireEvent.click(screen.getByTestId('input-asset-SOL'));

    const confirmation = screen.getByTestId('pre-sign-confirmation');
    expect(confirmation.textContent).toContain('SOL');
    expect(confirmation.textContent).toContain('FROGWIF');

    fireEvent.click(
      within(confirmation).getByRole('button', {
        name: 'Summon Shadow Clone Strike',
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('all-tranches-complete')).toBeTruthy();
    });

    expect(sendTransactionMock).toHaveBeenCalledTimes(1);
    expect(capturedBody).not.toBeNull();
    const sent = capturedBody as unknown as Record<string, unknown>;
    expect(sent.inputAsset).toBe('SOL');
    expect(sent.inputMint).toBe(SOL_MINT);
    expect(sent.targetMint).toBe(HIGH_RISK_REPORT.token.mint);
  });

  it('steps through multi-tranche Split Entry and preserves progress on wallet rejection', async () => {
    const unsignedBase64 = buildSampleUnsignedTxBase64();
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/exit/swap-tx')) {
        return new Response(
          JSON.stringify({
            unsignedTransactionBase64: unsignedBase64,
            inputMint: USDC_MINT,
            outputMint: HIGH_RISK_REPORT.token.mint,
            inAmount: '1250000000',
            outAmount: '250000000000',
            expectedOutUsd: 1180,
            priceImpactPct: 0.05,
          } satisfies SwapTxResponse),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    let attempt = 0;
    const sendTransactionMock = mock(async () => {
      attempt += 1;
      if (attempt === 2) {
        throw new Error('User rejected the request.');
      }
      return `split-entry-sig-${attempt}`;
    });

    const pubkey = Keypair.generate().publicKey;
    renderWithWallet(
      <Toaster>
        <SmartSplitDrawer
          report={HIGH_RISK_REPORT}
          mode="split-entry"
          onClose={() => {}}
        />
      </Toaster>,
      {
        connected: true,
        publicKey: pubkey,
        sendTransaction: sendTransactionMock,
      },
    );

    // Select 4x split explicitly
    fireEvent.click(screen.getByTestId('split-option-4x'));

    // Shadow Clone 1
    fireEvent.click(
      screen.getByRole('button', { name: 'Prepare Shadow Clone #1 Strike' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Summon Shadow Clone Strike' }),
    );

    await waitFor(() => {
      expect(
        screen.getByText(/1 of 4 Shadow Clones deployed/),
      ).toBeTruthy();
    });

    // Shadow Clone 2 -> rejected
    fireEvent.click(
      screen.getByRole('button', { name: 'Prepare Shadow Clone #2 Strike' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Summon Shadow Clone Strike' }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('rejection-notice')).toBeTruthy();
    });
    expect(
      screen.getByText(/1 of 4 Shadow Clones deployed/),
    ).toBeTruthy();
  });

  it('blocks one-click Safe Buy and Split Entry for TRAP_UNSELLABLE tokens', () => {
    let swapTxCalled = false;
    globalThis.fetch = (async () => {
      swapTxCalled = true;
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;

    const pubkey = Keypair.generate().publicKey;
    renderWithWallet(
      <SmartSplitDrawer
        report={TRAP_REPORT}
        mode="safe-buy"
        onClose={() => {}}
      />,
      { connected: true, publicKey: pubkey },
    );

    const banner = screen.getByTestId('trap-blocked-banner');
    expect(banner.textContent).toContain(GUARD_TERMS.UNSELLABLE_TRAP);
    expect(
      (screen.getByTestId('buy-blocked-button') as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.queryByTestId('pre-sign-confirmation')).toBeNull();
    expect(swapTxCalled).toBe(false);
  });
  it('converts a SOL strike with the SOL price the report was quoted at', async () => {
    let capturedBody: Record<string, unknown> | null = null;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/api/exit/swap-tx')) {
        capturedBody = JSON.parse(String(init?.body ?? '{}'));
        return new Response(
          JSON.stringify({
            unsignedTransactionBase64: buildSampleUnsignedTxBase64(),
            inputMint: SOL_MINT,
            outputMint: HIGH_RISK_REPORT.token.mint,
            inAmount: '1',
            outAmount: '1',
            expectedOutUsd: 1,
            priceImpactPct: 0.04,
          } satisfies SwapTxResponse),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const report = {
      ...HIGH_RISK_REPORT,
      calcTrace: { ...HIGH_RISK_REPORT.calcTrace!, solPriceUsd: 100 },
    };
    renderWithWallet(
      <Toaster>
        <SmartSplitDrawer report={report} mode="safe-buy" onClose={() => {}} />
      </Toaster>,
      { connected: true, publicKey: Keypair.generate().publicKey },
    );

    fireEvent.click(screen.getByTestId('safe-buy-pill-target'));
    fireEvent.click(screen.getByTestId('input-asset-SOL'));
    fireEvent.click(
      within(screen.getByTestId('pre-sign-confirmation')).getByRole('button', {
        name: 'Summon Shadow Clone Strike',
      }),
    );
    await waitFor(() => expect(capturedBody).not.toBeNull());

    // $5,000 at $100/SOL is 50 SOL, in lamports.
    const sent = capturedBody as unknown as Record<string, unknown>;
    expect(sent.amountRaw).toBe('50000000000');
  });

  it('does not offer SOL payment when no live SOL price is known', () => {
    const report = { ...HIGH_RISK_REPORT, calcTrace: undefined };
    renderWithWallet(
      <Toaster>
        <SmartSplitDrawer report={report} mode="safe-buy" onClose={() => {}} />
      </Toaster>,
    );

    expect(
      (screen.getByTestId('input-asset-SOL') as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('warns before signing when the strike is above the Max Safe Buy', () => {
    renderWithWallet(
      <Toaster>
        <SmartSplitDrawer report={HIGH_RISK_REPORT} mode="safe-buy" onClose={() => {}} />
      </Toaster>,
      { connected: true, publicKey: Keypair.generate().publicKey },
    );
    // The picker starts on the safe cap, so nothing to warn about yet.
    expect(screen.queryByTestId('above-safe-max-warning')).toBeNull();

    fireEvent.click(screen.getByTestId('safe-buy-pill-target'));

    expect(screen.getByTestId('above-safe-max-warning').textContent).toContain(
      'above your',
    );
  });

  it('estimates the round-trip cost for the strike size that is selected', () => {
    renderWithWallet(
      <Toaster>
        <SmartSplitDrawer report={HIGH_RISK_REPORT} mode="safe-buy" onClose={() => {}} />
      </Toaster>,
      { connected: true, publicKey: Keypair.generate().publicKey },
    );
    const costOf = () => screen.getByTestId('pre-sign-est-cost').textContent;

    // Starts on the 5% Safe Max, so the estimate is the 5% tolerance itself.
    expect(costOf()).toBe('5.0%');

    fireEvent.click(screen.getByTestId('safe-buy-pill-target'));
    expect(costOf()).toBe(`${HIGH_RISK_REPORT.quote.roundTripLossPct.toFixed(1)}%`);
  });

  it('warns that no size is safe when the token has no Max Safe Buy at all', () => {
    expect(NO_SAFE_SIZE_REPORT.maxSafeBuy.at5Pct.maxBuyUsd).toBe(0);
    renderWithWallet(
      <Toaster>
        <SmartSplitDrawer report={NO_SAFE_SIZE_REPORT} mode="safe-buy" onClose={() => {}} />
      </Toaster>,
      { connected: true, publicKey: Keypair.generate().publicKey },
    );

    expect(screen.getByTestId('above-safe-max-warning').textContent).toContain(
      'No size',
    );
  });

  it('shows no such warning when the strike is within the Max Safe Buy', () => {
    renderWithWallet(
      <Toaster>
        <SmartSplitDrawer report={SAFE_REPORT} mode="safe-buy" onClose={() => {}} />
      </Toaster>,
      { connected: true, publicKey: Keypair.generate().publicKey },
    );
    expect(screen.queryByTestId('above-safe-max-warning')).toBeNull();
  });

  it('caps the default strike by what the connected wallet already holds', () => {
    const report = {
      ...SAFE_REPORT,
      combinedBag: {
        walletAddress: Keypair.generate().publicKey.toBase58(),
        existingRawBalance: '1',
        existingUiBalance: 1,
        existingValueUsd: 10_000,
        newBuyUsd: 1000,
        combinedPositionUsd: 11_000,
        standaloneExitImpactPct: 0.4,
        combinedExitImpactPct: 4,
        standaloneRoundTripLossPct: 0.8,
        combinedRoundTripLossPct: 5.2,
        combinedExitProceedsUsd: 10_400,
        maxSafeAdditionalBuyUsd: 300,
        trapped: false,
      },
    };
    renderWithWallet(
      <Toaster>
        <SmartSplitDrawer report={report} mode="safe-buy" onClose={() => {}} />
      </Toaster>,
      { connected: true, publicKey: Keypair.generate().publicKey },
    );

    expect(screen.getByTestId('pre-sign-confirmation').textContent).toContain(
      '$300 USDC',
    );
  });
});
