'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  CheckCircle2,
  Coins,
  Loader2,
  Radar,
  Route,
} from 'lucide-react';
import { TreefrogLogo } from '@/components/ui/TreefrogLogo';
import { formatUsd } from '@/lib/trace-utils';

type GuardScanStageId = 'metadata' | 'quote' | 'curve' | 'drain';

const GUARD_SCAN_STAGES: ReadonlyArray<{
  id: GuardScanStageId;
  label: string;
  provider: string;
  activeText: string;
}> = [
  {
    id: 'metadata',
    label: 'Token & Pool',
    provider: 'CoinGecko Onchain',
    activeText: 'Resolving mint metadata & primary LP...',
  },
  {
    id: 'quote',
    label: 'Buy → Sell Quote',
    provider: 'Jupiter Swap V2',
    activeText: 'Chaining live entry & immediate sell-back...',
  },
  {
    id: 'curve',
    label: 'Max Safe Buy',
    provider: 'Impact Curve',
    activeText: 'Sizing 2% / 5% / 10% safe entry caps...',
  },
  {
    id: 'drain',
    label: 'LP Drain Radar',
    provider: 'CoinGecko Pools',
    activeText: 'Checking recent LP withdrawals & rug signals...',
  },
];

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
      return <Radar className={className} aria-hidden="true" />;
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
  className?: string;
}

/**
 * Slim luminous canopy scanning bar for stale-while-revalidating updates
 * (buy-size changes, report refreshes, and Trending ↔ New Pools tab switches).
 */
export function ScanningProgressBar({
  active,
  label = 'Loading updated data',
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
          exit={skipAnimation ? { opacity: 0 } : { opacity: 0 }}
          transition={{ duration: skipAnimation ? 0 : 0.18 }}
          className={`pointer-events-none relative h-[2px] w-full overflow-hidden rounded-full bg-accent/15 ${className}`}
        >
          <span
            aria-hidden="true"
            className={`absolute inset-y-0 left-0 w-full ${
              skipAnimation ? 'bg-accent/70' : 'scan-progress-bar'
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
 * Live 4-stage Treefrog radar scanner banner above layout-matched shimmer skeletons.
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
      {/* Live 4-Stage Guard Scan Banner */}
      <section
        data-testid="guard-scan-banner"
        className="treefrog-hero-glow relative overflow-hidden rounded-xl border border-accent/35 bg-surface p-4 sm:p-5"
      >
        <ScanningProgressBar
          active={true}
          label="Running Pre-Trade Guard scan"
          className="absolute inset-x-0 top-0 rounded-none"
        />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            {/* Pulsing Treefrog Radar Icon */}
            <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
              {!skipAnimation ? (
                <>
                  <span
                    aria-hidden="true"
                    className="treefrog-radar-ring absolute inset-0 rounded-xl border border-accent/50 bg-accent/10"
                  />
                  <span
                    aria-hidden="true"
                    className="treefrog-radar-ring absolute inset-0 rounded-xl border border-gain/40"
                    style={{ animationDelay: '0.6s' }}
                  />
                </>
              ) : null}
              <div className="relative z-10 flex h-11 w-11 items-center justify-center rounded-xl border border-accent/45 bg-accent/12 shadow-[0_0_20px_-4px_rgb(var(--hud-accent-rgb)/0.45)]">
                <TreefrogLogo
                  className="h-8 w-8"
                  animate={skipAnimation ? 'none' : 'scan'}
                />
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm font-bold tracking-tight text-fg sm:text-base">
                  Running Pre-Trade Guard Scan
                </h2>
                {shortMint ? (
                  <span className="rounded border border-border bg-bg px-1.5 py-0.5 font-mono text-[11px] text-fg-muted">
                    {shortMint}
                  </span>
                ) : null}
                {typeof buyUsd === 'number' && Number.isFinite(buyUsd) ? (
                  <span className="num rounded border border-accent/35 bg-accent/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent">
                    {formatUsd(buyUsd)}
                  </span>
                ) : null}
              </div>

              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-fg-muted">
                <Loader2
                  className={`h-3.5 w-3.5 shrink-0 text-accent ${
                    skipAnimation ? '' : 'animate-spin'
                  }`}
                  aria-hidden="true"
                />
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={currentStage.id}
                    initial={skipAnimation ? false : { opacity: 0, y: 3 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={skipAnimation ? { opacity: 0 } : { opacity: 0, y: -3 }}
                    transition={{ duration: skipAnimation ? 0 : 0.16 }}
                    className="truncate"
                  >
                    {currentStage.activeText}
                  </motion.span>
                </AnimatePresence>
              </div>
            </div>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent sm:self-center">
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full bg-accent ${
                skipAnimation ? '' : 'animate-pulse'
              }`}
            />
            Step {activeStepIdx + 1} / {GUARD_SCAN_STAGES.length}
          </span>
        </div>

        {/* 4-Stage Stepped Progress Rail */}
        <ol className="mt-4 grid gap-2.5 sm:grid-cols-4 sm:gap-0">
          {GUARD_SCAN_STAGES.map((stage, idx) => {
            const isCurrent = idx === activeStepIdx;
            const isDone = idx < activeStepIdx;
            const isLast = idx === GUARD_SCAN_STAGES.length - 1;

            return (
              <li
                key={stage.id}
                className="relative flex flex-col sm:pr-3 sm:last:pr-0"
              >
                {/* Connected stepped rail on desktop */}
                <div
                  className="mb-2 hidden items-center sm:flex"
                  aria-hidden="true"
                >
                  <div className="relative flex h-6 w-6 shrink-0 items-center justify-center">
                    {isCurrent && !skipAnimation ? (
                      <span className="absolute inset-0 animate-ping rounded-full bg-accent/30" />
                    ) : null}
                    <span
                      className={`relative z-10 flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-bold transition-colors duration-200 ${
                        isCurrent
                          ? 'border-accent bg-accent/20 text-accent shadow-[0_0_12px_rgb(var(--hud-accent-rgb)/0.35)]'
                          : isDone
                            ? 'border-gain/60 bg-gain/15 text-gain'
                            : 'border-border bg-bg text-fg-subtle'
                      }`}
                    >
                      {isCurrent ? (
                        <Loader2
                          className={`h-3 w-3 ${skipAnimation ? '' : 'animate-spin'}`}
                        />
                      ) : isDone ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <span className="num">{idx + 1}</span>
                      )}
                    </span>
                  </div>
                  {!isLast ? (
                    <div className="ml-1.5 h-[2px] flex-1 overflow-hidden rounded-full bg-border/80">
                      <div
                        className={`h-full transition-all duration-300 ${
                          isDone
                            ? 'w-full bg-gain/80'
                            : isCurrent
                              ? 'w-1/2 bg-accent/75'
                              : 'w-0'
                        }`}
                      />
                    </div>
                  ) : null}
                </div>

                {/* Stage Pill Card */}
                <div
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors duration-200 ${
                    isCurrent
                      ? 'border-accent/55 bg-accent/10 text-fg shadow-[inset_0_1px_0_0_rgb(var(--hud-accent-rgb)/0.16)]'
                      : isDone
                        ? 'border-gain/35 bg-gain/5 text-gain'
                        : 'border-border/80 bg-bg/90 text-fg-subtle'
                  }`}
                >
                  <span className="shrink-0 sm:hidden">
                    {isCurrent ? (
                      <Loader2
                        className={`h-3.5 w-3.5 text-accent ${
                          skipAnimation ? '' : 'animate-spin'
                        }`}
                        aria-hidden="true"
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
                          ? 'text-accent'
                          : isDone
                            ? 'text-gain'
                            : 'text-fg-subtle'
                      }`}
                    />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{stage.label}</p>
                    <p className="truncate text-[10px] opacity-80">
                      {stage.provider}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Layout-Matched Hero Card Shimmer Skeleton */}
      <section
        aria-hidden="true"
        className="canopy-card space-y-4 rounded-xl border border-border bg-surface p-5 sm:p-6"
      >
        <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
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
        <div className="skeleton-shimmer h-10 w-full rounded-lg" />

        {/* 4 Round-Trip KPI Tiles Skeleton */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-bg p-3.5"
            >
              <div className="skeleton-shimmer h-3 w-24 rounded" />
              <div className="skeleton-shimmer h-7 w-28 rounded-md" />
              <div className="skeleton-shimmer h-3 w-32 rounded" />
            </div>
          ))}
        </div>

        {/* Max Safe Buy + CTA Buttons Skeleton */}
        <div className="flex flex-col gap-3 border-t border-border pt-4 lg:flex-row lg:items-center lg:justify-between">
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

      {/* Round-Trip Curve + LP Drain Stress Tester Skeleton Row */}
      <div aria-hidden="true" className="grid gap-5 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, idx) => (
          <div
            key={idx}
            className="canopy-card space-y-3 rounded-xl border border-border bg-surface p-4 sm:p-5"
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
 * Layout-matched green shimmer skeleton grid for the Landing Page Live Solana Pools feed.
 */
export function PoolCardSkeletonGrid({ count = 6 }: PoolCardSkeletonGridProps) {
  const prefersReducedMotion = useReducedMotion();
  const skipAnimation =
    Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';

  return (
    <div
      data-testid="discovery-pools-skeleton"
      aria-busy="true"
      aria-label="Loading live Solana pools"
      className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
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
          className="flex h-full flex-col justify-between gap-3 rounded-lg border border-border bg-bg/85 p-3.5"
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
            <div className="skeleton-shimmer h-1.5 w-full rounded-full" />
          </div>
        </motion.div>
      ))}
    </div>
  );
}
