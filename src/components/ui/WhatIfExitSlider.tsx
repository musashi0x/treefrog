'use client';

import { useMemo, useState } from 'react';
import { SlidersHorizontal, Split } from 'lucide-react';
import {
  formatTokenBalance,
  formatUsdValue,
  simulateWhatIfExit,
} from '@/lib/trace-utils';
import type { ExitCurvePoint, TokenExitBreakdown } from '@/lib/types';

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
        : 'border-accent bg-accent/15 text-accent shadow-xs shadow-accent/15';
  const fillPct = Math.min(100, Math.max(0, ((sellPct - 10) / 90) * 100));

  return (
    <div
      data-testid="what-if-simulator"
      className="rounded-lg border border-border bg-surface p-3.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-display font-semibold text-fg">
          <SlidersHorizontal className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          <span>Interactive &ldquo;What-If&rdquo; Sell Size Simulator</span>
        </div>
        <span
          className={`num rounded border px-2 py-0.5 text-[11px] font-semibold ${pillActiveClass}`}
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

          {/* Visual thumb aligned with fillPct */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 z-0 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-bg shadow-md transition-transform peer-hover:scale-110 peer-focus-visible:ring-2 peer-focus-visible:ring-accent/70"
            style={{
              left: `${fillPct}%`,
              borderColor: severityColorVar,
              boxShadow: `0 0 10px color-mix(in srgb, ${severityColorVar} 45%, transparent)`,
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
              sim.savedVsDumpUsd > 0 ? 'text-accent' : 'text-fg-muted'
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
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-accent/50 bg-accent/15 text-accent transition hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <Split className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
