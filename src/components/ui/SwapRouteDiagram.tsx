'use client';

import { AlertOctagon, ArrowRight, CheckCircle2, ExternalLink, Route } from 'lucide-react';
import { formatTokenBalance, formatUsdValue } from '@/lib/trace-utils';
import type { TokenExitBreakdown } from '@/lib/types';

export function SwapRouteDiagram({
  token,
  compact = false,
}: {
  token: TokenExitBreakdown;
  compact?: boolean;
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
        className="flex flex-wrap items-center gap-2 rounded-lg border border-gain/35 bg-gain/5 px-3 py-2 text-xs"
      >
        <CheckCircle2 className="h-4 w-4 shrink-0 text-gain" aria-hidden="true" />
        <span className="font-semibold text-gain">Direct Cash Asset (USDC)</span>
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
        className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-loss/50 bg-loss/5 px-3 py-2.5 text-xs"
      >
        <span className="rounded border border-border bg-surface px-2 py-0.5 font-semibold text-fg">
          {formatTokenBalance(token.uiBalance)} {token.symbol}
        </span>
        <span className="inline-flex items-center gap-1 text-loss">
          <span className="h-px w-4 border-t border-dashed border-loss" />
          <AlertOctagon className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="font-semibold">No Liquid Route (&gt;95% impact)</span>
          <span className="h-px w-4 border-t border-dashed border-loss" />
        </span>
        <span className="num rounded border border-loss/40 bg-loss/10 px-2 py-0.5 font-semibold text-loss">
          $0 Real Exit
        </span>
      </div>
    );
  }

  const hops = trace?.hops ?? [];
  const targetSymbol = trace?.outputSymbol ?? 'USDC';

  return (
    <div
      data-testid="swap-route-diagram"
      className={`rounded-lg border border-border bg-surface ${
        compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
      } text-xs`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-fg-subtle">
        <span className="inline-flex items-center gap-1.5 font-medium text-fg-muted">
          <Route className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          Jupiter Swap V2 Exit Path
        </span>
        <span className="num">
          {hops.length > 0
            ? `${hops.length} hop${hops.length === 1 ? '' : 's'}`
            : 'Best routed path'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="num rounded-md border border-border bg-bg px-2 py-1 font-semibold text-fg">
          {formatTokenBalance(token.uiBalance)} {token.symbol}
        </span>

        {hops.length > 0 ? (
          hops.map((hop, idx) => (
            <span
              key={`${hop.dexLabel}-${hop.inputMint}-${hop.outputMint}-${idx}`}
              className="inline-flex flex-wrap items-center gap-1.5"
            >
              <ArrowRight className="h-3.5 w-3.5 text-fg-subtle" aria-hidden="true" />
              <span className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-1 text-[11px] font-medium text-accent">
                <span>{hop.dexLabel}</span>
                {hop.percent < 100 ? (
                  <span className="num text-[10px] opacity-80">
                    ({hop.percent}%)
                  </span>
                ) : null}
                {hop.ammKey ? (
                  <a
                    href={`https://solscan.io/account/${encodeURIComponent(hop.ammKey)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`View ${hop.dexLabel} pool on Solscan`}
                    className="text-accent/80 hover:text-accent"
                  >
                    <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                  </a>
                ) : null}
              </span>
              {idx < hops.length - 1 ? (
                <>
                  <ArrowRight className="h-3.5 w-3.5 text-fg-subtle" aria-hidden="true" />
                  <span className="rounded-md border border-border bg-surface-2 px-2 py-1 font-mono text-[11px] text-fg-muted">
                    {hop.outputSymbol ?? 'SOL'}
                  </span>
                </>
              ) : null}
            </span>
          ))
        ) : (
          <>
            <ArrowRight className="h-3.5 w-3.5 text-fg-subtle" aria-hidden="true" />
            <span className="rounded-md border border-accent/40 bg-accent/10 px-2 py-1 text-[11px] font-medium text-accent">
              {token.primaryPool?.dex
                ? `${token.primaryPool.dex} via Jupiter V2`
                : 'Jupiter V2 Aggregator'}
            </span>
          </>
        )}

        <ArrowRight className="h-3.5 w-3.5 text-fg-subtle" aria-hidden="true" />
        <span className="num rounded-md border border-gain/40 bg-gain/10 px-2 py-1 font-semibold text-gain">
          {formatUsdValue(token.realExitValueUsd)} ({targetSymbol})
        </span>
      </div>
    </div>
  );
}
