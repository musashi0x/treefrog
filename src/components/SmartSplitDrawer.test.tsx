import { afterEach, describe, expect, it, mock } from 'bun:test';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { type ReactNode, useState } from 'react';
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
import type {
  SmartSplitResponse,
  SwapTxResponse,
  TokenExitBreakdown,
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

const SAMPLE_TOKEN: TokenExitBreakdown = {
  mint: 'MemeSplit1111111111111111111111111111111111',
  symbol: 'BONK',
  name: 'Bonk',
  tokenProgram: 'spl-token',
  decimals: 6,
  rawBalance: '1000000000000',
  uiBalance: 1000000,
  spotPriceUsd: 0.01,
  paperValueUsd: 10000,
  realExitValueUsd: 4100,
  lossUsd: 5900,
  haircutPct: 59,
  priceImpactPct: 0.59,
  routeFound: true,
  status: 'HIGH_IMPACT',
  statusLabel: 'High Impact',
  primaryPool: {
    poolAddress: 'PoolBonk11111111111111111111111111111111111',
    dex: 'PumpSwap',
    reserveInUsd: 18000,
    volume24hUsd: 72000,
    status: 'Healthy',
    isDrained: false,
    drainSeverity: 'NONE',
    recentRemoveUsd: 0,
    detectionMethod: 'liquidity_events',
  },
};

const SAMPLE_SMART_SPLIT: SmartSplitResponse = {
  inputMint: SAMPLE_TOKEN.mint,
  paperValueUsd: 10000,
  volume24hUsd: 72000,
  recommendedSplits: 4,
  options: [
    {
      splits: 1,
      splitPct: 100,
      chunkRawAmount: '1000000000000',
      chunkUsdPaper: 10000,
      perChunkExpectedOutUsd: 4100,
      totalExpectedOutUsd: 4100,
      estimatedPriceImpactPct: 0.59,
      intervalMinutes: 0,
      savingsUsdVsSingle: 0,
      routeAvailable: true,
    },
    {
      splits: 4,
      splitPct: 25,
      chunkRawAmount: '250000000000',
      chunkUsdPaper: 2500,
      perChunkExpectedOutUsd: 1212.5,
      totalExpectedOutUsd: 4850,
      estimatedPriceImpactPct: 0.24,
      intervalMinutes: 25,
      savingsUsdVsSingle: 750,
      routeAvailable: true,
    },
    {
      splits: 10,
      splitPct: 10,
      chunkRawAmount: '100000000000',
      chunkUsdPaper: 1000,
      perChunkExpectedOutUsd: 510,
      totalExpectedOutUsd: 5100,
      estimatedPriceImpactPct: 0.12,
      intervalMinutes: 10,
      savingsUsdVsSingle: 1000,
      routeAvailable: true,
    },
  ],
};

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

describe('SmartSplitDrawer', () => {
  it('fetches and displays 1x, 4x, and 10x options with interval minutes and green savings callout', async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/exit/smart-split')) {
        return new Response(JSON.stringify(SAMPLE_SMART_SPLIT), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    renderWithWallet(
      <SmartSplitDrawer
        token={SAMPLE_TOKEN}
        mode="smart-split"
        onClose={() => {}}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('split-option-1x')).toBeTruthy();
    });

    expect(screen.getByTestId('split-option-4x')).toBeTruthy();
    expect(screen.getByTestId('split-option-10x')).toBeTruthy();

    expect(screen.getByText('$4,100')).toBeTruthy();
    expect(screen.getByText('$4,850')).toBeTruthy();
    expect(screen.getByText('$5,100')).toBeTruthy();
    expect(screen.getByTestId('split-option-1x').textContent).toContain(
      'Now (1 tx)',
    );
    expect(screen.getByTestId('split-option-1x').textContent).not.toContain(
      '0 min (Immediate)',
    );
    expect(screen.getByText('25 min')).toBeTruthy();
    expect(screen.getByText('10 min')).toBeTruthy();

    expect(screen.getByTestId('savings-4x').textContent).toBe(
      '+$750 saved vs 1x',
    );
    expect(screen.getByTestId('savings-10x').textContent).toBe(
      '+$1,000 saved vs 1x',
    );
  });

  it('shows descriptive API error with Retry when smart-split fails', async () => {
    let attempts = 0;
    globalThis.fetch = (async () => {
      attempts += 1;
      if (attempts === 1) {
        return new Response(
          JSON.stringify({ error: 'Jupiter rate limit reached' }),
          { status: 429 },
        );
      }
      return new Response(JSON.stringify(SAMPLE_SMART_SPLIT), { status: 200 });
    }) as unknown as typeof fetch;

    renderWithWallet(
      <SmartSplitDrawer
        token={SAMPLE_TOKEN}
        mode="smart-split"
        onClose={() => {}}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Jupiter rate limit reached')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.getByTestId('split-option-4x')).toBeTruthy();
    });
  });

  it('requires pre-sign confirmation, steps through tranches, and handles wallet rejection non-destructively', async () => {
    const unsignedBase64 = buildSampleUnsignedTxBase64();
    const swapTxResponse: SwapTxResponse = {
      unsignedTransactionBase64: unsignedBase64,
      inputMint: SAMPLE_TOKEN.mint,
      outputMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      inAmount: '250000000000',
      outAmount: '1212500000',
      expectedOutUsd: 1212.5,
      priceImpactPct: 0.24,
    };

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/exit/smart-split')) {
        return new Response(JSON.stringify(SAMPLE_SMART_SPLIT), { status: 200 });
      }
      if (url.includes('/api/exit/swap-tx')) {
        return new Response(JSON.stringify(swapTxResponse), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    let signAttempt = 0;
    const sendTransactionMock = mock(async (tx: VersionedTransaction) => {
      expect(tx).toBeInstanceOf(VersionedTransaction);
      signAttempt += 1;
      if (signAttempt === 2) {
        throw new Error('User rejected the request.');
      }
      return `tx-sig-${signAttempt}`;
    });

    const pubkey = Keypair.generate().publicKey;
    renderWithWallet(
      <SmartSplitDrawer
        token={SAMPLE_TOKEN}
        mode="smart-split"
        onClose={() => {}}
      />,
      {
        connected: true,
        publicKey: pubkey,
        sendTransaction: sendTransactionMock,
      },
    );

    await waitFor(() => {
      expect(screen.getByTestId('split-option-4x')).toBeTruthy();
    });

    // Step 1: Review Tranche 1 -> Pre-sign Confirmation
    fireEvent.click(
      screen.getByRole('button', { name: 'Review & Sign Tranche 1' }),
    );

    const confirmation = screen.getByTestId('pre-sign-confirmation');
    expect(within(confirmation).getByText('250,000 BONK')).toBeTruthy();
    expect(within(confirmation).getByText('$1,212.50')).toBeTruthy();
    expect(within(confirmation).getByText('24.0%')).toBeTruthy();

    // Sign Tranche 1 -> succeeds
    fireEvent.click(
      within(confirmation).getByRole('button', {
        name: 'Confirm & Sign in Wallet',
      }),
    );

    await waitFor(() => {
      expect(
        screen.getByText(/1 of 4 tranches signed & submitted/),
      ).toBeTruthy();
    });

    // Step 2: Review Tranche 2 -> Wallet rejects signature
    fireEvent.click(
      screen.getByRole('button', { name: 'Review & Sign Tranche 2' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm & Sign in Wallet' }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('rejection-notice')).toBeTruthy();
    });
    // Tranche 1 completion preserved, user can retry Tranche 2
    expect(
      screen.getByText(/1 of 4 tranches signed & submitted/),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Retry Tranche 2' }),
    ).toBeTruthy();
  });

  it('supports Exit Now single-tx pre-sign confirmation flow', async () => {
    const unsignedBase64 = buildSampleUnsignedTxBase64();
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/exit/swap-tx')) {
        return new Response(
          JSON.stringify({
            unsignedTransactionBase64: unsignedBase64,
            inputMint: SAMPLE_TOKEN.mint,
            outputMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
            inAmount: SAMPLE_TOKEN.rawBalance,
            outAmount: '4100000000',
            expectedOutUsd: 4100,
            priceImpactPct: 0.59,
          } satisfies SwapTxResponse),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const sendTransactionMock = mock(async () => 'exit-now-sig-1');
    const pubkey = Keypair.generate().publicKey;

    renderWithWallet(
      <SmartSplitDrawer
        token={SAMPLE_TOKEN}
        mode="exit-now"
        onClose={() => {}}
      />,
      {
        connected: true,
        publicKey: pubkey,
        sendTransaction: sendTransactionMock,
      },
    );

    const confirmation = screen.getByTestId('pre-sign-confirmation');
    expect(within(confirmation).getByText('1,000,000 BONK')).toBeTruthy();
    expect(within(confirmation).getByText('$4,100')).toBeTruthy();
    expect(within(confirmation).getByText('59.0%')).toBeTruthy();

    fireEvent.click(
      within(confirmation).getByRole('button', {
        name: 'Confirm & Sign in Wallet',
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('all-tranches-complete')).toBeTruthy();
    });
    expect(sendTransactionMock).toHaveBeenCalledTimes(1);
  });

  it('closes sheet on Escape and fires toasts on simulation error, rejection, and tx success', async () => {
    const unsignedBase64 = buildSampleUnsignedTxBase64();
    let failSmartSplit = true;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/exit/smart-split')) {
        if (failSmartSplit) {
          failSmartSplit = false;
          return new Response(
            JSON.stringify({ error: 'Upstream split timeout' }),
            { status: 502 },
          );
        }
        return new Response(JSON.stringify(SAMPLE_SMART_SPLIT), { status: 200 });
      }
      if (url.includes('/api/exit/swap-tx')) {
        return new Response(
          JSON.stringify({
            unsignedTransactionBase64: unsignedBase64,
            inputMint: SAMPLE_TOKEN.mint,
            outputMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
            inAmount: '250000000000',
            outAmount: '1212500000',
            expectedOutUsd: 1212.5,
            priceImpactPct: 0.24,
          } satisfies SwapTxResponse),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const onClose = mock(() => {});
    const pubkey = Keypair.generate().publicKey;
    const sendTransactionMock = mock(async () => 'solscan-sig-abc');

    renderWithWallet(
      <Toaster>
        <SmartSplitDrawer
          token={SAMPLE_TOKEN}
          mode="smart-split"
          onClose={onClose}
        />
      </Toaster>,
      {
        connected: true,
        publicKey: pubkey,
        sendTransaction: sendTransactionMock,
      },
    );

    const errToast = await screen.findByTestId('toast-error');
    expect(errToast.textContent).toContain('Smart Split simulation failed');

    fireEvent.click(within(errToast).getByText('Retry'));
    await waitFor(() => {
      expect(screen.getByTestId('split-option-4x')).toBeTruthy();
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Review & Sign Tranche 1' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm & Sign in Wallet' }),
    );

    const successToast = await screen.findByTestId('toast-success');
    const solscanLink = within(successToast).getByText(/View on Solscan/).closest('a');
    expect(solscanLink?.getAttribute('href')).toBe(
      'https://solscan.io/tx/solscan-sig-abc',
    );

    const sheet = screen.getByTestId('smart-split-drawer');
    fireEvent.click(within(successToast).getByLabelText('Dismiss notification'));
    await waitFor(() => {
      expect(screen.queryByTestId('toast-success')).toBeNull();
    });
    fireEvent.keyDown(sheet, { key: 'Escape', code: 'Escape' });
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('renders ExitImpactCurveChart when Smart Split response includes 5-point curve', async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          inputMint: SAMPLE_TOKEN.mint,
          paperValueUsd: 10000,
          volume24hUsd: 28800,
          recommendedSplits: 4,
          options: [
            {
              splits: 1,
              splitPct: 100,
              chunkRawAmount: '1000000000000',
              chunkUsdPaper: 10000,
              perChunkExpectedOutUsd: 4100,
              totalExpectedOutUsd: 4100,
              estimatedPriceImpactPct: 0.59,
              intervalMinutes: 0,
              savingsUsdVsSingle: 0,
              routeAvailable: true,
            },
            {
              splits: 4,
              splitPct: 25,
              chunkRawAmount: '250000000000',
              chunkUsdPaper: 2500,
              perChunkExpectedOutUsd: 1212.5,
              totalExpectedOutUsd: 4850,
              estimatedPriceImpactPct: 0.24,
              intervalMinutes: 60,
              savingsUsdVsSingle: 750,
              routeAvailable: true,
            },
            {
              splits: 10,
              splitPct: 10,
              chunkRawAmount: '100000000000',
              chunkUsdPaper: 1000,
              perChunkExpectedOutUsd: 470,
              totalExpectedOutUsd: 4700,
              estimatedPriceImpactPct: 0.12,
              intervalMinutes: 25,
              savingsUsdVsSingle: 600,
              routeAvailable: true,
            },
          ],
          curve: [
            { sellPct: 10, rawAmount: '100000000000', expectedOutUsd: 470, priceImpactPct: 0.12, routeAvailable: true },
            { sellPct: 25, rawAmount: '250000000000', expectedOutUsd: 1212.5, priceImpactPct: 0.24, routeAvailable: true },
            { sellPct: 50, rawAmount: '500000000000', expectedOutUsd: 2950, priceImpactPct: 0.41, routeAvailable: true },
            { sellPct: 75, rawAmount: '750000000000', expectedOutUsd: 3675, priceImpactPct: 0.51, routeAvailable: true },
            { sellPct: 100, rawAmount: '1000000000000', expectedOutUsd: 4100, priceImpactPct: 0.59, routeAvailable: true },
          ],
        } satisfies SmartSplitResponse),
        { status: 200 },
      )) as unknown as typeof fetch;

    renderWithWallet(
      <SmartSplitDrawer
        token={SAMPLE_TOKEN}
        mode="smart-split"
        onClose={() => {}}
      />,
    );

    const curveChart = await screen.findByTestId('exit-impact-curve');
    expect(curveChart.textContent).toContain('Exit-Size Price Impact Curve');
    expect(curveChart.textContent).toContain('25% chunk');
  });

  it('renders CoinGecko OHLCV Time-Risk verdict banner and decay warning when EXIT_NOW is recommended', async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          inputMint: SAMPLE_TOKEN.mint,
          paperValueUsd: 10000,
          volume24hUsd: 20000,
          recommendedSplits: 1,
          timeRisk: {
            provider: 'CoinGecko',
            candlesAnalyzed: 15,
            hourlyDriftPct: -5.29,
            hourlyVolatilityPct: 3.1,
            isDrainedPool: false,
            verdict: 'EXIT_NOW',
            reason:
              "Don't split — exit now: expected decay over 9h ($1,900) exceeds slippage saved ($1,000).",
          },
          options: [
            {
              splits: 1,
              splitPct: 100,
              chunkRawAmount: '1000000000000',
              chunkUsdPaper: 10000,
              perChunkExpectedOutUsd: 4100,
              totalExpectedOutUsd: 4100,
              estimatedPriceImpactPct: 0.59,
              intervalMinutes: 0,
              savingsUsdVsSingle: 0,
              routeAvailable: true,
              totalWindowMinutes: 0,
              timeRiskCostUsd: 0,
              netExpectedOutUsd: 4100,
              netSavingsUsdVsSingle: 0,
            },
            {
              splits: 4,
              splitPct: 25,
              chunkRawAmount: '250000000000',
              chunkUsdPaper: 2500,
              perChunkExpectedOutUsd: 1212.5,
              totalExpectedOutUsd: 4850,
              estimatedPriceImpactPct: 0.24,
              intervalMinutes: 60,
              savingsUsdVsSingle: 750,
              routeAvailable: true,
              totalWindowMinutes: 180,
              timeRiskCostUsd: 920,
              netExpectedOutUsd: 3930,
              netSavingsUsdVsSingle: -170,
            },
            {
              splits: 10,
              splitPct: 10,
              chunkRawAmount: '100000000000',
              chunkUsdPaper: 1000,
              perChunkExpectedOutUsd: 510,
              totalExpectedOutUsd: 5100,
              estimatedPriceImpactPct: 0.12,
              intervalMinutes: 60,
              savingsUsdVsSingle: 1000,
              routeAvailable: true,
              totalWindowMinutes: 540,
              timeRiskCostUsd: 1900,
              netExpectedOutUsd: 3200,
              netSavingsUsdVsSingle: -900,
            },
          ],
        } satisfies SmartSplitResponse),
        { status: 200 },
      )) as unknown as typeof fetch;

    renderWithWallet(
      <SmartSplitDrawer
        token={SAMPLE_TOKEN}
        mode="smart-split"
        onClose={() => {}}
      />,
    );

    const verdict = await screen.findByTestId('time-risk-verdict');
    expect(verdict.textContent).toContain('Exit Now Recommended');
    expect(verdict.textContent).toContain('Powered by CoinGecko OHLCV');
    expect(verdict.textContent).toContain("Don't split — exit now");
    expect(screen.getByTestId('savings-10x').textContent).toContain(
      'decay > slippage',
    );
  });

  it('uses vol risk > slippage for positive-drift non-drained EXIT_NOW and syncs SwapRouteDiagram USD with 1x quote', async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          inputMint: SAMPLE_TOKEN.mint,
          paperValueUsd: 10000,
          volume24hUsd: 20000,
          recommendedSplits: 1,
          timeRisk: {
            provider: 'CoinGecko',
            candlesAnalyzed: 15,
            hourlyDriftPct: 12.5,
            hourlyVolatilityPct: 28.4,
            isDrainedPool: false,
            verdict: 'EXIT_NOW',
            reason:
              "Don't split — exit now: volatility risk over 9h ($1,900) exceeds slippage saved ($1,000).",
          },
          options: [
            {
              splits: 1,
              splitPct: 100,
              chunkRawAmount: '1000000000000',
              chunkUsdPaper: 10000,
              perChunkExpectedOutUsd: 4123.45,
              totalExpectedOutUsd: 4123.45,
              estimatedPriceImpactPct: 0.5877,
              intervalMinutes: 0,
              savingsUsdVsSingle: 0,
              routeAvailable: true,
              totalWindowMinutes: 0,
              timeRiskCostUsd: 0,
              netExpectedOutUsd: 4123.45,
              netSavingsUsdVsSingle: 0,
            },
            {
              splits: 4,
              splitPct: 25,
              chunkRawAmount: '250000000000',
              chunkUsdPaper: 2500,
              perChunkExpectedOutUsd: 1212.5,
              totalExpectedOutUsd: 4850,
              estimatedPriceImpactPct: 0.24,
              intervalMinutes: 60,
              savingsUsdVsSingle: 726.55,
              routeAvailable: true,
              totalWindowMinutes: 180,
              timeRiskCostUsd: 920,
              netExpectedOutUsd: 3930,
              netSavingsUsdVsSingle: -193.45,
            },
            {
              splits: 10,
              splitPct: 10,
              chunkRawAmount: '100000000000',
              chunkUsdPaper: 1000,
              perChunkExpectedOutUsd: 510,
              totalExpectedOutUsd: 5100,
              estimatedPriceImpactPct: 0.12,
              intervalMinutes: 60,
              savingsUsdVsSingle: 976.55,
              routeAvailable: true,
              totalWindowMinutes: 540,
              timeRiskCostUsd: 1900,
              netExpectedOutUsd: 3200,
              netSavingsUsdVsSingle: -923.45,
            },
          ],
        } satisfies SmartSplitResponse),
        { status: 200 },
      )) as unknown as typeof fetch;

    renderWithWallet(
      <SmartSplitDrawer
        token={{ ...SAMPLE_TOKEN, realExitValueUsd: 4100 }}
        mode="smart-split"
        onClose={() => {}}
      />,
    );

    const savings10x = await screen.findByTestId('savings-10x');
    expect(savings10x.textContent).toContain('vol risk > slippage');
    expect(savings10x.textContent).not.toContain('decay > slippage');

    expect(screen.getByTestId('split-option-1x').textContent).toContain(
      '$4,123.45',
    );
    expect(screen.getByTestId('swap-route-output-usd').textContent).toBe(
      '$4,123.45 (USDC)',
    );
  });

  it('blocks live swap execution in simulated Token Mode when connected wallet balance is below simulated tranche', async () => {
    const userPubkey = Keypair.generate().publicKey;
    let swapTxCalled = false;
    globalThis.fetch = (async () => {
      swapTxCalled = true;
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;

    const validMint = Keypair.generate().publicKey.toBase58();
    renderWithWallet(
      <SmartSplitDrawer
        token={{ ...SAMPLE_TOKEN, mint: validMint }}
        mode="exit-now"
        isSimulatedPosition
        onClose={() => {}}
      />,
      { connected: true, publicKey: userPubkey },
      {
        getParsedTokenAccountsByOwner: (async () => ({
          context: { slot: 1 },
          value: [
            {
              pubkey: Keypair.generate().publicKey,
              account: {
                data: {
                  program: 'spl-token',
                  space: 165,
                  parsed: {
                    info: {
                      tokenAmount: { amount: '50000000' }, // 50 BONK < 1,000,000 BONK
                    },
                  },
                },
                executable: false,
                lamports: 2039280,
                owner: PublicKey.default,
              },
            },
          ],
        })) as unknown as Connection['getParsedTokenAccountsByOwner'],
      },
    );

    const guard = await screen.findByTestId('simulated-position-guard');
    expect(guard.textContent).toContain('Simulated Token Mode position');
    await waitFor(() => {
      expect(screen.getByTestId('simulated-execution-blocked')).toBeTruthy();
      expect(guard.textContent).toContain('Live execution is blocked');
    });
    expect(screen.queryByTestId('pre-sign-confirmation')).toBeNull();
    expect(swapTxCalled).toBe(false);
  });

  it('does not abort or stick on skeletons when parent re-renders with a cloned token object mid-flight, and syncs curve node clicks', async () => {
    let fetchCount = 0;
    let abortedCount = 0;
    let resolveFetch: ((res: Response) => void) | null = null;

    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/api/exit/smart-split')) {
        fetchCount += 1;
        init?.signal?.addEventListener('abort', () => {
          abortedCount += 1;
        });
        return new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        });
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    }) as unknown as typeof fetch;

    function TestHost() {
      const [tok, setTok] = useState<TokenExitBreakdown>({ ...SAMPLE_TOKEN });
      return (
        <>
          <button
            type="button"
            data-testid="clone-token-btn"
            onClick={() =>
              setTok((prev) => ({
                ...prev,
                primaryPool: prev.primaryPool
                  ? { ...prev.primaryPool }
                  : undefined,
              }))
            }
          >
            Clone Token
          </button>
          <SmartSplitDrawer
            token={tok}
            mode="smart-split"
            open={true}
            onClose={() => {}}
          />
        </>
      );
    }

    renderWithWallet(<TestHost />);

    expect(screen.getByTestId('smart-split-skeleton')).toBeTruthy();
    expect(fetchCount).toBe(1);

    // Trigger a parent re-render with a fresh cloned token object while request is in flight
    fireEvent.click(screen.getByTestId('clone-token-btn'));
    expect(abortedCount).toBe(0);
    expect(fetchCount).toBe(1);

    resolveFetch!(
      new Response(
        JSON.stringify({
          ...SAMPLE_SMART_SPLIT,
          curve: [
            { sellPct: 10, rawAmount: '100000000000', expectedOutUsd: 510, priceImpactPct: 0.12, routeAvailable: true },
            { sellPct: 25, rawAmount: '250000000000', expectedOutUsd: 1212.5, priceImpactPct: 0.24, routeAvailable: true },
            { sellPct: 50, rawAmount: '500000000000', expectedOutUsd: 2950, priceImpactPct: 0.41, routeAvailable: true },
            { sellPct: 75, rawAmount: '750000000000', expectedOutUsd: 3675, priceImpactPct: 0.51, routeAvailable: true },
            { sellPct: 100, rawAmount: '1000000000000', expectedOutUsd: 4100, priceImpactPct: 0.59, routeAvailable: true },
          ],
        } satisfies SmartSplitResponse),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const node10 = await screen.findByTestId('exit-curve-node-10');
    expect(screen.queryByTestId('smart-split-skeleton')).toBeNull();
    expect(screen.getByTestId('split-option-4x')).toBeTruthy();
    expect(screen.getByTestId('tranche-progress-bar')).toBeTruthy();

    // Clicking the 10% curve node switches active strategy to 10x
    fireEvent.click(node10);
    expect(screen.getByTestId('split-option-10x').getAttribute('aria-pressed')).toBe('true');
  });
});
