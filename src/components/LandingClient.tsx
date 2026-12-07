'use client';

import {
  type FormEvent,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Coins,
  Flame,
  FlaskConical,
  History,
  Loader2,
  Radar,
  Scissors,
  Search,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import { formatUsd } from '@/components/WowHeroCards';
import { TreefrogLogo } from '@/components/ui/TreefrogLogo';
import {
  type RecentWalletEntry,
  clearRecentWallets,
  formatCompactUsd,
  loadRecentWallets,
} from '@/lib/trace-utils';
import {
  DEMO_WALLET_PRESETS,
  type DemoWalletId,
  type DiscoveredSolanaPool,
  type DiscoveryPoolKind,
  type DiscoveryPoolsResponse,
  type PortfolioDataSource,
} from '@/lib/types';
import {
  DEFAULT_TOKEN_POSITION_USD,
  TOKEN_POSITION_PRESETS,
  buildTokenPath,
  buildWalletPath,
  isValidSolanaAddress,
} from '@/lib/wallet-url';

const emptySubscribe = () => () => {};

type SeverityTone = 'loss' | 'warn' | 'gain';

interface DemoWalletVisualMeta {
  badge: string;
  scenario: string;
  tone: SeverityTone;
}

const DEMO_WALLET_META: Record<DemoWalletId, DemoWalletVisualMeta> = {
  'heavy-meme-bag': {
    badge: 'High Slippage',
    scenario: 'PumpSwap AMM Impact',
    tone: 'loss',
  },
  'drained-liquidity-pool': {
    badge: 'Drained LP',
    scenario: 'LP Withdrawal Alert',
    tone: 'loss',
  },
  'long-tail-portfolio': {
    badge: '25 Tokens · Mixed',
    scenario: 'Liquid + Trapped Bags',
    tone: 'warn',
  },
  'meteora-drained-bag': {
    badge: 'Thin Pools',
    scenario: 'PumpSwap + Meteora',
    tone: 'warn',
  },
  'meme-trencher': {
    badge: 'Active Trencher',
    scenario: 'SOL + Long-Tail',
    tone: 'gain',
  },
};

const TONE_BADGE_CLASSES: Record<SeverityTone, string> = {
  loss: 'border-loss/35 bg-loss/12 text-loss',
  warn: 'border-warn/35 bg-warn/12 text-warn',
  gain: 'border-gain/35 bg-gain/12 text-gain',
};

const TONE_DOT_CLASSES: Record<SeverityTone, string> = {
  loss: 'bg-loss',
  warn: 'bg-warn',
  gain: 'bg-gain',
};

const NSFW_ROOTS = [
  'penis',
  'cock',
  'dick',
  'pussy',
  'cunt',
  'fuck',
  'shit',
  'bitch',
  'whore',
  'slut',
  'porn',
  'nsfw',
  'boob',
  'tits',
  'anal',
  'cum',
  'nigg',
  'fagg',
  'retard',
  'hitler',
  'nazi',
] as const;

function normalizeTickerText(raw: string): string {
  return raw
    .toLowerCase()
    .replaceAll('=', 'e')
    .replaceAll('3', 'e')
    .replaceAll('0', 'o')
    .replaceAll('1', 'i')
    .replaceAll('!', 'i')
    .replaceAll('$', 's')
    .replaceAll('5', 's')
    .replaceAll('@', 'a')
    .replaceAll('4', 'a')
    .replace(/[^a-z]/g, '');
}

function isBrandSafePool(pool: DiscoveredSolanaPool): boolean {
  const combined = `${normalizeTickerText(pool.symbol)} ${normalizeTickerText(pool.name)}`;
  return !NSFW_ROOTS.some((root) => combined.includes(root));
}

interface PoolDepthVisual {
  fillPct: number;
  barClass: string;
  tag?: { label: string; className: string };
}

function getPoolDepthVisual(reserveInUsd: number): PoolDepthVisual {
  const safeReserve = Math.max(0, reserveInUsd);
  // Log-scaled depth cue from $5k (14%) up to $2M+ (100%)
  const logRatio =
    safeReserve > 0
      ? (Math.log10(Math.max(safeReserve, 1_000)) - 3) / 3.4
      : 0;
  const fillPct = Math.round(Math.min(100, Math.max(12, logRatio * 100)));

  if (safeReserve < 25_000) {
    return {
      fillPct,
      barClass: 'bg-loss',
      tag: {
        label: 'Thin Pool',
        className: 'border-loss/35 bg-loss/12 text-loss',
      },
    };
  }
  if (safeReserve < 100_000) {
    return {
      fillPct,
      barClass: 'bg-warn',
      tag: {
        label: 'Shallow',
        className: 'border-warn/35 bg-warn/12 text-warn',
      },
    };
  }
  return {
    fillPct,
    barClass: 'bg-gain',
  };
}

function truncateAddress(address: string): string {
  const trimmed = address.trim();
  if (trimmed.length <= 10) return trimmed;
  return `${trimmed.slice(0, 4)}…${trimmed.slice(-4)}`;
}

export function LandingClient({
  invalidWalletParam,
}: {
  invalidWalletParam?: string;
}) {
  const router = useRouter();
  const { publicKey, connected, connecting } = useWallet();
  const prefersReducedMotion = useReducedMotion();
  const isInstantMotion =
    Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [scanMode, setScanMode] = useState<'wallet' | 'token'>('wallet');
  const [walletInput, setWalletInput] = useState('');
  const [mintInput, setMintInput] = useState('');
  const [positionUsd, setPositionUsd] = useState<number>(
    DEFAULT_TOKEN_POSITION_USD,
  );
  const [inputHint, setInputHint] = useState<string | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);
  const [recentWallets, setRecentWallets] = useState<RecentWalletEntry[]>([]);

  const [discoveryKind, setDiscoveryKind] =
    useState<DiscoveryPoolKind>('trending');
  const [discoveredPools, setDiscoveredPools] = useState<
    DiscoveredSolanaPool[]
  >([]);
  const [discoveryDataSource, setDiscoveryDataSource] =
    useState<PortfolioDataSource | null>(null);
  const [isLoadingDiscovery, setIsLoadingDiscovery] = useState(false);

  const safeDiscoveredPools = useMemo(() => {
    const filtered = discoveredPools.filter(isBrandSafePool);
    return filtered.length > 0 ? filtered : discoveredPools;
  }, [discoveredPools]);

  const flagshipWallet = DEMO_WALLET_PRESETS[0];

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRecentWallets(loadRecentWallets());
  }, []);

  useEffect(() => {
    if (typeof fetch !== 'function') {
      return;
    }
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsLoadingDiscovery(true);

    fetch(`/api/tokens/discovery?kind=${discoveryKind}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as DiscoveryPoolsResponse;
      })
      .then((data) => {
        if (controller.signal.aborted || !data?.pools) return;
        setDiscoveredPools(data.pools);
        setDiscoveryDataSource(data.dataSource ?? null);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingDiscovery(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [discoveryKind]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (scanMode === 'token') {
      const trimmedMint = mintInput.trim();
      if (!trimmedMint) {
        setInputHint(
          'Enter or paste a Solana token mint address, or pick a CoinGecko pool below.',
        );
        return;
      }
      if (!isValidSolanaAddress(trimmedMint)) {
        setInputHint(
          'Invalid Solana token mint address. Paste a valid Base58 mint.',
        );
        return;
      }
      setInputHint(null);
      setIsNavigating(true);
      router.push(buildTokenPath(trimmedMint, positionUsd));
      return;
    }

    const trimmed = walletInput.trim();
    if (!trimmed) {
      setInputHint(
        'Enter or paste a Solana wallet address, or select a live mainnet wallet below.',
      );
      return;
    }
    if (!isValidSolanaAddress(trimmed)) {
      setInputHint(
        'Invalid Solana wallet address. Paste a valid Base58 public key.',
      );
      return;
    }
    setInputHint(null);
    setIsNavigating(true);
    router.push(buildWalletPath(trimmed));
  };

  const handleScanConnected = () => {
    if (!publicKey) return;
    setInputHint(null);
    setIsNavigating(true);
    router.push(buildWalletPath(publicKey.toBase58()));
  };

  return (
    <main className="treefrog-canopy-bg flex min-h-screen w-full flex-col overflow-x-clip bg-bg text-fg">
      {/* Slim Sticky Header */}
      <header className="sticky top-0 z-40 w-full border-b border-border bg-bg/92 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-accent/40 bg-accent/10 shadow-sm shadow-accent/15">
              <TreefrogLogo className="h-6 w-6" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-fg sm:text-lg">
              Treefrog
            </span>
          </Link>

          <div className="flex items-center gap-2">
            {mounted && connected && publicKey ? (
              <button
                type="button"
                onClick={handleScanConnected}
                disabled={isNavigating}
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
      </header>

      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        {/* Invalid URL Warning Banner */}
        {invalidWalletParam ? (
          <div
            role="alert"
            data-testid="invalid-wallet-banner"
            className="flex items-start gap-2.5 rounded-xl border border-warn/45 bg-warn/10 px-4 py-3 text-xs text-fg"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-warn"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-warn">
                Invalid wallet parameter in URL
              </p>
              <p className="mt-0.5 text-fg-muted">
                <span className="font-mono text-fg">{invalidWalletParam}</span>{' '}
                is not a valid Base58 Solana public key. Paste a wallet address
                below or choose a live mainnet wallet.
              </p>
            </div>
          </div>
        ) : null}

        {/* Hero Scanner Card */}
        <section
          aria-label="Solana Exit Value Scanner"
          className="treefrog-hero-glow relative overflow-hidden rounded-xl border border-border/90 bg-surface p-6 sm:p-8"
        >
          <div className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-accent">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Non-Custodial Solana Exit Terminal
          </div>

          <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-fg sm:text-4xl">
            Solana Real Exit Value &amp; Drain Radar
          </h1>

          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-fg-muted sm:text-base">
            Measure true executable proceeds with live Jupiter Swap V2 quotes vs.
            spot paper value, inspect drained liquidity pools with Drain Radar,
            and split large exits cleanly.
          </p>

          {/* Instant "Aha!" Visual Proof Strip */}
          <Link
            href={buildWalletPath(flagshipWallet.address)}
            title={flagshipWallet.address}
            data-testid="hero-proof-strip"
            className="group mt-4 flex flex-col gap-2.5 rounded-xl border border-border/90 bg-bg/80 px-3.5 py-3 transition hover:border-accent/55 hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:px-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-gain"
                    aria-hidden="true"
                  />
                  Live On-Chain ·{' '}
                  <span className="num font-mono normal-case text-fg">
                    {truncateAddress(flagshipWallet.address)}
                  </span>
                </span>
                <span className="hidden text-border sm:inline" aria-hidden="true">
                  |
                </span>
                <span className="num text-fg-muted">
                  Paper <span className="font-semibold text-fg">$12,400</span>
                </span>
                <span className="text-fg-subtle" aria-hidden="true">
                  →
                </span>
                <span className="num font-semibold text-gain">
                  Real Exit $4,103
                </span>
                <span className="num rounded border border-loss/35 bg-loss/12 px-1.5 py-0.5 text-[10px] font-semibold text-loss">
                  -66.9% Liquidity Haircut
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent transition-transform group-hover:translate-x-0.5">
                Inspect on-chain
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <div
                aria-hidden="true"
                className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2"
              >
                <div
                  className="h-full bg-gain"
                  style={{ width: '33.1%' }}
                />
                <div
                  className="h-full bg-loss/85"
                  style={{ width: '66.9%' }}
                />
              </div>
              <span className="num shrink-0 text-[10px] text-fg-subtle">
                <span className="text-gain">33.1% recoverable</span> ·{' '}
                <span className="text-loss">66.9% lost to slippage</span>
              </span>
            </div>
          </Link>

          {/* Mode Switcher: Wallet Scan vs Token Mode */}
          <div
            role="tablist"
            aria-label="Scan mode"
            className="mt-5 inline-flex rounded-lg border border-border/90 bg-bg/90 p-1 shadow-inner shadow-black/40"
          >
            <button
              type="button"
              role="tab"
              aria-selected={scanMode === 'wallet'}
              data-testid="mode-tab-wallet"
              onClick={() => {
                setScanMode('wallet');
                setInputHint(null);
              }}
              className={`relative inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                scanMode === 'wallet'
                  ? 'text-accent-fg'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              {scanMode === 'wallet' ? (
                isInstantMotion ? (
                  <span
                    className="absolute inset-0 rounded-md bg-accent shadow-sm shadow-accent/30"
                    aria-hidden="true"
                  />
                ) : (
                  <motion.span
                    layoutId="landing-scan-mode-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 rounded-md bg-accent shadow-sm shadow-accent/30"
                    aria-hidden="true"
                  />
                )
              ) : null}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                Wallet Scan
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scanMode === 'token'}
              data-testid="mode-tab-token"
              onClick={() => {
                setScanMode('token');
                setInputHint(null);
              }}
              className={`relative inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                scanMode === 'token'
                  ? 'text-accent-fg'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              {scanMode === 'token' ? (
                isInstantMotion ? (
                  <span
                    className="absolute inset-0 rounded-md bg-accent shadow-sm shadow-accent/30"
                    aria-hidden="true"
                  />
                ) : (
                  <motion.span
                    layoutId="landing-scan-mode-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 rounded-md bg-accent shadow-sm shadow-accent/30"
                    aria-hidden="true"
                  />
                )
              ) : null}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                Token Mode
              </span>
            </button>
          </div>

          <form
            onSubmit={handleSubmit}
            className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-fg-subtle"
                aria-hidden="true"
              />
              {scanMode === 'wallet' ? (
                <input
                  type="text"
                  value={walletInput}
                  onChange={(e) => {
                    setInputHint(null);
                    setWalletInput(e.target.value);
                  }}
                  aria-label="Solana wallet address"
                  placeholder="Paste any Solana wallet address (read-only)..."
                  className="h-11 w-full rounded-lg border border-border bg-bg pr-3.5 pl-10 font-mono text-xs text-fg placeholder-fg-subtle transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:text-sm"
                />
              ) : (
                <input
                  type="text"
                  value={mintInput}
                  onChange={(e) => {
                    setInputHint(null);
                    setMintInput(e.target.value);
                  }}
                  aria-label="Solana token mint address"
                  placeholder="Paste any Solana token mint address (no wallet needed)..."
                  className="h-11 w-full rounded-lg border border-border bg-bg pr-3.5 pl-10 font-mono text-xs text-fg placeholder-fg-subtle transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:text-sm"
                />
              )}
            </div>
            <button
              type="submit"
              disabled={isNavigating}
              aria-label={
                isNavigating
                  ? 'Opening...'
                  : scanMode === 'token'
                    ? 'Simulate Token Exit'
                    : 'Scan Exit Value'
              }
              title={
                isNavigating
                  ? 'Opening...'
                  : scanMode === 'token'
                    ? 'Simulate Token Exit'
                    : 'Scan Exit Value'
              }
              className="inline-flex h-11 w-full shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-60 sm:w-11"
            >
              {isNavigating ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </form>

          {scanMode === 'token' ? (
            <div
              data-testid="landing-token-size-presets"
              className="mt-3 flex flex-wrap items-center gap-2 text-xs"
            >
              <span className="text-fg-muted">Simulated position:</span>
              {TOKEN_POSITION_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setPositionUsd(preset)}
                  className={`num rounded-md border px-2.5 py-1 font-semibold transition ${
                    positionUsd === preset
                      ? 'border-accent bg-accent/15 text-accent'
                      : 'border-border bg-bg text-fg-muted hover:border-fg-subtle hover:text-fg'
                  }`}
                >
                  {formatUsd(preset)}
                </button>
              ))}
            </div>
          ) : null}

          {inputHint ? (
            <p className="mt-2.5 text-xs text-warn" role="alert">
              {inputHint}
            </p>
          ) : null}
        </section>

        {/* Live CoinGecko Long-Tail Pool Discovery */}
        {discoveredPools.length > 0 || isLoadingDiscovery ? (
          <section
            aria-label="Live CoinGecko Pool Discovery"
            data-testid="landing-trending-tokens"
            className="space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="inline-flex items-center gap-1.5 font-display text-sm font-semibold uppercase tracking-wider text-fg-muted">
                  <Flame className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  Instant Token Exit Simulator
                </h2>
                <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-fg-muted">
                  Powered by CoinGecko Onchain
                </span>
                {discoveryDataSource === 'demo_fallback' ? (
                  <span
                    data-testid="discovery-demo-badge"
                    className="inline-flex items-center gap-1 rounded border border-warn/45 bg-warn/10 px-1.5 py-0.5 text-[10px] font-semibold text-warn"
                  >
                    <FlaskConical className="h-2.5 w-2.5" aria-hidden="true" />
                    Simulated Demo
                  </span>
                ) : null}
                {isLoadingDiscovery && discoveredPools.length > 0 ? (
                  <span
                    data-testid="discovery-updating-indicator"
                    role="status"
                    className="animate-pulse rounded border border-accent/35 bg-accent/10 px-1.5 py-0.5 text-[10px] font-medium text-accent"
                  >
                    Updating pools...
                  </span>
                ) : null}
              </div>

              <div className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setDiscoveryKind('trending')}
                  className={`rounded-md px-2.5 py-1 font-semibold transition ${
                    discoveryKind === 'trending'
                      ? 'bg-accent/15 text-accent'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  Trending Pools
                </button>
                <button
                  type="button"
                  onClick={() => setDiscoveryKind('new')}
                  className={`rounded-md px-2.5 py-1 font-semibold transition ${
                    discoveryKind === 'new'
                      ? 'bg-accent/15 text-accent'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  New Pools
                </button>
              </div>
            </div>

            {isLoadingDiscovery && discoveredPools.length === 0 ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="canopy-card flex h-28 flex-col justify-between rounded-xl border border-border p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1.5">
                        <div className="skeleton-shimmer h-4 w-16 rounded" />
                        <div className="skeleton-shimmer h-3 w-20 rounded" />
                      </div>
                      <div className="skeleton-shimmer h-4 w-12 rounded" />
                    </div>
                    <div className="space-y-2">
                      <div className="skeleton-shimmer h-1 w-full rounded-full" />
                      <div className="flex items-center justify-between">
                        <div className="skeleton-shimmer h-3 w-16 rounded" />
                        <div className="skeleton-shimmer h-3 w-20 rounded" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div
                data-testid="discovery-pools-grid"
                aria-busy={isLoadingDiscovery}
                className={`grid gap-3 transition-opacity duration-150 sm:grid-cols-2 lg:grid-cols-4 ${
                  isLoadingDiscovery ? 'pointer-events-none opacity-60' : ''
                }`}
              >
                {safeDiscoveredPools.slice(0, 4).map((pool) => {
                  const depth = getPoolDepthVisual(pool.reserveInUsd);
                  return (
                    <Link
                      key={`${pool.poolAddress}-${pool.mint}`}
                      href={buildTokenPath(pool.mint, positionUsd)}
                      className="canopy-card-interactive group flex flex-col justify-between rounded-xl border border-border bg-surface p-3.5 hover:border-accent/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-display text-sm font-bold text-fg group-hover:text-accent">
                              {pool.symbol}
                            </span>
                            {depth.tag ? (
                              <span
                                className={`shrink-0 rounded border px-1 py-0.2 text-[9px] font-semibold uppercase tracking-wide ${depth.tag.className}`}
                              >
                                {depth.tag.label}
                              </span>
                            ) : null}
                          </div>
                          <span className="mt-0.5 block truncate text-[11px] text-fg-subtle">
                            {pool.dex}
                          </span>
                        </div>
                        {pool.priceChange24hPct !== undefined ? (
                          <span
                            className={`num shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              pool.priceChange24hPct >= 0
                                ? 'bg-gain/10 text-gain'
                                : 'bg-loss/10 text-loss'
                            }`}
                          >
                            {pool.priceChange24hPct >= 0 ? '+' : ''}
                            {pool.priceChange24hPct.toFixed(1)}%
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-2.5 space-y-2">
                        <div
                          aria-hidden="true"
                          className="h-1 w-full overflow-hidden rounded-full bg-surface-2"
                        >
                          <div
                            className={`h-full rounded-full ${depth.barClass} opacity-80`}
                            style={{ width: `${depth.fillPct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2 text-[11px]">
                          <span className="num whitespace-nowrap text-fg-muted">
                            Liq: {formatCompactUsd(pool.reserveInUsd)}
                          </span>
                          <span className="shrink-0 whitespace-nowrap font-medium text-accent">
                            Simulate {formatUsd(positionUsd)} →
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        ) : null}

        {/* Live Mainnet Wallets Grid */}
        <section
          aria-label="Live Mainnet Wallets"
          data-testid="landing-demo-wallets"
          className="space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-fg-muted">
                Live Mainnet Wallets
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded border border-gain/35 bg-gain/10 px-1.5 py-0.5 text-[10px] font-semibold text-gain">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-gain"
                  aria-hidden="true"
                />
                Real On-Chain Data · Solana Mainnet
              </span>
            </div>
            <span className="text-xs text-fg-subtle">
              One-click mainnet exit reports
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            {DEMO_WALLET_PRESETS.map((preset, idx) => {
              const meta = DEMO_WALLET_META[preset.id];
              const colSpanClass =
                idx < 3
                  ? 'lg:col-span-2'
                  : idx === 4
                    ? 'sm:col-span-2 lg:col-span-3'
                    : 'lg:col-span-3';
              return (
                <Link
                  key={preset.id}
                  href={buildWalletPath(preset.address)}
                  title={preset.address}
                  className={`canopy-card-interactive group flex flex-col justify-between rounded-xl border border-border bg-surface p-4 hover:border-accent/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${colSpanClass}`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${TONE_BADGE_CLASSES[meta.tone]}`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${TONE_DOT_CLASSES[meta.tone]}`}
                              aria-hidden="true"
                            />
                            {meta.badge}
                          </span>
                          <span className="text-[10px] font-medium text-fg-subtle">
                            {meta.scenario}
                          </span>
                        </div>
                        <span className="num mt-2 block font-mono text-sm font-bold tracking-tight text-fg group-hover:text-accent">
                          {truncateAddress(preset.address)}
                        </span>
                      </div>
                      <ArrowRight
                        className="mt-0.5 h-4 w-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-fg-muted">
                      {preset.description}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-2.5">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-fg-subtle">
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-gain"
                        aria-hidden="true"
                      />
                      Mainnet · On-Chain
                    </span>
                    <span className="text-[11px] font-medium text-accent opacity-80 group-hover:opacity-100">
                      Open report
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Recent Wallets Section */}
        {recentWallets.length > 0 ? (
          <section
            aria-label="Recent Wallets"
            data-testid="landing-recent-wallets"
            className="space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-1.5 font-display text-sm font-semibold uppercase tracking-wider text-fg-muted">
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                Recent Wallets
              </h2>
              <button
                type="button"
                onClick={() => setRecentWallets(clearRecentWallets())}
                aria-label="Clear"
                title="Clear recent wallets"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border/80 bg-surface text-fg-subtle transition hover:border-loss/50 hover:bg-loss/10 hover:text-loss focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {recentWallets.map((entry) => {
                const hasValues =
                  entry.paperValueUsd !== undefined &&
                  entry.realExitValueUsd !== undefined;
                return (
                  <Link
                    key={entry.address}
                    href={buildWalletPath(entry.address)}
                    className="canopy-card-interactive group flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 hover:border-accent/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-fg group-hover:text-accent">
                          {truncateAddress(entry.address)}
                        </span>
                        {entry.grade ? (
                          <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-fg">
                            {entry.grade}
                          </span>
                        ) : null}
                      </div>
                      {hasValues ? (
                        <p className="num mt-1 text-[11px] text-fg-muted">
                          {formatUsd(entry.paperValueUsd!)} →{' '}
                          <span className="text-fg">
                            {formatUsd(entry.realExitValueUsd!)}
                          </span>
                        </p>
                      ) : null}
                    </div>
                    <ArrowRight
                      className="h-3.5 w-3.5 shrink-0 text-fg-subtle group-hover:text-accent"
                      aria-hidden="true"
                    />
                  </Link>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Compact 3-Pillar Strip */}
        <section
          aria-label="Core Capabilities"
          className="grid gap-3 pt-1 sm:grid-cols-3"
        >
          <div className="canopy-card rounded-xl border border-border bg-surface/80 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-fg">
              <Search className="h-4 w-4 text-accent" aria-hidden="true" />
              Real Exit Quotes (Jupiter V2)
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-fg-muted">
              Simulates 100% position liquidations against live AMM &amp; CLMM
              depth so you see true executable proceeds, not paper illusions.
            </p>
          </div>
          <div className="canopy-card rounded-xl border border-border bg-surface/80 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-fg">
              <Radar className="h-4 w-4 text-gain" aria-hidden="true" />
              Drain Radar (CoinGecko Onchain)
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-fg-muted">
              Flags LP removals, reserve drops, and trapped pools before you
              route into thin or rug-pulled markets.
            </p>
          </div>
          <div className="canopy-card rounded-xl border border-border bg-surface/80 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-fg">
              <Scissors className="h-4 w-4 text-warn" aria-hidden="true" />
              Smart Split (Non-Custodial)
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-fg-muted">
              Compares 1x, 4x, and 10x exit tranches and builds unsigned
              transactions for your wallet to inspect and sign.
            </p>
          </div>
        </section>
      </div>

      <footer className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 border-t border-border/70 px-4 py-4 text-[11px] text-fg-subtle sm:px-6 lg:px-8">
        <span className="font-medium text-fg-muted">Treefrog</span>
        <span>
          Non-custodial · Data via CoinGecko Onchain API, Jupiter Swap V2 &amp;
          Helius DAS
        </span>
      </footer>
    </main>
  );
}
