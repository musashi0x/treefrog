'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, RefreshCw } from 'lucide-react';
import {
  type RecentWalletEntry,
  type TokenFocusAction,
  clearRecentWallets,
  computePortfolioInsights,
  loadRecentWallets,
  saveRecentWallet,
} from '@/lib/trace-utils';
import {
  type ApiErrorResponse,
  type DemoWalletPreset,
  type DrainRadarResponse,
  type PoolDrainSummary,
  type PortfolioExitValueResponse,
  type TokenExitBreakdown,
} from '@/lib/types';
import { buildWalletPath, isValidSolanaAddress } from '@/lib/wallet-url';
import { ExitSummaryPanel, TopBar } from '@/components/WowHeroCards';
import { TokenExitTable } from '@/components/TokenExitTable';
import {
  type DrawerMode,
  SmartSplitDrawer,
} from '@/components/SmartSplitDrawer';
import { useToast } from '@/components/ui/Toaster';

export function DashboardClient({
  walletAddress,
}: {
  walletAddress: string;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [walletInput, setWalletInput] = useState<string>(walletAddress);
  const [activeAddress, setActiveAddress] = useState<string>(walletAddress);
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
  const [expandedTraceMint, setExpandedTraceMint] = useState<string | null>(
    null,
  );
  const [recentWallets, setRecentWallets] = useState<RecentWalletEntry[]>([]);

  const scanAbortRef = useRef<AbortController | null>(null);
  const drainAbortRef = useRef<AbortController | null>(null);
  const scanWalletRef = useRef<
    (address: string, forceRefresh?: boolean) => Promise<void>
  >(async () => {});

  const recordScannedWallet = useCallback(
    (data: PortfolioExitValueResponse) => {
      const insights = computePortfolioInsights(data);
      const updated = saveRecentWallet({
        address: data.walletAddress,
        paperValueUsd: data.totalPaperValueUsd,
        realExitValueUsd: data.totalRealExitValueUsd,
        haircutPct: data.liquidityHaircutPct,
        grade: insights.grade,
        scannedAt: data.scannedAt,
      });
      setRecentWallets(updated);
    },
    [],
  );

  const scanWallet = useCallback(
    async (address: string, forceRefresh = false) => {
      const trimmed = address.trim();
      if (!trimmed) return;

      scanAbortRef.current?.abort();
      drainAbortRef.current?.abort();
      const controller = new AbortController();
      scanAbortRef.current = controller;

      setActiveAddress(trimmed);
      setIsScanning(true);
      setScanError(null);
      setDrawerToken(null);
      setDrainInspection(null);
      setExpandedTraceMint(null);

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
        recordScannedWallet(data);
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
    [toast, recordScannedWallet],
  );

  useEffect(() => {
    scanWalletRef.current = scanWallet;
  }, [scanWallet]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRecentWallets(loadRecentWallets());

    const controller = new AbortController();
    scanAbortRef.current = controller;

    fetch('/api/portfolio/exit-value', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        walletAddress,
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
        recordScannedWallet(data);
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
            onClick: () => void scanWallet(walletAddress, true),
          },
        });
      });

    return () => {
      controller.abort();
      drainAbortRef.current?.abort();
    };
  }, [scanWallet, walletAddress, toast, recordScannedWallet]);

  const handleNavigateOrScan = useCallback(
    (address: string) => {
      const trimmed = address.trim();
      if (!trimmed) return;

      if (!isValidSolanaAddress(trimmed)) {
        toast({
          variant: 'error',
          title: 'Invalid Solana wallet address',
          description: 'Enter a valid Base58 Solana public key.',
        });
        return;
      }

      if (trimmed !== walletAddress) {
        router.push(buildWalletPath(trimmed));
      } else {
        void scanWallet(trimmed, true);
      }
    },
    [walletAddress, router, scanWallet, toast],
  );

  const handleSelectDemo = useCallback(
    (preset: DemoWalletPreset) => {
      handleNavigateOrScan(preset.address);
    },
    [handleNavigateOrScan],
  );

  const handleInspectDrain = useCallback(
    async (_token: TokenExitBreakdown, pool: PoolDrainSummary) => {
      drainAbortRef.current?.abort();
      const controller = new AbortController();
      drainAbortRef.current = controller;

      setInspectingPoolAddress(pool.poolAddress);
      try {
        const params = new URLSearchParams({
          dex: pool.dex,
        });
        const res = await fetch(
          `/api/pools/${encodeURIComponent(pool.poolAddress)}/drain-radar?${params.toString()}`,
          { signal: controller.signal },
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
        if (controller.signal.aborted) return;
        setDrainInspection(data);
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error ? err.message : 'Unable to fetch drain radar.';
        toast({
          variant: 'error',
          title: 'Drain Radar inspection failed',
          description: message,
        });
      } finally {
        if (!controller.signal.aborted) {
          setInspectingPoolAddress(null);
        }
      }
    },
    [toast],
  );

  const handleFocusToken = useCallback(
    (mint: string, action: TokenFocusAction) => {
      const token = portfolio?.tokens.find((t) => t.mint === mint);
      if (!token) return;

      if (action === 'exit-now') {
        setDrawerMode('exit-now');
        setDrawerToken(token);
        return;
      }

      if (action === 'smart-split') {
        setDrawerMode('smart-split');
        setDrawerToken(token);
        return;
      }

      if (typeof document !== 'undefined') {
        const candidates = [
          document.getElementById(`token-row-${mint}`),
          document.getElementById(`token-card-${mint}`),
        ].filter((el): el is HTMLElement => el !== null);
        const visibleTarget =
          candidates.find((el) => el.offsetParent !== null) ?? candidates[0];
        visibleTarget?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }

      if (action === 'drain' && token.primaryPool) {
        void handleInspectDrain(token, token.primaryPool);
        return;
      }

      setExpandedTraceMint(mint);
    },
    [portfolio, handleInspectDrain],
  );

  return (
    <main className="treefrog-canopy-bg flex min-h-screen w-full flex-col overflow-x-clip bg-bg text-fg">
      {/* Slim Sticky Top Bar */}
      <TopBar
        walletInput={walletInput}
        onWalletInputChange={setWalletInput}
        onScan={handleNavigateOrScan}
        onSelectDemo={handleSelectDemo}
        activeAddress={activeAddress}
        isLoading={isScanning}
        recentWallets={recentWallets}
        onClearRecentWallets={() => setRecentWallets(clearRecentWallets())}
      />

      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-4 sm:gap-5 sm:px-6 sm:py-6 lg:px-8">
        <div>
          <Link
            href="/"
            aria-label="Back to Scanner"
            title="Back to Scanner"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/90 bg-surface text-fg-muted transition hover:border-accent/60 hover:bg-surface-2 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {/* Exit Summary Panel */}
        <ExitSummaryPanel
          portfolio={portfolio}
          isLoading={isScanning}
          onRefresh={() => void scanWallet(activeAddress, true)}
          onFocusToken={handleFocusToken}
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
              aria-label="Retry Scan"
              title="Retry Scan"
              onClick={() => void scanWallet(activeAddress, true)}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-loss/50 bg-loss/15 text-loss transition hover:bg-loss/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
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
          expandedTraceMint={expandedTraceMint}
          onToggleTrace={setExpandedTraceMint}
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
