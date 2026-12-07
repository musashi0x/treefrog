'use client';

import {
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'motion/react';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  FlaskConical,
  History,
  Info,
  Link2,
  Radar,
  RefreshCw,
  Scissors,
  Search,
  Share2,
  ShieldAlert,
  Trash2,
  Wallet,
  Zap,
} from 'lucide-react';
import { Address, truncateAddress } from '@/components/ui/Address';
import { CountUp } from '@/components/ui/CountUp';
import { InfoTip } from '@/components/ui/InfoTip';
import { PortfolioValueFlow } from '@/components/ui/PortfolioValueFlow';
import { ScanPipelineTracker } from '@/components/ui/ScanPipelineTracker';
import { useToast } from '@/components/ui/Toaster';
import { TreefrogLogo } from '@/components/ui/TreefrogLogo';
import { TERMS } from '@/lib/copy';
import { buildWalletPath } from '@/lib/wallet-url';
import {
  type RecentWalletEntry,
  type TokenFocusAction,
  buildAuditCsv,
  buildAuditJson,
  computePortfolioInsights,
  formatPriceSourceLabel,
  formatSpotPrice,
  isTokenDrained,
} from '@/lib/trace-utils';
import {
  DEMO_WALLET_PRESETS,
  type DemoWalletPreset,
  type PortfolioExitValueResponse,
  TRAPPED_PRICE_IMPACT_THRESHOLD,
  type TokenExitBreakdown,
} from '@/lib/types';

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount) || Number.isNaN(amount)) {
    return '$0';
  }
  const abs = Math.abs(amount);
  if (abs < 0.0001) {
    return '$0';
  }

  const sign = amount < 0 ? '-' : '';

  if (abs >= 1) {
    const isWholeDollar = Math.abs(abs - Math.round(abs)) < 0.005;
    const formatted = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: isWholeDollar ? 0 : 2,
      maximumFractionDigits: isWholeDollar ? 0 : 2,
    }).format(abs);
    return `${sign}${formatted}`;
  }

  const formattedSmall = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: abs < 0.01 ? 4 : 2,
  }).format(abs);
  return `${sign}${formattedSmall}`;
}

export function formatTokenAmount(amount: number): string {
  if (!Number.isFinite(amount) || Number.isNaN(amount) || amount <= 0) {
    return '0';
  }
  if (amount >= 1_000_000) {
    return new Intl.NumberFormat('en-US', {
      maximumFractionDigits: 0,
    }).format(amount);
  }
  if (amount >= 1) {
    return new Intl.NumberFormat('en-US', {
      maximumFractionDigits: 2,
    }).format(amount);
  }
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 6,
  }).format(amount);
}

export function formatPct(pct: number, decimals = 1): string {
  if (!Number.isFinite(pct) || Number.isNaN(pct) || Math.abs(pct) < 0.05) {
    return '0%';
  }
  return `${pct.toFixed(decimals)}%`;
}

export function isTokenTrapped(token: TokenExitBreakdown): boolean {
  return (
    token.status === 'ILLIQUID_TRAPPED' ||
    !token.routeFound ||
    token.priceImpactPct > TRAPPED_PRICE_IMPACT_THRESHOLD
  );
}

export function formatRelativeTime(isoTimestamp: string, nowMs = Date.now()): string {
  const parsed = Date.parse(isoTimestamp);
  if (!Number.isFinite(parsed)) {
    return 'just now';
  }
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 5) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

const emptySubscribe = () => () => {};

export function useRelativeTime(isoTimestamp?: string): string {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!isoTimestamp) return;
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 10_000);
    return () => clearInterval(id);
  }, [isoTimestamp]);

  if (!isoTimestamp) return '';
  return formatRelativeTime(isoTimestamp, nowMs);
}

export interface TopBarProps {
  walletInput: string;
  onWalletInputChange: (value: string) => void;
  onScan: (walletAddress: string) => void;
  onSelectDemo: (preset: DemoWalletPreset) => void;
  activeAddress?: string;
  isLoading: boolean;
  recentWallets?: RecentWalletEntry[];
  onClearRecentWallets?: () => void;
}

export function TopBar({
  walletInput,
  onWalletInputChange,
  onScan,
  onSelectDemo,
  activeAddress,
  isLoading,
  recentWallets = [],
  onClearRecentWallets,
}: TopBarProps) {
  const { publicKey, connected, connecting } = useWallet();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [inputHint, setInputHint] = useState<string | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof document === 'undefined') return;

    const updateHeight = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 0) {
        document.documentElement.style.setProperty('--topbar-h', `${Math.round(h)}px`);
      }
    };

    updateHeight();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = walletInput.trim();
    if (!trimmed) {
      setInputHint('Enter or paste a Solana wallet address, or select a mainnet wallet below.');
      return;
    }
    setInputHint(null);
    onScan(trimmed);
  };

  const handleScanConnected = () => {
    if (!publicKey) return;
    const address = publicKey.toBase58();
    setInputHint(null);
    onWalletInputChange(address);
    onScan(address);
  };

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-40 w-full border-b border-border bg-bg/92 backdrop-blur-md"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 py-2 sm:gap-2.5 sm:px-6 sm:py-3 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          {/* Product mark */}
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-accent/40 bg-accent/10 shadow-sm shadow-accent/15">
              <TreefrogLogo className="h-6 w-6" />
            </div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-base font-bold tracking-tight text-fg sm:text-lg">
                Treefrog
              </h1>
            </div>
          </Link>

          {/* Search bar (desktop inline, mobile full-width row below) */}
          <form
            onSubmit={handleSubmit}
            className="order-3 flex w-full items-center gap-2 md:order-2 md:max-w-xl md:flex-1"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle"
                aria-hidden="true"
              />
              <input
                type="text"
                value={walletInput}
                onChange={(e) => {
                  setInputHint(null);
                  onWalletInputChange(e.target.value);
                }}
                aria-label="Solana wallet address"
                placeholder="Paste any Solana wallet address (read-only)..."
                className="h-9 w-full rounded-lg border border-border bg-surface pr-3 pl-8 font-mono text-xs text-fg placeholder-fg-subtle transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={isLoading}
              aria-label={isLoading ? 'Scanning...' : 'Scan Exit Value'}
              title={isLoading ? 'Scanning...' : 'Scan Exit Value'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoading ? (
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </form>

          {/* Wallet controls */}
          <div className="order-2 flex items-center gap-2 md:order-3">
            {mounted && connected && publicKey ? (
              <button
                type="button"
                onClick={handleScanConnected}
                disabled={isLoading}
                aria-label="Scan Connected"
                title="Scan Connected Wallet"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-accent/40 bg-accent/10 text-accent transition hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Wallet className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}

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
        </div>

        {/* Mainnet Wallet chips + validation hint */}
        <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
          <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible sm:pb-0 [&::-webkit-scrollbar]:hidden">
            <span className="mr-1 shrink-0 whitespace-nowrap text-[11px] font-medium uppercase tracking-wider text-fg-subtle">
              Mainnet Wallets:
            </span>
            {DEMO_WALLET_PRESETS.map((preset) => {
              const isActive = activeAddress === preset.address;
              const shortAddr = truncateAddress(preset.address);
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setInputHint(null);
                    onWalletInputChange(preset.address);
                    onSelectDemo(preset);
                  }}
                  disabled={isLoading}
                  title={preset.address}
                  aria-pressed={isActive}
                  className={`num inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 font-mono text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-60 ${
                    isActive
                      ? 'border-accent/70 bg-accent/15 text-accent shadow-xs shadow-accent/10'
                      : 'border-border bg-surface text-fg-muted hover:border-fg-subtle hover:text-fg'
                  }`}
                >
                  {isActive ? (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-accent"
                    />
                  ) : null}
                  {shortAddr}
                </button>
              );
            })}
          </div>

          {inputHint ? (
            <p className="text-xs text-warn" role="alert">
              {inputHint}
            </p>
          ) : null}
        </div>

        {/* Recent non-demo wallets */}
        {(() => {
          const demoAddresses = new Set(DEMO_WALLET_PRESETS.map((p) => p.address));
          const customRecents = recentWallets.filter(
            (r) => !demoAddresses.has(r.address),
          );
          if (customRecents.length === 0) return null;
          return (
            <div
              data-testid="recent-wallets-bar"
              className="flex flex-nowrap items-center gap-1.5 overflow-x-auto border-t border-border/60 pt-1.5 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible sm:pt-2 [&::-webkit-scrollbar]:hidden"
            >
              <span className="mr-1 inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-medium uppercase tracking-wider text-fg-subtle">
                <History className="h-3 w-3" aria-hidden="true" />
                Recent:
              </span>
              {customRecents.map((entry) => {
                const isActive = activeAddress === entry.address;
                const shortAddr = `${entry.address.slice(0, 4)}…${entry.address.slice(-4)}`;
                return (
                  <button
                    key={entry.address}
                    type="button"
                    disabled={isLoading}
                    onClick={() => {
                      setInputHint(null);
                      onWalletInputChange(entry.address);
                      onScan(entry.address);
                    }}
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 font-mono text-[11px] transition ${
                      isActive
                        ? 'border-accent/60 bg-accent/15 text-accent'
                        : 'border-border bg-surface text-fg-muted hover:border-fg-subtle hover:text-fg'
                    }`}
                  >
                    <span>{shortAddr}</span>
                    {entry.grade ? (
                      <span className="rounded bg-surface-2 px-1 font-sans text-[10px] font-semibold text-fg">
                        {entry.grade}
                      </span>
                    ) : null}
                  </button>
                );
              })}
              {onClearRecentWallets ? (
                <button
                  type="button"
                  onClick={onClearRecentWallets}
                  aria-label="Clear"
                  title="Clear recent wallets"
                  className="ml-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border/80 bg-surface text-fg-subtle transition hover:border-loss/50 hover:bg-loss/10 hover:text-loss focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          );
        })()}
      </div>
    </header>
  );
}

export interface ExitSummaryPanelProps {
  portfolio: PortfolioExitValueResponse | null;
  isLoading: boolean;
  onRefresh?: () => void;
  onFocusToken?: (mint: string, action: TokenFocusAction) => void;
}

export function ExitSummaryPanel({
  portfolio,
  isLoading,
  onRefresh,
  onFocusToken,
}: ExitSummaryPanelProps) {
  const prefersReducedMotion = useReducedMotion();
  const skipAnimation =
    Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';
  const relativeScanned = useRelativeTime(portfolio?.scannedAt);
  const { toast } = useToast();
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [showMathReceipt, setShowMathReceipt] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const kpis = useMemo(() => {
    const tokens = portfolio?.tokens ?? [];
    const trappedCount = tokens.filter((t) => isTokenTrapped(t)).length;
    const drainedCount = tokens.filter(
      (t) => t.primaryPool && isTokenDrained(t.primaryPool),
    ).length;
    return {
      scannedCount: portfolio?.analyzedTokenCount ?? tokens.length,
      trappedCount,
      drainedCount,
    };
  }, [portfolio]);

  const insights = useMemo(
    () => (portfolio ? computePortfolioInsights(portfolio) : null),
    [portfolio],
  );

  if (isLoading && !portfolio) {
    return (
      <section
        className="space-y-4 rounded-xl border border-border bg-surface p-5 sm:p-6"
        data-testid="hero-skeleton"
        aria-busy="true"
      >
        <ScanPipelineTracker isScanning={true} />
        <div className="flex items-center justify-between">
          <div className="h-4 w-44 animate-pulse rounded bg-surface-2" />
          <div className="h-7 w-28 animate-pulse rounded bg-surface-2" />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="h-28 animate-pulse rounded-lg border border-border bg-surface-2/60 p-4" />
          <div className="h-28 animate-pulse rounded-lg border border-border bg-surface-2/60 p-4" />
        </div>
        <div className="h-3 w-full animate-pulse rounded-full bg-surface-2" />
      </section>
    );
  }

  if (!portfolio) {
    return null;
  }

  const paperUsd = portfolio.totalPaperValueUsd;
  const realUsd = portfolio.totalRealExitValueUsd;
  const lossUsd = Number.isFinite(portfolio.totalLossUsd)
    ? Math.max(0, portfolio.totalLossUsd)
    : Math.max(0, paperUsd - realUsd);
  const haircutPct =
    paperUsd > 0 &&
    Number.isFinite(portfolio.liquidityHaircutPct) &&
    portfolio.liquidityHaircutPct > 0
      ? Math.min(100, Math.max(0, portfolio.liquidityHaircutPct))
      : 0;

  const hasHaircut = paperUsd > 0 && lossUsd > 0 && haircutPct > 0;
  const exitSeverity: 'gain' | 'warn' | 'loss' =
    paperUsd > 0 && lossUsd > 0 && haircutPct >= 15
      ? 'loss'
      : paperUsd > 0 && lossUsd > 0 && haircutPct >= 5
        ? 'warn'
        : 'gain';
  const recoverablePct =
    paperUsd > 0 ? Math.max(0, Math.min(100, 100 - haircutPct)) : 0;

  const haircutBadgeText = hasHaircut
    ? `-${formatUsd(lossUsd)} (-${haircutPct.toFixed(1)}% Liquidity Haircut)`
    : '$0 (0% Liquidity Haircut)';

  const isSimulatedDemo = portfolio.dataSource === 'demo_fallback';
  const sharePath = buildWalletPath(portfolio.walletAddress);
  const ogDownloadUrl = `/api/og?wallet=${encodeURIComponent(portfolio.walletAddress)}&download=1`;
  const shareTweetText = `Treefrog Exit Report: ${formatUsd(paperUsd)} Paper Value -> ${formatUsd(realUsd)} Real Exit Value (${hasHaircut ? `-${haircutPct.toFixed(1)}% Liquidity Haircut` : '0% Liquidity Haircut'})`;
  const originForShare =
    typeof window !== 'undefined' ? window.location.origin : '';
  const xShareHref = `https://x.com/intent/tweet?text=${encodeURIComponent(shareTweetText)}&url=${encodeURIComponent(`${originForShare}${sharePath}`)}`;

  const handleCopyShareLink = async () => {
    const shareUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}${sharePath}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setCopiedShareLink(true);
      setTimeout(() => setCopiedShareLink(false), 1800);
      toast({
        variant: 'success',
        title: 'Exit Report link copied',
        description: 'Shareable wallet URL copied to clipboard.',
      });
    } catch {
      toast({
        variant: 'error',
        title: 'Could not copy link',
        description: 'Clipboard permission denied.',
      });
    }
  };

  const handleExportAudit = (format: 'csv' | 'json') => {
    if (typeof window === 'undefined' || !portfolio) return;
    const content =
      format === 'csv' ? buildAuditCsv(portfolio) : buildAuditJson(portfolio);
    const mime =
      format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `treefrog-audit-${portfolio.walletAddress.slice(0, 6)}.${format}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast({
      variant: 'success',
      title: `Audit ${format.toUpperCase()} downloaded`,
      description: 'Includes token balances, spot price sources, routes, and haircut math.',
    });
  };

  return (
    <section
      aria-label="Portfolio Exit Summary"
      className="treefrog-hero-glow rounded-xl border border-border bg-surface p-5 sm:p-6"
    >
      {/* Panel header: wallet address + freshness + refresh + share */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-display text-xs font-semibold uppercase tracking-wider text-fg-muted">
            Portfolio Exit Summary
          </span>
          <Address
            address={portfolio.walletAddress}
            type="account"
            label="Wallet"
            className="rounded border border-border bg-bg px-2 py-0.5"
          />
          {isSimulatedDemo ? (
            <span
              data-testid="data-source-badge"
              title="Showing deterministic simulated demo preset data because live Helius/Jupiter keys or balances were unavailable."
              className="inline-flex items-center gap-1 rounded border border-warn/45 bg-warn/10 px-2 py-0.5 text-[11px] font-semibold text-warn"
            >
              <FlaskConical className="h-3 w-3" aria-hidden="true" />
              Simulated Demo
            </span>
          ) : (
            <span
              data-testid="data-source-badge"
              title="Real-time on-chain balances, Jupiter Swap V2 quotes, and CoinGecko pool data from Solana Mainnet."
              className="inline-flex items-center gap-1.5 rounded border border-gain/40 bg-gain/10 px-2 py-0.5 text-[11px] font-semibold text-gain"
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-gain"
              />
              Live On-Chain · Mainnet
            </span>
          )}
        </div>

        <div
          className="flex flex-wrap items-center gap-2 text-xs"
          data-testid="scan-freshness"
        >
          {/* Freshness status cluster */}
          <div className="inline-flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-fg-muted">
              <Clock className="h-3.5 w-3.5 text-fg-subtle" aria-hidden="true" />
              <span>Scanned {relativeScanned || 'just now'}</span>
            </span>

            <span
              data-testid="freshness-source-pill"
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${
                portfolio.cacheHit || isSimulatedDemo
                  ? 'border-border bg-surface-2 text-fg-muted'
                  : 'border-accent/40 bg-accent/10 text-accent'
              }`}
            >
              <Database className="h-3 w-3" aria-hidden="true" />
              {portfolio.cacheHit
                ? 'Cached'
                : isSimulatedDemo
                  ? 'Preset'
                  : 'Live'}
            </span>

            {portfolio.degradedCache ? (
              <span
                role="status"
                title="Direct live-fetch mode — shared Redis cache unavailable"
                aria-label="Direct live-fetch mode: shared cache unavailable"
                className="inline-flex items-center gap-1 rounded border border-border/70 bg-bg/80 px-1.5 py-0.5 text-[10px] font-medium text-fg-subtle"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-warn/70"
                />
                Direct
              </span>
            ) : null}
          </div>

          <span
            aria-hidden="true"
            className="hidden h-4 w-px bg-border/80 sm:inline-block"
          />

          {/* Grouped share & export toolbar */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div
              data-testid="share-report-controls"
              className="inline-flex items-center overflow-hidden rounded-md border border-border/90 bg-bg/75"
            >
              <button
                type="button"
                data-testid="share-copy-link"
                onClick={() => void handleCopyShareLink()}
                aria-label="Copy shareable Exit Report link"
                title={copiedShareLink ? 'Copied share link' : 'Copy share link'}
                className={`inline-flex h-8 w-8 items-center justify-center transition hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                  copiedShareLink ? 'text-gain' : 'text-fg hover:text-accent'
                }`}
              >
                {copiedShareLink ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              <a
                href={xShareHref}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="share-on-x"
                aria-label="Share Exit Report on X"
                title="Share Exit Report on X"
                className="inline-flex h-8 w-8 items-center justify-center border-l border-border/80 text-fg-muted transition hover:bg-surface-2 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href={ogDownloadUrl}
                download={`treefrog-exit-report-${portfolio.walletAddress.slice(0, 6)}.png`}
                data-testid="share-download-png"
                aria-label="Download Exit Report PNG card"
                title="Download PNG card"
                className="inline-flex h-8 w-8 items-center justify-center border-l border-border/80 text-fg-muted transition hover:bg-surface-2 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>

            <div
              data-testid="export-audit-controls"
              className="inline-flex items-center overflow-hidden rounded-md border border-border/90 bg-bg/75"
            >
              <button
                type="button"
                data-testid="export-audit-csv"
                onClick={() => handleExportAudit('csv')}
                aria-label="Export audit report as CSV"
                title="Export CSV"
                className="inline-flex h-8 w-8 items-center justify-center text-fg-muted transition hover:bg-surface-2 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="export-audit-json"
                onClick={() => handleExportAudit('json')}
                aria-label="Export audit report as JSON"
                title="Export JSON"
                className="inline-flex h-8 w-8 items-center justify-center border-l border-border/80 text-fg-muted transition hover:bg-surface-2 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {onRefresh ? (
              <button
                type="button"
                onClick={onRefresh}
                disabled={isLoading}
                aria-label="Refresh portfolio scan"
                title="Refresh portfolio scan"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border/90 bg-surface-2 text-fg transition hover:border-accent/60 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Verdict-First Headline & Ranked Actions */}
      {insights ? (
        <div
          data-testid="verdict-banner"
          className={`mt-4 rounded-lg border p-4 ${
            insights.rankedActions.some((a) => a.urgency === 'urgent') ||
            insights.grade === 'D' ||
            insights.grade === 'F'
              ? 'border-loss/40 bg-loss/5'
              : insights.grade === 'C' ||
                  insights.rankedActions.some((a) => a.urgency === 'warn')
                ? 'border-warn/35 bg-warn/5'
                : 'border-accent/35 bg-accent/5'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-fg">
                Verdict
              </span>
              <span
                className={`num rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                  insights.grade === 'D' || insights.grade === 'F'
                    ? 'border-loss/40 bg-loss/15 text-loss'
                    : insights.grade === 'C'
                      ? 'border-warn/40 bg-warn/15 text-warn'
                      : 'border-gain/40 bg-gain/10 text-gain'
                }`}
              >
                Grade {insights.grade} · {insights.gradeLabel}
              </span>
            </div>
            <span className="text-[10px] font-medium text-fg-subtle">
              Powered by CoinGecko · Jupiter
            </span>
          </div>

          <p
            data-testid="verdict-headline"
            className="mt-2 font-display text-base font-bold leading-snug text-fg sm:text-lg"
          >
            {insights.verdictHeadline}
          </p>

          <div
            data-testid="verdict-actions"
            className="mt-3 grid gap-2 sm:grid-cols-3"
          >
            {insights.rankedActions.map((action) => {
              const tone =
                action.urgency === 'urgent'
                  ? 'border-loss/40 bg-bg/90'
                  : action.urgency === 'warn'
                    ? 'border-warn/40 bg-bg/90'
                    : action.urgency === 'good'
                      ? 'border-gain/35 bg-bg/90'
                      : 'border-border bg-bg/90';

              const btnTone =
                action.urgency === 'urgent'
                  ? 'border-loss/50 bg-loss/15 text-loss hover:bg-loss/25'
                  : action.urgency === 'warn'
                    ? 'border-accent/50 bg-accent/15 text-accent hover:bg-accent/25'
                    : 'border-border bg-surface-2 text-fg hover:border-accent/50 hover:text-accent';

              return (
                <div
                  key={action.id}
                  data-testid={`verdict-action-${action.rank}`}
                  className={`flex items-center justify-between gap-2.5 rounded-lg border px-3 py-2 text-xs ${tone}`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="num text-[10px] font-bold text-fg-subtle">
                        #{action.rank}
                      </span>
                      <span className="truncate font-semibold text-fg">
                        {action.title}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-fg-muted">
                      {action.subtitle}
                    </p>
                  </div>

                  {action.tokenMint && action.actionType && onFocusToken ? (
                    <button
                      type="button"
                      aria-label={action.verb}
                      title={action.verb}
                      onClick={() =>
                        onFocusToken(action.tokenMint!, action.actionType!)
                      }
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${btnTone}`}
                    >
                      {action.actionType === 'exit-now' ? (
                        <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : action.actionType === 'smart-split' ? (
                        <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : action.actionType === 'drain' ? (
                        <Radar className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Wide Paper -> Real Exit comparison */}
      <div className="mt-4 grid items-stretch gap-4 lg:grid-cols-[1fr_auto_1fr]">
        {/* Paper Value */}
        <div className="flex flex-col justify-between rounded-lg border border-border/90 bg-bg/90 p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-fg-muted">
                {TERMS.PAPER_VALUE}
              </span>
              <InfoTip term="PAPER_VALUE" />
            </div>
            <span className="num text-xs text-fg-subtle">
              {kpis.scannedCount} token{kpis.scannedCount === 1 ? '' : 's'}
            </span>
          </div>

          <div className="num mt-3 text-3xl font-bold tracking-tight text-fg sm:text-4xl">
            <CountUp value={paperUsd} format={formatUsd} />
          </div>

          <p className="mt-2 text-xs text-fg-muted">
            Spot Price × Balance — standard wallet valuation ignoring pool exit depth.
          </p>
        </div>

        {/* Arrow divider */}
        <div className="hidden items-center justify-center lg:flex" aria-hidden="true">
          <div className="flex h-9 w-9 items-center justify-center rounded-full border border-border/90 bg-surface-2 text-fg-muted shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)]">
            <ArrowRight className="h-4 w-4" />
          </div>
        </div>

        {/* Real Exit Value */}
        <div
          data-testid="real-exit-card"
          className={`flex flex-col justify-between rounded-lg border p-4 transition sm:p-5 ${
            exitSeverity === 'loss'
              ? 'border-loss/50 bg-gradient-to-br from-loss/[0.09] via-loss/[0.03] to-bg shadow-[inset_0_1px_0_0_rgba(244,63,94,0.22),0_14px_34px_-18px_rgba(244,63,94,0.3)]'
              : exitSeverity === 'warn'
                ? 'border-warn/50 bg-gradient-to-br from-warn/[0.09] via-warn/[0.03] to-bg shadow-[inset_0_1px_0_0_rgba(245,158,11,0.22),0_14px_34px_-18px_rgba(245,158,11,0.24)]'
                : 'border-gain/50 bg-gradient-to-br from-gain/[0.09] via-gain/[0.03] to-bg shadow-[inset_0_1px_0_0_rgba(45,212,191,0.22),0_14px_34px_-18px_rgba(45,212,191,0.24)]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span
                className={`text-xs font-semibold uppercase tracking-wider ${
                  exitSeverity === 'loss'
                    ? 'text-loss'
                    : exitSeverity === 'warn'
                      ? 'text-warn'
                      : 'text-gain'
                }`}
              >
                {TERMS.REAL_EXIT_VALUE}
              </span>
              <InfoTip term="REAL_EXIT_VALUE" />
            </div>
            {exitSeverity === 'loss' ? (
              <ShieldAlert className="h-4 w-4 text-loss" aria-hidden="true" />
            ) : exitSeverity === 'warn' ? (
              <AlertTriangle className="h-4 w-4 text-warn" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-gain" aria-hidden="true" />
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-baseline gap-2.5">
            <span
              className={`num text-3xl font-bold tracking-tight sm:text-4xl ${
                exitSeverity === 'gain' ? 'text-gain' : 'text-fg'
              }`}
            >
              <CountUp value={realUsd} format={formatUsd} />
            </span>
            {paperUsd > 0 && realUsd > 0 ? (
              <span className="num rounded border border-gain/40 bg-gain/10 px-2 py-0.5 text-xs font-semibold text-gain">
                {recoverablePct.toFixed(1)}% executable
              </span>
            ) : null}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                data-testid="haircut-badge"
                className={`num inline-flex items-center gap-1 rounded border px-2.5 py-0.5 text-xs font-semibold ${
                  exitSeverity === 'loss'
                    ? 'border-loss/45 bg-loss/15 text-loss'
                    : exitSeverity === 'warn'
                      ? 'border-warn/45 bg-warn/15 text-warn'
                      : 'border-gain/40 bg-gain/10 text-gain'
                }`}
              >
                {hasHaircut ? (
                  <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                ) : null}
                {haircutBadgeText}
              </span>
              <InfoTip term="LIQUIDITY_HAIRCUT" />
            </div>

            <button
              type="button"
              data-testid="toggle-math-receipt"
              aria-expanded={showMathReceipt}
              aria-label={
                showMathReceipt ? 'Hide Math Receipt' : 'How is this calculated?'
              }
              title={
                showMathReceipt ? 'Hide Math Receipt' : 'How is this calculated?'
              }
              onClick={() => setShowMathReceipt((prev) => !prev)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface-2 text-fg-muted transition hover:border-accent/50 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Always-visible Recoverable vs. Haircut Proportion Bar */}
      <div
        data-testid="hero-proportion-bar"
        className="mt-4 rounded-lg border border-border/90 bg-bg/90 px-4 py-3 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.03)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-display font-semibold text-fg">
            Real Exit vs. Liquidity Haircut
          </span>
          <span className="num text-fg-muted">
            <span className="font-semibold text-gain">
              {formatUsd(realUsd)} recoverable
            </span>{' '}
            /{' '}
            <span className={hasHaircut ? 'font-semibold text-loss' : 'text-fg-muted'}>
              {formatUsd(lossUsd)} haircut
            </span>
          </span>
        </div>

        <div
          className="mt-2.5 flex h-3 w-full overflow-hidden rounded-full bg-surface-2 ring-1 ring-border/80"
          role="progressbar"
          aria-label="Recoverable exit value versus liquidity haircut"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(recoverablePct)}
        >
          {paperUsd > 0 ? (
            <>
              <motion.div
                data-testid="haircut-bar-recoverable"
                className="h-full bg-gradient-to-r from-gain to-accent/90"
                initial={skipAnimation ? false : { width: '0%' }}
                animate={{ width: `${recoverablePct}%` }}
                transition={
                  skipAnimation
                    ? { duration: 0 }
                    : { duration: 0.6, ease: [0.22, 1, 0.36, 1] }
                }
                style={skipAnimation ? { width: `${recoverablePct}%` } : undefined}
              />
              <motion.div
                data-testid="haircut-bar-loss"
                className={`h-full bg-gradient-to-r from-loss/85 to-loss ${
                  recoverablePct > 0 && haircutPct > 0
                    ? 'border-l border-bg/80'
                    : ''
                }`}
                initial={skipAnimation ? false : { width: '0%' }}
                animate={{ width: `${haircutPct}%` }}
                transition={
                  skipAnimation
                    ? { duration: 0 }
                    : { duration: 0.6, delay: 0.08, ease: [0.22, 1, 0.36, 1] }
                }
                style={skipAnimation ? { width: `${haircutPct}%` } : undefined}
              />
            </>
          ) : (
            <div
              data-testid="haircut-bar-empty"
              className="h-full w-full bg-fg-subtle/30"
            />
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-gain">
            <span className="inline-block h-2 w-2 rounded-full bg-gain" />
            <span>
              {TERMS.REAL_EXIT_VALUE}:{' '}
              <strong className="num">{recoverablePct.toFixed(1)}%</strong>
            </span>
          </div>
          <div className="flex items-center gap-2 text-loss">
            <span className="inline-block h-2 w-2 rounded-full bg-loss" />
            <span>
              {TERMS.LIQUIDITY_HAIRCUT}:{' '}
              <strong className="num">{haircutPct.toFixed(1)}%</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Collapsible Portfolio Math Receipt */}
      {showMathReceipt ? (
        <div
          data-testid="portfolio-math-receipt"
          className="mt-4 rounded-lg border border-accent/35 bg-bg p-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
            <span className="font-display font-semibold text-fg">
              Portfolio Math Receipt ({portfolio.tokens.length} position
              {portfolio.tokens.length === 1 ? '' : 's'})
            </span>
            <span className="num text-[11px] text-fg-muted">
              Σ Exit ({formatUsd(realUsd)}) − Σ Paper ({formatUsd(paperUsd)}) ={' '}
              <strong className={lossUsd > 0.01 ? 'text-loss' : 'text-gain'}>
                {lossUsd > 0.01 ? `-${formatUsd(lossUsd)}` : '$0'}
              </strong>{' '}
              ({haircutPct.toFixed(1)}%)
            </span>
          </div>

          {portfolio.tokens.length === 0 ? (
            <p className="mt-2.5 text-fg-muted">
              No token balances to itemize.
            </p>
          ) : (
            <div className="mt-2.5 overflow-x-auto">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead>
                  <tr className="border-b border-border text-fg-subtle">
                    <th className="py-1.5 pr-3 font-medium">Token</th>
                    <th className="py-1.5 pr-3 font-medium">
                      Balance × Spot Price
                    </th>
                    <th className="py-1.5 pr-3 font-medium">Source</th>
                    <th className="py-1.5 pr-3 text-right font-medium">Paper</th>
                    <th className="py-1.5 pr-3 text-right font-medium">
                      Exit Quote
                    </th>
                    <th className="py-1.5 text-right font-medium">Loss</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {portfolio.tokens.slice(0, 6).map((token) => (
                    <tr
                      key={token.mint}
                      className={
                        onFocusToken
                          ? 'cursor-pointer transition hover:bg-surface-2/60'
                          : ''
                      }
                      onClick={() => onFocusToken?.(token.mint, 'trace')}
                    >
                      <td className="py-1.5 pr-3 font-semibold text-fg">
                        {token.symbol}
                      </td>
                      <td className="num py-1.5 pr-3 text-fg-muted">
                        {formatTokenAmount(token.uiBalance)} ×{' '}
                        {formatSpotPrice(token.spotPriceUsd)}
                      </td>
                      <td className="py-1.5 pr-3 text-fg-subtle">
                        {formatPriceSourceLabel(token.priceSource)}
                      </td>
                      <td className="num py-1.5 pr-3 text-right text-fg">
                        {formatUsd(token.paperValueUsd)}
                      </td>
                      <td className="num py-1.5 pr-3 text-right text-gain">
                        {isTokenTrapped(token)
                          ? '$0'
                          : formatUsd(token.realExitValueUsd)}
                      </td>
                      <td className="num py-1.5 text-right text-loss">
                        {token.lossUsd > 0.01
                          ? `-${formatUsd(token.lossUsd)}`
                          : '$0'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {portfolio.tokens.length > 6 ? (
                <p className="mt-2 text-[11px] text-fg-subtle">
                  Showing top 6 of {portfolio.tokens.length} positions. Click Trace on any row below for full itemization.
                </p>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      {/* Live Scan Pipeline when refreshing */}
      {isLoading ? (
        <ScanPipelineTracker
          isScanning={isLoading}
          scanTrace={portfolio.scanTrace}
          cacheHit={portfolio.cacheHit}
          dataSource={portfolio.dataSource}
        />
      ) : null}

      {/* Compact inline notices */}
      {portfolio.truncated ? (
        <div
          role="status"
          data-testid="truncation-banner"
          className="mt-3 flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn"
        >
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <p>
            This wallet holds{' '}
            <strong className="num">{portfolio.totalFungibleTokensFound}</strong>{' '}
            fungible tokens. Only the top{' '}
            <strong className="num">{portfolio.analyzedTokenCount}</strong> were
            analyzed to stay within live quote rate limits.
          </p>
        </div>
      ) : null}

      {/* Collapsed engineering & calculation details */}
      <details
        data-testid="calculation-details"
        open={detailsOpen}
        onToggle={(e) => setDetailsOpen(e.currentTarget.open)}
        className="group mt-4 rounded-lg border border-border bg-bg/60"
      >
        <summary
          data-testid="calculation-details-summary"
          aria-expanded={detailsOpen}
          className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-fg-muted transition hover:text-fg"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-fg">How we calculated this</span>
            <span className="num rounded border border-border bg-surface px-1.5 py-0.5 text-[10px]">
              {kpis.scannedCount} token{kpis.scannedCount === 1 ? '' : 's'}
            </span>
            <span
              className={`num rounded border px-1.5 py-0.5 text-[10px] ${
                kpis.trappedCount > 0
                  ? 'border-loss/35 bg-loss/10 text-loss'
                  : 'border-border bg-surface text-fg-muted'
              }`}
            >
              {kpis.trappedCount} trapped
            </span>
            <span
              className={`num rounded border px-1.5 py-0.5 text-[10px] ${
                kpis.drainedCount > 0
                  ? 'border-warn/35 bg-warn/10 text-warn'
                  : 'border-border bg-surface text-fg-muted'
              }`}
            >
              {kpis.drainedCount} drained
            </span>
          </div>
          <span
            title={
              detailsOpen
                ? 'Hide Breakdown & Pipeline'
                : 'Show Breakdown & Pipeline'
            }
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border/80 bg-surface text-accent transition hover:border-accent/50"
          >
            <ChevronDown
              className="h-4 w-4 transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </span>
        </summary>

        <div className="border-t border-border px-3.5 pb-3.5 pt-1">
          {/* Portfolio Value-Loss Flow & Actionable Insights */}
          <PortfolioValueFlow portfolio={portfolio} onFocusToken={onFocusToken} />

          {/* 3-KPI strip */}
          <div className="mt-4 grid grid-cols-3 gap-3">
            <div className="rounded-lg border border-border bg-bg px-3.5 py-2.5">
              <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-fg-subtle">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-accent"
                />
                Tokens Scanned
              </p>
              <p className="num mt-0.5 text-lg font-semibold text-fg" data-testid="kpi-scanned-count">
                {kpis.scannedCount}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-bg px-3.5 py-2.5">
              <div className="flex items-center gap-1">
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    kpis.trappedCount > 0 ? 'bg-loss' : 'bg-gain'
                  }`}
                />
                <p className="text-[11px] font-medium uppercase tracking-wider text-fg-subtle">
                  Trapped Tokens
                </p>
                <InfoTip term="TRAPPED" />
              </div>
              <p
                className={`num mt-0.5 text-lg font-semibold ${
                  kpis.trappedCount > 0 ? 'text-loss' : 'text-fg'
                }`}
                data-testid="kpi-trapped-count"
              >
                {kpis.trappedCount}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-bg px-3.5 py-2.5">
              <div className="flex items-center gap-1">
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    kpis.drainedCount > 0 ? 'bg-warn' : 'bg-gain'
                  }`}
                />
                <p className="text-[11px] font-medium uppercase tracking-wider text-fg-subtle">
                  Drained Pools
                </p>
                <InfoTip term="RECENTLY_DRAINED" />
              </div>
              <p
                className={`num mt-0.5 text-lg font-semibold ${
                  kpis.drainedCount > 0 ? 'text-loss' : 'text-fg'
                }`}
                data-testid="kpi-drained-count"
              >
                {kpis.drainedCount}
              </p>
            </div>
          </div>

          {!isLoading ? (
            <ScanPipelineTracker
              isScanning={false}
              scanTrace={portfolio.scanTrace}
              cacheHit={portfolio.cacheHit}
              dataSource={portfolio.dataSource}
            />
          ) : null}
        </div>
      </details>
    </section>
  );
}

export interface WowHeroCardsProps extends TopBarProps {
  portfolio: PortfolioExitValueResponse | null;
  onRefresh?: () => void;
  onFocusToken?: (mint: string, action: TokenFocusAction) => void;
}

export function WowHeroCards({
  walletInput,
  onWalletInputChange,
  onScan,
  onSelectDemo,
  activeAddress,
  portfolio,
  isLoading,
  onRefresh,
  recentWallets,
  onClearRecentWallets,
  onFocusToken,
}: WowHeroCardsProps) {
  return (
    <div className="space-y-6">
      <TopBar
        walletInput={walletInput}
        onWalletInputChange={onWalletInputChange}
        onScan={onScan}
        onSelectDemo={onSelectDemo}
        activeAddress={activeAddress}
        isLoading={isLoading}
        recentWallets={recentWallets}
        onClearRecentWallets={onClearRecentWallets}
      />
      <ExitSummaryPanel
        portfolio={portfolio}
        isLoading={isLoading}
        onRefresh={onRefresh}
        onFocusToken={onFocusToken}
      />
    </div>
  );
}
