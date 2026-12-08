'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { Clock, FlaskConical, Play, SkipForward, X } from 'lucide-react';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/Sheet';
import { RoundTripCurveChart } from '@/components/ui/ExitCurveChart';
import { StepRail } from '@/components/ui/StepRail';
import { useStepPlayback } from '@/components/ui/useStepPlayback';
import {
  buildDumpPressureSteps,
  buildMaxSafeBuySteps,
  buildRiskScoreSteps,
  buildRoundTripSteps,
  findFocusStepIndex,
  type MaxSafeBuySample,
  type WalkthroughFocusKey,
} from '@/lib/calc-walkthrough';
import { RISK_WALKTHROUGH_COPY as R, WALKTHROUGH_COPY as C } from '@/lib/copy';
import { formatRelativeTime, formatUsd } from '@/lib/trace-utils';
import {
  DUMP_COHORT_LABELS,
  type DumpCohortId,
  type DumpPressureResponse,
  type TokenGuardReportResponse,
} from '@/lib/types';

export type CalcWalkthroughVariant =
  | 'round-trip'
  | 'max-safe-buy'
  | 'risk-score'
  | 'dump-pressure';

export interface CalcWalkthroughSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  report: TokenGuardReportResponse;
  variant: CalcWalkthroughVariant;
  focus?: WalkthroughFocusKey;
  dumpPressure?: DumpPressureResponse;
  dumpCohortId?: DumpCohortId;
  /** Override the per-step delay (ms). */
  intervalMs?: number;
  /** Force instant reveal (defaults to reduced-motion / test env). */
  instant?: boolean;
}

function SampleTable({ samples }: { samples: MaxSafeBuySample[] }) {
  return (
    <table
      data-testid="msb-sample-table"
      className="shinobi-scroll-card num w-full border-separate border-spacing-0 overflow-hidden rounded-xl border-2 border-border text-left font-mono text-[11px]"
    >
      <thead className="bg-surface-2 text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
        <tr>
          <th className="px-3 py-2 font-bold">Buy size</th>
          <th className="px-3 py-2 text-right font-bold">Round-trip loss</th>
        </tr>
      </thead>
      <tbody>
        {samples.map((s) => (
          <tr key={s.buyUsd} className={s.isTarget ? 'bg-accent/8' : 'bg-bg'}>
            <td className="border-t border-border px-3 py-1.5 text-fg">
              {formatUsd(s.buyUsd)}
              {s.isTarget ? (
                <span className="ml-1.5 font-sans text-[10px] text-accent-text">
                  (your size)
                </span>
              ) : null}
            </td>
            <td
              className={`border-t border-border px-3 py-1.5 text-right ${
                s.trapped || s.lossPct >= 15
                  ? 'text-loss'
                  : s.lossPct >= 5
                    ? 'text-warn'
                    : 'text-gain'
              }`}
            >
              {s.trapped ? 'Unsellable' : `${s.lossPct.toFixed(1)}%`}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function CalcWalkthroughSheet({
  open,
  onOpenChange,
  report,
  variant,
  focus,
  dumpPressure,
  dumpCohortId,
  intervalMs = 1150,
  instant,
}: CalcWalkthroughSheetProps) {
  const prefersReducedMotion = useReducedMotion();
  const isInstant =
    instant ?? (Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test');

  const scrollViewportRef = useRef<HTMLDivElement | null>(null);
  const autoScrollPausedRef = useRef(false);

  const activeCohortId = dumpCohortId ?? 'top5';

  const msb = useMemo(
    () => (variant === 'max-safe-buy' ? buildMaxSafeBuySteps(report) : null),
    [variant, report],
  );
  const steps = useMemo(
    () =>
      msb
        ? msb.steps
        : variant === 'risk-score'
          ? buildRiskScoreSteps(report)
          : variant === 'dump-pressure'
            ? dumpPressure
              ? buildDumpPressureSteps(dumpPressure, activeCohortId)
              : []
            : buildRoundTripSteps(report),
    [msb, variant, report, dumpPressure, activeCohortId],
  );
  const focusIndex = focus ? findFocusStepIndex(steps, focus) : undefined;
  const resetKey = `${variant}:${focus ?? ''}:${dumpCohortId ?? ''}:${report.scannedAt}:${report.buyUsd}`;

  // Pause auto-scroll glide if the user manually scrolls; reset whenever the scroll opens or changes.
  useEffect(() => {
    autoScrollPausedRef.current = false;
    const el = scrollViewportRef.current;
    if (!open || !el || isInstant) return undefined;

    const pauseAutoScroll = () => {
      autoScrollPausedRef.current = true;
    };
    el.addEventListener('wheel', pauseAutoScroll, { passive: true });
    el.addEventListener('touchstart', pauseAutoScroll, { passive: true });
    el.addEventListener('pointerdown', pauseAutoScroll, { passive: true });
    return () => {
      el.removeEventListener('wheel', pauseAutoScroll);
      el.removeEventListener('touchstart', pauseAutoScroll);
      el.removeEventListener('pointerdown', pauseAutoScroll);
    };
  }, [open, resetKey, isInstant]);

  const playback = useStepPlayback(open ? steps.length : 0, {
    intervalMs,
    initialDelayMs: isInstant ? 0 : 650,
    instant: isInstant,
    resetKey,
  });

  const handleReplay = () => {
    autoScrollPausedRef.current = false;
    playback.replay();
  };

  const isDemo =
    Boolean(report.demoScenarioId) || report.dataSource === 'demo_fallback';
  const quotedAt = report.calcTrace?.quotedAt ?? report.scannedAt;
  const metaTime =
    variant === 'risk-score'
      ? (report.drainRadar?.checkedAt ?? report.scannedAt)
      : variant === 'dump-pressure'
        ? (dumpPressure?.holdersUpdatedAt ?? dumpPressure?.scannedAt ?? report.scannedAt)
        : quotedAt;
  const slippageLabel =
    report.calcTrace?.slippageBps !== undefined
      ? C.SLIPPAGE_BPS(report.calcTrace.slippageBps)
      : C.SLIPPAGE_AUTO;
  const progressPct =
    steps.length > 0 ? Math.round((playback.visibleCount / steps.length) * 100) : 0;
  const variantKanji =
    variant === 'max-safe-buy'
      ? '限'
      : variant === 'risk-score'
        ? '危'
        : variant === 'dump-pressure'
          ? '崩'
          : '術';

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        open={open}
        variant="scroll"
        scrollViewportRef={scrollViewportRef}
        sealKanji={variantKanji}
        data-testid="calc-walkthrough-sheet"
        data-variant={variant}
        aria-describedby="calc-walkthrough-desc"
      >
        <div
          data-testid="walkthrough-sticky-header"
          className="manga-halftone sticky -top-4 z-20 -mx-6 border-b-2 border-border bg-surface/95 px-6 pt-4 pb-3 backdrop-blur-sm sm:-mx-9 sm:px-9"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2.5">
              <span
                aria-hidden="true"
                className="hanko-stamp mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border-2 border-accent bg-accent/15 font-display text-sm font-black text-accent-text"
              >
                {variantKanji}
              </span>
              <div className="min-w-0">
                <SheetTitle className="font-display text-lg font-black tracking-tight text-fg">
                  {variant === 'max-safe-buy'
                    ? C.MAX_SAFE_BUY_TITLE
                    : variant === 'risk-score'
                      ? R.SHEET_TITLE
                      : variant === 'dump-pressure'
                        ? `Whale Ambush Pressure (${DUMP_COHORT_LABELS[activeCohortId]})`
                        : C.SHEET_TITLE}
                </SheetTitle>
                <SheetDescription
                  id="calc-walkthrough-desc"
                  className="mt-1 text-xs leading-relaxed text-fg-muted"
                >
                  {variant === 'max-safe-buy'
                    ? C.MAX_SAFE_BUY_SUBTITLE
                    : variant === 'risk-score'
                      ? R.SHEET_SUBTITLE
                      : variant === 'dump-pressure'
                        ? 'Unrolled shinobi technique scroll proving what your exit is worth if this cohort dumps before you.'
                        : C.ROUND_TRIP_SUBTITLE}
                </SheetDescription>
              </div>
            </div>
            <SheetClose
              aria-label="Close walkthrough"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 border-border bg-bg text-fg-muted transition hover:border-accent hover:text-fg"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </SheetClose>
          </div>

          {isDemo ? (
            <div
              data-testid="walkthrough-demo-banner"
              role="note"
              className="explosive-tag mt-3 flex items-center gap-2 rounded-lg border-2 border-warn bg-warn/12 px-3 py-2 text-xs font-bold text-warn"
            >
              <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {C.DEMO_BANNER}
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-fg-muted">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3 w-3" aria-hidden="true" />
              <time dateTime={metaTime} title={metaTime}>
                {variant === 'risk-score'
                  ? R.CHECKED_AT(formatRelativeTime(metaTime))
                  : C.SCANNED_AT(formatRelativeTime(metaTime))}
              </time>
              <span aria-hidden="true">·</span>
              <span>
                {variant === 'risk-score'
                  ? R.SOURCES
                  : variant === 'dump-pressure'
                    ? 'CoinGecko Onchain · Jupiter V2'
                    : slippageLabel}
              </span>
            </span>
            {steps.length > 1 && !(isInstant && playback.isComplete) ? (
              <button
                type="button"
                data-testid={
                  playback.isComplete ? 'walkthrough-replay' : 'walkthrough-show-all'
                }
                onClick={playback.isComplete ? handleReplay : playback.showAll}
                className={`inline-flex h-7 items-center gap-1 rounded-md border-2 px-2.5 font-bold transition ${
                  playback.isComplete
                    ? 'border-border bg-bg text-fg-muted hover:border-accent hover:text-fg'
                    : 'kunai-cta-btn border-accent bg-accent/15 text-accent-text hover:bg-accent/25'
                }`}
              >
                {playback.isComplete ? (
                  <Play className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <SkipForward className="h-3 w-3" aria-hidden="true" />
                )}
                {playback.isComplete ? C.REPLAY : C.SHOW_ALL}
              </button>
            ) : null}
          </div>

          {/* Progress bar */}
          <div
            role="progressbar"
            aria-label="Walkthrough progress"
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={playback.visibleCount}
            data-testid="walkthrough-progress"
            className="mt-2 h-1.5 w-full overflow-hidden rounded-full border border-border bg-bg"
          >
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-300 ease-out"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {msb && playback.visibleCount >= 1 ? (
          <div className="mt-4 space-y-3">
            <SampleTable samples={msb.samples} />
            <div className="min-w-0 overflow-hidden">
              <RoundTripCurveChart
                curve={report.curve}
                activeBuyUsd={report.buyUsd}
                maxSafeBuy={playback.visibleCount >= 2 ? report.maxSafeBuy : undefined}
              />
            </div>
          </div>
        ) : null}

        <div className="mt-4 pb-2" aria-live="polite">
          <StepRail
            steps={steps}
            visibleCount={playback.visibleCount}
            focusIndex={focusIndex}
            isComplete={playback.isComplete}
            scrollContainerRef={scrollViewportRef}
            autoScrollPausedRef={autoScrollPausedRef}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
