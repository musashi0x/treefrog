'use client';

import {
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import {
  ArrowDownRight,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Download,
  FlaskConical,
  Info,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { Address } from '@/components/ui/Address';
import { CountUp } from '@/components/ui/CountUp';
import { InfoTip } from '@/components/ui/InfoTip';
import { useToast } from '@/components/ui/Toaster';
import { TreefrogLogo } from '@/components/ui/TreefrogLogo';
import { TERMS } from '@/lib/copy';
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
}

export function TopBar({
  walletInput,
  onWalletInputChange,
  onScan,
  onSelectDemo,
  activeAddress,
  isLoading,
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
      setInputHint('Enter or paste a Solana wallet address, or select a demo wallet below.');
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
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2.5 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Product mark */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-accent/40 bg-accent/10 shadow-sm shadow-accent/15">
              <TreefrogLogo className="h-6 w-6" />
            </div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-base font-bold tracking-tight text-fg sm:text-lg">
                Treefrog
              </h1>
            </div>
          </div>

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
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-accent px-4 text-xs font-semibold text-accent-fg transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
            >
              {isLoading ? 'Scanning...' : 'Scan Exit Value'}
            </button>
          </form>

          {/* Wallet controls */}
          <div className="order-2 flex items-center gap-2 md:order-3">
            {mounted && connected && publicKey ? (
              <button
                type="button"
                onClick={handleScanConnected}
                disabled={isLoading}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-2.5 text-xs font-semibold text-accent transition hover:bg-accent/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                Scan Connected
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

        {/* Demo Wallet chips + validation hint */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-fg-subtle">
              Demo Wallets:
            </span>
            {DEMO_WALLET_PRESETS.map((preset) => {
              const isActive = activeAddress === preset.address;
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
                  title={preset.description}
                  aria-pressed={isActive}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-60 ${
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
                  {preset.label}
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
      </div>
    </header>
  );
}

export interface ExitSummaryPanelProps {
  portfolio: PortfolioExitValueResponse | null;
  isLoading: boolean;
  onRefresh?: () => void;
}

export function ExitSummaryPanel({
  portfolio,
  isLoading,
  onRefresh,
}: ExitSummaryPanelProps) {
  const relativeScanned = useRelativeTime(portfolio?.scannedAt);
  const { toast } = useToast();
  const [copiedShareLink, setCopiedShareLink] = useState(false);

  const kpis = useMemo(() => {
    const tokens = portfolio?.tokens ?? [];
    const trappedCount = tokens.filter((t) => isTokenTrapped(t)).length;
    const drainedCount = tokens.filter((t) => t.primaryPool?.isDrained).length;
    return {
      scannedCount: portfolio?.analyzedTokenCount ?? tokens.length,
      trappedCount,
      drainedCount,
    };
  }, [portfolio]);

  if (isLoading && !portfolio) {
    return (
      <section
        className="rounded-xl border border-border bg-surface p-5 sm:p-6"
        data-testid="hero-skeleton"
        aria-busy="true"
      >
        <div className="flex items-center justify-between">
          <div className="h-4 w-44 animate-pulse rounded bg-surface-2" />
          <div className="h-7 w-28 animate-pulse rounded bg-surface-2" />
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="h-28 animate-pulse rounded-lg border border-border bg-surface-2/60 p-4" />
          <div className="h-28 animate-pulse rounded-lg border border-border bg-surface-2/60 p-4" />
        </div>
        <div className="mt-4 h-3 w-full animate-pulse rounded-full bg-surface-2" />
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
  const recoverablePct =
    paperUsd > 0 ? Math.max(0, Math.min(100, 100 - haircutPct)) : 0;

  const haircutBadgeText = hasHaircut
    ? `-${formatUsd(lossUsd)} (-${haircutPct.toFixed(1)}% Liquidity Haircut)`
    : '$0 (0% Liquidity Haircut)';

  const isSimulatedDemo = portfolio.dataSource === 'demo_fallback';
  const sharePath = `/?wallet=${encodeURIComponent(portfolio.walletAddress)}`;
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
              className="inline-flex items-center gap-1 rounded border border-gain/40 bg-gain/10 px-2 py-0.5 text-[11px] font-semibold text-gain"
            >
              Live Mainnet
            </span>
          )}
        </div>

        <div
          className="flex flex-wrap items-center gap-2 text-xs"
          data-testid="scan-freshness"
        >
          <span className="inline-flex items-center gap-1 text-fg-muted">
            <Clock className="h-3.5 w-3.5 text-fg-subtle" aria-hidden="true" />
            <span>Scanned {relativeScanned || 'just now'}</span>
          </span>

          <span
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${
              portfolio.cacheHit
                ? 'border-border bg-surface-2 text-fg-muted'
                : 'border-accent/40 bg-accent/10 text-accent'
            }`}
          >
            <Database className="h-3 w-3" aria-hidden="true" />
            {portfolio.cacheHit ? 'Cached' : 'Live'}
          </span>

          {portfolio.degradedCache ? (
            <span className="inline-flex items-center gap-1 rounded border border-warn/40 bg-warn/10 px-2 py-0.5 text-[11px] font-medium text-warn">
              Degraded cache
            </span>
          ) : null}

          <div
            data-testid="share-report-controls"
            className="inline-flex items-center overflow-hidden rounded-md border border-border bg-surface-2"
          >
            <button
              type="button"
              data-testid="share-copy-link"
              onClick={() => void handleCopyShareLink()}
              aria-label="Copy shareable Exit Report link"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-fg transition hover:bg-surface hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              {copiedShareLink ? (
                <Check className="h-3 w-3 text-gain" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{copiedShareLink ? 'Copied' : 'Share Link'}</span>
            </button>
            <a
              href={xShareHref}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="share-on-x"
              aria-label="Share Exit Report on X"
              className="inline-flex items-center gap-1 border-l border-border px-2 py-1 text-xs font-medium text-fg-muted transition hover:bg-surface hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <Share2 className="h-3 w-3" aria-hidden="true" />
              <span>X</span>
            </a>
            <a
              href={ogDownloadUrl}
              download={`treefrog-exit-report-${portfolio.walletAddress.slice(0, 6)}.png`}
              data-testid="share-download-png"
              aria-label="Download Exit Report PNG card"
              className="inline-flex items-center gap-1 border-l border-border px-2 py-1 text-xs font-medium text-fg-muted transition hover:bg-surface hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              <span>PNG</span>
            </a>
          </div>

          {onRefresh ? (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              aria-label="Refresh portfolio scan"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-2 px-2.5 py-1 text-xs font-medium text-fg transition hover:border-accent/60 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3 w-3 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh
            </button>
          ) : null}
        </div>
      </div>

      {/* Wide Paper -> Real Exit comparison */}
      <div className="mt-5 grid items-stretch gap-4 lg:grid-cols-[1fr_auto_1fr]">
        {/* Paper Value */}
        <div className="flex flex-col justify-between rounded-lg border border-border bg-bg p-4 sm:p-5">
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
          <div className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface-2 text-fg-subtle">
            <ArrowRight className="h-4 w-4" />
          </div>
        </div>

        {/* Real Exit Value */}
        <div
          data-testid="real-exit-card"
          className={`flex flex-col justify-between rounded-lg border p-4 transition sm:p-5 ${
            hasHaircut
              ? 'border-loss/45 bg-loss/5'
              : 'border-gain/45 bg-gain/5'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span
                className={`text-xs font-semibold uppercase tracking-wider ${
                  hasHaircut ? 'text-loss' : 'text-gain'
                }`}
              >
                {TERMS.REAL_EXIT_VALUE}
              </span>
              <InfoTip term="REAL_EXIT_VALUE" />
            </div>
            {hasHaircut ? (
              <ShieldAlert className="h-4 w-4 text-loss" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-gain" aria-hidden="true" />
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-baseline gap-2.5">
            <span
              className={`num text-3xl font-bold tracking-tight sm:text-4xl ${
                hasHaircut ? 'text-fg' : 'text-gain'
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

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span
              data-testid="haircut-badge"
              className={`num inline-flex items-center gap-1 rounded border px-2.5 py-0.5 text-xs font-semibold ${
                hasHaircut
                  ? 'border-loss/45 bg-loss/15 text-loss'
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
        </div>
      </div>

      {/* Haircut Comparison Bar */}
      <div className="mt-4 rounded-lg border border-border bg-bg p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-display font-semibold text-fg">
            Real Exit vs. Liquidity Haircut
          </span>
          <span className="num text-fg-muted">
            {formatUsd(realUsd)} recoverable / {formatUsd(lossUsd)} lost to slippage &amp; thin pools
          </span>
        </div>

        <div
          className="mt-2.5 flex h-3.5 w-full overflow-hidden rounded-full bg-surface-2 ring-1 ring-border"
          role="progressbar"
          aria-label="Recoverable exit value versus liquidity haircut"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(recoverablePct)}
        >
          {paperUsd > 0 ? (
            <>
              <div
                data-testid="haircut-bar-recoverable"
                className="h-full bg-gain transition-all duration-300"
                style={{ width: `${recoverablePct}%` }}
              />
              <div
                data-testid="haircut-bar-loss"
                className="h-full bg-loss transition-all duration-300"
                style={{ width: `${haircutPct}%` }}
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

      {portfolio.degradedCache ? (
        <div
          role="status"
          className="mt-2 flex items-center gap-2 rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs text-fg-muted"
        >
          <Info className="h-3.5 w-3.5 shrink-0 text-fg-subtle" aria-hidden="true" />
          <span>
            Running in live-fetch fallback mode (shared Redis cache unavailable).
          </span>
        </div>
      ) : null}
    </section>
  );
}

export interface WowHeroCardsProps extends TopBarProps {
  portfolio: PortfolioExitValueResponse | null;
  onRefresh?: () => void;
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
      />
      <ExitSummaryPanel
        portfolio={portfolio}
        isLoading={isLoading}
        onRefresh={onRefresh}
      />
    </div>
  );
}
