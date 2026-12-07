'use client';

import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { useWallet } from '@solana/wallet-adapter-react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  FlaskConical,
  Link2,
  Play,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Split,
  Zap,
} from 'lucide-react';
import { Address } from '@/components/ui/Address';
import { CountUp } from '@/components/ui/CountUp';
import { OhlcvSparkline } from '@/components/ui/DrainRadarCharts';
import { ExitImpactCurveChart } from '@/components/ui/ExitCurveChart';
import { SwapRouteDiagram } from '@/components/ui/SwapRouteDiagram';
import { TreefrogLogo } from '@/components/ui/TreefrogLogo';
import { useToast } from '@/components/ui/Toaster';
import {
  type DrawerMode,
  SmartSplitDrawer,
} from '@/components/SmartSplitDrawer';
import {
  formatTokenAmount,
  formatUsd,
  isTokenTrapped,
} from '@/components/WowHeroCards';
import { TERMS } from '@/lib/copy';
import { buildBlinkDialUrl } from '@/lib/solana-actions';
import { formatSpotPrice, getExitRiskGridColsClass } from '@/lib/trace-utils';
import {
  type ApiErrorResponse,
  type TokenExitReportResponse,
} from '@/lib/types';
import {
  TOKEN_POSITION_PRESETS,
  buildTokenPath,
  isValidSolanaAddress,
} from '@/lib/wallet-url';

const emptySubscribe = () => () => {};

export interface TokenReportClientProps {
  mint: string;
  initialPositionUsd: number;
}

export function TokenReportClient({
  mint,
  initialPositionUsd,
}: TokenReportClientProps) {
  const router = useRouter();
  const { connected, connecting } = useWallet();
  const { toast } = useToast();
  const toastRef = useRef(toast);
  useEffect(() => {
    toastRef.current = toast;
  }, [toast]);
  const [copiedLink, setCopiedLink] = useState(false);

  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [mintInput, setMintInput] = useState(mint);
  const [positionUsd, setPositionUsd] = useState(initialPositionUsd);
  const [prevInitialUsd, setPrevInitialUsd] = useState(initialPositionUsd);
  const [customSizeInput, setCustomSizeInput] = useState(
    String(initialPositionUsd),
  );
  const [report, setReport] = useState<TokenExitReportResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  if (prevInitialUsd !== initialPositionUsd) {
    setPrevInitialUsd(initialPositionUsd);
    if (initialPositionUsd !== positionUsd) {
      setPositionUsd(initialPositionUsd);
      setCustomSizeInput(String(initialPositionUsd));
      setIsLoading(true);
    }
  }

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<DrawerMode>('smart-split');
  const [selectedSplitsOverride, setSelectedSplitsOverride] = useState<
    1 | 4 | 10 | null
  >(null);

  const abortRef = useRef<AbortController | null>(null);

  const runSimulation = useCallback(
    async (targetMint: string, targetUsd: number, forceRefresh = false) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsLoading(true);
      setError(null);

      try {
        const res = await fetch('/api/token/exit-report', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            mint: targetMint,
            positionUsd: targetUsd,
            forceRefresh,
          }),
        });

        if (!res.ok) {
          const errBody = (await res
            .json()
            .catch(() => null)) as ApiErrorResponse | null;
          throw new Error(
            errBody?.error ||
              `Failed to simulate token exit (HTTP ${res.status})`,
          );
        }

        const data = (await res.json()) as TokenExitReportResponse;
        if (controller.signal.aborted) return;
        setReport(data);
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Network error while simulating token exit.';
        setError(message);
        toast({
          variant: 'error',
          title: 'Token simulation failed',
          description: message,
        });
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [toast],
  );

  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;

    fetch('/api/token/exit-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        mint,
        positionUsd,
        forceRefresh: false,
      }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const errBody = (await res
            .json()
            .catch(() => null)) as ApiErrorResponse | null;
          throw new Error(
            errBody?.error ||
              `Failed to simulate token exit (HTTP ${res.status})`,
          );
        }
        return (await res.json()) as TokenExitReportResponse;
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        setReport(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Network error while simulating token exit.';
        setError(message);
        toastRef.current({
          variant: 'error',
          title: 'Token simulation failed',
          description: message,
        });
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [mint, positionUsd]);

  const handleSelectSize = (sizeUsd: number) => {
    const clamped = Math.min(10_000_000, Math.max(10, Math.round(sizeUsd)));
    setError(null);
    setSelectedSplitsOverride(null);
    setCustomSizeInput(String(clamped));
    if (clamped === positionUsd) {
      void runSimulation(mint, clamped, true);
      return;
    }
    setIsLoading(true);
    setPositionUsd(clamped);
    router.replace(buildTokenPath(mint, clamped), { scroll: false });
  };

  const handleCustomSizeSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const parsed = Number(customSizeInput.replace(/[$,\s]/g, ''));
    if (!Number.isFinite(parsed) || parsed < 10) {
      toast({
        variant: 'warn',
        title: 'Invalid position size',
        description: 'Enter an amount of at least $10.',
      });
      return;
    }
    handleSelectSize(parsed);
  };

  const handleMintSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = mintInput.trim();
    if (!isValidSolanaAddress(trimmed)) {
      toast({
        variant: 'warn',
        title: 'Invalid token mint',
        description: 'Paste a valid Base58 Solana token mint address.',
      });
      return;
    }
    if (trimmed === mint) {
      void runSimulation(trimmed, positionUsd, true);
      return;
    }
    router.push(buildTokenPath(trimmed, positionUsd));
  };

  const token = report?.token ?? null;
  const smartSplit = report?.smartSplit ?? null;
  const trapped = token ? isTokenTrapped(token) : false;
  const activeSplits: 1 | 4 | 10 =
    selectedSplitsOverride ?? smartSplit?.recommendedSplits ?? 4;

  return (
    <main className="treefrog-canopy-bg flex min-h-screen w-full flex-col overflow-x-clip bg-bg text-fg">
      {/* Sticky Top Bar */}
      <header className="sticky top-0 z-40 w-full border-b border-border bg-bg/92 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-accent/40 bg-accent/10">
                <TreefrogLogo className="h-5 w-5" />
              </div>
              <span className="font-display text-base font-bold text-fg">
                Treefrog
              </span>
            </Link>
            <span className="rounded border border-accent/35 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent">
              Token Mode
            </span>
          </div>

          <form
            onSubmit={handleMintSubmit}
            className="flex min-w-[260px] flex-1 items-center gap-2 sm:max-w-md"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle"
                aria-hidden="true"
              />
              <input
                type="text"
                value={mintInput}
                onChange={(e) => setMintInput(e.target.value)}
                aria-label="Solana token mint address"
                placeholder="Paste Solana token mint..."
                className="h-9 w-full rounded-lg border border-border bg-surface pr-3 pl-8 font-mono text-xs text-fg placeholder-fg-subtle focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
              />
            </div>
            <button
              type="submit"
              disabled={isLoading}
              aria-label="Simulate"
              title="Simulate token exit"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>

          <div className="shrink-0" data-testid="connect-wallet-slot">
            {mounted ? (
              <WalletMultiButton>
                {!connected && !connecting ? 'Connect Wallet' : undefined}
              </WalletMultiButton>
            ) : (
              <button
                type="button"
                disabled
                className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-surface-2 px-3.5 text-xs font-semibold text-fg opacity-90"
              >
                Connect Wallet
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            aria-label="All Trending Pools & Wallet Scanner"
            title="All Trending Pools & Wallet Scanner"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-fg-muted transition hover:border-accent/50 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>

          {/* Position Size Selector */}
          <div
            data-testid="token-size-selector"
            className="flex flex-wrap items-center gap-2"
          >
            <span className="text-xs text-fg-muted">Position Size:</span>
            {TOKEN_POSITION_PRESETS.map((preset) => {
              const active = positionUsd === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleSelectSize(preset)}
                  className={`num rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                    active
                      ? 'border-accent bg-accent/15 text-accent'
                      : 'border-border bg-surface text-fg-muted hover:border-fg-subtle hover:text-fg'
                  }`}
                >
                  {formatUsd(preset)}
                </button>
              );
            })}
            <form
              onSubmit={handleCustomSizeSubmit}
              className="flex items-center gap-1"
            >
              <input
                type="text"
                inputMode="numeric"
                aria-label="Custom USD position size"
                value={customSizeInput}
                onChange={(e) => setCustomSizeInput(e.target.value)}
                className="num h-7 w-24 rounded-md border border-border bg-surface px-2 text-xs text-fg focus:border-accent focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Apply"
                title="Apply custom position size"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface-2 text-fg-muted transition hover:border-accent/50 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>
            {isLoading && report ? (
              <span
                data-testid="token-recalculating-indicator"
                role="status"
                className="inline-flex items-center gap-1 rounded border border-accent/35 bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent"
              >
                <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
                Recalculating...
              </span>
            ) : null}
          </div>
        </div>

        {/* Loading Skeleton */}
        {isLoading && !report ? (
          <section
            data-testid="token-report-skeleton"
            aria-busy="true"
            className="space-y-4 rounded-xl border border-border bg-surface p-6"
          >
            <div className="h-6 w-56 animate-pulse rounded bg-surface-2" />
            <div className="grid gap-4 md:grid-cols-2">
              <div className="h-28 animate-pulse rounded-lg border border-border bg-surface-2/60" />
              <div className="h-28 animate-pulse rounded-lg border border-border bg-surface-2/60" />
            </div>
            <div className="h-36 animate-pulse rounded-lg border border-border bg-surface-2/60" />
          </section>
        ) : error && !report ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-loss/45 bg-loss/10 p-5"
          >
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-loss"
                aria-hidden="true"
              />
              <div>
                <p className="font-display text-sm font-semibold text-fg">
                  Could not simulate token exit
                </p>
                <p className="mt-0.5 text-xs text-fg-muted">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void runSimulation(mint, positionUsd, true)}
              aria-label="Retry"
              title="Retry simulation"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-loss/50 bg-loss/15 text-loss transition hover:bg-loss/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-loss/60"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : report && token && smartSplit ? (
          <div
            data-testid="token-report-body"
            aria-busy={isLoading}
            className={`space-y-5 transition-opacity duration-150 ${
              isLoading ? 'pointer-events-none opacity-65' : ''
            }`}
          >
            {/* Token Header + Verdict Banner */}
            <section className="treefrog-hero-glow rounded-xl border border-border bg-surface p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
                <div className="flex items-center gap-3">
                  {token.logoUri ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={token.logoUri}
                      alt={`${token.symbol} logo`}
                      width={40}
                      height={40}
                      className="h-10 w-10 rounded-full border border-border bg-surface-2 object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface-2 font-mono text-xs font-bold text-fg">
                      {token.symbol.slice(0, 3).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="font-display text-lg font-bold text-fg sm:text-xl">
                        {token.symbol}
                      </h1>
                      <span className="text-xs text-fg-muted">
                        {token.name}
                      </span>
                      {report.dataSource === 'demo_fallback' ? (
                        <span className="inline-flex items-center gap-1 rounded border border-warn/45 bg-warn/10 px-2 py-0.5 text-[10px] font-semibold text-warn">
                          <FlaskConical className="h-3 w-3" aria-hidden="true" />
                          Simulated Demo
                        </span>
                      ) : (
                        <span
                          title="Real-time on-chain Jupiter Swap V2 quotes and CoinGecko pool data from Solana Mainnet."
                          className="inline-flex items-center gap-1 rounded border border-gain/40 bg-gain/10 px-2 py-0.5 text-[10px] font-semibold text-gain"
                        >
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 rounded-full bg-gain"
                          />
                          Live On-Chain · Mainnet
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-fg-muted">
                      <Address
                        address={token.mint}
                        type="token"
                        label={token.symbol}
                      />
                      <span className="num">
                        Spot: {formatSpotPrice(token.spotPriceUsd)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="copy-report-link-btn"
                    aria-label={copiedLink ? 'Copied' : 'Copy Link'}
                    title={copiedLink ? 'Copied' : 'Copy Link'}
                    onClick={async () => {
                      const origin =
                        typeof window !== 'undefined'
                          ? window.location.origin
                          : 'https://treefrog.app';
                      const reportUrl = `${origin}${buildTokenPath(token.mint, positionUsd)}`;
                      try {
                        if (
                          typeof navigator !== 'undefined' &&
                          navigator.clipboard?.writeText
                        ) {
                          await navigator.clipboard.writeText(reportUrl);
                        }
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 2000);
                        toast({
                          variant: 'success',
                          title: 'Report link copied',
                          description: `Copied ${token.symbol} (${formatUsd(positionUsd)}) simulation URL.`,
                        });
                      } catch {
                        toast({
                          variant: 'error',
                          title: 'Could not copy link',
                          description: 'Clipboard permission denied.',
                        });
                      }
                    }}
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                      copiedLink
                        ? 'border-gain/50 bg-gain/10 text-gain'
                        : 'border-border bg-surface-2 text-fg-muted hover:border-accent/60 hover:text-accent'
                    }`}
                  >
                    {copiedLink ? (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Link2 className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    data-testid="share-blink-btn"
                    aria-label="Share Blink"
                    title="Share Blink"
                    onClick={async () => {
                      const origin =
                        typeof window !== 'undefined'
                          ? window.location.origin
                          : 'https://treefrog.app';
                      const blinkUrl = buildBlinkDialUrl(
                        origin,
                        token.mint,
                        positionUsd,
                      );
                      try {
                        if (
                          typeof navigator !== 'undefined' &&
                          navigator.clipboard?.writeText
                        ) {
                          await navigator.clipboard.writeText(blinkUrl);
                        }
                        toast({
                          variant: 'success',
                          title: 'Solana Blink link copied',
                          description:
                            'Share on X or open in Dialect to check exit value & execute 1-tap Exit Now.',
                          link: {
                            label: 'Open Blink',
                            href: blinkUrl,
                          },
                        });
                      } catch {
                        toast({
                          variant: 'error',
                          title: 'Could not copy Blink URL',
                          description: 'Clipboard permission denied.',
                        });
                      }
                    }}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-2 text-fg-muted transition hover:border-accent/60 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={trapped}
                    aria-label="Smart Split"
                    title={
                      trapped
                        ? 'Blocked: Trapped / No Route'
                        : 'Smart Split'
                    }
                    onClick={() => {
                      setDrawerMode('smart-split');
                      setDrawerOpen(true);
                    }}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-accent/50 bg-accent/15 text-accent transition hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Split className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={trapped}
                    aria-label="Exit Now"
                    title={
                      trapped
                        ? 'Blocked: Trapped / No Route'
                        : 'Exit Now'
                    }
                    onClick={() => {
                      setDrawerMode('exit-now');
                      setDrawerOpen(true);
                    }}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-warn/50 bg-warn/15 text-warn transition hover:bg-warn/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warn/60 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Zap className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void runSimulation(mint, positionUsd, true)}
                    disabled={isLoading}
                    aria-label="Refresh token simulation"
                    title="Refresh token simulation"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-2 text-fg-muted transition hover:border-accent/60 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>

              {/* Verdict Headline */}
              {smartSplit.timeRisk || trapped ? (
                <div
                  data-testid="token-report-verdict"
                  className={`mt-4 rounded-lg border p-4 text-xs ${
                    smartSplit.timeRisk?.verdict === 'EXIT_NOW' || trapped
                      ? 'border-loss/40 bg-loss/10'
                      : 'border-accent/35 bg-accent/10'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-fg">
                      {trapped
                        ? `${TERMS.TRAPPED} — $0 Real Exit`
                        : smartSplit.timeRisk?.verdict === 'EXIT_NOW'
                          ? 'Verdict: Exit Now Recommended'
                          : smartSplit.timeRisk?.verdict === 'SPLIT_4X'
                            ? 'Verdict: Split 4x Recommended'
                            : 'Verdict: Split 10x Recommended'}
                    </span>
                    <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-fg-muted">
                      Powered by CoinGecko OHLCV · Jupiter V2
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-fg">
                    {trapped
                      ? `Selling ${formatUsd(positionUsd)} of ${token.symbol} fails (>95% price impact or no viable route).`
                      : smartSplit.timeRisk?.reason}
                  </p>
                </div>
              ) : null}

              {/* Paper vs Real Exit Comparison */}
              <div className="mt-4 grid items-stretch gap-4 lg:grid-cols-[1fr_auto_1fr]">
                <div className="rounded-lg border border-border bg-bg p-4">
                  <span className="text-xs font-semibold uppercase tracking-wider text-fg-muted">
                    Simulated Position ({TERMS.PAPER_VALUE})
                  </span>
                  <div className="num mt-2 text-3xl font-bold text-fg">
                    <CountUp value={token.paperValueUsd} format={formatUsd} />
                  </div>
                  <p className="num mt-1 text-xs text-fg-muted">
                    {formatTokenAmount(token.uiBalance)} {token.symbol} ×{' '}
                    {formatSpotPrice(token.spotPriceUsd)}
                  </p>
                </div>

                <div
                  className="hidden items-center justify-center lg:flex"
                  aria-hidden="true"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface-2 text-fg-subtle">
                    <ArrowRight className="h-4 w-4" />
                  </div>
                </div>

                <div
                  className={`rounded-lg border p-4 ${
                    token.lossUsd > 0.01
                      ? 'border-loss/45 bg-loss/5'
                      : 'border-gain/45 bg-gain/5'
                  }`}
                >
                  <span
                    className={`text-xs font-semibold uppercase tracking-wider ${
                      token.lossUsd > 0.01 ? 'text-loss' : 'text-gain'
                    }`}
                  >
                    {TERMS.REAL_EXIT_VALUE}
                  </span>
                  <div className="num mt-2 text-3xl font-bold text-fg">
                    {trapped ? (
                      '$0'
                    ) : (
                      <CountUp
                        value={token.realExitValueUsd}
                        format={formatUsd}
                      />
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`num inline-flex items-center gap-1 rounded border px-2 py-0.5 font-semibold ${
                        token.lossUsd > 0.01
                          ? 'border-loss/45 bg-loss/15 text-loss'
                          : 'border-gain/40 bg-gain/10 text-gain'
                      }`}
                    >
                      {token.lossUsd > 0.01 ? (
                        <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
                      ) : null}
                      {token.lossUsd > 0.01
                        ? `-${formatUsd(token.lossUsd)} (-${token.haircutPct.toFixed(1)}%)`
                        : '$0 Haircut (0%)'}
                    </span>
                    {token.primaryPool ? (
                      <span className="text-fg-muted">
                        {token.primaryPool.dex} Reserve:{' '}
                        <strong className="num text-fg">
                          {formatUsd(token.primaryPool.reserveInUsd)}
                        </strong>
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            </section>

            {/* CoinGecko Exit Risk Breakdown */}
            {token.exitRisk ? (
              <section
                data-testid="token-report-exit-risk"
                className="rounded-xl border border-border bg-surface p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                      {token.exitRisk.level === 'LOW' ? (
                        <ShieldCheck
                          className="h-4 w-4 text-gain"
                          aria-hidden="true"
                        />
                      ) : (
                        <ShieldAlert
                          className={`h-4 w-4 ${
                            token.exitRisk.level === 'MEDIUM'
                              ? 'text-warn'
                              : 'text-loss'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                      <h2 className="font-display text-sm font-bold text-fg">
                        Exit Risk Score: {token.exitRisk.score}/100 (
                        {token.exitRisk.label})
                      </h2>
                    </div>

                    {/* Visual Segmented Exit Risk Gauge Bar */}
                    <div
                      data-testid="exit-risk-gauge"
                      role="meter"
                      aria-label={`Exit Risk Score ${token.exitRisk.score} out of 100`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={token.exitRisk.score}
                      className="flex h-2 w-32 items-center gap-0.5 sm:w-40"
                    >
                      {Array.from({ length: 10 }, (_, idx) => {
                        const threshold = (idx + 1) * 10;
                        const filled =
                          token.exitRisk!.score >= threshold - 5 &&
                          token.exitRisk!.score > 0;
                        const segColor =
                          idx < 3
                            ? 'bg-gain'
                            : idx < 6
                              ? 'bg-warn'
                              : 'bg-loss';
                        return (
                          <span
                            key={idx}
                            className={`h-full flex-1 rounded-xs transition-colors ${
                              filled ? segColor : 'bg-surface-2'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                  <span className="rounded border border-border bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-fg-muted">
                    Powered by CoinGecko
                  </span>
                </div>

                <div
                  data-testid="token-report-exit-risk-grid"
                  className={`mt-3 grid gap-2.5 ${getExitRiskGridColsClass(token.exitRisk.factors.length)}`}
                >
                  {token.exitRisk.factors.map((factor) => (
                    <div
                      key={factor.id}
                      className={`rounded-lg border px-3 py-2 text-xs ${
                        factor.severity === 'danger'
                          ? 'border-loss/35 bg-loss/5'
                          : factor.severity === 'warn'
                            ? 'border-warn/35 bg-warn/5'
                            : 'border-border bg-bg'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 font-semibold">
                        <span className="text-fg">{factor.label}</span>
                        <span
                          className={`num ${
                            factor.severity === 'danger'
                              ? 'text-loss'
                              : factor.severity === 'warn'
                                ? 'text-warn'
                                : 'text-gain'
                          }`}
                        >
                          +{factor.points}/{factor.maxPoints}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-fg-muted">
                        {factor.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Smart Split Comparison & Price Impact Curve */}
            <section className="rounded-xl border border-border bg-surface p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-fg">
                  Smart Split Strategy Comparison (1x vs. 4x vs. 10x)
                </h2>
                <span className="text-[11px] text-fg-muted">
                  Simulated via Jupiter Swap V2 + CoinGecko OHLCV
                </span>
              </div>

              {smartSplit.curve && smartSplit.curve.length >= 2 ? (
                <ExitImpactCurveChart
                  curve={smartSplit.curve}
                  selectedSplits={activeSplits}
                  paperValueUsd={smartSplit.paperValueUsd}
                  onSelectSplits={(splits) => setSelectedSplitsOverride(splits)}
                />
              ) : null}

              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {smartSplit.options.map((opt) => {
                  const isRec = smartSplit.recommendedSplits === opt.splits;
                  const isSelected = activeSplits === opt.splits;
                  const hasTimeRisk =
                    (opt.timeRiskCostUsd ?? 0) > 0 &&
                    opt.netExpectedOutUsd !== undefined;
                  const headlineUsd = hasTimeRisk
                    ? opt.netExpectedOutUsd!
                    : opt.totalExpectedOutUsd;
                  const netSavings = opt.netSavingsUsdVsSingle ?? 0;
                  const isVolatilityDrivenTimeRisk =
                    (smartSplit.timeRisk?.hourlyDriftPct ?? 0) >= 0 &&
                    !smartSplit.timeRisk?.isDrainedPool;

                  return (
                    <button
                      key={opt.splits}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedSplitsOverride(opt.splits)}
                      className={`relative flex flex-col justify-between overflow-hidden rounded-xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                        isSelected
                          ? 'border-accent bg-gradient-to-b from-accent/14 via-accent/6 to-bg ring-1 ring-accent/45 shadow-md shadow-accent/10'
                          : isRec
                            ? 'border-accent/45 bg-gradient-to-b from-accent/8 to-bg hover:border-accent/70'
                            : 'border-border bg-bg hover:border-fg-subtle'
                      }`}
                    >
                      {isRec ? (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-accent/40 via-accent to-gain/70"
                        />
                      ) : null}
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="num text-sm font-bold text-fg">
                            {opt.splits}x ({opt.splitPct}%)
                          </span>
                          {isRec ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-accent/45 bg-accent/15 px-2 py-0.5 text-[10px] font-semibold text-accent shadow-xs shadow-accent/10">
                              <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                              Recommended
                            </span>
                          ) : null}
                        </div>

                        <div className="num mt-2.5 text-2xl font-bold text-gain">
                          {opt.routeAvailable ? (
                            <CountUp value={headlineUsd} format={formatUsd} />
                          ) : (
                            '$0 Real Exit'
                          )}
                        </div>

                        {hasTimeRisk && opt.routeAvailable ? (
                          <div className="mt-1.5 space-y-0.5 text-[11px] text-fg-muted">
                            <div className="flex justify-between">
                              <span>Raw quote</span>
                              <span className="num text-fg">
                                {formatUsd(opt.totalExpectedOutUsd)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span>Time risk</span>
                              <span className="num font-semibold text-loss">
                                -{formatUsd(opt.timeRiskCostUsd!)}
                              </span>
                            </div>
                          </div>
                        ) : null}

                        <div className="mt-2 flex items-center justify-between text-xs text-fg-muted">
                          <span>Impact / Interval</span>
                          <span className="num inline-flex items-center gap-1 text-fg">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {(opt.estimatedPriceImpactPct * 100).toFixed(1)}% ·{' '}
                            {opt.intervalMinutes === 0
                              ? 'Now'
                              : `${opt.intervalMinutes}m`}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 border-t border-border pt-2">
                        {!opt.routeAvailable ? (
                          <span className="text-xs font-semibold text-loss">
                            {TERMS.TRAPPED}
                          </span>
                        ) : hasTimeRisk ? (
                          netSavings > 0 ? (
                            <span className="num inline-flex items-center rounded border border-gain/40 bg-gain/15 px-2 py-0.5 text-[11px] font-semibold text-gain">
                              +{formatUsd(netSavings)} net saved vs 1x
                            </span>
                          ) : netSavings < 0 ? (
                            <span
                              data-testid={`token-savings-${opt.splits}x`}
                              className="num inline-flex items-center rounded border border-loss/40 bg-loss/10 px-2 py-0.5 text-[11px] font-semibold text-loss"
                            >
                              {formatUsd(netSavings)} net vs 1x (
                              {isVolatilityDrivenTimeRisk
                                ? 'vol risk > slippage'
                                : 'decay > slippage'}
                              )
                            </span>
                          ) : (
                            <span className="text-[11px] text-fg-subtle">
                              No net savings vs 1x
                            </span>
                          )
                        ) : opt.savingsUsdVsSingle > 0 ? (
                          <span className="num inline-flex items-center rounded border border-gain/40 bg-gain/15 px-2 py-0.5 text-[11px] font-semibold text-gain">
                            +{formatUsd(opt.savingsUsdVsSingle)} saved vs 1x
                          </span>
                        ) : (
                          <span className="text-[11px] text-fg-subtle">
                            {opt.splits === 1
                              ? '100% single order baseline'
                              : 'No additional savings vs 1x'}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                <SwapRouteDiagram
                  token={token}
                  displayOutUsd={smartSplit.options[0]?.totalExpectedOutUsd}
                />
                {report.ohlcv24h && report.ohlcv24h.length >= 2 ? (
                  <OhlcvSparkline candles={report.ohlcv24h} />
                ) : token.primaryPool?.isPriceCollapsed ? (
                  <div className="flex items-center gap-2 rounded-lg border border-warn/40 bg-warn/10 p-4 text-xs text-warn">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      24h price collapsed (-
                      {token.primaryPool.priceDrop24hPct?.toFixed(1)}%).
                    </span>
                  </div>
                ) : null}
              </div>
            </section>
          </div>
        ) : null}
      </div>

      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 border-t border-border/70 px-4 py-4 text-[11px] text-fg-subtle sm:px-6 lg:px-8">
        <span className="font-medium text-fg-muted">Treefrog</span>
        <span>
          Non-custodial · Data via CoinGecko Onchain API, Jupiter Swap V2 &amp; Helius DAS
        </span>
      </footer>

      <SmartSplitDrawer
        token={token}
        mode={drawerMode}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        onClose={() => setDrawerOpen(false)}
        isSimulatedPosition
      />
    </main>
  );
}
