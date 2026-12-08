'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  CheckCircle2,
  Coins,
  Route,
  ShieldAlert,
} from 'lucide-react';
import { TreefrogLogo } from '@/components/ui/TreefrogLogo';
import { formatUsd } from '@/lib/trace-utils';

type GuardScanStageId = 'metadata' | 'quote' | 'curve' | 'drain';

const GUARD_SCAN_STAGES: ReadonlyArray<{
  id: GuardScanStageId;
  kanji: string;
  label: string;
  provider: string;
  activeText: string;
}> = [
  {
    id: 'metadata',
    kanji: '探',
    label: 'Token & Pool',
    provider: 'CoinGecko Onchain',
    activeText: 'Weaving hand seals to resolve mint scroll & primary LP...',
  },
  {
    id: 'quote',
    kanji: '術',
    label: 'Buy → Sell Quote',
    provider: 'Jupiter Swap V2',
    activeText: 'Chaining live entry & immediate sell-back jutsu...',
  },
  {
    id: 'curve',
    kanji: '量',
    label: 'Max Safe Buy',
    provider: 'Impact Curve',
    activeText: 'Calibrating 2% / 5% / 10% safe strike caps...',
  },
  {
    id: 'drain',
    kanji: '封',
    label: 'LP Drain Check',
    provider: 'CoinGecko Pools',
    activeText: 'Scouting recent LP withdrawals & ambush seals...',
  },
];

export interface ShurikenSpinnerProps {
  className?: string;
  spin?: boolean;
}

/**
 * Cel-shaded 4-blade Shinobi Shuriken spinner replacing generic circular spinners.
 */
export function ShurikenSpinner({
  className = 'h-4 w-4 text-accent-text',
  spin = true,
}: ShurikenSpinnerProps) {
  const prefersReducedMotion = useReducedMotion();
  const shouldSpin =
    spin && !prefersReducedMotion && process.env.NODE_ENV !== 'test';

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      data-testid="shuriken-spinner"
      className={`${shouldSpin ? 'shuriken-spin' : ''} ${className}`}
    >
      <path
        d="M12 1.5 L14.8 9.2 L22.5 12 L14.8 14.8 L12 22.5 L9.2 14.8 L1.5 12 L9.2 9.2 Z"
        fill="currentColor"
        stroke="var(--color-bg)"
        strokeWidth="1.5"
        strokeLinejoin="miter"
      />
      <circle
        cx="12"
        cy="12"
        r="2.6"
        fill="var(--color-bg)"
        stroke="currentColor"
        strokeWidth="1.4"
      />
    </svg>
  );
}

function GuardStageIcon({
  id,
  className,
}: {
  id: GuardScanStageId;
  className?: string;
}) {
  switch (id) {
    case 'metadata':
      return <Coins className={className} aria-hidden="true" />;
    case 'quote':
      return <Route className={className} aria-hidden="true" />;
    case 'curve':
      return <Activity className={className} aria-hidden="true" />;
    case 'drain':
      return <ShieldAlert className={className} aria-hidden="true" />;
  }
}

function truncateMint(mint?: string): string | null {
  if (!mint) return null;
  const trimmed = mint.trim();
  if (trimmed.length <= 12) return trimmed;
  return `${trimmed.slice(0, 4)}…${trimmed.slice(-4)}`;
}

export interface ScanningProgressBarProps {
  active: boolean;
  label?: string;
  /** Pin the bar to the top edge of its (positioned) card instead of placing it in the flow. */
  overlay?: boolean;
  className?: string;
}

/**
 * Chakra Flow Scan Bar for stale-while-revalidating updates
 * (buy-size changes, report refreshes, and mission board tab switches).
 */
export function ScanningProgressBar({
  active,
  label = 'Channeling updated scroll chakra',
  overlay = false,
  className = '',
}: ScanningProgressBarProps) {
  const prefersReducedMotion = useReducedMotion();
  const skipAnimation =
    Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';

  return (
    <AnimatePresence initial={false}>
      {active ? (
        <motion.div
          key="scanning-progress-bar"
          role="progressbar"
          aria-label={label}
          aria-busy="true"
          data-testid="scanning-progress-bar"
          initial={skipAnimation ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: skipAnimation ? 0 : 0.18 }}
          className={`pointer-events-none h-[3px] overflow-hidden bg-accent/20 ${
            overlay ? 'absolute inset-x-0 top-0' : 'relative w-full rounded-full'
          } ${className}`}
        >
          <span
            aria-hidden="true"
            className={`absolute inset-y-0 left-0 w-full ${
              skipAnimation
                ? 'bg-accent/80'
                : 'chakra-aura-beam scan-progress-bar'
            }`}
          />
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export interface GuardScanLoaderProps {
  mint?: string;
  buyUsd?: number;
}

/**
 * Full Token Guard Report initial loading state:
 * 4-stage Hand-Seal Weaving Audit Banner with Gamakichi, spinning shuriken,
 * and manga-ink summoning smoke skeletons.
 */
export function GuardScanLoader({ mint, buyUsd }: GuardScanLoaderProps) {
  const prefersReducedMotion = useReducedMotion();
  const skipAnimation =
    Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';
  const [activeStepIdx, setActiveStepIdx] = useState(0);

  useEffect(() => {
    if (skipAnimation) return;
    const id = setInterval(() => {
      setActiveStepIdx((prev) => (prev + 1) % GUARD_SCAN_STAGES.length);
    }, 700);
    return () => clearInterval(id);
  }, [skipAnimation]);

  const shortMint = truncateMint(mint);
  const currentStage = GUARD_SCAN_STAGES[activeStepIdx] ?? GUARD_SCAN_STAGES[0];

  return (
    <motion.div
      data-testid="guard-report-loading"
      aria-busy="true"
      aria-live="polite"
      initial={skipAnimation ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: skipAnimation ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-5"
    >
      {/* Live 4-Stage Shinobi Hand-Seal Audit Banner */}
      <section
        data-testid="guard-scan-banner"
        className="manga-panel treefrog-hero-glow relative overflow-hidden rounded-xl border-2 border-accent/65 bg-surface p-4 shadow-[4px_4px_0_0_var(--hud-shadow)] sm:p-5"
      >
        <div
          aria-hidden="true"
          className="manga-halftone pointer-events-none absolute inset-0 opacity-25"
        />
        <ScanningProgressBar
          active={true}
          label="Summoning Pre-Trade Audit"
          overlay
        />

        <div className="relative z-10 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            {/* Hopping Gamakichi Shinobi Toad Badge with Summoning Smoke Ring */}
            <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
              {!skipAnimation ? (
                <span
                  aria-hidden="true"
                  className="summoning-poof treefrog-radar-ring absolute inset-0 rounded-xl border-2 border-accent/55 bg-accent/10"
                />
              ) : null}
              <div className="relative z-10 flex h-11 w-11 items-center justify-center rounded-xl border-2 border-accent bg-accent/15 shadow-[2px_2px_0_0_var(--hud-shadow)]">
                <TreefrogLogo
                  variant="gamakichi"
                  className="h-8 w-8"
                  animate={skipAnimation ? 'none' : 'scan'}
                />
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm font-black tracking-tight text-fg sm:text-base">
                  Summoning Pre-Trade Audit
                </h2>
                {shortMint ? (
                  <span className="rounded border-2 border-border bg-bg px-1.5 py-0.5 font-mono text-[11px] font-bold text-fg-muted">
                    {shortMint}
                  </span>
                ) : null}
                {typeof buyUsd === 'number' && Number.isFinite(buyUsd) ? (
                  <span className="num rounded border-2 border-accent/60 bg-accent/12 px-1.5 py-0.5 font-mono text-[11px] font-bold text-accent-text">
                    {formatUsd(buyUsd)}
                  </span>
                ) : null}
              </div>

              <div className="mt-1 flex items-center gap-1.5 text-xs text-fg-muted">
                <ShurikenSpinner
                  className="h-3.5 w-3.5 shrink-0 text-accent-text"
                  spin={!skipAnimation}
                />
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={currentStage.id}
                    initial={skipAnimation ? false : { opacity: 0, y: 3 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={skipAnimation ? { opacity: 0 } : { opacity: 0, y: -3 }}
                    transition={{ duration: skipAnimation ? 0 : 0.16 }}
                    className="truncate font-medium"
                  >
                    {currentStage.activeText}
                  </motion.span>
                </AnimatePresence>
              </div>
            </div>
          </div>

          <span className="headband-plate inline-flex shrink-0 items-center gap-1.5 self-start rounded-md border-2 border-accent/55 bg-accent/12 px-2.5 py-1 font-mono text-[10px] font-black uppercase tracking-wider text-accent-text sm:self-center">
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full bg-accent ${
                skipAnimation ? '' : 'animate-pulse'
              }`}
            />
            Seal {activeStepIdx + 1} / {GUARD_SCAN_STAGES.length}
          </span>
        </div>

        {/* 4-Stage Hand-Seal Chakra Weaving Rail */}
        <ol className="relative z-10 mt-4 grid gap-2.5 sm:grid-cols-4 sm:gap-0">
          {GUARD_SCAN_STAGES.map((stage, idx) => {
            const isCurrent = idx === activeStepIdx;
            const isDone = idx < activeStepIdx;
            const isLast = idx === GUARD_SCAN_STAGES.length - 1;

            return (
              <li
                key={stage.id}
                className="relative flex flex-col sm:pr-3 sm:last:pr-0"
              >
                {/* Connected chakra thread rail on desktop */}
                <div
                  className="mb-2 hidden items-center sm:flex"
                  aria-hidden="true"
                >
                  <div className="relative flex h-7 w-7 shrink-0 items-center justify-center">
                    {isCurrent && !skipAnimation ? (
                      <span className="absolute inset-0 animate-ping rounded-md bg-accent/30" />
                    ) : null}
                    <span
                      className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-md border-2 text-[11px] font-black transition-colors duration-200 ${
                        isCurrent
                          ? 'border-accent bg-accent/20 text-accent-text shadow-[0_0_12px_rgb(var(--hud-accent-rgb)/0.45)]'
                          : isDone
                            ? 'border-gain bg-gain/18 text-gain'
                            : 'border-border bg-bg text-fg-subtle'
                      }`}
                    >
                      {isCurrent ? (
                        <ShurikenSpinner
                          className="h-3.5 w-3.5 text-accent-text"
                          spin={!skipAnimation}
                        />
                      ) : isDone ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <span className="font-display leading-none">
                          {stage.kanji}
                        </span>
                      )}
                    </span>
                  </div>
                  {!isLast ? (
                    <div className="ml-1.5 h-[3px] flex-1 overflow-hidden rounded-full bg-border">
                      <div
                        className={`h-full transition-all duration-300 ${
                          isDone
                            ? 'w-full bg-gain'
                            : isCurrent
                              ? 'w-1/2 bg-accent shadow-[0_0_8px_rgb(var(--hud-accent-rgb)/0.65)]'
                              : 'w-0'
                        }`}
                      />
                    </div>
                  ) : null}
                </div>

                {/* Stage Scroll Card */}
                <div
                  className={`flex items-center gap-2 rounded-lg border-2 px-2.5 py-2 text-xs transition-colors duration-200 ${
                    isCurrent
                      ? 'border-accent bg-accent/12 text-fg shadow-[2px_2px_0_0_var(--hud-shadow)]'
                      : isDone
                        ? 'border-gain/60 bg-gain/8 text-gain'
                        : 'border-border bg-bg/90 text-fg-subtle'
                  }`}
                >
                  <span className="shrink-0 sm:hidden">
                    {isCurrent ? (
                      <ShurikenSpinner
                        className="h-3.5 w-3.5 text-accent-text"
                        spin={!skipAnimation}
                      />
                    ) : isDone ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 text-gain"
                        aria-hidden="true"
                      />
                    ) : (
                      <GuardStageIcon id={stage.id} className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <span className="hidden shrink-0 sm:inline-flex">
                    <GuardStageIcon
                      id={stage.id}
                      className={`h-3.5 w-3.5 ${
                        isCurrent
                          ? 'text-accent-text'
                          : isDone
                            ? 'text-gain'
                            : 'text-fg-subtle'
                      }`}
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{stage.label}</p>
                    <p className="truncate text-[10px] opacity-80">
                      {stage.provider}
                    </p>
                  </div>
                  <span
                    aria-hidden="true"
                    className="hanko-stamp font-display shrink-0 rounded border border-current/40 px-1 py-0.5 text-[10px] font-black leading-none opacity-80"
                  >
                    {stage.kanji}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Manga-Ink Summoning Smoke Skeleton — Hero Scroll Card */}
      <section
        aria-hidden="true"
        className="manga-panel relative space-y-4 overflow-hidden rounded-xl border-2 border-border bg-surface p-5 shadow-[4px_4px_0_0_var(--hud-shadow)] sm:p-6"
      >
        <div className="manga-halftone pointer-events-none absolute inset-0 opacity-20" />
        <div className="relative z-10 flex flex-col gap-3 border-b-2 border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="skeleton-shimmer h-7 w-28 rounded-md" />
              <div className="skeleton-shimmer h-5 w-36 rounded-md" />
              <div className="skeleton-shimmer h-5 w-24 rounded-md" />
            </div>
            <div className="flex items-center gap-2">
              <div className="skeleton-shimmer h-3.5 w-24 rounded" />
              <div className="skeleton-shimmer h-3.5 w-32 rounded" />
              <div className="skeleton-shimmer h-4 w-28 rounded" />
            </div>
          </div>
          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <div className="skeleton-shimmer h-7 w-32 rounded-lg" />
            <div className="skeleton-shimmer h-3.5 w-20 rounded" />
          </div>
        </div>

        {/* Verdict Reason Banner Skeleton */}
        <div className="skeleton-shimmer relative z-10 h-10 w-full rounded-lg" />

        {/* 4 Round-Trip KPI Manga Tiles Skeleton */}
        <div className="relative z-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="flex flex-col justify-between gap-2.5 rounded-xl border-2 border-border bg-bg p-3.5"
            >
              <div className="skeleton-shimmer h-3 w-24 rounded" />
              <div className="skeleton-shimmer h-7 w-28 rounded-md" />
              <div className="skeleton-shimmer h-3 w-32 rounded" />
            </div>
          ))}
        </div>

        {/* Max Safe Buy + CTA Buttons Skeleton */}
        <div className="relative z-10 flex flex-col gap-3 border-t-2 border-border pt-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            <div className="skeleton-shimmer h-8 w-32 rounded-lg" />
            <div className="skeleton-shimmer h-8 w-40 rounded-lg" />
            <div className="skeleton-shimmer h-8 w-36 rounded-lg" />
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="skeleton-shimmer h-10 w-36 rounded-lg" />
            <div className="skeleton-shimmer h-10 w-40 rounded-lg" />
          </div>
        </div>
      </section>

      {/* Round-Trip Curve + LP Drain Stress Tester Manga Skeleton Row */}
      <div aria-hidden="true" className="grid gap-5 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, idx) => (
          <div
            key={idx}
            className="manga-panel space-y-3 rounded-xl border-2 border-border bg-surface p-4 shadow-[4px_4px_0_0_var(--hud-shadow)] sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="skeleton-shimmer h-4 w-44 rounded" />
              <div className="skeleton-shimmer h-5 w-20 rounded" />
            </div>
            <div className="skeleton-shimmer h-44 w-full rounded-lg" />
            <div className="grid grid-cols-3 gap-2">
              <div className="skeleton-shimmer h-10 rounded-lg" />
              <div className="skeleton-shimmer h-10 rounded-lg" />
              <div className="skeleton-shimmer h-10 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </motion.div>
  );
}

export interface PoolCardSkeletonGridProps {
  count?: number;
}

/**
 * Layout-matched Manga Scroll skeleton grid for the Shinobi Mission Board / Live Solana Pools feed.
 */
export function PoolCardSkeletonGrid({ count = 6 }: PoolCardSkeletonGridProps) {
  const prefersReducedMotion = useReducedMotion();
  const skipAnimation =
    Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';

  return (
    <div
      data-testid="discovery-pools-skeleton"
      aria-busy="true"
      aria-label="Loading live Solana mission scrolls"
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <motion.div
          key={idx}
          initial={skipAnimation ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: skipAnimation ? 0 : 0.2,
            delay: skipAnimation ? 0 : idx * 0.03,
          }}
          className="shinobi-scroll-card flex h-full flex-col justify-between gap-3 rounded-lg border-2 border-border bg-bg/90 p-3.5 shadow-[3px_3px_0_0_var(--hud-shadow)]"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <div className="skeleton-shimmer h-4 w-16 rounded" />
                <div className="skeleton-shimmer h-4 w-14 rounded" />
              </div>
              <div className="skeleton-shimmer h-3 w-28 rounded" />
            </div>
            <div className="skeleton-shimmer h-5 w-12 shrink-0 rounded" />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="skeleton-shimmer h-3 w-16 rounded" />
              <div className="skeleton-shimmer h-3 w-20 rounded" />
            </div>
            <div className="skeleton-shimmer h-2 w-full rounded-full" />
          </div>
        </motion.div>
      ))}
    </div>
  );
}
