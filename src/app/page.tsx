'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Flame,
  Info,
  Radar,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  type ApiErrorResponse,
  DEMO_WALLET_PRESETS,
  type DemoWalletPreset,
  type DrainRadarResponse,
  type PoolDrainSummary,
  type PortfolioExitValueResponse,
  type TokenExitBreakdown,
} from '@/lib/types';
import { formatUsd, WowHeroCards } from '@/components/WowHeroCards';
import { TokenExitTable } from '@/components/TokenExitTable';
import {
  type DrawerMode,
  SmartSplitDrawer,
} from '@/components/SmartSplitDrawer';

const INITIAL_DEMO_PRESET = DEMO_WALLET_PRESETS[0];

export default function HomePage() {
  const [walletInput, setWalletInput] = useState<string>(
    INITIAL_DEMO_PRESET.address,
  );
  const [activeAddress, setActiveAddress] = useState<string>(
    INITIAL_DEMO_PRESET.address,
  );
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
  const [drainError, setDrainError] = useState<string | null>(null);

  const scanAbortRef = useRef<AbortController | null>(null);

  const scanWallet = useCallback(async (address: string, forceRefresh = false) => {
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
    setDrainError(null);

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
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      const message =
        err instanceof Error
          ? err.message
          : 'Network error while scanning portfolio.';
      setScanError(message);
    } finally {
      if (!controller.signal.aborted) {
        setIsScanning(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    scanAbortRef.current = controller;

    fetch('/api/portfolio/exit-value', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        walletAddress: INITIAL_DEMO_PRESET.address,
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
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Network error while scanning portfolio.';
        setScanError(message);
        setIsScanning(false);
      });

    return () => {
      controller.abort();
    };
  }, []);

  const handleSelectDemo = useCallback(
    (preset: DemoWalletPreset) => {
      void scanWallet(preset.address);
    },
    [scanWallet],
  );

  const handleInspectDrain = useCallback(
    async (token: TokenExitBreakdown, pool: PoolDrainSummary) => {
      setInspectingPoolAddress(pool.poolAddress);
      setDrainError(null);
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
        setDrainError(
          err instanceof Error ? err.message : 'Unable to fetch drain radar.',
        );
      } finally {
        setInspectingPoolAddress(null);
      }
    },
    [],
  );

  return (
    <main className="min-h-screen w-full overflow-x-hidden bg-slate-950 text-slate-100">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* Tiers 1 & 2 */}
        <WowHeroCards
          walletInput={walletInput}
          onWalletInputChange={setWalletInput}
          onScan={(addr) => void scanWallet(addr)}
          onSelectDemo={handleSelectDemo}
          activeAddress={activeAddress}
          portfolio={portfolio}
          isLoading={isScanning}
        />

        {/* API Error Banner with Retry */}
        {scanError ? (
          <div
            role="alert"
            data-testid="scan-error-banner"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/45 bg-rose-950/45 p-4 text-sm text-rose-100"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
              <div>
                <p className="font-semibold">Portfolio scan failed</p>
                <p className="text-xs text-rose-200/90">{scanError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void scanWallet(activeAddress, true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/50 bg-rose-500/20 px-3.5 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/30"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Scan
            </button>
          </div>
        ) : null}

        {/* >25 Token Truncation Notice */}
        {portfolio?.truncated ? (
          <div
            role="status"
            data-testid="truncation-banner"
            className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-950/35 p-4 text-xs text-amber-100 sm:text-sm"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <p>
              This wallet holds{' '}
              <strong className="font-mono">
                {portfolio.totalFungibleTokensFound}
              </strong>{' '}
              fungible tokens. Only the top{' '}
              <strong className="font-mono">
                {portfolio.analyzedTokenCount}
              </strong>{' '}
              fungible tokens were analyzed to stay within live quote rate limits.
            </p>
          </div>
        ) : null}

        {/* Degraded Cache Notice */}
        {portfolio?.degradedCache ? (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-2.5 text-xs text-slate-400"
          >
            <Info className="h-3.5 w-3.5 text-slate-400" />
            <span>
              Running in live-fetch fallback mode (shared Redis cache unavailable).
            </span>
          </div>
        ) : null}

        {/* Live Drain Radar Inspection Panel */}
        {drainError ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-200"
          >
            <span>{drainError}</span>
            <button
              type="button"
              onClick={() => setDrainError(null)}
              aria-label="Dismiss drain radar error"
              className="rounded p-1 hover:bg-rose-900/50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {drainInspection ? (
          <section
            data-testid="drain-radar-detail"
            className="rounded-2xl border border-slate-700/90 bg-slate-900/90 p-4 text-xs sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {drainInspection.isDrained ? (
                  <Flame className="h-4 w-4 text-rose-400" />
                ) : (
                  <Radar className="h-4 w-4 text-emerald-400" />
                )}
                <h3 className="text-sm font-semibold text-white">
                  Drain Radar: {drainInspection.dex} ({drainInspection.status})
                </h3>
                {drainInspection.isDrained ? (
                  <span className="rounded-full border border-rose-500/50 bg-rose-500/20 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                    Rút thanh khoản gần đây
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setDrainInspection(null)}
                aria-label="Close drain radar detail"
                className="rounded-lg border border-slate-700 bg-slate-800 p-1 text-slate-300 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-3 grid gap-2 text-slate-300 sm:grid-cols-4">
              <div>
                Reserve:{' '}
                <strong className="font-mono text-white">
                  {formatUsd(drainInspection.reserveInUsd)}
                </strong>
              </div>
              <div>
                24h Volume:{' '}
                <strong className="font-mono text-white">
                  {formatUsd(drainInspection.volume24hUsd)}
                </strong>
              </div>
              <div>
                Recent Removals:{' '}
                <strong className="font-mono text-rose-300">
                  {drainInspection.recentRemoveCount} (
                  {formatUsd(drainInspection.recentRemoveTotalUsd)})
                </strong>
              </div>
              <div>
                Method:{' '}
                <strong className="font-mono text-slate-200">
                  {drainInspection.detectionMethod}
                </strong>
              </div>
            </div>
          </section>
        ) : null}

        {/* Tier 4: Smart Split / Exit Now Drawer */}
        {drawerToken ? (
          <SmartSplitDrawer
            token={drawerToken}
            mode={drawerMode}
            onClose={() => setDrawerToken(null)}
          />
        ) : null}

        {/* Tier 3: Token Breakdown & Drain Radar Table */}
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
        />
      </div>
    </main>
  );
}
