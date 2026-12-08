'use client';

import {
  type CSSProperties,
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
  Radar,
  ScrollText,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Split,
  Swords,
  Wallet,
} from 'lucide-react';
import {
  PoolCardSkeletonGrid,
  ScanningProgressBar,
} from '@/components/ui/LoadingStates';
import { DiscoverySafetyBoard } from '@/components/ui/DiscoverySafetyBoard';
import { SonarScope } from '@/components/ui/SonarScope';
import {
  HudCorners,
  SpotlightCard,
  updateSpotlightVars,
} from '@/components/ui/SpotlightCard';
import { ThemeSwitcher } from '@/components/ui/ThemeSwitcher';
import { TreefrogLogo } from '@/components/ui/TreefrogLogo';
import {
  BRAND_NAME,
  BRAND_TAGLINE,
  GUARD_TERMS,
  TRAP_VERDICT_NAMES,
} from '@/lib/copy';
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

function verdictToKanji(verdict: TrapVerdict): string {
  switch (verdict) {
    case 'SAFE':
      return '忍';
    case 'CAUTION':
      return '警';
    case 'HIGH_RISK':
      return '危';
    case 'TRAP_UNSELLABLE':
      return '封';
  }
}

const TONE_BADGE_CLASSES: Record<SeverityTone, string> = {
  loss: 'hanko-stamp shinobi-seal-badge border-loss/65 bg-loss/14 text-loss',
  warn: 'hanko-stamp shinobi-seal-badge border-warn/65 bg-warn/14 text-warn',
  gain: 'hanko-stamp shinobi-seal-badge border-gain/65 bg-gain/14 text-gain',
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

function ShurikenIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M12 1.5L14.8 9.2L22.5 12L14.8 14.8L12 22.5L9.2 14.8L1.5 12L9.2 9.2L12 1.5Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.2" fill="var(--color-bg)" />
    </svg>
  );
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
        'Enter or paste a Solana token mint address, or unseal a training scroll or mission below.',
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
        setInputHint('Enter a custom strike size between $10 and $1,000,000.');
        return;
      }
    }
    setInputHint(null);
    setIsNavigating(true);
    router.push(buildTokenPath(trimmedMint, effectiveBuyUsd));
  };

  return (
    <main className="treefrog-canopy-bg flex min-h-screen w-full flex-col overflow-x-clip bg-bg text-fg">
      {/* Breathing Chakra Atmosphere & Tactile Grain */}
      <div aria-hidden="true" className="hud-aurora-layer">
        <div className="hud-aurora-orb-1" />
        <div className="hud-aurora-orb-2" />
        <div className="hud-noise-overlay" />
      </div>

      {/* Metallic Shinobi Headband Top Navigation Bar */}
      <header className="headband-plate sticky top-0 z-40 w-full border-b-2 border-border bg-bg/92 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="group flex min-w-0 items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <div className="manga-panel flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-accent/60 bg-accent/15 transition group-hover:border-accent group-hover:bg-accent/25">
              <TreefrogLogo
                variant="gamakichi"
                className="h-7 w-7"
                animate={isInstantMotion ? 'none' : 'idle'}
              />
            </div>
            <div className="flex min-w-0 flex-col">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-display text-base font-bold tracking-normal text-fg transition group-hover:text-accent-text sm:text-lg">
                  {BRAND_NAME}
                </span>
                <span
                  aria-hidden="true"
                  className="hidden rounded border border-accent/55 bg-accent/15 px-1.5 py-0.5 font-display text-[10px] font-bold leading-none text-accent-text sm:inline-block"
                >
                  忍
                </span>
              </div>
              <span className="hidden truncate text-[10px] font-medium text-fg-subtle sm:inline">
                {BRAND_TAGLINE}
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-lg border-2 border-border bg-surface/90 px-2.5 py-1 text-[11px] font-semibold text-fg-muted lg:inline-flex">
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full bg-gain ${isInstantMotion ? '' : 'animate-pulse'}`}
              />
              <span>Solana Mainnet · Jupiter V2 + CoinGecko</span>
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
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-border bg-surface-2 text-fg-muted opacity-90"
                >
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {/* Full Manga / Anime Maximalist Hero Deck */}
        <section
          aria-label="Treefrog Guard Pre-Trade Check"
          className="grid gap-4 lg:grid-cols-12"
        >
          {/* Left Primary Manga Command Cell */}
          <motion.div
            initial={isInstantMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: isInstantMotion ? 0 : 0.28 }}
            className="lg:col-span-8"
          >
            <SpotlightCard
              corners
              className="manga-panel manga-halftone manga-speedlines treefrog-hero-glow relative flex h-full flex-col justify-between gap-5 overflow-hidden rounded-xl border-2 border-border p-5 sm:p-7"
            >
              {/* Decorative Anime Kanji Watermark Stamps (忍 / 蛙 / 術) */}
              <div
                aria-hidden="true"
                className="pointer-events-none select-none"
              >
                <span className="absolute -top-3 right-5 font-display text-[5.5rem] leading-none font-bold text-accent/10 sm:text-[7rem]">
                  忍
                </span>
                <span className="absolute right-24 bottom-24 hidden font-display text-[4rem] leading-none font-bold text-fg/6 md:block">
                  蛙
                </span>
                <span className="absolute bottom-2 left-4 font-display text-[3.25rem] leading-none font-bold text-accent/8">
                  術
                </span>
              </div>

              <div className="relative z-10 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="hanko-stamp inline-flex items-center gap-2 rounded-md border-2 border-accent/70 bg-accent/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-accent-text">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Myōboku Sage Technique · 忍術</span>
                  </div>

                  <span className="hidden items-center gap-1.5 rounded-md border border-gain/50 bg-gain/10 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-gain sm:inline-flex">
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full bg-gain ${isInstantMotion ? '' : 'animate-pulse'}`}
                    />
                    CHAKRA SEAL ARMED
                  </span>
                </div>

                <h1 className="font-display text-3xl leading-[1.12] font-bold tracking-[-0.01em] text-fg sm:text-4xl lg:text-[2.85rem] lg:leading-[1.08]">
                  Unseal your{' '}
                  <span className="hud-gradient-text">
                    {GUARD_TERMS.MAX_SAFE_BUY}
                  </span>{' '}
                  &amp;{' '}
                  <span className="hud-gradient-text">
                    {GUARD_TERMS.ROUND_TRIP_COST}
                  </span>{' '}
                  before you strike.
                </h1>

                <p className="max-w-2xl text-sm leading-relaxed text-fg-muted sm:text-[15px]">
                  Paste any Solana token mint and target strike size.{' '}
                  <strong className="font-semibold text-fg">
                    {BRAND_NAME}
                  </strong>{' '}
                  weaves chained{' '}
                  <strong className="font-semibold text-fg">
                    Buy → Immediate Sell
                  </strong>{' '}
                  Jupiter Swap V2 quotes, runs a{' '}
                  <strong className="font-semibold text-fg">
                    {GUARD_TERMS.LP_DRAIN_STRESS_TEST}
                  </strong>
                  , and detects Genjutsu honeypots before your capital enters
                  the pool.
                </p>
              </div>

              {/* Mint + Strike Size Form with Chakra Aura Beam */}
              <form
                onSubmit={handleSubmit}
                data-testid="guard-search-form"
                className="chakra-aura-beam shinobi-scroll-card hud-border-beam relative z-10 flex flex-col gap-3 rounded-xl border-2 border-border bg-bg/95 p-3.5 sm:p-4"
              >
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <div className="relative min-w-0 flex-1">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-accent-text"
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
                      className="h-11 w-full min-w-0 rounded-lg border-2 border-border bg-surface pr-3.5 pl-10 font-mono text-xs text-fg placeholder-fg-subtle transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 sm:text-sm"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isNavigating}
                    data-testid="guard-check-submit"
                    className="kunai-cta-btn hud-cta-btn inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg px-5 font-display text-sm font-bold tracking-wide text-accent-fg transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isNavigating ? (
                      <>
                        <ShurikenIcon
                          className={`h-4 w-4 shrink-0 ${isInstantMotion ? '' : 'shuriken-spin'}`}
                        />
                        <span>Unsealing Scroll...</span>
                      </>
                    ) : (
                      <>
                        <Swords
                          className="h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="whitespace-nowrap">
                          Unseal {formatUsd(effectiveBuyUsd)} Scroll
                        </span>
                        <ArrowRight
                          className="h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                      </>
                    )}
                  </button>
                </div>

                {/* Strike Size Presets + Custom Input */}
                <div className="flex flex-col gap-2 pt-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 font-sans text-[11px] font-bold uppercase tracking-wider text-fg-subtle">
                      Strike Size:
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
                          className={`num relative inline-flex h-8 items-center justify-center rounded-md border-2 px-2.5 font-mono text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                            isSelected
                              ? 'border-accent text-accent-text'
                              : 'border-border bg-surface text-fg-muted hover:border-fg-subtle hover:text-fg'
                          }`}
                        >
                          {isSelected ? (
                            isInstantMotion ? (
                              <span
                                aria-hidden="true"
                                className="absolute inset-0 rounded-[4px] bg-accent/18"
                              />
                            ) : (
                              <motion.span
                                layoutId="landing-buy-pill"
                                aria-hidden="true"
                                transition={{
                                  type: 'spring',
                                  stiffness: 450,
                                  damping: 34,
                                }}
                                className="absolute inset-0 rounded-[4px] bg-accent/18"
                              />
                            )
                          ) : null}
                          <span className="relative z-10">
                            {formatUsd(preset)}
                          </span>
                        </button>
                      );
                    })}

                    <div className="relative flex items-center">
                      <span className="pointer-events-none absolute left-2.5 font-mono text-xs font-bold text-fg-subtle">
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
                        className="num h-8 w-26 rounded-md border-2 border-border bg-surface pr-2.5 pl-6 font-mono text-xs text-fg placeholder-fg-subtle transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                      />
                    </div>
                  </div>

                  <span className="text-[11px] leading-snug text-fg-subtle">
                    {connected
                      ? 'Connected wallet sensed for combined-bag chakra impact'
                      : 'Connect wallet to sense combined-bag exit impact'}
                  </span>
                </div>

                {inputHint ? (
                  <p
                    role="alert"
                    data-testid="guard-input-hint"
                    className="explosive-tag flex items-center gap-1.5 rounded-md border border-warn/60 bg-warn/12 px-2.5 py-1.5 text-xs font-semibold text-warn"
                  >
                    <AlertTriangle
                      className="h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{inputHint}</span>
                  </p>
                ) : null}
              </form>
            </SpotlightCard>
          </motion.div>

          {/* Right Toad Sage Gamabunta Showcase + Summoning Seal Scanner */}
          <motion.div
            initial={isInstantMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: isInstantMotion ? 0 : 0.3,
              delay: isInstantMotion ? 0 : 0.05,
            }}
            className="flex flex-col gap-3.5 lg:col-span-4"
          >
            {/* Gamabunta Toad Sage Showcase Card */}
            <div className="shinobi-scroll-card manga-halftone relative overflow-hidden rounded-xl border-2 border-accent/60 bg-surface p-4">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-2 right-2 select-none font-display text-5xl font-bold text-accent/12"
              >
                蛙
              </span>
              <div className="relative z-10 flex items-center gap-3.5">
                <div className="manga-panel flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border-2 border-accent/65 bg-bg/90 p-1.5">
                  <TreefrogLogo
                    variant="gamabunta"
                    animate={isInstantMotion ? 'none' : 'mascot'}
                    className="h-13 w-13"
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="hanko-stamp rounded border border-accent/70 bg-accent/15 px-1.5 py-0.5 font-sans text-[9px] font-bold uppercase tracking-wider text-accent-text">
                      SAGE SUMMON
                    </span>
                  </div>
                  <h2 className="font-display text-sm font-bold text-fg">
                    Gamabunta Liquidity Guardian
                  </h2>
                  <p className="text-[11px] leading-snug text-fg-muted">
                    Mount Myōboku chief toad stands watch over every Solana
                    pool—exposing ambush honeypots &amp; LP drains in seconds.
                  </p>
                </div>
              </div>
            </div>

            <SonarScope instant={isInstantMotion} />
          </motion.div>
        </section>

        {/* How-It-Works Jutsu Pillars (3-Column Manga Panel Strip) */}
        <section
          aria-label="Shinobi Pre-Trade Jutsu Pillars"
          className="grid gap-3.5 md:grid-cols-3"
        >
          <SpotlightCard className="manga-panel manga-halftone relative flex flex-col justify-between gap-2.5 overflow-hidden rounded-xl border-2 border-border p-4">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-3 bottom-1 select-none font-display text-4xl font-bold text-accent/12"
            >
              術
            </span>
            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border-2 border-accent/55 bg-accent/15 text-accent-text">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="hanko-stamp rounded border border-accent/55 bg-accent/10 px-2 py-0.5 font-sans text-[10px] font-bold uppercase tracking-wider text-accent-text">
                JUTSU 01
              </span>
            </div>
            <div className="relative z-10 space-y-1">
              <h2 className="font-display text-sm font-bold text-fg">
                Chained {GUARD_TERMS.ROUND_TRIP_COST}
              </h2>
              <p className="text-xs leading-relaxed text-fg-muted">
                Simulates Buy → Immediate Sell via Jupiter V2 to expose hidden
                transfer taxes, thin pools, and {GUARD_TERMS.UNSELLABLE_TRAP}{' '}
                genjutsu.
              </p>
            </div>
          </SpotlightCard>

          <SpotlightCard className="manga-panel manga-halftone relative flex flex-col justify-between gap-2.5 overflow-hidden rounded-xl border-2 border-border p-4">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-3 bottom-1 select-none font-display text-4xl font-bold text-warn/14"
            >
              危
            </span>
            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border-2 border-warn/55 bg-warn/15 text-warn">
                <Radar className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="hanko-stamp rounded border border-warn/55 bg-warn/10 px-2 py-0.5 font-sans text-[10px] font-bold uppercase tracking-wider text-warn">
                JUTSU 02
              </span>
            </div>
            <div className="relative z-10 space-y-1">
              <h2 className="font-display text-sm font-bold text-fg">
                {GUARD_TERMS.LP_DRAIN_STRESS_TEST}
              </h2>
              <p className="text-xs leading-relaxed text-fg-muted">
                Projects exit survival under 25%–75% LP rug drains alongside
                live CoinGecko Onchain reserve alerts and whale dump pressure.
              </p>
            </div>
          </SpotlightCard>

          <SpotlightCard className="manga-panel manga-halftone relative flex flex-col justify-between gap-2.5 overflow-hidden rounded-xl border-2 border-border p-4">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-3 bottom-1 select-none font-display text-4xl font-bold text-gain/14"
            >
              影
            </span>
            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border-2 border-gain/55 bg-gain/15 text-gain">
                <Split className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="hanko-stamp rounded border border-gain/55 bg-gain/10 px-2 py-0.5 font-sans text-[10px] font-bold uppercase tracking-wider text-gain">
                JUTSU 03
              </span>
            </div>
            <div className="relative z-10 space-y-1">
              <h2 className="font-display text-sm font-bold text-fg">
                Shadow Clone Split
              </h2>
              <p className="text-xs leading-relaxed text-fg-muted">
                Cap your entry at {GUARD_TERMS.MAX_SAFE_BUY} or divide into 4x /
                10x Shadow Clone tranches—signed non-custodially in your wallet.
              </p>
            </div>
          </SpotlightCard>
        </section>

        {/* 4 Curated Shinobi Training Scrolls (Demo Scenarios) */}
        <section
          aria-label="Curated Pre-Trade Demo Scenarios"
          data-testid="demo-scenarios-section"
          className="space-y-3"
        >
          <div className="headband-plate flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-border px-4 py-2.5">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-accent/60 bg-accent/15 font-display text-xs font-bold text-accent-text">
                修
              </span>
              <div className="flex items-center gap-2">
                <ScrollText
                  className="h-4 w-4 text-accent-text"
                  aria-hidden="true"
                />
                <h2 className="font-display text-sm font-bold uppercase tracking-wider text-fg">
                  Shinobi Training Scrolls · One-Click Trials
                </h2>
              </div>
            </div>
            <span className="font-mono text-[11px] font-medium text-fg-subtle">
              Deterministic trial data if live keys are absent
            </span>
          </div>

          <div className="grid items-stretch gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {GUARD_DEMO_SCENARIOS.map((scenario) => {
              const tone = verdictToTone(scenario.expectedVerdict);
              const kanji = verdictToKanji(scenario.expectedVerdict);
              const verdictLabel =
                TRAP_VERDICT_NAMES[scenario.expectedVerdict];
              const isDanger =
                scenario.expectedVerdict === 'HIGH_RISK' ||
                scenario.expectedVerdict === 'TRAP_UNSELLABLE';
              const topEdgeClass =
                tone === 'gain'
                  ? 'border-t-gain'
                  : tone === 'warn'
                    ? 'border-t-warn'
                    : 'border-t-loss';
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
                  className={`shinobi-scroll-card manga-halftone hud-spotlight-card group relative flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-xl border-2 border-t-4 border-border bg-surface p-4 transition hover:-translate-y-0.5 hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${topEdgeClass}`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute right-2 bottom-9 select-none font-display text-4xl font-bold opacity-10 ${
                      tone === 'gain'
                        ? 'text-gain'
                        : tone === 'warn'
                          ? 'text-warn'
                          : 'text-loss'
                    }`}
                  >
                    {kanji}
                  </span>

                  <div className="relative z-10 min-w-0 space-y-2.5">
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5">
                      <span
                        className={`inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-sm border px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider ${
                          isDanger ? 'explosive-tag' : ''
                        } ${TONE_BADGE_CLASSES[tone]}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${TONE_DOT_CLASSES[tone]}`}
                        />
                        <span className="truncate">{verdictLabel}</span>
                      </span>
                      <span className="num shrink-0 rounded border-2 border-border bg-bg px-1.5 py-0.5 font-mono text-[10px] font-bold text-fg">
                        {formatUsd(scenario.defaultBuyUsd)}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <h3 className="truncate font-display text-sm font-bold text-fg group-hover:text-accent-text">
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

                  <div className="relative z-10 mt-3 flex items-center justify-between border-t-2 border-border/70 pt-2.5 font-display text-[11px] font-bold text-accent-text">
                    <span>Unseal Scroll</span>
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

        {/* Shinobi Mission Board (Live CoinGecko Trending & New Solana Pools) */}
        <section
          aria-label="Live CoinGecko Solana Pools"
          data-testid="discovery-pools-section"
          aria-busy={isLoadingDiscovery || undefined}
          onMouseMove={updateSpotlightVars}
          className="manga-panel hud-spotlight-card relative space-y-4 overflow-hidden rounded-xl border-2 border-border p-4 sm:p-5"
        >
          <HudCorners />
          <ScanningProgressBar
            active={isLoadingDiscovery && safeDiscoveredPools.length > 0}
            label="Scouting live Solana mission pools"
            className="absolute inset-x-0 top-0 rounded-none"
          />

          <div className="headband-plate relative z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-border px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-accent/60 bg-accent/15 font-display text-xs font-bold text-accent-text">
                任
              </span>
              <Sparkles className="h-4 w-4 text-accent-text" aria-hidden="true" />
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-fg">
                Shinobi Mission Board · Live Solana Pools
              </h2>
              <span className="rounded border border-border bg-bg px-2 py-0.5 font-mono text-[10px] font-semibold text-fg-subtle">
                {discoveryDataSource === 'demo_fallback'
                  ? 'Training Scroll'
                  : 'CoinGecko Onchain'}
              </span>
              {isLoadingDiscovery && safeDiscoveredPools.length > 0 ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-text">
                  <ShurikenIcon
                    className={`h-3 w-3 ${isInstantMotion ? '' : 'shuriken-spin'}`}
                  />
                  Scouting…
                </span>
              ) : null}
            </div>

            <div className="inline-flex rounded-lg border-2 border-border bg-bg p-0.5">
              <button
                type="button"
                data-testid="discovery-tab-trending"
                aria-pressed={discoveryKind === 'trending'}
                onClick={() => setDiscoveryKind('trending')}
                className={`relative inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-bold transition ${
                  discoveryKind === 'trending'
                    ? 'text-accent-text'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                {discoveryKind === 'trending' ? (
                  isInstantMotion ? (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-md bg-accent/18"
                    />
                  ) : (
                    <motion.span
                      layoutId="discovery-tab-pill"
                      aria-hidden="true"
                      transition={{
                        type: 'spring',
                        stiffness: 450,
                        damping: 34,
                      }}
                      className="absolute inset-0 rounded-md bg-accent/18"
                    />
                  )
                ) : null}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  {isLoadingDiscovery && discoveryKind === 'trending' ? (
                    <ShurikenIcon
                      className={`h-3.5 w-3.5 ${isInstantMotion ? '' : 'shuriken-spin'}`}
                    />
                  ) : (
                    <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Trending Bounties
                </span>
              </button>
              <button
                type="button"
                data-testid="discovery-tab-new"
                aria-pressed={discoveryKind === 'new'}
                onClick={() => setDiscoveryKind('new')}
                className={`relative inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-bold transition ${
                  discoveryKind === 'new'
                    ? 'text-accent-text'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                {discoveryKind === 'new' ? (
                  isInstantMotion ? (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-md bg-accent/18"
                    />
                  ) : (
                    <motion.span
                      layoutId="discovery-tab-pill"
                      aria-hidden="true"
                      transition={{
                        type: 'spring',
                        stiffness: 450,
                        damping: 34,
                      }}
                      className="absolute inset-0 rounded-md bg-accent/18"
                    />
                  )
                ) : null}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  {isLoadingDiscovery && discoveryKind === 'new' ? (
                    <ShurikenIcon
                      className={`h-3.5 w-3.5 ${isInstantMotion ? '' : 'shuriken-spin'}`}
                    />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  New Scrolls
                </span>
              </button>
            </div>
          </div>

          <div className="relative z-10">
            {isLoadingDiscovery && safeDiscoveredPools.length === 0 ? (
              <PoolCardSkeletonGrid count={6} />
            ) : safeDiscoveredPools.length === 0 ? (
              <p className="rounded-lg border-2 border-border bg-bg px-4 py-6 text-center text-xs text-fg-muted">
                No live Solana mission pools returned right now. Paste any mint
                above or unseal a training scroll.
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
