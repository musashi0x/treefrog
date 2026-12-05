import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import {
  ConnectionContext,
  WalletContext,
  type WalletContextState,
} from '@solana/wallet-adapter-react';
import { WalletModalContext } from '@solana/wallet-adapter-react-ui';
import { type Connection, PublicKey } from '@solana/web3.js';
import {
  DEMO_WALLET_PRESETS,
  type TokenExitReportResponse,
  USDC_MINT,
} from '@/lib/types';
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
const { TokenReportClient } = await import('@/components/TokenReportClient');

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
    <ConnectionContext.Provider
      value={{ connection: {} as unknown as Connection }}
    >
      <WalletContext.Provider value={makeWalletContext(walletOverrides)}>
        <WalletModalContext.Provider
          value={{ visible: false, setVisible: () => {} }}
        >
          {ui}
        </WalletModalContext.Provider>
      </WalletContext.Provider>
    </ConnectionContext.Provider>,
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
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    pushMock.mockClear();
    localStorage.clear();
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      })) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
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

  it('switches to Token Mode, selects $25,000 size, and navigates to /token/[mint]?size=25000', () => {
    renderWithWallet(<LandingClient />);

    fireEvent.click(screen.getByTestId('mode-tab-token'));
    fireEvent.click(screen.getByRole('button', { name: '$25,000' }));

    const mintInput = screen.getByLabelText('Solana token mint address');
    fireEvent.change(mintInput, { target: { value: VALID_ADDR } });
    fireEvent.click(
      screen.getByRole('button', { name: 'Simulate Token Exit' }),
    );

    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith(`/token/${VALID_ADDR}?size=25000`);
  });

  it('formats CoinGecko reserves compactly, surfaces Simulated Demo on fallback, and shows loading feedback on pool tab toggle', async () => {
    let resolveNewPools: ((res: Response) => void) | null = null;
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('kind=new')) {
        return new Promise<Response>((resolve) => {
          resolveNewPools = resolve;
        });
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            kind: 'trending',
            dataSource: 'demo_fallback',
            cacheHit: false,
            pools: [
              {
                poolAddress: 'PoolTrend1111111111111111111111111111111111',
                mint: VALID_ADDR,
                symbol: 'BB84',
                name: 'BB84 Token',
                decimals: 6,
                dex: 'PumpSwap',
                priceUsd: 0.01,
                reserveInUsd: 593442.02,
                volume24hUsd: 120000,
                priceChange24hPct: 12.4,
              },
            ],
          }),
          { status: 200 },
        ),
      );
    }) as unknown as typeof fetch;

    renderWithWallet(<LandingClient />);

    const section = await screen.findByTestId('landing-trending-tokens');
    await waitFor(() => {
      expect(screen.getByTestId('discovery-pools-grid')).toBeTruthy();
    });

    expect(section.textContent).toContain('Liq: $593.4k');
    const cta = screen.getByText('Simulate $5,000 →');
    expect(cta.className).toContain('whitespace-nowrap');
    expect(screen.getByTestId('discovery-demo-badge').textContent).toContain(
      'Simulated Demo',
    );

    // Toggle to New Pools -> shows Updating pools... and dims grid while in flight
    fireEvent.click(screen.getByRole('button', { name: 'New Pools' }));
    expect(screen.getByTestId('discovery-updating-indicator').textContent).toContain(
      'Updating pools...',
    );
    const grid = screen.getByTestId('discovery-pools-grid');
    expect(grid.getAttribute('aria-busy')).toBe('true');
    expect(grid.className).toContain('opacity-60');

    // Resolve New Pools with live data -> Simulated Demo badge disappears & loading clears
    resolveNewPools!(
      new Response(
        JSON.stringify({
          kind: 'new',
          dataSource: 'live',
          cacheHit: false,
          pools: [
            {
              poolAddress: 'PoolNew111111111111111111111111111111111111',
              mint: OTHER_ADDR,
              symbol: 'NEWP',
              name: 'New Pool',
              decimals: 6,
              dex: 'Meteora',
              priceUsd: 0.02,
              reserveInUsd: 1_200_000,
              volume24hUsd: 40000,
            },
          ],
        }),
        { status: 200 },
      ),
    );

    await waitFor(() => {
      expect(screen.queryByTestId('discovery-updating-indicator')).toBeNull();
    });
    expect(screen.getByText('NEWP')).toBeTruthy();
    expect(screen.getByText('Liq: $1.2M')).toBeTruthy();
    expect(screen.queryByTestId('discovery-demo-badge')).toBeNull();
  });
});

function makeTokenReport(
  overrides: {
    positionUsd?: number;
    factorCount?: number;
    hourlyDriftPct?: number;
    isDrainedPool?: boolean;
  } = {},
): TokenExitReportResponse {
  const positionUsd = overrides.positionUsd ?? 5000;
  const factorCount = overrides.factorCount ?? 5;
  const hourlyDriftPct = overrides.hourlyDriftPct ?? 14.2;
  const isDrainedPool = overrides.isDrainedPool ?? false;

  const allFactors = [
    {
      id: 'gt_score' as const,
      label: 'CoinGecko GT Score',
      detail: '72.0 / 100',
      points: 0,
      maxPoints: 25,
      severity: 'ok' as const,
    },
    {
      id: 'top_holders' as const,
      label: 'Top 10 Holders',
      detail: '22.0% of supply',
      points: 0,
      maxPoints: 25,
      severity: 'ok' as const,
    },
    {
      id: 'mint_authority' as const,
      label: 'Mint Authority',
      detail: 'Renounced',
      points: 0,
      maxPoints: 15,
      severity: 'ok' as const,
    },
    {
      id: 'freeze_authority' as const,
      label: 'Freeze Authority',
      detail: 'Renounced',
      points: 0,
      maxPoints: 15,
      severity: 'ok' as const,
    },
    {
      id: 'pool_drain' as const,
      label: 'Pool Drain Radar',
      detail: 'No LP withdrawals (24h)',
      points: 0,
      maxPoints: 20,
      severity: 'ok' as const,
    },
  ];

  return {
    mint: VALID_ADDR,
    positionUsd,
    scannedAt: '2026-12-03T12:00:00.000Z',
    dataSource: 'live',
    token: {
      mint: VALID_ADDR,
      symbol: 'BB84',
      name: 'BB84 Token',
      tokenProgram: 'spl-token',
      decimals: 6,
      rawBalance: '500000000000',
      uiBalance: 500000,
      spotPriceUsd: positionUsd / 500000,
      priceSource: 'coingecko',
      paperValueUsd: positionUsd,
      realExitValueUsd: positionUsd * 0.72,
      lossUsd: positionUsd * 0.28,
      haircutPct: 28,
      priceImpactPct: 0.28,
      routeFound: true,
      status: 'HIGH_IMPACT',
      statusLabel: 'High Price Impact',
      primaryPool: {
        poolAddress: 'PoolToken1111111111111111111111111111111111',
        dex: 'PumpSwap',
        reserveInUsd: 25000,
        volume24hUsd: 80000,
        isDrained: isDrainedPool,
        drainSeverity: 'NONE',
        recentRemoveUsd: 0,
        detectionMethod: 'liquidity_events',
      },
      quoteTrace: {
        outputMint: USDC_MINT,
        outputSymbol: 'USDC',
        source: 'jupiter_v2',
        hops: [],
      },
      exitRisk: {
        score: 12,
        level: 'LOW',
        label: 'Low Risk',
        provider: 'CoinGecko',
        factors: allFactors.slice(0, factorCount),
      },
    },
    smartSplit: {
      inputMint: VALID_ADDR,
      paperValueUsd: positionUsd,
      volume24hUsd: 80000,
      recommendedSplits: 1,
      timeRisk: {
        provider: 'CoinGecko',
        candlesAnalyzed: 12,
        hourlyDriftPct,
        hourlyVolatilityPct: 32.5,
        isDrainedPool,
        verdict: 'EXIT_NOW',
        reason:
          "Don't split — exit now: volatility risk over 9h ($900) exceeds slippage saved ($300).",
      },
      options: [
        {
          splits: 1,
          splitPct: 100,
          chunkRawAmount: '500000000000',
          chunkUsdPaper: positionUsd,
          perChunkExpectedOutUsd: positionUsd * 0.72,
          totalExpectedOutUsd: positionUsd * 0.72,
          estimatedPriceImpactPct: 0.28,
          intervalMinutes: 0,
          savingsUsdVsSingle: 0,
          routeAvailable: true,
          totalWindowMinutes: 0,
          timeRiskCostUsd: 0,
          netExpectedOutUsd: positionUsd * 0.72,
          netSavingsUsdVsSingle: 0,
        },
        {
          splits: 4,
          splitPct: 25,
          chunkRawAmount: '125000000000',
          chunkUsdPaper: positionUsd / 4,
          perChunkExpectedOutUsd: (positionUsd * 0.8) / 4,
          totalExpectedOutUsd: positionUsd * 0.8,
          estimatedPriceImpactPct: 0.14,
          intervalMinutes: 30,
          savingsUsdVsSingle: positionUsd * 0.08,
          routeAvailable: true,
          totalWindowMinutes: 90,
          timeRiskCostUsd: positionUsd * 0.12,
          netExpectedOutUsd: positionUsd * 0.68,
          netSavingsUsdVsSingle: -(positionUsd * 0.04),
        },
        {
          splits: 10,
          splitPct: 10,
          chunkRawAmount: '50000000000',
          chunkUsdPaper: positionUsd / 10,
          perChunkExpectedOutUsd: (positionUsd * 0.85) / 10,
          totalExpectedOutUsd: positionUsd * 0.85,
          estimatedPriceImpactPct: 0.08,
          intervalMinutes: 20,
          savingsUsdVsSingle: positionUsd * 0.13,
          routeAvailable: true,
          totalWindowMinutes: 180,
          timeRiskCostUsd: positionUsd * 0.2,
          netExpectedOutUsd: positionUsd * 0.65,
          netSavingsUsdVsSingle: -(positionUsd * 0.07),
        },
      ],
    },
  };
}

describe('TokenReportClient', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('uses 3-col Exit Risk grid for 5 factors, shows Recalculating... on size change, and aligns vol risk copy', async () => {
    let resolve25k: ((res: Response) => void) | null = null;
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as {
        positionUsd?: number;
      };
      if (parsed.positionUsd === 25000) {
        return new Promise<Response>((resolve) => {
          resolve25k = resolve;
        });
      }
      return Promise.resolve(
        new Response(
          JSON.stringify(
            makeTokenReport({
              positionUsd: 5000,
              factorCount: 5,
              hourlyDriftPct: 14.2,
              isDrainedPool: false,
            }),
          ),
          { status: 200 },
        ),
      );
    }) as unknown as typeof fetch;

    renderWithWallet(
      <TokenReportClient mint={VALID_ADDR} initialPositionUsd={5000} />,
    );

    const grid = await screen.findByTestId('token-report-exit-risk-grid');
    expect(grid.className).toContain('lg:grid-cols-3');
    expect(grid.className).not.toContain('lg:grid-cols-4');

    expect(screen.getByTestId('token-savings-10x').textContent).toContain(
      'vol risk > slippage',
    );

    // Click $25,000 while $5,000 report is loaded -> Recalculating... + dimmed body
    fireEvent.click(screen.getByRole('button', { name: '$25,000' }));
    expect(
      screen.getByTestId('token-recalculating-indicator').textContent,
    ).toContain('Recalculating...');
    const body = screen.getByTestId('token-report-body');
    expect(body.getAttribute('aria-busy')).toBe('true');
    expect(body.className).toContain('opacity-65');

    // Resolve with 4 factors + negative drift -> lg:grid-cols-4 and decay > slippage
    resolve25k!(
      new Response(
        JSON.stringify(
          makeTokenReport({
            positionUsd: 25000,
            factorCount: 4,
            hourlyDriftPct: -12.4,
            isDrainedPool: true,
          }),
        ),
        { status: 200 },
      ),
    );

    await waitFor(() => {
      expect(screen.queryByTestId('token-recalculating-indicator')).toBeNull();
    });
    expect(
      screen.getByTestId('token-report-exit-risk-grid').className,
    ).toContain('lg:grid-cols-4');
    expect(screen.getByTestId('token-savings-10x').textContent).toContain(
      'decay > slippage',
    );
  });
});
