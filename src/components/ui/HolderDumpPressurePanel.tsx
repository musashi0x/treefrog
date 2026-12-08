'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, Info, RefreshCw, Users } from 'lucide-react';
import { Address } from '@/components/ui/Address';
import { CountUp } from '@/components/ui/CountUp';
import { DumpPressureWalkthrough } from '@/components/ui/DumpPressureWalkthrough';
import { SpotlightCard } from '@/components/ui/SpotlightCard';
import { formatUsdValue } from '@/lib/trace-utils';
import {
  DUMP_COHORT_LABELS,
  DUMP_COHORT_ORDER,
  type DumpCohortId,
  type DumpPressureResponse,
} from '@/lib/types';

export type HolderDumpPressureState =
  | { status: 'loading' }
  | { status: 'error'; message?: string }
  | { status: 'ready'; data: DumpPressureResponse };

export interface HolderDumpPressurePanelProps {
  symbol: string;
  state: HolderDumpPressureState;
  onOpenWalkthrough?: (cohortId: DumpCohortId) => void;
  onRetry?: () => void;
  defaultCohort?: DumpCohortId;
}

function severityFor(dropPct: number): 'loss' | 'warn' | 'gain' {
  if (dropPct >= 50) return 'loss';
  if (dropPct >= 25) return 'warn';
  return 'gain';
}

const SEVERITY_TEXT = { loss: 'text-loss', warn: 'text-warn', gain: 'text-gain' } as const;
const SEVERITY_BADGE = {
  loss: 'hanko-stamp explosive-tag border-loss bg-loss/15 text-loss',
  warn: 'hanko-stamp border-warn/70 bg-warn/15 text-warn',
  gain: 'hanko-stamp border-gain/70 bg-gain/15 text-gain',
} as const;
const SEVERITY_BAR = { loss: 'bg-loss', warn: 'bg-warn', gain: 'bg-gain' } as const;

function PanelShell({ children, testId }: { children: React.ReactNode; testId: string }) {
  return (
    <SpotlightCard
      corners
      data-testid={testId}
      className="manga-panel shinobi-scroll-card manga-halftone flex h-full flex-col rounded-xl border-2 border-border bg-surface p-4 text-xs sm:p-5"
    >
      <div className="relative z-10 flex h-full flex-col">{children}</div>
    </SpotlightCard>
  );
}

function PanelTitle({ badge }: { badge?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden="true"
          className="hanko-stamp inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border border-warn bg-warn/15 font-display text-xs font-black text-warn"
        >
          危
        </span>
        <Users className="h-4 w-4 shrink-0 text-warn" aria-hidden="true" />
        <h3 className="font-display text-sm font-black uppercase tracking-wide text-fg">
          Whale Ambush Pressure
        </h3>
      </div>
      {badge}
    </div>
  );
}

export function HolderDumpPressurePanel({
  symbol,
  state,
  onOpenWalkthrough,
  onRetry,
  defaultCohort = 'top5',
}: HolderDumpPressurePanelProps) {
  const [cohortId, setCohortId] = useState<DumpCohortId>(defaultCohort);
  const [showHolders, setShowHolders] = useState(false);

  const data = state.status === 'ready' ? state.data : undefined;
  const scenario = useMemo(
    () => data?.scenarios.find((s) => s.cohortId === cohortId),
    [data, cohortId],
  );

  if (state.status === 'loading') {
    return (
      <PanelShell testId="dump-pressure-loading">
        <PanelTitle />
        <p className="mt-1 text-fg-muted">Scanning top holders and simulating their sell-off…</p>
        <div className="mt-4 space-y-2" aria-hidden="true">
          <div className="h-7 w-2/3 animate-pulse rounded-md bg-surface-2" />
          <div className="h-3 w-full animate-pulse rounded-full bg-surface-2" />
          <div className="h-3 w-4/5 animate-pulse rounded-full bg-surface-2" />
        </div>
      </PanelShell>
    );
  }

  if (state.status === 'error' || !data || !data.available) {
    const message =
      state.status === 'error'
        ? (state.message ?? 'Holder data is temporarily unavailable.')
        : (data?.unavailableMessage ?? 'Holder Dump Pressure is unavailable for this token.');
    return (
      <PanelShell testId="dump-pressure-unavailable">
        <PanelTitle />
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-border bg-bg px-3 py-2.5 text-fg-muted">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-medium text-fg" data-testid="dump-pressure-unavailable-message">
              {message}
            </p>
            <p className="text-[11px] text-fg-subtle">The verdict above is not affected.</p>
          </div>
        </div>
        {onRetry && (state.status === 'error' || data?.unavailableReason === 'UPSTREAM_ERROR') ? (
          <button
            type="button"
            onClick={onRetry}
            data-testid="dump-pressure-retry"
            className="mt-3 inline-flex w-fit items-center gap-1.5 rounded-md border border-border px-2.5 py-1 font-semibold text-fg-muted transition hover:text-fg"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" /> Retry
          </button>
        ) : null}
      </PanelShell>
    );
  }

  const drop = scenario?.exitValueDropPct ?? 0;
  const severity = severityFor(drop);
  const baseline = scenario?.baselineExitProceedsUsd ?? 0;
  const projected = scenario?.projectedExitProceedsUsd ?? 0;
  const projectedWidth = baseline > 0 ? Math.max(1, (projected / baseline) * 100) : 0;
  const visibleHolders = data.holders.slice(0, 15);

  return (
    <PanelShell testId="holder-dump-pressure-panel">
      <PanelTitle
        badge={
          scenario && !scenario.empty ? (
            <span
              data-testid="dump-pressure-badge"
              className={`num inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${SEVERITY_BADGE[severity]}`}
            >
              {scenario.label} dump · −{drop.toFixed(0)}% exit
            </span>
          ) : null
        }
      />
      <p className="mt-1 text-xs text-fg-muted">
        What is your {symbol} exit worth if the biggest wallets sell <em>before</em> you?
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Sell-first cohort">
        {DUMP_COHORT_ORDER.map((id) => {
          const s = data.scenarios.find((x) => x.cohortId === id);
          const active = id === cohortId;
          return (
            <button
              key={id}
              type="button"
              data-testid={`dump-cohort-${id}`}
              aria-pressed={active}
              onClick={() => setCohortId(id)}
              className={`num rounded-md border-2 px-2.5 py-1 font-mono text-[11px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                active
                  ? SEVERITY_BADGE[severityFor(s?.exitValueDropPct ?? 0)]
                  : 'border-border bg-bg text-fg-muted hover:border-accent/60 hover:text-fg'
              }`}
            >
              {DUMP_COHORT_LABELS[id]}
              {s && !s.empty ? ` · −${s.exitValueDropPct.toFixed(0)}%` : ''}
            </button>
          );
        })}
      </div>

      {scenario && scenario.empty ? (
        <p className="mt-4 rounded-lg border border-border bg-bg px-3 py-2.5 text-fg-muted" data-testid="dump-cohort-empty">
          No eligible wallets in this cohort after filtering LP, burn and exchange accounts.
        </p>
      ) : scenario ? (
        <div className="mt-4 space-y-3" data-testid="dump-pressure-comparison">
          <p className="text-fg-muted">
            {scenario.walletCount} wallet(s) holding{' '}
            <strong className="num font-mono text-fg">
              {scenario.supplyPct !== undefined ? `${scenario.supplyPct.toFixed(1)}% of supply` : 'a large balance'}
            </strong>{' '}
            ({formatUsdValue(scenario.dumpValueAtSpotUsd)}) sell first
            {scenario.exhaustsLiquidity ? ', exhausting sell liquidity.' : '.'}
          </p>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-fg-muted">
              <span>Your exit now</span>
              <span className="num font-mono text-fg">{formatUsdValue(baseline)}</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full border border-border/80 bg-bg">
              <div className="h-full w-full rounded-full bg-gain" />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-fg-muted">
              <span>After they sell</span>
              <CountUp
                value={projected}
                format={formatUsdValue}
                className={`num font-mono font-semibold ${SEVERITY_TEXT[severity]}`}
              />
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full border border-border/80 bg-bg">
              <div
                data-testid="dump-pressure-after-bar"
                className={`h-full rounded-full transition-[width] duration-500 ${SEVERITY_BAR[severity]}`}
                style={{ width: `${projectedWidth}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`num font-mono text-sm font-bold ${SEVERITY_TEXT[severity]}`} data-testid="dump-pressure-drop">
              −{drop.toFixed(1)}% exit value
            </span>
            {onOpenWalkthrough ? (
              <button
                type="button"
                data-testid="dump-pressure-walkthrough"
                onClick={() => onOpenWalkthrough(cohortId)}
                className="kunai-cta-btn rounded-md border-2 border-accent bg-accent/15 px-2.5 py-1 text-[11px] font-bold text-accent-text transition hover:bg-accent/25"
              >
                Unseal Jutsu Math
              </button>
            ) : null}
          </div>

          <DumpPressureWalkthrough
            symbol={symbol}
            data={data}
            scenario={scenario}
            onOpenFullSheet={onOpenWalkthrough ? () => onOpenWalkthrough(cohortId) : undefined}
          />
        </div>
      ) : null}

      <div className="mt-4 border-t border-border/70 pt-3">
        <button
          type="button"
          data-testid="dump-pressure-holders-toggle"
          aria-expanded={showHolders}
          onClick={() => setShowHolders((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-fg-muted transition hover:text-fg"
        >
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${showHolders ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
          Top holders ({data.holders.length})
        </button>
        {showHolders ? (
          <table data-testid="dump-pressure-holders" className="num mt-2 w-full text-left font-mono text-[11px]">
            <thead className="text-[10px] uppercase tracking-wider text-fg-subtle">
              <tr>
                <th className="py-1 pr-2 font-semibold">#</th>
                <th className="py-1 pr-2 font-semibold">Wallet</th>
                <th className="py-1 pr-2 text-right font-semibold">Supply</th>
                <th className="py-1 text-right font-semibold">Unrealized PnL</th>
              </tr>
            </thead>
            <tbody>
              {visibleHolders.map((h) => (
                <tr
                  key={h.address}
                  data-excluded={h.excluded ? 'true' : 'false'}
                  className={`border-t border-border/50 ${h.excluded ? 'text-fg-subtle' : 'text-fg'}`}
                >
                  <td className="py-1 pr-2">{h.source === 'traders' ? 'T' : h.rank}</td>
                  <td className="py-1 pr-2">
                    <Address address={h.address} label={h.label} />
                    {h.excluded ? (
                      <span
                        title={h.excludedReason}
                        className="ml-1.5 rounded border border-border px-1 py-px font-sans text-[9px] uppercase tracking-wide"
                      >
                        Excluded
                      </span>
                    ) : null}
                  </td>
                  <td className="py-1 pr-2 text-right">
                    {h.supplyPct !== undefined ? `${h.supplyPct.toFixed(2)}%` : '—'}
                  </td>
                  <td
                    className={`py-1 text-right ${
                      h.unrealizedPnlUsd === undefined
                        ? ''
                        : h.unrealizedPnlUsd > 0
                          ? 'text-gain'
                          : h.unrealizedPnlUsd < 0
                            ? 'text-loss'
                            : ''
                    }`}
                  >
                    {h.unrealizedPnlUsd === undefined
                      ? '—'
                      : `${h.unrealizedPnlUsd > 0 ? '+' : ''}${formatUsdValue(h.unrealizedPnlUsd)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>

      <p className="mt-3 text-[10px] text-fg-subtle">
        Estimate · CoinGecko top holders &amp; traders + real Jupiter dump quote + constant-product
        projection{data.dataSource === 'demo_fallback' ? ' · simulated demo data' : ''}
      </p>
    </PanelShell>
  );
}
