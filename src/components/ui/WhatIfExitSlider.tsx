'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Droplets,
  ShieldAlert,
  SlidersHorizontal,
  Split,
} from 'lucide-react';
import { TRAP_VERDICT_NAMES } from '@/lib/copy';
import { computeLpDrainStressScenario } from '@/lib/lp-drain-stress';
import {
  formatCompactUsd,
  formatTokenBalance,
  formatUsdValue,
  simulateWhatIfExit,
} from '@/lib/trace-utils';
import type {
  ExitCurvePoint,
  LpDrainStressSummary,
  RoundTripQuotePoint,
  TokenExitBreakdown,
} from '@/lib/types';

const PRESET_PCTS = [10, 25, 50, 75, 100] as const;

export interface WhatIfExitSliderProps {
  token: TokenExitBreakdown;
  curve?: ExitCurvePoint[];
  onOpenSmartSplit?: () => void;
}

export function WhatIfExitSlider({
  token,
  curve,
  onOpenSmartSplit,
}: WhatIfExitSliderProps) {
  const [sellPct, setSellPct] = useState<number>(25);

  const sim = useMemo(
    () => simulateWhatIfExit(token, sellPct, curve),
    [token, sellPct, curve],
  );

  const impactPct = sim.priceImpactPct * 100;
  const severity: 'loss' | 'warn' | 'gain' =
    sim.isTrapped || impactPct >= 20
      ? 'loss'
      : impactPct >= 5
        ? 'warn'
        : 'gain';
  const impactTone =
    severity === 'loss'
      ? 'text-loss'
      : severity === 'warn'
        ? 'text-warn'
        : 'text-gain';
  const severityColorVar =
    severity === 'loss'
      ? 'var(--color-loss)'
      : severity === 'warn'
        ? 'var(--color-warn)'
        : 'var(--color-gain)';
  const severityTrackGradient =
    severity === 'loss'
      ? 'linear-gradient(90deg, var(--color-gain) 0%, var(--color-warn) 45%, var(--color-loss) 100%)'
      : severity === 'warn'
        ? 'linear-gradient(90deg, var(--color-gain) 0%, var(--color-warn) 100%)'
        : 'linear-gradient(90deg, var(--color-gain) 0%, var(--color-accent) 100%)';
  const pillActiveClass =
    severity === 'loss'
      ? 'border-loss/60 bg-loss/15 text-loss shadow-xs shadow-loss/15'
      : severity === 'warn'
        ? 'border-warn/60 bg-warn/15 text-warn shadow-xs shadow-warn/15'
        : 'border-accent bg-accent/15 text-accent-text shadow-xs shadow-accent/15';
  const fillPct = Math.min(100, Math.max(0, ((sellPct - 10) / 90) * 100));

  return (
    <div
      data-testid="what-if-simulator"
      className="manga-panel shinobi-scroll-card rounded-xl border-2 border-border bg-surface p-3.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-display font-black uppercase tracking-wide text-fg">
          <span
            aria-hidden="true"
            className="hanko-stamp inline-flex h-5 w-5 items-center justify-center rounded-sm border border-accent bg-accent/12 text-[10px] font-black text-accent-text"
          >
            術
          </span>
          <SlidersHorizontal className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
          <span>Shadow Split &ldquo;What-If&rdquo; Exit Simulator</span>
        </div>
        <span
          className={`num rounded border-2 px-2 py-0.5 text-[11px] font-bold ${pillActiveClass}`}
        >
          Selling {sim.sellPct}% of bag
        </span>
      </div>

      <p className="mt-1 text-[11px] text-fg-muted">
        Drag the slider to see how selling smaller chunks shrinks pool slippage and keeps more cash.
      </p>

      {/* Custom Severity-Colored Slider + Preset Pills */}
      <div className="mt-3.5 space-y-2.5">
        <div className="relative flex h-6 items-center">
          {/* Visual track */}
          <div className="pointer-events-none relative h-2.5 w-full overflow-hidden rounded-full border border-border/80 bg-bg">
            <div
              data-testid="what-if-track-fill"
              className="h-full rounded-full transition-[width] duration-100"
              style={{
                width: `${fillPct}%`,
                background: severityTrackGradient,
              }}
            />
            {/* Subtle tick marks for 25%, 50%, 75% */}
            {[25, 50, 75].map((tick) => {
              const tickLeft = ((tick - 10) / 90) * 100;
              return (
                <span
                  key={tick}
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-px bg-bg/60"
                  style={{ left: `${tickLeft}%` }}
                />
              );
            })}
          </div>

          {/* Native accessible range input layered on top */}
          <input
            type="range"
            min={10}
            max={100}
            step={5}
            value={sellPct}
            onChange={(e) => setSellPct(Number(e.target.value))}
            aria-label={`Simulate selling percentage of ${token.symbol}`}
            data-testid="what-if-range"
            className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
          />

          {/* Visual chakra kunai-diamond thumb aligned with fillPct */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 z-0 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 bg-bg shadow-md transition-transform peer-hover:scale-110 peer-focus-visible:ring-2 peer-focus-visible:ring-accent/70"
            style={{
              left: `calc(8px + (100% - 16px) * ${fillPct / 100})`,
              borderColor: severityColorVar,
              boxShadow: `0 0 12px color-mix(in srgb, ${severityColorVar} 60%, transparent)`,
            }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap gap-1.5">
            {PRESET_PCTS.map((pct) => (
              <button
                key={pct}
                type="button"
                aria-pressed={sellPct === pct}
                onClick={() => setSellPct(pct)}
                className={`num rounded-md border px-2.5 py-0.5 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                  sellPct === pct
                    ? pillActiveClass
                    : 'border-border bg-bg text-fg-muted hover:border-fg-subtle hover:text-fg'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
          {curve && curve.length >= 2 ? (
            <span className="text-[10px] text-gain">
              Backed by live Jupiter multi-size quotes
            </span>
          ) : (
            <span className="text-[10px] text-fg-subtle">
              Estimated via AMM depth curve
            </span>
          )}
        </div>
      </div>

      {/* Simulation Readouts */}
      <div className="mt-3 grid gap-2 sm:grid-cols-4">
        <div className="rounded-md border border-border bg-bg px-2.5 py-2">
          <span className="text-[10px] uppercase tracking-wider text-fg-subtle">
            Chunk Size
          </span>
          <strong className="num mt-0.5 block text-fg">
            {formatTokenBalance(sim.tokensToSell)} {token.symbol}
          </strong>
          <span className="num text-[10px] text-fg-muted">
            {formatUsdValue(sim.chunkPaperUsd)} paper
          </span>
        </div>

        <div className="rounded-md border border-border bg-bg px-2.5 py-2">
          <span className="text-[10px] uppercase tracking-wider text-fg-subtle">
            Est. Cash Out
          </span>
          <strong className="num mt-0.5 block text-gain" data-testid="what-if-cash-out">
            {sim.isTrapped ? '$0 (Trapped)' : formatUsdValue(sim.expectedCashUsd)}
          </strong>
          <span className="num text-[10px] text-fg-muted">
            {sim.isTrapped ? 'No route' : `-${formatUsdValue(sim.slippageLossUsd)} slippage`}
          </span>
        </div>

        <div className="rounded-md border border-border bg-bg px-2.5 py-2">
          <span className="text-[10px] uppercase tracking-wider text-fg-subtle">
            Est. Price Impact
          </span>
          <strong className={`num mt-0.5 block ${impactTone}`} data-testid="what-if-impact">
            {sim.isTrapped ? '>95%' : `${impactPct.toFixed(1)}%`}
          </strong>
          <span className="text-[10px] text-fg-muted">
            vs {(token.priceImpactPct * 100).toFixed(1)}% at 100%
          </span>
        </div>

        <div className="rounded-md border border-border bg-bg px-2.5 py-2">
          <span className="text-[10px] uppercase tracking-wider text-fg-subtle">
            If Split This Way
          </span>
          <strong
            className={`num mt-0.5 block ${
              sim.savedVsDumpUsd > 0 ? 'text-accent-text' : 'text-fg-muted'
            }`}
            data-testid="what-if-savings"
          >
            {sim.savedVsDumpUsd > 0
              ? `+${formatUsdValue(sim.savedVsDumpUsd)} saved`
              : 'Baseline'}
          </strong>
          <span className="num text-[10px] text-fg-muted">
            {sim.isTrapped
              ? 'Blocked'
              : `~${formatUsdValue(sim.equivalentFullExitUsd)} total exit`}
          </span>
        </div>
      </div>

      {onOpenSmartSplit && !sim.isTrapped ? (
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={onOpenSmartSplit}
            aria-label="Compare 1x / 4x / 10x in Smart Split"
            title="Compare 1x / 4x / 10x in Smart Split"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-accent/50 bg-accent/15 text-accent-text transition hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <Split className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}

const LP_DRAIN_PRESETS = [0, 25, 50, 75] as const;

export interface LpDrainStressTesterProps {
  symbol: string;
  positionUsd: number;
  quote: RoundTripQuotePoint;
  stressSummary: LpDrainStressSummary;
  initialDrainPct?: number;
}

export function LpDrainStressTester({
  symbol,
  positionUsd,
  quote,
  stressSummary,
  initialDrainPct = 50,
}: LpDrainStressTesterProps) {
  const [drainPct, setDrainPct] = useState<number>(initialDrainPct);

  const scenario = useMemo(
    () =>
      computeLpDrainStressScenario({
        positionUsd,
        baselineReserveUsd: stressSummary.baselineReserveUsd,
        baselineExitImpactPct: quote.exitImpactPct,
        baselineProceedsUsd: quote.roundTripProceedsUsd,
        baselineRoundTripLossPct: quote.roundTripLossPct,
        baselineTrapped: quote.trapped,
        drainPct,
      }),
    [
      positionUsd,
      stressSummary.baselineReserveUsd,
      quote.exitImpactPct,
      quote.roundTripProceedsUsd,
      quote.roundTripLossPct,
      quote.trapped,
      drainPct,
    ],
  );

  if (!stressSummary.available || stressSummary.baselineReserveUsd <= 0) {
    return (
      <div
        data-testid="lp-drain-stress-unavailable"
        className="manga-panel shinobi-scroll-card flex h-full flex-col justify-between rounded-xl border-2 border-border bg-surface p-4 text-xs sm:p-5"
      >
        <div className="flex items-center gap-2 font-display font-black uppercase tracking-wide text-fg">
          <span
            aria-hidden="true"
            className="hanko-stamp inline-flex h-5 w-5 items-center justify-center rounded-sm border border-border text-[10px] font-black text-fg-subtle"
          >
            封
          </span>
          <Droplets className="h-4 w-4 text-fg-subtle" aria-hidden="true" />
          <span>Chakra Drain Stress Test</span>
        </div>
        <div className="mt-2 space-y-1 rounded-lg border border-border bg-bg px-3 py-2.5 text-fg-muted">
          <p className="font-medium text-fg">
            Pool depth unavailable for stress test
          </p>
          {stressSummary.unavailableReason &&
          stressSummary.unavailableReason !==
            'Pool depth unavailable for stress test' ? (
            <p className="text-[11px] text-fg-subtle">
              {stressSummary.unavailableReason}
            </p>
          ) : null}
        </div>
      </div>
    );
  }

  const severity: 'loss' | 'warn' | 'gain' =
    scenario.becomesTrapped || scenario.verdict === 'HIGH_RISK'
      ? 'loss'
      : scenario.verdict === 'CAUTION'
        ? 'warn'
        : 'gain';

  const severityColorVar =
    severity === 'loss'
      ? 'var(--color-loss)'
      : severity === 'warn'
        ? 'var(--color-warn)'
        : 'var(--color-gain)';

  const severityBadgeClass =
    severity === 'loss'
      ? 'hanko-stamp explosive-tag border-loss bg-loss/15 text-loss'
      : severity === 'warn'
        ? 'hanko-stamp border-warn/70 bg-warn/15 text-warn'
        : 'hanko-stamp border-gain/70 bg-gain/15 text-gain';

  const fillPct = Math.min(100, Math.max(0, (drainPct / 90) * 100));

  return (
    <div
      data-testid="lp-drain-stress-tester"
      className="manga-panel shinobi-scroll-card manga-halftone flex h-full flex-col justify-between rounded-xl border-2 border-border bg-surface p-4 text-xs sm:p-5"
    >
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              aria-hidden="true"
              className="hanko-stamp inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border border-warn bg-warn/15 font-display text-xs font-black text-warn"
            >
              封
            </span>
            <Droplets className="h-4 w-4 shrink-0 text-warn" aria-hidden="true" />
            <h3 className="font-display text-sm font-black uppercase tracking-wide text-fg">
              Chakra Drain Stress Test
            </h3>
          </div>
          <span
            data-testid="lp-drain-verdict-badge"
            className={`num inline-flex shrink-0 items-center gap-1 rounded-md border-2 px-2 py-0.5 text-[11px] font-bold ${severityBadgeClass}`}
          >
            {scenario.becomesTrapped ? (
              <ShieldAlert className="h-3 w-3" aria-hidden="true" />
            ) : null}
            {drainPct}% LP Drained · {TRAP_VERDICT_NAMES[scenario.verdict]}
          </span>
        </div>

        <p className="mt-1 text-xs text-fg-muted">
          What if{' '}
          <strong className="num font-mono text-fg">{drainPct}%</strong> of{' '}
          {symbol}&apos;s primary pool liquidity disappears while you hold a{' '}
          <strong className="num font-mono text-fg">
            {formatUsdValue(positionUsd)}
          </strong>{' '}
          position?
        </p>

        {/* Slider + Preset Pills */}
        <div className="mt-4 space-y-2.5">
          <div className="relative flex h-6 items-center">
            <div className="pointer-events-none relative h-2.5 w-full overflow-hidden rounded-full border border-border/80 bg-bg">
              <div
                data-testid="lp-drain-track-fill"
                className="h-full rounded-full transition-[width] duration-100"
                style={{
                  width:
                    fillPct === 0
                      ? '0%'
                      : fillPct === 100
                        ? '100%'
                        : `calc(8px + (100% - 16px) * ${fillPct / 100})`,
                  background:
                    'linear-gradient(90deg, var(--color-gain) 0%, var(--color-warn) 45%, var(--color-loss) 100%)',
                }}
              />
              {[25, 50, 75].map((tick) => (
                <span
                  key={tick}
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-px bg-bg/65"
                  style={{
                    left: `calc(8px + (100% - 16px) * ${tick / 90})`,
                  }}
                />
              ))}
            </div>

            <input
              type="range"
              min={0}
              max={90}
              step={1}
              value={drainPct}
              onChange={(e) => setDrainPct(Number(e.target.value))}
              aria-label={`Simulate LP liquidity drain percentage for ${symbol}`}
              data-testid="lp-drain-range"
              className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
            />

            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 z-0 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 bg-bg shadow-md transition-transform peer-hover:scale-110 peer-focus-visible:ring-2 peer-focus-visible:ring-accent/70"
              style={{
                left: `calc(8px + (100% - 16px) * ${fillPct / 100})`,
                borderColor: severityColorVar,
                boxShadow: `0 0 12px color-mix(in srgb, ${severityColorVar} 60%, transparent)`,
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {LP_DRAIN_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  data-testid={`lp-drain-preset-${preset}`}
                  aria-pressed={drainPct === preset}
                  onClick={() => setDrainPct(preset)}
                  className={`num rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                    drainPct === preset
                      ? severityBadgeClass
                      : 'border-border bg-bg text-fg-muted hover:border-fg-subtle hover:text-fg'
                  }`}
                >
                  {preset === 0 ? '0% (Now)' : `-${preset}% LP`}
                </button>
              ))}
            </div>

            <span className="text-[10px] text-fg-subtle">
              Instant AMM constant-product model · anchored to live Jupiter + CoinGecko depth
            </span>
          </div>
        </div>
      </div>

      {/* Metrics Grid + Alert */}
      <div className="mt-4">
        <div className="grid grid-cols-2 gap-2.5">
          <div className="min-w-0 rounded-lg border border-border bg-bg px-3 py-2.5">
            <span className="block text-[10px] uppercase tracking-wider text-fg-subtle">
              Post-Drain Reserve
            </span>
            <strong
              data-testid="lp-drain-post-reserve"
              className="num mt-0.5 block break-words font-mono text-sm font-bold text-fg"
            >
              {formatCompactUsd(scenario.postDrainReserveUsd)}
            </strong>
            <span className="num block text-[10px] text-fg-muted">
              from {formatCompactUsd(scenario.baselineReserveUsd)}
            </span>
          </div>

          <div className="min-w-0 rounded-lg border border-border bg-bg px-3 py-2.5">
            <span className="block text-[10px] uppercase tracking-wider text-fg-subtle">
              Projected Exit Proceeds
            </span>
            <strong
              data-testid="lp-drain-proceeds"
              className={`num mt-0.5 block break-words font-mono text-sm font-bold ${
                scenario.becomesTrapped ? 'text-loss' : 'text-gain'
              }`}
            >
              {scenario.becomesTrapped
                ? '$0 (Trapped)'
                : formatUsdValue(scenario.projectedProceedsUsd)}
            </strong>
            <span className="num block text-[10px] text-fg-muted">
              vs {formatUsdValue(quote.roundTripProceedsUsd)} now
            </span>
          </div>

          <div className="min-w-0 rounded-lg border border-border bg-bg px-3 py-2.5">
            <span className="block text-[10px] uppercase tracking-wider text-fg-subtle">
              Projected Round-Trip Cost
            </span>
            <strong
              data-testid="lp-drain-loss-pct"
              className={`num mt-0.5 block break-words font-mono text-sm font-bold ${
                severity === 'loss'
                  ? 'text-loss'
                  : severity === 'warn'
                    ? 'text-warn'
                    : 'text-gain'
              }`}
            >
              {scenario.becomesTrapped
                ? '100% (Trapped)'
                : `${scenario.projectedRoundTripLossPct.toFixed(1)}%`}
            </strong>
            <span className="num block text-[10px] text-fg-muted">
              -{formatUsdValue(scenario.projectedRoundTripLossUsd)} total loss
            </span>
          </div>

          <div className="min-w-0 rounded-lg border border-border bg-bg px-3 py-2.5">
            <span className="block text-[10px] uppercase tracking-wider text-fg-subtle">
              Extra Exit Slippage
            </span>
            <strong
              data-testid="lp-drain-extra-slippage"
              className={`num mt-0.5 block break-words font-mono text-sm font-bold ${
                scenario.additionalSlippagePct >= 10
                  ? 'text-loss'
                  : scenario.additionalSlippagePct > 0
                    ? 'text-warn'
                    : 'text-fg-muted'
              }`}
            >
              +{scenario.additionalSlippagePct.toFixed(1)}%
            </strong>
            <span className="num block text-[10px] text-fg-muted">
              Exit impact {scenario.projectedExitImpactPct.toFixed(1)}%
            </span>
          </div>
        </div>

        {/* Warning banner when stressed into High Impact or Trapped */}
        {scenario.becomesTrapped || scenario.becomesHighImpact ? (
          <div
            data-testid="lp-drain-stress-alert"
            role="status"
            className={`mt-3 flex items-start gap-2 rounded-lg border-2 px-3 py-2 text-xs font-medium ${
              scenario.becomesTrapped
                ? 'explosive-tag border-loss bg-loss/12 text-loss'
                : 'border-warn bg-warn/12 text-warn'
            }`}
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {scenario.becomesTrapped
                ? `At -${drainPct}% LP, your ${formatUsdValue(positionUsd)} position becomes effectively trapped (>95% exit impact). Reduce entry size below Max Safe Buy.`
                : `At -${drainPct}% LP, round-trip loss escalates to ${scenario.projectedRoundTripLossPct.toFixed(1)}% (High Impact). Consider a smaller entry or Split Entry.`}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
