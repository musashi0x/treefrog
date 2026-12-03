'use client';

import { useMemo, useState } from 'react';
import { Scissors, SlidersHorizontal } from 'lucide-react';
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
  const impactTone =
    sim.isTrapped || impactPct >= 20
      ? 'text-loss'
      : impactPct >= 5
        ? 'text-warn'
        : 'text-gain';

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
        <span className="num rounded border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent">
          Selling {sim.sellPct}% of bag
        </span>
      </div>

      <p className="mt-1 text-[11px] text-fg-muted">
        Drag the slider to see how selling smaller chunks shrinks pool slippage and keeps more cash.
      </p>

      {/* Slider + Preset Pills */}
      <div className="mt-3 space-y-2">
        <input
          type="range"
          min={10}
          max={100}
          step={5}
          value={sellPct}
          onChange={(e) => setSellPct(Number(e.target.value))}
          aria-label={`Simulate selling percentage of ${token.symbol}`}
          data-testid="what-if-range"
          className="h-2 w-full cursor-pointer accent-[var(--color-accent)]"
        />

        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap gap-1.5">
            {PRESET_PCTS.map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => setSellPct(pct)}
                className={`num rounded border px-2 py-0.5 text-[11px] font-medium transition ${
                  sellPct === pct
                    ? 'border-accent bg-accent/15 text-accent'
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
            className="inline-flex items-center gap-1.5 rounded-md border border-accent/50 bg-accent/15 px-3 py-1.5 text-xs font-semibold text-accent transition hover:bg-accent/25"
          >
            <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
            Compare 1x / 4x / 10x in Smart Split
          </button>
        </div>
      ) : null}
    </div>
  );
}
