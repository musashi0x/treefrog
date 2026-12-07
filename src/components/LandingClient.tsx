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
  Flame,
  FlaskConical,
  Loader2,
  Radar,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Split,
  Wallet,
} from 'lucide-react';
import {
  PoolCardSkeletonGrid,
  ScanningProgressBar,
} from '@/components/ui/LoadingStates';
import { TreefrogLogo } from '@/components/ui/TreefrogLogo';
import { BRAND_NAME, BRAND_TAGLINE, GUARD_TERMS, TRAP_VERDICT_LABELS } from '@/lib/copy';
import { GUARD_DEMO_SCENARIOS } from '@/lib/demo-wallets';
import { formatCompactUsd, formatUsd } from '@/lib/trace-utils';
import {
  GUARD_BUY_SIZE_PRESETS,
  type DiscoveredSolanaPool,
  type DiscoveryPoolKind,
  type DiscoveryPoolsResponse,
  type PortfolioDataSource,
  type TrapVerdict,
} from '@/lib/types';
import {
  DEFAULT_TOKEN_POSITION_USD,
  buildTokenPath,
  isValidSolanaAddress,
} from '@/lib/wallet-url';

const emptySubscribe = () => () => {};

type SeverityTone = 'loss' | 'warn' | 'gain';

function verdictToTone(verdict: TrapVerdict): SeverityTone {
  switch (verdict) {
    case 'SAFE':
      return 'gain';
    case 'CAUTION':
      return 'warn';
    case 'HIGH_RISK':
    case 'TRAP_UNSELLABLE':
      return 'loss';
  }
}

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

export function LandingClient() {
  const router = useRouter();
  const { connected, connecting } = useWallet();
  const prefersReducedMotion = useReducedMotion();
  const isInstantMotion =
    Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [mintInput, setMintInput] = useState('');
  const [buyUsd, setBuyUsd] = useState<number>(DEFAULT_TOKEN_POSITION_USD);
  const [customBuyInput, setCustomBuyInput] = useState('');
  const [inputHint, setInputHint] = useState<string | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);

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

  const effectiveBuyUsd = useMemo(() => {
    const trimmed = customBuyInput.trim();
    if (!trimmed) return buyUsd;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 10) return buyUsd;
    return Math.min(1_000_000, Math.round(parsed));
  }, [buyUsd, customBuyInput]);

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
    const trimmedMint = mintInput.trim();
    if (!trimmedMint) {
      setInputHint(
        'Enter or paste a Solana token mint address, or select a scenario or live pool below.',
      );
      return;
    }
    if (!isValidSolanaAddress(trimmedMint)) {
      setInputHint(
        'Invalid Solana token mint address. Paste a valid Base58 token mint.',
      );
      return;
    }
    if (customBuyInput.trim()) {
      const parsed = Number(customBuyInput.trim());
      if (!Number.isFinite(parsed) || parsed < 10 || parsed > 1_000_000) {
        setInputHint('Enter a custom buy size between $10 and $1,000,000.');
        return;
      }
    }
    setInputHint(null);
    setIsNavigating(true);
    router.push(buildTokenPath(trimmedMint, effectiveBuyUsd));
  };

  return (
    <main className="treefrog-canopy-bg flex min-h-screen w-full flex-col overflow-x-clip bg-bg text-fg">
      {/* Slim Sticky Header */}
      <header className="sticky top-0 z-40 w-full border-b border-border/80 bg-bg/85 shadow-[0_1px_0_0_rgb(237_244_239/0.03),0_8px_24px_-16px_rgb(0_0_0/0.8)] backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="group flex min-w-0 items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/35 bg-accent/10 shadow-[0_0_16px_-4px_rgb(101_232_88/0.35)] transition group-hover:border-accent/60 group-hover:bg-accent/15">
              <TreefrogLogo
                className="h-6 w-6"
                animate={isInstantMotion ? 'none' : 'idle'}
              />
            </div>
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-display text-base font-bold tracking-tight text-fg transition group-hover:text-accent sm:text-lg">
                {BRAND_NAME}
              </span>
              <span className="hidden truncate text-[10px] font-medium text-fg-subtle sm:inline">
                {BRAND_TAGLINE}
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-xl border border-border/80 bg-surface/80 px-2.5 py-1.5 text-[11px] font-medium text-fg-muted md:inline-flex">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-gain"
              />
              Solana Mainnet · Jupiter V2 + CoinGecko
            </span>

            <div
              className="shrink-0"
              data-testid="connect-wallet-slot"
              title={!connected && !connecting ? 'Connect Wallet' : undefined}
            >
              {mounted ? (
                <WalletMultiButton
                  className={
                    !connected && !connecting
                      ? 'wallet-adapter-icon-only'
                      : undefined
                  }
                >
                  {!connected && !connecting ? (
                    <>
                      <Wallet className="h-4 w-4" aria-hidden="true" />
                      <span className="sr-only">Connect Wallet</span>
                    </>
                  ) : undefined}
                </WalletMultiButton>
              ) : (
                <button
                  type="button"
                  disabled
                  aria-label="Connect Wallet"
                  title="Connect Wallet"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface-2 text-fg-muted opacity-90"
                >
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        {/* Hero: Check Before You Ape */}
        <section
          aria-label="Treefrog Guard Pre-Trade Check"
          className="treefrog-hero-glow relative overflow-hidden rounded-xl border border-border/90 bg-surface p-5 sm:p-8"
        >
          <motion.div
            initial={isInstantMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: isInstantMotion ? 0 : 0.3 }}
            className="flex flex-col gap-5"
          >
            <div className="flex items-start justify-between gap-6">
              <div className="min-w-0 space-y-2.5">
                <div className="inline-flex items-center gap-2 rounded-full border border-accent/35 bg-accent/10 px-3 py-1 text-[11px] font-semibold text-accent">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Check Before You Ape · Pre-Trade Liquidity Guard</span>
                </div>

                <h1 className="font-display text-2xl font-bold tracking-tight text-fg sm:text-4xl">
                  Know your{' '}
                  <span className="text-accent">
                    {GUARD_TERMS.MAX_SAFE_BUY}
                  </span>{' '}
                  and{' '}
                  <span className="text-accent">
                    {GUARD_TERMS.ROUND_TRIP_COST}
                  </span>{' '}
                  before you buy.
                </h1>

                <p className="max-w-2xl text-sm leading-relaxed text-fg-muted sm:text-base">
                  Paste any Solana token mint and target buy size. {BRAND_NAME}{' '}
                  runs chained{' '}
                  <strong className="font-semibold text-fg">
                    Buy → Immediate Sell
                  </strong>{' '}
                  Jupiter Swap V2 quotes, stress-tests LP drains via CoinGecko
                  Onchain, and sizes a safe non-custodial entry.
                </p>
              </div>

              {/* Animated Treefrog Mascot Medallion */}
              <div
                data-testid="hero-frog-mascot"
                aria-hidden="true"
                className="group relative hidden shrink-0 items-center justify-center sm:flex"
              >
                <div className="relative flex h-24 w-24 items-center justify-center rounded-2xl border border-accent/35 bg-bg/85 shadow-[0_0_32px_-8px_rgb(101_232_88/0.45),inset_0_1px_0_0_rgb(101_232_88/0.2)] transition group-hover:border-accent/65 lg:h-28 lg:w-28">
                  {!isInstantMotion ? (
                    <span className="treefrog-radar-ring pointer-events-none absolute inset-2 rounded-xl border border-accent/35" />
                  ) : null}
                  <TreefrogLogo
                    className="relative z-10 h-16 w-16 lg:h-20 lg:w-20"
                    animate={isInstantMotion ? 'none' : 'mascot'}
                  />
                </div>
              </div>
            </div>

            {/* Mint + Buy Size Form */}
            <form
              onSubmit={handleSubmit}
              data-testid="guard-search-form"
              className="flex flex-col gap-3 rounded-xl border border-border/90 bg-bg/85 p-4"
            >
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <div className="relative min-w-0 flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-fg-subtle"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={mintInput}
                    onChange={(e) => {
                      setInputHint(null);
                      setMintInput(e.target.value);
                    }}
                    aria-label="Solana token mint address"
                    placeholder="Paste Solana token mint address (Base58)..."
                    className="h-11 w-full min-w-0 rounded-lg border border-border bg-surface pr-3.5 pl-10 font-mono text-xs text-fg placeholder-fg-subtle transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isNavigating}
                  data-testid="guard-check-submit"
                  className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-accent px-5 text-sm font-semibold text-accent-fg shadow-sm shadow-accent/20 transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isNavigating ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Checking...</span>
                    </>
                  ) : (
                    <>
                      <span className="whitespace-nowrap">
                        Check {formatUsd(effectiveBuyUsd)} Buy
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </>
                  )}
                </button>
              </div>

              {/* Buy Size Presets + Custom Input */}
              <div className="flex flex-col gap-2 pt-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-fg-subtle">
                    Target Buy:
                  </span>
                  {GUARD_BUY_SIZE_PRESETS.map((preset) => {
                    const isSelected =
                      !customBuyInput.trim() && buyUsd === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        data-testid={`buy-size-preset-${preset}`}
                        aria-pressed={isSelected}
                        onClick={() => {
                          setCustomBuyInput('');
                          setBuyUsd(preset);
                          setInputHint(null);
                        }}
                        className={`num inline-flex h-8 items-center justify-center rounded-md border px-2.5 font-mono text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                          isSelected
                            ? 'border-accent/70 bg-accent/15 text-accent'
                            : 'border-border bg-surface text-fg-muted hover:border-fg-subtle hover:text-fg'
                        }`}
                      >
                        {formatUsd(preset)}
                      </button>
                    );
                  })}

                  <div className="relative flex items-center">
                    <span className="pointer-events-none absolute left-2.5 font-mono text-xs text-fg-subtle">
                      $
                    </span>
                    <input
                      type="number"
                      min={10}
                      max={1_000_000}
                      step={50}
                      value={customBuyInput}
                      onChange={(e) => {
                        setInputHint(null);
                        setCustomBuyInput(e.target.value);
                      }}
                      aria-label="Custom buy size in USD"
                      data-testid="custom-buy-size-input"
                      placeholder="Custom"
                      className="num h-8 w-26 rounded-md border border-border bg-surface pr-2.5 pl-6 font-mono text-xs text-fg placeholder-fg-subtle transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                    />
                  </div>
                </div>

                <span className="text-[11px] leading-snug text-fg-subtle">
                  {connected
                    ? 'Connected wallet checked for combined-bag impact'
                    : 'Optional: connect wallet to check combined-bag exit impact'}
                </span>
              </div>

              {inputHint ? (
                <p
                  role="alert"
                  data-testid="guard-input-hint"
                  className="flex items-center gap-1.5 text-xs text-warn"
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{inputHint}</span>
                </p>
              ) : null}
            </form>

            {/* Value Props Strip */}
            <div className="grid gap-2.5 sm:grid-cols-3">
              <div className="flex min-w-0 items-start gap-2.5 rounded-lg border border-border/70 bg-bg/55 px-3 py-2.5">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <div className="min-w-0 text-xs">
                  <p className="font-semibold text-fg">
                    Chained {GUARD_TERMS.ROUND_TRIP_COST}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-fg-muted">
                    Live Jupiter Buy → Sell quotes expose hidden transfer taxes
                    and honeypots.
                  </p>
                </div>
              </div>
              <div className="flex min-w-0 items-start gap-2.5 rounded-lg border border-border/70 bg-bg/55 px-3 py-2.5">
                <Radar className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden="true" />
                <div className="min-w-0 text-xs">
                  <p className="font-semibold text-fg">
                    {GUARD_TERMS.LP_DRAIN_STRESS_TEST}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-fg-muted">
                    Simulate 25%–75% LP pulls alongside live CoinGecko Drain
                    Radar alerts.
                  </p>
                </div>
              </div>
              <div className="flex min-w-0 items-start gap-2.5 rounded-lg border border-border/70 bg-bg/55 px-3 py-2.5">
                <Split className="mt-0.5 h-4 w-4 shrink-0 text-gain" aria-hidden="true" />
                <div className="min-w-0 text-xs">
                  <p className="font-semibold text-fg">
                    Safe Buy &amp; Smart Split Entry
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-fg-muted">
                    Auto-cap at {GUARD_TERMS.MAX_SAFE_BUY} or split into 4x /
                    10x non-custodial tranches.
                  </p>
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        {/* 4 Curated Demo Scenarios */}
        <section
          aria-label="Curated Pre-Trade Demo Scenarios"
          data-testid="demo-scenarios-section"
          className="space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-accent" aria-hidden="true" />
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-fg">
                One-Click Pre-Trade Demo Scenarios
              </h2>
            </div>
            <span className="text-xs text-fg-subtle">
              Deterministic fallback if live keys are absent
            </span>
          </div>

          <div className="grid items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {GUARD_DEMO_SCENARIOS.map((scenario) => {
              const tone = verdictToTone(scenario.expectedVerdict);
              const verdictLabel =
                TRAP_VERDICT_LABELS[scenario.expectedVerdict];
              return (
                <Link
                  key={scenario.id}
                  href={buildTokenPath(scenario.mint, scenario.defaultBuyUsd)}
                  data-testid={`demo-scenario-${scenario.id}`}
                  className="canopy-card-interactive group flex h-full min-w-0 flex-col justify-between rounded-xl border border-border bg-surface p-4 hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                >
                  <div className="min-w-0 space-y-2.5">
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5">
                      <span
                        className={`inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-[10px] font-semibold ${TONE_BADGE_CLASSES[tone]}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${TONE_DOT_CLASSES[tone]}`}
                        />
                        <span className="truncate">{verdictLabel}</span>
                      </span>
                      <span className="num shrink-0 rounded border border-border/70 bg-bg px-1.5 py-0.5 font-mono text-[10px] font-semibold text-fg-muted">
                        {formatUsd(scenario.defaultBuyUsd)}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <h3 className="truncate font-display text-sm font-bold text-fg group-hover:text-accent">
                        {scenario.label}
                      </h3>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-fg-subtle">
                        ${scenario.symbol} · {truncateAddress(scenario.mint)}
                      </p>
                    </div>

                    <p className="text-xs leading-relaxed text-fg-muted">
                      {scenario.description}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-border/70 pt-2.5 text-[11px] font-semibold text-accent">
                    <span>Run Guard Check</span>
                    <ArrowRight
                      className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Live CoinGecko Trending & New Solana Pools Discovery Feed */}
        <section
          aria-label="Live CoinGecko Solana Pools"
          data-testid="discovery-pools-section"
          aria-busy={isLoadingDiscovery || undefined}
          className="canopy-card relative space-y-3.5 overflow-hidden rounded-xl border border-border bg-surface p-4 sm:p-5"
        >
          <ScanningProgressBar
            active={isLoadingDiscovery && safeDiscoveredPools.length > 0}
            label="Refreshing live Solana pools"
            className="absolute inset-x-0 top-0 rounded-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-fg">
                Live Solana Pools
              </h2>
              <span className="rounded border border-border bg-bg px-2 py-0.5 text-[10px] font-medium text-fg-subtle">
                {discoveryDataSource === 'demo_fallback'
                  ? 'Demo Feed'
                  : 'CoinGecko Onchain'}
              </span>
              {isLoadingDiscovery && safeDiscoveredPools.length > 0 ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent">
                  <Loader2
                    className={`h-3 w-3 ${isInstantMotion ? '' : 'animate-spin'}`}
                    aria-hidden="true"
                  />
                  Updating…
                </span>
              ) : null}
            </div>

            <div className="inline-flex rounded-lg border border-border bg-bg p-0.5">
              <button
                type="button"
                data-testid="discovery-tab-trending"
                aria-pressed={discoveryKind === 'trending'}
                onClick={() => setDiscoveryKind('trending')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition ${
                  discoveryKind === 'trending'
                    ? 'bg-accent/15 text-accent'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                {isLoadingDiscovery && discoveryKind === 'trending' ? (
                  <Loader2
                    className={`h-3.5 w-3.5 ${isInstantMotion ? '' : 'animate-spin'}`}
                    aria-hidden="true"
                  />
                ) : (
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Trending
              </button>
              <button
                type="button"
                data-testid="discovery-tab-new"
                aria-pressed={discoveryKind === 'new'}
                onClick={() => setDiscoveryKind('new')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition ${
                  discoveryKind === 'new'
                    ? 'bg-accent/15 text-accent'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                {isLoadingDiscovery && discoveryKind === 'new' ? (
                  <Loader2
                    className={`h-3.5 w-3.5 ${isInstantMotion ? '' : 'animate-spin'}`}
                    aria-hidden="true"
                  />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                New Pools
              </button>
            </div>
          </div>

          {isLoadingDiscovery && safeDiscoveredPools.length === 0 ? (
            <PoolCardSkeletonGrid count={6} />
          ) : safeDiscoveredPools.length === 0 ? (
            <p className="rounded-lg border border-border bg-bg px-4 py-6 text-center text-xs text-fg-muted">
              No live Solana pools returned right now. Paste any mint above or
              try a curated demo scenario.
            </p>
          ) : (
            <div
              className={`grid items-stretch gap-2.5 transition-opacity duration-200 sm:grid-cols-2 lg:grid-cols-3 ${
                isLoadingDiscovery ? 'opacity-60' : 'opacity-100'
              }`}
            >
              {safeDiscoveredPools.slice(0, 9).map((pool, idx) => {
                const depth = getPoolDepthVisual(pool.reserveInUsd);
                const change = pool.priceChange24hPct;
                return (
                  <motion.div
                    key={`${discoveryKind}-${pool.poolAddress}-${pool.mint}`}
                    initial={isInstantMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: isInstantMotion ? 0 : 0.22,
                      delay: isInstantMotion ? 0 : Math.min(idx, 8) * 0.025,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className="h-full min-w-0"
                  >
                    <Link
                      href={buildTokenPath(pool.mint, effectiveBuyUsd)}
                      data-testid={`discovery-pool-${pool.mint}`}
                      className="canopy-card-interactive group flex h-full min-w-0 flex-col justify-between gap-3 rounded-lg border border-border bg-bg/85 p-3.5 hover:border-accent/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                    >
                      <div className="flex min-w-0 items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="min-w-0 truncate font-display text-sm font-bold text-fg group-hover:text-accent">
                              {pool.symbol}
                            </span>
                            <span className="max-w-[96px] shrink-0 truncate rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] font-medium text-fg-subtle">
                              {pool.dex}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-fg-muted">
                            {pool.name}
                          </p>
                        </div>

                        {typeof change === 'number' && Number.isFinite(change) ? (
                          <span
                            className={`num shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                              change >= 0
                                ? 'bg-gain/12 text-gain'
                                : 'bg-loss/12 text-loss'
                            }`}
                          >
                            {change >= 0 ? '+' : ''}
                            {change.toFixed(1)}%
                          </span>
                        ) : null}
                      </div>

                      <div className="min-w-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate text-fg-subtle">
                            LP{' '}
                            <strong className="num text-fg">
                              {formatCompactUsd(pool.reserveInUsd)}
                            </strong>
                          </span>
                          <span className="shrink-0 whitespace-nowrap text-fg-subtle">
                            24h Vol{' '}
                            <strong className="num text-fg">
                              {formatCompactUsd(pool.volume24hUsd)}
                            </strong>
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                            <motion.div
                              initial={isInstantMotion ? false : { width: 0 }}
                              animate={{ width: `${depth.fillPct}%` }}
                              transition={{
                                duration: isInstantMotion ? 0 : 0.4,
                                delay: isInstantMotion
                                  ? 0
                                  : Math.min(idx, 8) * 0.025 + 0.06,
                                ease: [0.22, 1, 0.36, 1],
                              }}
                              className={`h-full rounded-full ${depth.barClass}`}
                            />
                          </div>
                          {depth.tag ? (
                            <span
                              className={`shrink-0 whitespace-nowrap rounded border px-1.5 py-0.5 text-[9px] font-semibold ${depth.tag.className}`}
                            >
                              {depth.tag.label}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </Link>
                  </motion.div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
