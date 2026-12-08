'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Sparkles,
} from 'lucide-react';
import {
  formatCompactUsd,
  formatSpotPrice,
  formatTokenAmount,
  formatUsdValue,
} from '@/lib/trace-utils';
import type { DumpCohortScenario, DumpPressureResponse } from '@/lib/types';

export interface DumpPressureWalkthroughProps {
  symbol: string;
  data: DumpPressureResponse;
  scenario: DumpCohortScenario;
  onOpenFullSheet?: () => void;
}

const TOTAL_STAGES = 4;

function severityTone(dropPct: number): {
  stroke: string;
  text: string;
  badge: string;
  bar: string;
} {
  if (dropPct >= 50) {
    return {
      stroke: 'var(--color-loss)',
      text: 'text-loss',
      badge: 'border-loss/45 bg-loss/15 text-loss',
      bar: 'bg-loss',
    };
  }
  if (dropPct >= 25) {
    return {
      stroke: 'var(--color-warn)',
      text: 'text-warn',
      badge: 'border-warn/45 bg-warn/15 text-warn',
      bar: 'bg-warn',
    };
  }
  return {
    stroke: 'var(--color-gain)',
    text: 'text-gain',
    badge: 'border-gain/45 bg-gain/15 text-gain',
    bar: 'bg-gain',
  };
}

/**
 * Interactive constant-product (x · y = k) curve showing spot price shift
 * from pre-dump depth y_eff to post-dump depth y'.
 */
function ConstantProductCurveSvg({
  postDumpPriceFactor,
  depthRemainingPct,
  toneStroke,
  instant,
}: {
  postDumpPriceFactor: number;
  depthRemainingPct: number;
  toneStroke: string;
  instant: boolean;
}) {
  const gradId = useId();
  const w = 280;
  const h = 98;
  const padL = 24;
  const padR = 16;
  const padT = 14;
  const padB = 20;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const clampFactor = Math.min(1, Math.max(0.01, postDumpPriceFactor));
  const samples = 24;
  const curveCoords = Array.from({ length: samples + 1 }, (_, i) => {
    const t = i / samples;
    const yRatio = 1 - t * 0.72;
    const priceRel = yRatio * yRatio;
    const x = padL + t * plotW;
    const y = padT + (1 - priceRel) * plotH;
    return { x, y };
  });

  const fullPath = curveCoords
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${fullPath} L ${curveCoords[curveCoords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${curveCoords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const drainFraction = Math.min(1, Math.max(0.05, 1 - depthRemainingPct / 100));
  const afterX = padL + drainFraction * plotW;
  const afterY = padT + (1 - clampFactor) * plotH;
  const beforeX = padL;
  const beforeY = padT;

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      data-testid="dump-walkthrough-amm-curve"
      aria-label={`Constant product x times y equals k curve showing spot price dropping to ${(clampFactor * 100).toFixed(1)}%`}
      className="w-full max-w-[280px] overflow-visible"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--color-gain)" stopOpacity="0.22" />
          <stop offset="100%" stopColor={toneStroke} stopOpacity="0.06" />
        </linearGradient>
      </defs>

      <line
        x1={padL}
        y1={padT}
        x2={padL}
        y2={padT + plotH}
        stroke="var(--color-border)"
        strokeWidth="1.6"
      />
      <line
        x1={padL}
        y1={padT + plotH}
        x2={padL + plotW}
        y2={padT + plotH}
        stroke="var(--color-border)"
        strokeWidth="1.6"
      />
      <line
        x1={padL}
        y1={afterY}
        x2={afterX}
        y2={afterY}
        stroke={toneStroke}
        strokeWidth="1"
        strokeDasharray="3 3"
        opacity="0.65"
      />

      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={fullPath}
        fill="none"
        stroke="var(--color-fg-subtle)"
        strokeWidth="1.5"
        strokeDasharray="3 2"
        opacity="0.55"
      />
      <motion.path
        d={`M ${beforeX} ${beforeY} Q ${(beforeX + afterX) * 0.45} ${(beforeY + afterY) * 0.65} ${afterX.toFixed(1)} ${afterY.toFixed(1)}`}
        fill="none"
        stroke={toneStroke}
        strokeWidth="6"
        strokeOpacity="0.22"
        strokeLinecap="round"
        initial={instant ? { pathLength: 1 } : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: instant ? 0 : 0.65, ease: [0.22, 1, 0.36, 1] }}
      />
      <motion.path
        d={`M ${beforeX} ${beforeY} Q ${(beforeX + afterX) * 0.45} ${(beforeY + afterY) * 0.65} ${afterX.toFixed(1)} ${afterY.toFixed(1)}`}
        fill="none"
        stroke={toneStroke}
        strokeWidth="2.6"
        strokeLinecap="round"
        initial={instant ? { pathLength: 1 } : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: instant ? 0 : 0.65, ease: [0.22, 1, 0.36, 1] }}
      />

      <polygon
        points={`${beforeX},${beforeY - 5} ${beforeX + 5},${beforeY} ${beforeX},${beforeY + 5} ${beforeX - 5},${beforeY}`}
        fill="var(--color-gain)"
        stroke="var(--color-bg)"
        strokeWidth="1.2"
      />
      <text
        x={beforeX + 7}
        y={beforeY + 3}
        fill="var(--color-gain)"
        fontSize="9"
        fontWeight="700"
        fontFamily="var(--font-mono)"
      >
        100%
      </text>

      <circle
        cx={afterX}
        cy={afterY}
        r="7.5"
        fill={toneStroke}
        fillOpacity="0.24"
      />
      <circle
        cx={afterX}
        cy={afterY}
        r="4"
        fill={toneStroke}
        stroke="var(--color-bg)"
        strokeWidth="1.5"
      />
      <text
        x={Math.min(w - 36, afterX + 8)}
        y={Math.max(12, afterY - 6)}
        fill={toneStroke}
        fontSize="9.5"
        fontWeight="700"
        fontFamily="var(--font-mono)"
      >
        {(clampFactor * 100).toFixed(1)}%
      </text>

      <text
        x={padL}
        y={h - 4}
        fill="var(--color-fg-subtle)"
        fontSize="8.5"
        fontFamily="var(--font-mono)"
      >
        0% sold
      </text>
      <text
        x={padL + plotW}
        y={h - 4}
        textAnchor="end"
        fill="var(--color-fg-subtle)"
        fontSize="8.5"
        fontFamily="var(--font-mono)"
      >
        Cohort sells →
      </text>
    </svg>
  );
}

export function DumpPressureWalkthrough({
  symbol,
  data,
  scenario,
  onOpenFullSheet,
}: DumpPressureWalkthroughProps) {
  const prefersReducedMotion = useReducedMotion();
  const isInstant =
    Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';

  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isPlaying) return;
    stageRef.current?.scrollIntoView?.({
      block: 'nearest',
      behavior: isInstant ? 'auto' : 'smooth',
    });
  }, [isPlaying, stepIndex, isInstant]);

  useEffect(() => {
    if (!isPlaying || isInstant) return;
    const timer = setInterval(() => {
      setStepIndex((prev) => {
        if (prev >= TOTAL_STAGES - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1850);
    return () => clearInterval(timer);
  }, [isPlaying, isInstant]);

  const tone = severityTone(scenario.exitValueDropPct);
  const excludedCount = data.holders.filter((h) => h.excluded).length;
  const p0 = data.spotPriceUsd ?? 0;
  const reserve = data.primaryPoolReserveUsd ?? 0;
  const traderTokens = data.traderTokenOutUi ?? 0;
  const iFrac = Math.min(0.95, Math.max(1e-6, scenario.dumpImpactPct / 100));
  const impliedDepth = (scenario.dumpValueAtSpotUsd * (1 - iFrac)) / iFrac;
  const depthRemainingPct =
    scenario.effectiveDepthUsd > 0
      ? Math.min(100, (scenario.postDumpDepthUsd / scenario.effectiveDepthUsd) * 100)
      : 0;
  const valueAtNewPrice = traderTokens * p0 * scenario.postDumpPriceFactor;

  const tabs = [
    {
      num: '01',
      kanji: '壱',
      title: 'Cohort Sells',
      metric: `${scenario.walletCount}w · ${formatCompactUsd(scenario.dumpValueAtSpotUsd)}`,
    },
    {
      num: '02',
      kanji: '弐',
      title: 'Pool Drains',
      metric: `${formatCompactUsd(scenario.effectiveDepthUsd)} → ${formatCompactUsd(scenario.postDumpDepthUsd)}`,
    },
    {
      num: '03',
      kanji: '参',
      title: 'AMM Re-Prices',
      metric: `${(scenario.postDumpPriceFactor * 100).toFixed(1)}% spot`,
    },
    {
      num: '04',
      kanji: '肆',
      title: 'Your Exit',
      metric: `−${scenario.exitValueDropPct.toFixed(1)}%`,
    },
  ] as const;

  const selectStep = (idx: number) => {
    setIsPlaying(false);
    setStepIndex(idx);
  };

  const togglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (stepIndex >= TOTAL_STAGES - 1) {
      setStepIndex(0);
    }
    setIsPlaying(true);
  };

  const stageContent =
    stepIndex === 0 ? (
      <div className="space-y-2.5">
        <p className="text-[11px] leading-relaxed text-fg-muted">
          We sum the <strong className="text-fg">{scenario.label}</strong>{' '}
          non-pool holders ({excludedCount} LP / burn / exchange accounts excluded)
          and simulate dumping their combined tokens through Jupiter V2.
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="rounded-md border border-border bg-bg px-2.5 py-1.5">
            <span className="block text-[9px] font-semibold uppercase tracking-wider text-fg-subtle">
              Cohort Balance
            </span>
            <strong className="num font-mono text-xs text-fg">
              {formatTokenAmount(scenario.tokenAmountUi)} {symbol}
            </strong>
          </div>
          <div className="rounded-md border border-border bg-bg px-2.5 py-1.5">
            <span className="block text-[9px] font-semibold uppercase tracking-wider text-fg-subtle">
              Spot Value (V)
            </span>
            <strong className="num font-mono text-xs text-fg">
              {formatUsdValue(scenario.dumpValueAtSpotUsd)}
            </strong>
          </div>
          <div className="rounded-md border border-border bg-bg px-2.5 py-1.5">
            <span className="block text-[9px] font-semibold uppercase tracking-wider text-fg-subtle">
              Jupiter Dump Quote
            </span>
            <strong
              className={`num font-mono text-xs ${
                scenario.exhaustsLiquidity || !scenario.routeFound
                  ? 'text-loss'
                  : 'text-warn'
              }`}
            >
              {scenario.routeFound && !scenario.exhaustsLiquidity
                ? `${formatUsdValue(scenario.dumpProceedsUsd)} (${scenario.dumpImpactPct.toFixed(1)}% impact)`
                : 'Exhausts liquidity'}
            </strong>
          </div>
        </div>
        <p className="num overflow-x-auto whitespace-nowrap rounded-md border border-border/80 bg-bg px-2.5 py-1.5 font-mono text-[10px] text-fg-muted">
          V = {formatTokenAmount(scenario.tokenAmountUi)} × {formatSpotPrice(p0)} ={' '}
          <strong className="text-fg">{formatUsdValue(scenario.dumpValueAtSpotUsd)}</strong>
        </p>
      </div>
    ) : stepIndex === 1 ? (
      <div className="space-y-2.5">
        <p className="text-[11px] leading-relaxed text-fg-muted">
          We infer effective USD depth <code className="text-fg">y_eff</code> from the
          Jupiter impact (floored at half the primary pool reserve) and subtract what
          the cohort extracts to find remaining depth <code className="text-fg">y&apos;</code>.
        </p>

        <div className="space-y-2 rounded-md border border-border bg-bg p-2.5">
          <div>
            <div className="mb-1 flex items-center justify-between text-[10px]">
              <span className="text-fg-muted">Effective depth before (y_eff)</span>
              <span className="num font-mono font-bold text-gain">
                {formatUsdValue(scenario.effectiveDepthUsd)} (100%)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
              <div className="h-full w-full rounded-full bg-gain" />
            </div>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between text-[10px]">
              <span className="text-fg-muted">Depth remaining after (y&apos;)</span>
              <span className={`num font-mono font-bold ${tone.text}`}>
                {formatUsdValue(scenario.postDumpDepthUsd)} ({depthRemainingPct.toFixed(1)}%)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
              <motion.div
                initial={
                  isInstant
                    ? { width: `${Math.max(3, depthRemainingPct)}%` }
                    : { width: '100%' }
                }
                animate={{ width: `${Math.max(3, depthRemainingPct)}%` }}
                transition={{ duration: isInstant ? 0 : 0.65, ease: [0.22, 1, 0.36, 1] }}
                className={`h-full rounded-full ${tone.bar}`}
              />
            </div>
          </div>
        </div>

        <div className="num space-y-1 overflow-x-auto whitespace-nowrap rounded-md border border-border/80 bg-bg px-2.5 py-1.5 font-mono text-[10px] text-fg-muted">
          <p>
            {scenario.exhaustsLiquidity
              ? `y_eff = reserve / 2 = ${formatUsdValue(reserve)} / 2 = ${formatUsdValue(scenario.effectiveDepthUsd)}`
              : `y_eff = max(reserve/2, implied) = max(${formatUsdValue(reserve / 2)}, ${formatUsdValue(impliedDepth)}) = ${formatUsdValue(scenario.effectiveDepthUsd)}`}
          </p>
          <p>
            {scenario.exhaustsLiquidity
              ? `y' = 10% × y_eff = ${formatUsdValue(scenario.postDumpDepthUsd)} (liquidity floor)`
              : `y' = max(${formatUsdValue(scenario.effectiveDepthUsd)} − ${formatUsdValue(scenario.dumpProceedsUsd)}, 10% × y_eff) = ${formatUsdValue(scenario.postDumpDepthUsd)}`}
          </p>
        </div>
      </div>
    ) : stepIndex === 2 ? (
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="shrink-0 rounded-md border border-border bg-bg p-2">
          <ConstantProductCurveSvg
            postDumpPriceFactor={scenario.postDumpPriceFactor}
            depthRemainingPct={depthRemainingPct}
            toneStroke={tone.stroke}
            instant={isInstant}
          />
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-[11px] leading-relaxed text-fg-muted">
            In a constant-product AMM (<code className="text-fg">x · y = k</code>), spot
            price scales with the <strong className="text-fg">square</strong> of USD depth:
          </p>
          <div className="num space-y-1 overflow-x-auto whitespace-nowrap rounded-md border border-border/80 bg-bg px-2.5 py-1.5 font-mono text-[10px] text-fg-muted">
            <p>price factor = (y&apos; / y_eff)²</p>
            <p>
              = ({formatUsdValue(scenario.postDumpDepthUsd)} /{' '}
              {formatUsdValue(scenario.effectiveDepthUsd)})² ={' '}
              <strong className={tone.text}>
                {scenario.postDumpPriceFactor.toFixed(4)}
              </strong>
            </p>
          </div>
          <span
            className={`num inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${tone.badge}`}
          >
            Post-dump spot → {(scenario.postDumpPriceFactor * 100).toFixed(1)}% of current
          </span>
        </div>
      </div>
    ) : (
      <div className="space-y-2.5">
        <p className="text-[11px] leading-relaxed text-fg-muted">
          Your{' '}
          <strong className="num font-mono text-fg">
            {formatTokenAmount(traderTokens)} {symbol}
          </strong>{' '}
          now sells into the smaller pool <code className="text-fg">y&apos;</code> at{' '}
          <strong className="num font-mono text-fg">{formatUsdValue(valueAtNewPrice)}</strong>{' '}
          notional value, calibrated by{' '}
          <code className="text-fg">c = {scenario.calibrationFactor.toFixed(4)}</code> to match
          your real Jupiter route fees.
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-bg px-3 py-2">
          <div>
            <span className="block text-[9px] uppercase tracking-wider text-fg-subtle">
              Your Exit Now
            </span>
            <strong className="num font-mono text-sm text-gain">
              {formatUsdValue(scenario.baselineExitProceedsUsd)}
            </strong>
          </div>
          <ArrowRight className="h-4 w-4 text-fg-subtle" aria-hidden="true" />
          <div>
            <span className="block text-[9px] uppercase tracking-wider text-fg-subtle">
              Projected Exit After Dump
            </span>
            <strong className={`num font-mono text-sm ${tone.text}`}>
              {formatUsdValue(scenario.projectedExitProceedsUsd)}
            </strong>
          </div>
          <span
            className={`num rounded border px-2 py-0.5 font-mono text-xs font-bold ${tone.badge}`}
          >
            −{scenario.exitValueDropPct.toFixed(1)}%
          </span>
        </div>

        <p className="num overflow-x-auto whitespace-nowrap rounded-md border border-border/80 bg-bg px-2.5 py-1.5 font-mono text-[10px] text-fg-muted">
          exit = y&apos; × v / (y&apos; + v) × c ={' '}
          <strong className={tone.text}>
            {formatUsdValue(scenario.projectedExitProceedsUsd)}
          </strong>
        </p>
      </div>
    );

  return (
    <div
      data-testid="dump-pressure-inline-walkthrough"
      className="manga-panel shinobi-scroll-card mt-3 rounded-xl border-2 border-border bg-bg/90 p-3.5"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="hanko-stamp inline-flex h-5 w-5 items-center justify-center rounded-sm border border-accent bg-accent/12 font-display text-[10px] font-black text-accent-text"
          >
            術
          </span>
          <Sparkles className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
          <span className="font-display text-xs font-black uppercase tracking-wide text-fg">
            Shinobi Technique Scroll · Proof
          </span>
          <span className="headband-plate rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-bold text-fg-muted">
            {scenario.label}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {!isInstant ? (
            <button
              type="button"
              data-testid="dump-walkthrough-play"
              onClick={togglePlay}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-accent/45 bg-accent/10 px-2 text-[10px] font-semibold text-accent-text transition hover:bg-accent/20"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3 w-3" aria-hidden="true" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" aria-hidden="true" />
                  <span>Play</span>
                </>
              )}
            </button>
          ) : null}

          <button
            type="button"
            data-testid="dump-walkthrough-prev"
            aria-label="Previous walkthrough step"
            disabled={stepIndex === 0}
            onClick={() => selectStep(Math.max(0, stepIndex - 1))}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface text-fg-muted transition hover:text-fg disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="dump-walkthrough-next"
            aria-label="Next walkthrough step"
            disabled={stepIndex === TOTAL_STAGES - 1}
            onClick={() => selectStep(Math.min(TOTAL_STAGES - 1, stepIndex + 1))}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface text-fg-muted transition hover:text-fg disabled:opacity-40"
          >
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {onOpenFullSheet ? (
            <button
              type="button"
              onClick={onOpenFullSheet}
              className="ml-1 hidden rounded-md border border-border bg-surface px-2 py-1 text-[10px] font-semibold text-fg-muted transition hover:border-accent/50 hover:text-accent-text sm:inline-flex"
            >
              Full proof →
            </button>
          ) : null}
        </div>
      </div>

      {/* 4-Stage Pipeline Tabs */}
      <div
        role="tablist"
        aria-label="Dump pressure calculation steps"
        className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4"
      >
        {tabs.map((tab, idx) => {
          const active = idx === stepIndex;
          const passed = idx < stepIndex;
          return (
            <button
              key={tab.num}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`dump-walkthrough-tab-${idx}`}
              onClick={() => selectStep(idx)}
              className={`flex flex-col items-start rounded-lg border-2 px-2.5 py-1.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                active
                  ? 'border-accent bg-accent/15 text-fg'
                  : passed
                    ? 'border-gain/50 bg-gain/8 text-fg-muted hover:border-accent/60 hover:text-fg'
                    : 'border-border bg-surface/90 text-fg-muted hover:border-fg-subtle hover:text-fg'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-1 text-[10px] font-bold">
                <span className={active ? 'text-accent-text' : 'text-fg-subtle'}>
                  {tab.num} · {tab.title}
                </span>
                <span
                  aria-hidden="true"
                  className={`font-display text-[10px] font-black ${
                    active ? 'text-accent-text' : 'text-fg-subtle/70'
                  }`}
                >
                  {tab.kanji}
                </span>
              </div>
              <span className="num mt-0.5 truncate font-mono text-[10px] font-bold text-fg">
                {tab.metric}
              </span>
            </button>
          );
        })}
      </div>

      {/* Stage Content Canvas */}
      <div
        ref={stageRef}
        data-testid="dump-walkthrough-stage"
        data-step={stepIndex}
        className="shinobi-scroll-card mt-2.5 rounded-xl border-2 border-border bg-surface/95 p-3"
      >
        {isInstant ? (
          stageContent
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`step-${stepIndex}`}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
            >
              {stageContent}
            </motion.div>
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
