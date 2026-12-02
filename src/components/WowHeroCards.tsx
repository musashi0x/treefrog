'use client';

import {
  type FormEvent,
  useEffect,
  useState,
} from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import {
  AlertTriangle,
  ArrowDownRight,
  CheckCircle2,
  Search,
  ShieldAlert,
  Sparkles,
  Wallet,
} from 'lucide-react';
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

export interface WowHeroCardsProps {
  walletInput: string;
  onWalletInputChange: (value: string) => void;
  onScan: (walletAddress: string) => void;
  onSelectDemo: (preset: DemoWalletPreset) => void;
  activeAddress?: string;
  portfolio: PortfolioExitValueResponse | null;
  isLoading: boolean;
}

export function WowHeroCards({
  walletInput,
  onWalletInputChange,
  onScan,
  onSelectDemo,
  activeAddress,
  portfolio,
  isLoading,
}: WowHeroCardsProps) {
  const { publicKey, connected, connecting } = useWallet();
  const [mounted, setMounted] = useState(false);
  const [inputHint, setInputHint] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = walletInput.trim();
    if (!trimmed) {
      setInputHint('Enter or paste a Solana wallet address, or pick a demo wallet below.');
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

  const paperUsd = portfolio?.totalPaperValueUsd ?? 0;
  const realUsd = portfolio?.totalRealExitValueUsd ?? 0;
  const lossUsd =
    portfolio && Number.isFinite(portfolio.totalLossUsd)
      ? Math.max(0, portfolio.totalLossUsd)
      : Math.max(0, paperUsd - realUsd);
  const haircutPct =
    portfolio &&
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

  return (
    <section className="space-y-6">
      {/* Tier 1: Top Navigation & Instant Read-Only Wallet Bar */}
      <header className="rounded-2xl border border-slate-800/90 bg-slate-900/80 p-4 shadow-xl shadow-black/30 backdrop-blur sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/20 to-orange-500/20 ring-1 ring-emerald-500/30">
              <Sparkles className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                  Exit Value
                </h1>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  Solana Liquidity Radar
                </span>
              </div>
              <p className="text-xs text-slate-400 sm:text-sm">
                See what your tokens actually sell for right now — before slippage or drained pools hit.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {mounted && connected && publicKey ? (
              <button
                type="button"
                onClick={handleScanConnected}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Wallet className="h-3.5 w-3.5" />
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
                  className="inline-flex h-10 items-center justify-center rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-emerald-950 opacity-90"
                >
                  Connect Wallet
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Instant Read-Only Wallet Input */}
        <form onSubmit={handleSubmit} className="mt-5">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={walletInput}
                onChange={(e) => {
                  setInputHint(null);
                  onWalletInputChange(e.target.value);
                }}
                aria-label="Solana wallet address"
                placeholder="Paste any Solana wallet address (read-only, no signature required)..."
                className="h-12 w-full rounded-xl border border-slate-700/80 bg-slate-950/90 pr-4 pl-10 font-mono text-sm text-slate-100 placeholder-slate-500 transition focus:border-emerald-500/70 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoading ? 'Scanning...' : 'Scan Exit Value'}
            </button>
          </div>
          {inputHint ? (
            <p className="mt-2 text-xs text-amber-400" role="alert">
              {inputHint}
            </p>
          ) : null}
        </form>

        {/* 3 Demo Wallet Quick-Select Buttons */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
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
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${
                  isActive
                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                    : 'border-slate-700/80 bg-slate-800/70 text-slate-200 hover:border-slate-600 hover:bg-slate-800'
                }`}
              >
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Tier 2: Hero "Khoảnh khắc Wow" Contrasting Cards & Haircut Bar */}
      {isLoading && !portfolio ? (
        <div
          className="grid gap-4 md:grid-cols-2"
          data-testid="hero-skeleton"
          aria-busy="true"
        >
          <div className="h-48 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
            <div className="h-4 w-36 rounded bg-slate-800" />
            <div className="mt-4 h-10 w-48 rounded bg-slate-800" />
            <div className="mt-6 h-3 w-64 rounded bg-slate-800/80" />
          </div>
          <div className="h-48 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
            <div className="h-4 w-40 rounded bg-slate-800" />
            <div className="mt-4 h-10 w-48 rounded bg-slate-800" />
            <div className="mt-6 h-6 w-56 rounded-full bg-slate-800/80" />
          </div>
        </div>
      ) : portfolio ? (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {/* Left Card: Paper Value (Trên giấy) */}
            <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/85 p-6 shadow-lg">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Paper Value
                  </span>
                  <span className="ml-2 rounded-md bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-300">
                    Trên giấy
                  </span>
                </div>
                <span className="text-xs text-slate-500">
                  {portfolio.analyzedTokenCount} token
                  {portfolio.analyzedTokenCount === 1 ? '' : 's'} scanned
                </span>
              </div>

              <div className="mt-4 font-mono text-3xl font-bold tracking-tight text-slate-100 sm:text-4xl">
                {formatUsd(paperUsd)}
              </div>

              <p className="mt-3 text-xs text-slate-400 sm:text-sm">
                Spot Price × Balance — how standard wallets and trackers value your bag without exit depth.
              </p>
            </div>

            {/* Right Card: Real Exit Value (Bán được thật) */}
            <div
              data-testid="real-exit-card"
              className={`relative overflow-hidden rounded-2xl border p-6 shadow-lg transition ${
                hasHaircut
                  ? 'border-orange-500/45 bg-gradient-to-br from-rose-950/65 via-orange-950/35 to-slate-900/95'
                  : 'border-emerald-500/45 bg-gradient-to-br from-emerald-950/50 via-slate-900/90 to-slate-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-xs font-semibold uppercase tracking-wider ${
                      hasHaircut ? 'text-orange-300' : 'text-emerald-300'
                    }`}
                  >
                    Real Exit Value
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                      hasHaircut
                        ? 'bg-orange-500/20 text-orange-200'
                        : 'bg-emerald-500/20 text-emerald-200'
                    }`}
                  >
                    Bán được thật
                  </span>
                </div>
                {hasHaircut ? (
                  <ShieldAlert className="h-5 w-5 text-orange-400" />
                ) : (
                  <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-baseline gap-3">
                <span
                  className={`font-mono text-3xl font-bold tracking-tight sm:text-4xl ${
                    hasHaircut ? 'text-orange-200' : 'text-emerald-300'
                  }`}
                >
                  {formatUsd(realUsd)}
                </span>
                {paperUsd > 0 && realUsd > 0 ? (
                  <span className="rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-300">
                    {recoverablePct.toFixed(1)}% executable
                  </span>
                ) : null}
              </div>

              {/* Liquidity Haircut Badge */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span
                  data-testid="haircut-badge"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-semibold ${
                    hasHaircut
                      ? 'border-rose-500/50 bg-rose-500/20 text-rose-200'
                      : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {hasHaircut ? (
                    <ArrowDownRight className="h-3.5 w-3.5 text-rose-300" />
                  ) : null}
                  {haircutBadgeText}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-300">
                  {hasHaircut ? (
                    <AlertTriangle className="h-3.5 w-3.5 text-orange-400" />
                  ) : null}
                  Hao hụt thanh khoản
                </span>
              </div>
            </div>
          </div>

          {/* Haircut Visual Comparison Bar */}
          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/75 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-200">
                Real Exit vs. Hao hụt thanh khoản (Liquidity Haircut)
              </span>
              <span className="font-mono text-slate-400">
                {formatUsd(realUsd)} recoverable / {formatUsd(lossUsd)} lost to slippage &amp; thin pools
              </span>
            </div>

            <div
              className="mt-3 flex h-4 w-full overflow-hidden rounded-full bg-slate-800 ring-1 ring-slate-700/80"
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
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${recoverablePct}%` }}
                  />
                  <div
                    data-testid="haircut-bar-loss"
                    className="h-full bg-gradient-to-r from-orange-500 to-rose-500 transition-all duration-300"
                    style={{ width: `${haircutPct}%` }}
                  />
                </>
              ) : (
                <div
                  data-testid="haircut-bar-empty"
                  className="h-full w-full bg-slate-700/60"
                />
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-emerald-300">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" />
                <span>
                  Bán được thật: <strong className="font-mono">{recoverablePct.toFixed(1)}%</strong>
                </span>
              </div>
              <div className="flex items-center gap-2 text-orange-300">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-gradient-to-r from-orange-500 to-rose-500" />
                <span>
                  Hao hụt thanh khoản: <strong className="font-mono">{haircutPct.toFixed(1)}%</strong>
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
