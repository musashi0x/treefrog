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
import type { CSSProperties } from 'react';
import { DiscoverySafetyBoard } from '@/components/ui/DiscoverySafetyBoard';
import { SonarScope } from '@/components/ui/SonarScope';
import {
  HudCorners,
  SpotlightCard,
  updateSpotlightVars,
} from '@/components/ui/SpotlightCard';
import { ThemeSwitcher } from '@/components/ui/ThemeSwitcher';
import { TreefrogLogo } from '@/components/ui/TreefrogLogo';
import { BRAND_NAME, BRAND_TAGLINE, GUARD_TERMS, TRAP_VERDICT_LABELS } from '@/lib/copy';
import { GUARD_DEMO_SCENARIOS } from '@/lib/demo-wallets';
import { snapScanSize } from '@/lib/quick-verdict-groups';
import { formatUsd } from '@/lib/trace-utils';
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
  loss: 'shinobi-seal-badge border-loss/55 bg-loss/14 text-loss ring-1 ring-inset ring-loss/30',
  warn: 'shinobi-seal-badge border-warn/55 bg-warn/14 text-warn ring-1 ring-inset ring-warn/30',
  gain: 'shinobi-seal-badge border-gain/55 bg-gain/14 text-gain ring-1 ring-inset ring-gain/30',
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

  const scanSizeUsd = useMemo(
    () => snapScanSize(effectiveBuyUsd),
    [effectiveBuyUsd],
  );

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
      {/* Breathing Aurora Atmosphere & Tactile Grain */}
      <div aria-hidden="true" className="hud-aurora-layer">
        <div className="hud-aurora-orb-1" />
        <div className="hud-aurora-orb-2" />
        <div className="hud-noise-overlay" />
      </div>

      {/* Slim Sticky Header */}
      <header className="sticky top-0 z-40 w-full border-b border-border/80 bg-bg/85 shadow-[0_1px_0_0_var(--hud-specular),0_8px_24px_-16px_var(--hud-shadow)] backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="group flex min-w-0 items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/35 bg-accent/10 shadow-[0_0_16px_-4px_rgb(var(--hud-accent-rgb)/0.35)] transition group-hover:border-accent/60 group-hover:bg-accent/15">
              <TreefrogLogo
                className="h-6 w-6"
                animate={isInstantMotion ? 'none' : 'idle'}
              />
            </div>
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-display text-base font-bold tracking-normal text-fg transition group-hover:text-accent sm:text-lg">
                {BRAND_NAME}
              </span>
              <span className="hidden truncate text-[10px] font-medium text-fg-subtle sm:inline">
                {BRAND_TAGLINE}
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-xl border border-border/80 bg-surface/80 px-2.5 py-1.5 text-[11px] font-medium text-fg-muted lg:inline-flex">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-gain"
              />
              Solana Mainnet · Jupiter V2 + CoinGecko
            </span>

            <ThemeSwitcher />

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

      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {/* Asymmetric Bento Command Deck Hero */}
        <section
          aria-label="Treefrog Guard Pre-Trade Check"
          className="grid gap-3.5 lg:grid-cols-12"
        >
          {/* Left Primary Command Cell */}
          <motion.div
            initial={isInstantMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: isInstantMotion ? 0 : 0.28 }}
            className="lg:col-span-8"
          >
            <SpotlightCard
              corners
              className="treefrog-hero-glow hud-panel flex h-full flex-col justify-between gap-5 rounded-xl border border-border/90 p-5 sm:p-7"
            >
              <div className="relative z-10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/12 px-3 py-1 text-[11px] font-semibold text-accent shadow-[0_0_20px_-6px_rgb(var(--hud-accent-rgb)/0.5)]">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Scout Before You Leap · Myōboku Pre-Trade Scroll</span>
                  </div>

                  <span className="hidden items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-fg-subtle sm:inline-flex">
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full bg-gain ${isInstantMotion ? '' : 'animate-pulse'}`}
                    />
                    SEAL READY
                  </span>
                </div>

                <h1 className="font-display text-3xl font-bold leading-[1.14] tracking-[-0.01em] text-fg sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]">
                  Know your{' '}
                  <span className="hud-gradient-text">
                    {GUARD_TERMS.MAX_SAFE_BUY}
                  </span>{' '}
                  and{' '}
                  <span className="hud-gradient-text">
                    {GUARD_TERMS.ROUND_TRIP_COST}
                  </span>{' '}
                  before you leap.
                </h1>

                <p className="max-w-2xl text-sm leading-relaxed text-fg-muted sm:text-[15px]">
                  Paste any Solana token mint and target buy size. {BRAND_NAME}{' '}
                  scouts chained{' '}
                  <strong className="font-semibold text-fg">
                    Buy → Immediate Sell
                  </strong>{' '}
                  Jupiter Swap V2 quotes, stress-tests LP drains via CoinGecko
                  Onchain, and sizes a safe non-custodial entry.
                </p>
              </div>

              {/* Mint + Buy Size Form with Traveling Border Beam */}
              <form
                onSubmit={handleSubmit}
                data-testid="guard-search-form"
                className="hud-border-beam relative z-10 flex flex-col gap-3 rounded-xl border border-border/90 bg-bg/90 p-3.5 shadow-[inset_0_1px_0_0_var(--hud-specular),0_16px_40px_-22px_var(--hud-shadow)]"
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
                    className="hud-cta-btn inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg px-5 text-sm font-bold text-accent-fg transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isNavigating ? (
                      <>
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                        <span>Summoning Audit...</span>
                      </>
                    ) : (
                      <>
                        <span className="whitespace-nowrap">
                          Summon {formatUsd(effectiveBuyUsd)} Audit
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
                          className={`num relative inline-flex h-8 items-center justify-center rounded-md border px-2.5 font-mono text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                            isSelected
                              ? 'border-accent/60 text-accent'
                              : 'border-border bg-surface text-fg-muted hover:border-fg-subtle hover:text-fg'
                          }`}
                        >
                          {isSelected ? (
                            isInstantMotion ? (
                              <span
                                aria-hidden="true"
                                className="absolute inset-0 rounded-[5px] bg-accent/15"
                              />
                            ) : (
                              <motion.span
                                layoutId="landing-buy-pill"
                                aria-hidden="true"
                                transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                                className="absolute inset-0 rounded-[5px] bg-accent/15"
                              />
                            )
                          ) : null}
                          <span className="relative z-10">{formatUsd(preset)}</span>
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
            </SpotlightCard>
          </motion.div>

          {/* Right HUD Telemetry & Sweeping Sonar Scope Deck */}
          <motion.div
            initial={isInstantMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: isInstantMotion ? 0 : 0.3, delay: isInstantMotion ? 0 : 0.05 }}
            className="flex flex-col gap-3 lg:col-span-4"
          >
            <SonarScope instant={isInstantMotion} />

            {/* Tactical Capabilities Bento Stack */}
            <SpotlightCard className="hud-panel flex flex-1 flex-col justify-between gap-2 rounded-xl border border-border/90 p-3.5">
              <div className="relative z-10 flex items-start gap-2.5 rounded-lg border border-border/75 bg-bg/70 px-3 py-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <div className="min-w-0 text-xs">
                  <p className="font-semibold text-fg">
                    Chained {GUARD_TERMS.ROUND_TRIP_COST}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-fg-muted">
                    Buy → Sell quotes expose transfer taxes &amp; ambush traps.
                  </p>
                </div>
              </div>
              <div className="relative z-10 flex items-start gap-2.5 rounded-lg border border-border/75 bg-bg/70 px-3 py-2">
                <Radar className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden="true" />
                <div className="min-w-0 text-xs">
                  <p className="font-semibold text-fg">
                    {GUARD_TERMS.LP_DRAIN_STRESS_TEST}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-fg-muted">
                    Simulate 25%–75% LP pulls + CoinGecko Drain Scroll.
                  </p>
                </div>
              </div>
              <div className="relative z-10 flex items-start gap-2.5 rounded-lg border border-border/75 bg-bg/70 px-3 py-2">
                <Split className="mt-0.5 h-4 w-4 shrink-0 text-gain" aria-hidden="true" />
                <div className="min-w-0 text-xs">
                  <p className="font-semibold text-fg">
                    Safe Entry &amp; Smart Split
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-fg-muted">
                    Cap at {GUARD_TERMS.MAX_SAFE_BUY} or split into 4x / 10x tranches.
                  </p>
                </div>
              </div>
            </SpotlightCard>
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
                One-Click Shinobi Trial Scrolls
              </h2>
            </div>
            <span className="text-xs text-fg-subtle">
              Deterministic scroll data if live keys are absent
            </span>
          </div>

          <div className="grid items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {GUARD_DEMO_SCENARIOS.map((scenario) => {
              const tone = verdictToTone(scenario.expectedVerdict);
              const verdictLabel =
                TRAP_VERDICT_LABELS[scenario.expectedVerdict];
              const topEdgeClass =
                tone === 'gain'
                  ? 'border-t-gain/75'
                  : tone === 'warn'
                    ? 'border-t-warn/75'
                    : 'border-t-loss/80';
              const spotRgbVar =
                tone === 'gain'
                  ? 'var(--hud-gain-rgb)'
                  : tone === 'warn'
                    ? 'var(--hud-warn-rgb)'
                    : 'var(--hud-loss-rgb)';
              return (
                <Link
                  key={scenario.id}
                  href={buildTokenPath(scenario.mint, scenario.defaultBuyUsd)}
                  data-testid={`demo-scenario-${scenario.id}`}
                  onMouseMove={updateSpotlightVars}
                  style={{ '--spot-rgb': spotRgbVar } as CSSProperties}
                  className={`hud-spotlight-card canopy-card-interactive group flex h-full min-w-0 flex-col justify-between rounded-xl border border-t-2 border-border bg-surface p-4 hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${topEdgeClass}`}
                >
                  <div className="relative z-10 min-w-0 space-y-2.5">
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5">
                      <span
                        className={`inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-sm border px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider ${TONE_BADGE_CLASSES[tone]}`}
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

                  <div className="relative z-10 mt-3 flex items-center justify-between border-t border-border/70 pt-2.5 text-[11px] font-semibold text-accent">
                    <span>Summon Audit</span>
                    <ArrowRight
                      className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-1"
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
          onMouseMove={updateSpotlightVars}
          className="hud-panel hud-spotlight-card relative space-y-3.5 overflow-hidden rounded-xl border border-border p-4 sm:p-5"
        >
          <HudCorners />
          <ScanningProgressBar
            active={isLoadingDiscovery && safeDiscoveredPools.length > 0}
            label="Refreshing live Solana pools"
            className="absolute inset-x-0 top-0 rounded-none"
          />

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-fg">
                Scouted Solana Pools
              </h2>
              <span className="rounded border border-border bg-bg px-2 py-0.5 text-[10px] font-medium text-fg-subtle">
                {discoveryDataSource === 'demo_fallback'
                  ? 'Demo Scroll'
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
                className={`relative inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition ${
                  discoveryKind === 'trending'
                    ? 'text-accent'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                {discoveryKind === 'trending' ? (
                  isInstantMotion ? (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-md bg-accent/15"
                    />
                  ) : (
                    <motion.span
                      layoutId="discovery-tab-pill"
                      aria-hidden="true"
                      transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                      className="absolute inset-0 rounded-md bg-accent/15"
                    />
                  )
                ) : null}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  {isLoadingDiscovery && discoveryKind === 'trending' ? (
                    <Loader2
                      className={`h-3.5 w-3.5 ${isInstantMotion ? '' : 'animate-spin'}`}
                      aria-hidden="true"
                    />
                  ) : (
                    <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Trending
                </span>
              </button>
              <button
                type="button"
                data-testid="discovery-tab-new"
                aria-pressed={discoveryKind === 'new'}
                onClick={() => setDiscoveryKind('new')}
                className={`relative inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition ${
                  discoveryKind === 'new'
                    ? 'text-accent'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                {discoveryKind === 'new' ? (
                  isInstantMotion ? (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-md bg-accent/15"
                    />
                  ) : (
                    <motion.span
                      layoutId="discovery-tab-pill"
                      aria-hidden="true"
                      transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                      className="absolute inset-0 rounded-md bg-accent/15"
                    />
                  )
                ) : null}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  {isLoadingDiscovery && discoveryKind === 'new' ? (
                    <Loader2
                      className={`h-3.5 w-3.5 ${isInstantMotion ? '' : 'animate-spin'}`}
                      aria-hidden="true"
                    />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  New Pools
                </span>
              </button>
            </div>
          </div>

          <div className="relative z-10">
            {isLoadingDiscovery && safeDiscoveredPools.length === 0 ? (
              <PoolCardSkeletonGrid count={6} />
            ) : safeDiscoveredPools.length === 0 ? (
              <p className="rounded-lg border border-border bg-bg px-4 py-6 text-center text-xs text-fg-muted">
                No live Solana pools returned right now. Paste any mint above or
                unroll a trial scroll.
              </p>
            ) : (
              <DiscoverySafetyBoard
                pools={safeDiscoveredPools}
                scanSizeUsd={scanSizeUsd}
                buildHref={(mint) => buildTokenPath(mint, effectiveBuyUsd)}
                dimmed={isLoadingDiscovery}
              />
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
