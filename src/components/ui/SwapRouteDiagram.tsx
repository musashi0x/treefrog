'use client';

import { AlertOctagon, ArrowRight, CheckCircle2, ExternalLink, Route } from 'lucide-react';
import { formatTokenBalance, formatUsdValue } from '@/lib/trace-utils';
import type { SwapRouteHop, TokenExitBreakdown } from '@/lib/types';

interface RouteStageVenue {
  ammKey?: string;
  dexLabel: string;
  percent: number;
}

interface RouteStage {
  key: string;
  inputMint: string;
  outputMint: string;
  outputSymbol?: string;
  venues: RouteStageVenue[];
}

export function groupRouteStages(hops: readonly SwapRouteHop[]): RouteStage[] {
  const stages: RouteStage[] = [];
  const stageIndexByKey = new Map<string, number>();

  for (const hop of hops) {
    const key = `${hop.inputMint}->${hop.outputMint}`;
    let stageIdx = stageIndexByKey.get(key);
    if (stageIdx === undefined) {
      stageIdx = stages.length;
      stageIndexByKey.set(key, stageIdx);
      stages.push({
        key,
        inputMint: hop.inputMint,
        outputMint: hop.outputMint,
        outputSymbol: hop.outputSymbol,
        venues: [],
      });
    }

    const stage = stages[stageIdx];
    const existingVenue =
      hop.ammKey !== undefined
        ? stage.venues.find(
            (v) => v.ammKey === hop.ammKey && v.dexLabel === hop.dexLabel,
          )
        : undefined;

    if (existingVenue) {
      existingVenue.percent += hop.percent;
    } else {
      stage.venues.push({
        ammKey: hop.ammKey,
        dexLabel: hop.dexLabel,
        percent: hop.percent,
      });
    }
  }

  return stages;
}

function HopConnector() {
  return (
    <span
      className="inline-flex items-center gap-0.5 text-accent-text"
      aria-hidden="true"
    >
      <span className="h-0.5 w-3 bg-accent/60" />
      <ArrowRight className="h-3.5 w-3.5 text-accent-text" />
    </span>
  );
}

export function SwapRouteDiagram({
  token,
  compact = false,
  displayOutUsd,
}: {
  token: TokenExitBreakdown;
  compact?: boolean;
  displayOutUsd?: number;
}) {
  const trace = token.quoteTrace;
  const isTrapped =
    token.status === 'ILLIQUID_TRAPPED' ||
    !token.routeFound ||
    token.priceImpactPct > 0.95;

  if (trace?.source === 'usdc_direct') {
    return (
      <div
        data-testid="swap-route-diagram"
        className="shinobi-scroll-card flex flex-wrap items-center gap-2 rounded-xl border-2 border-gain/55 bg-gain/8 px-3 py-2 text-xs"
      >
        <span
          aria-hidden="true"
          className="hanko-stamp inline-flex h-4 w-4 items-center justify-center rounded-sm border border-gain font-display text-[9px] font-black text-gain"
        >
          安
        </span>
        <CheckCircle2 className="h-4 w-4 shrink-0 text-gain" aria-hidden="true" />
        <span className="font-display font-bold text-gain">Direct Cash Asset (USDC)</span>
        <span className="text-fg-muted">
          — Held 1:1 in USD Coin, no swap route or slippage required.
        </span>
      </div>
    );
  }

  if (isTrapped || trace?.source === 'none') {
    return (
      <div
        data-testid="swap-route-diagram"
        className="explosive-tag flex flex-wrap items-center gap-2 rounded-xl border-2 border-dashed border-loss bg-loss/8 px-3 py-2.5 text-xs"
      >
        <span
          aria-hidden="true"
          className="hanko-stamp inline-flex h-5 w-5 items-center justify-center rounded-sm border border-loss font-display text-[10px] font-black text-loss"
        >
          罠
        </span>
        <span className="rounded border-2 border-border bg-surface px-2 py-0.5 font-bold text-fg">
          {formatTokenBalance(token.uiBalance)} {token.symbol}
        </span>
        <span className="inline-flex items-center gap-1 text-loss">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-loss" />
          <AlertOctagon className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="font-display font-bold">No Liquid Route (&gt;95% impact)</span>
          <span className="h-0.5 w-4 border-t-2 border-dashed border-loss" />
        </span>
        <span className="num rounded border-2 border-loss bg-loss/15 px-2 py-0.5 font-bold text-loss">
          $0 Real Exit
        </span>
      </div>
    );
  }

  const hops = trace?.hops ?? [];
  const stages = groupRouteStages(hops);
  const totalVenues = stages.reduce((sum, s) => sum + s.venues.length, 0);
  const hasSplitStage = stages.some((s) => s.venues.length > 1);
  const targetSymbol = trace?.outputSymbol ?? 'USDC';
  const effectiveOutUsd =
    displayOutUsd !== undefined && Number.isFinite(displayOutUsd)
      ? displayOutUsd
      : token.realExitValueUsd;

  return (
    <div
      data-testid="swap-route-diagram"
      className={`manga-panel shinobi-scroll-card rounded-xl border-2 border-border bg-surface ${
        compact ? 'px-2.5 py-2' : 'px-3.5 py-3'
      } text-xs`}
    >
      <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-fg-subtle">
        <span className="inline-flex items-center gap-1.5 font-display font-bold uppercase tracking-wide text-fg">
          <span
            aria-hidden="true"
            className="hanko-stamp inline-flex h-4 w-4 items-center justify-center rounded-sm border border-accent/60 bg-accent/10 text-[9px] font-black text-accent-text"
          >
            路
          </span>
          <Route className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
          Jutsu Route Trace · Jupiter Swap V2
        </span>
        <span className="num rounded border border-border bg-bg px-1.5 py-0.5 font-mono text-[10px] font-semibold text-fg-muted">
          {stages.length > 0
            ? `${stages.length} hop${stages.length === 1 ? '' : 's'}${hasSplitStage ? ` · ${totalVenues} venues` : ''}`
            : 'Best routed path'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="num rounded-lg border-2 border-border bg-bg px-2.5 py-1 font-bold text-fg">
          {formatTokenBalance(token.uiBalance)} {token.symbol}
        </span>

        {stages.length > 0 ? (
          stages.map((stage, stageIdx) => (
            <span
              key={`${stage.key}-${stageIdx}`}
              className="inline-flex flex-wrap items-center gap-1.5"
            >
              <HopConnector />
              {stage.venues.length === 1 ? (
                (() => {
                  const venue = stage.venues[0];
                  const roundedPct = Math.round(venue.percent);
                  return (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-accent/40 bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent-text shadow-xs shadow-accent/5">
                      <span>{venue.dexLabel}</span>
                      {roundedPct < 100 ? (
                        <span className="num text-[10px] opacity-80">
                          ({roundedPct}%)
                        </span>
                      ) : null}
                      {venue.ammKey ? (
                        <a
                          href={`https://solscan.io/account/${encodeURIComponent(venue.ammKey)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`View ${venue.dexLabel} pool on Solscan`}
                          className="text-accent-text/80 transition hover:text-accent-text"
                        >
                          <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                        </a>
                      ) : null}
                    </span>
                  );
                })()
              ) : (
                <span
                  data-testid={`route-split-stage-${stageIdx}`}
                  className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent-text shadow-xs shadow-accent/5"
                >
                  {stage.venues.map((venue, vIdx) => (
                    <span
                      key={`${venue.dexLabel}-${venue.ammKey ?? vIdx}`}
                      className="inline-flex items-center gap-1"
                    >
                      {vIdx > 0 ? (
                        <span className="text-accent-text/60" aria-hidden="true">
                          ·
                        </span>
                      ) : null}
                      <span>{venue.dexLabel}</span>
                      <span className="num text-[10px] opacity-85">
                        {Math.round(venue.percent)}%
                      </span>
                      {venue.ammKey ? (
                        <a
                          href={`https://solscan.io/account/${encodeURIComponent(venue.ammKey)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`View ${venue.dexLabel} pool on Solscan`}
                          className="text-accent-text/80 transition hover:text-accent-text"
                        >
                          <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                        </a>
                      ) : null}
                    </span>
                  ))}
                </span>
              )}
              {stageIdx < stages.length - 1 ? (
                <>
                  <HopConnector />
                  <span
                    data-testid={`route-intermediate-${stageIdx}`}
                    className="rounded-lg border border-border bg-surface-2 px-2 py-1 font-mono text-[11px] font-medium text-fg-muted"
                  >
                    {stage.outputSymbol ?? 'SOL'}
                  </span>
                </>
              ) : null}
            </span>
          ))
        ) : (
          <>
            <HopConnector />
            <span className="rounded-lg border border-accent/40 bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent-text shadow-xs shadow-accent/5">
              {token.primaryPool?.dex
                ? `${token.primaryPool.dex} via Jupiter V2`
                : 'Jupiter V2 Aggregator'}
            </span>
          </>
        )}

        <HopConnector />
        <span
          data-testid="swap-route-output-usd"
          className="num rounded-lg border-2 border-gain/70 bg-gain/12 px-2.5 py-1 font-bold text-gain"
        >
          {formatUsdValue(effectiveOutUsd)} ({targetSymbol})
        </span>
      </div>
    </div>
  );
}
