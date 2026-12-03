'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import {
  type ApiErrorResponse,
  DEMO_WALLET_PRESETS,
  type DemoWalletPreset,
  type DrainRadarResponse,
  type PoolDrainSummary,
  type PortfolioExitValueResponse,
  type TokenExitBreakdown,
} from '@/lib/types';
import { parseWalletQueryParam } from '@/lib/wallet-url';
import { ExitSummaryPanel, TopBar } from '@/components/WowHeroCards';
import { TokenExitTable } from '@/components/TokenExitTable';
import {
  type DrawerMode,
  SmartSplitDrawer,
} from '@/components/SmartSplitDrawer';
import { useToast } from '@/components/ui/Toaster';

const INITIAL_DEMO_PRESET = DEMO_WALLET_PRESETS[0];

function replaceWalletUrl(address: string) {
  if (typeof window === 'undefined') return;
  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.set('wallet', address);
  window.history.replaceState(
    null,
    '',
    `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`,
  );
}

export function DashboardClient({
  initialWallet,
}: {
  initialWallet?: string;
}) {
  const { toast } = useToast();
  const startingWallet = initialWallet || INITIAL_DEMO_PRESET.address;

  const [walletInput, setWalletInput] = useState<string>(startingWallet);
  const [activeAddress, setActiveAddress] = useState<string>(startingWallet);
  const [portfolio, setPortfolio] =
    useState<PortfolioExitValueResponse | null>(null);
  const [isScanning, setIsScanning] = useState<boolean>(true);
  const [scanError, setScanError] = useState<string | null>(null);

  const [drawerToken, setDrawerToken] = useState<TokenExitBreakdown | null>(
    null,
  );
  const [drawerMode, setDrawerMode] = useState<DrawerMode>('smart-split');

  const [inspectingPoolAddress, setInspectingPoolAddress] = useState<
    string | null
  >(null);
  const [drainInspection, setDrainInspection] =
    useState<DrainRadarResponse | null>(null);

  const scanAbortRef = useRef<AbortController | null>(null);
  const scanWalletRef = useRef<
    (address: string, forceRefresh?: boolean) => Promise<void>
  >(async () => {});

  const scanWallet = useCallback(
    async (address: string, forceRefresh = false) => {
      const trimmed = address.trim();
      if (!trimmed) return;

      scanAbortRef.current?.abort();
      const controller = new AbortController();
      scanAbortRef.current = controller;

      setActiveAddress(trimmed);
      setIsScanning(true);
      setScanError(null);
      setDrawerToken(null);
      setDrainInspection(null);

      try {
        const response = await fetch('/api/portfolio/exit-value', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            walletAddress: trimmed,
            forceRefresh,
          }),
        });

        if (!response.ok) {
          const errBody = (await response
            .json()
            .catch(() => null)) as ApiErrorResponse | null;
          throw new Error(
            errBody?.error ||
              `Failed to scan wallet exit value (HTTP ${response.status})`,
          );
        }

        const data = (await response.json()) as PortfolioExitValueResponse;
        if (controller.signal.aborted) return;
        setPortfolio(data);
        replaceWalletUrl(trimmed);
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Network error while scanning portfolio.';
        setScanError(message);
        toast({
          variant: 'error',
          title: 'Portfolio scan failed',
          description: message,
          action: {
            label: 'Retry',
            onClick: () => void scanWalletRef.current(trimmed, true),
          },
        });
      } finally {
        if (!controller.signal.aborted) {
          setIsScanning(false);
        }
      }
    },
    [toast],
  );

  useEffect(() => {
    scanWalletRef.current = scanWallet;
  }, [scanWallet]);

  useEffect(() => {
    const resolved = parseWalletQueryParam(
      typeof window !== 'undefined' ? window.location.search : '',
      startingWallet,
    );

    if (resolved.isFromUrl) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setWalletInput(resolved.address);
      setActiveAddress(resolved.address);
    } else if (resolved.isInvalid) {
      toast({
        variant: 'warn',
        title: 'Invalid wallet URL parameter',
        description:
          'The wallet address in the URL was invalid. Showing the default demo wallet instead.',
      });
    }

    const controller = new AbortController();
    scanAbortRef.current = controller;

    fetch('/api/portfolio/exit-value', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        walletAddress: resolved.address,
        forceRefresh: false,
      }),
    })
      .then(async (response) => {
        if (!response.ok) {
          const errBody = (await response
            .json()
            .catch(() => null)) as ApiErrorResponse | null;
          throw new Error(
            errBody?.error ||
              `Failed to scan wallet exit value (HTTP ${response.status})`,
          );
        }
        return (await response.json()) as PortfolioExitValueResponse;
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        setPortfolio(data);
        setIsScanning(false);
        replaceWalletUrl(resolved.address);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Network error while scanning portfolio.';
        setScanError(message);
        setIsScanning(false);
        toast({
          variant: 'error',
          title: 'Portfolio scan failed',
          description: message,
          action: {
            label: 'Retry',
            onClick: () => void scanWallet(resolved.address, true),
          },
        });
      });

    return () => {
      controller.abort();
    };
  }, [scanWallet, startingWallet, toast]);

  const handleSelectDemo = useCallback(
    (preset: DemoWalletPreset) => {
      void scanWallet(preset.address);
    },
    [scanWallet],
  );

  const handleInspectDrain = useCallback(
    async (token: TokenExitBreakdown, pool: PoolDrainSummary) => {
      setInspectingPoolAddress(pool.poolAddress);
      try {
        const params = new URLSearchParams({
          dex: pool.dex,
          tokenAddress: token.mint,
        });
        const res = await fetch(
          `/api/pools/${encodeURIComponent(pool.poolAddress)}/drain-radar?${params.toString()}`,
        );
        if (!res.ok) {
          const errBody = (await res
            .json()
            .catch(() => null)) as ApiErrorResponse | null;
          throw new Error(
            errBody?.error ||
              `Failed to inspect pool drain radar (HTTP ${res.status})`,
          );
        }
        const data = (await res.json()) as DrainRadarResponse;
        setDrainInspection(data);
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : 'Unable to fetch drain radar.';
        toast({
          variant: 'error',
          title: 'Drain Radar inspection failed',
          description: message,
        });
      } finally {
        setInspectingPoolAddress(null);
      }
    },
    [toast],
  );

  return (
    <main className="treefrog-canopy-bg flex min-h-screen w-full flex-col overflow-x-clip bg-bg text-fg">
      {/* Slim Sticky Top Bar */}
      <TopBar
        walletInput={walletInput}
        onWalletInputChange={setWalletInput}
        onScan={(addr) => void scanWallet(addr)}
        onSelectDemo={handleSelectDemo}
        activeAddress={activeAddress}
        isLoading={isScanning}
      />

      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
        {/* Exit Summary Panel */}
        <ExitSummaryPanel
          portfolio={portfolio}
          isLoading={isScanning}
          onRefresh={() => void scanWallet(activeAddress, true)}
        />

        {/* Slim Inline Scan Error Row */}
        {scanError ? (
          <div
            role="alert"
            data-testid="scan-error-banner"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-loss/45 bg-loss/10 px-4 py-3 text-sm text-fg"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-loss"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold text-loss">Portfolio scan failed</p>
                <p className="text-xs text-fg-muted">{scanError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void scanWallet(activeAddress, true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-loss/50 bg-loss/15 px-3 py-1.5 text-xs font-semibold text-loss transition hover:bg-loss/25"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry Scan
            </button>
          </div>
        ) : null}

        {/* Token Breakdown & Inline Drain Radar Table */}
        <TokenExitTable
          tokens={portfolio?.tokens ?? []}
          isLoading={isScanning}
          onSelectSmartSplit={(token) => {
            setDrawerMode('smart-split');
            setDrawerToken(token);
          }}
          onSelectExitNow={(token) => {
            setDrawerMode('exit-now');
            setDrawerToken(token);
          }}
          onInspectDrain={(token, pool) => void handleInspectDrain(token, pool)}
          inspectingPoolAddress={inspectingPoolAddress}
          drainInspection={drainInspection}
          onCloseDrain={() => setDrainInspection(null)}
        />
      </div>

      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 border-t border-border/70 px-4 py-4 text-[11px] text-fg-subtle sm:px-6 lg:px-8">
        <span className="font-medium text-fg-muted">Treefrog</span>
        <span>
          Non-custodial · Data via CoinGecko Onchain API, Jupiter Swap V2 &amp; Helius DAS
        </span>
      </footer>

      {/* Modal Slide-Over Smart Split / Exit Now Sheet */}
      <SmartSplitDrawer
        token={drawerToken}
        mode={drawerMode}
        open={drawerToken !== null}
        onOpenChange={(open) => {
          if (!open) setDrawerToken(null);
        }}
        onClose={() => setDrawerToken(null)}
      />
    </main>
  );
}
