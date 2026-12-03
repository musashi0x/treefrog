'use client';

import { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Database,
  Loader2,
  Radar,
  Route,
} from 'lucide-react';
import type {
  PortfolioDataSource,
  PortfolioScanTrace,
  ScanStageId,
} from '@/lib/types';

const LIVE_STAGES: Array<{
  id: ScanStageId;
  label: string;
  provider: string;
  activeText: string;
}> = [
  {
    id: 'discover',
    label: 'Discover Tokens',
    provider: 'Helius DAS',
    activeText: 'Reading wallet token balances...',
  },
  {
    id: 'pricing',
    label: 'Spot Pricing',
    provider: 'CoinGecko Onchain',
    activeText: 'Fetching spot prices per token...',
  },
  {
    id: 'routing',
    label: 'Exit Quotes',
    provider: 'Jupiter Swap V2',
    activeText: 'Simulating 100% sell routes...',
  },
  {
    id: 'drain',
    label: 'Pool Drain Radar',
    provider: 'CoinGecko Pools',
    activeText: 'Checking liquidity removals...',
  },
];

function StageIcon({ id, className }: { id: ScanStageId; className?: string }) {
  switch (id) {
    case 'discover':
      return <Coins className={className} aria-hidden="true" />;
    case 'pricing':
      return <Activity className={className} aria-hidden="true" />;
    case 'routing':
      return <Route className={className} aria-hidden="true" />;
    case 'drain':
      return <Radar className={className} aria-hidden="true" />;
  }
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
  return `${Math.round(ms)}ms`;
}

export interface ScanPipelineTrackerProps {
  isScanning: boolean;
  scanTrace?: PortfolioScanTrace;
  cacheHit?: boolean;
  dataSource?: PortfolioDataSource;
}

export function ScanPipelineTracker({
  isScanning,
  scanTrace,
  cacheHit = false,
  dataSource,
}: ScanPipelineTrackerProps) {
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!isScanning) return;
    const id = setInterval(() => {
      setActiveStepIdx((prev) => (prev + 1) % LIVE_STAGES.length);
    }, 650);
    return () => clearInterval(id);
  }, [isScanning]);

  if (isScanning) {
    return (
      <div
        data-testid="scan-pipeline-live"
        aria-live="polite"
        className="rounded-xl border border-accent/35 bg-surface p-3.5"
      >
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-2 font-display font-semibold text-fg">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
            Tracing live exit liquidity across 4 data sources...
          </span>
          <span className="text-[11px] text-fg-muted">
            {LIVE_STAGES[activeStepIdx]?.activeText}
          </span>
        </div>

        <div className="grid gap-2 sm:grid-cols-4">
          {LIVE_STAGES.map((stage, idx) => {
            const isCurrent = idx === activeStepIdx;
            const isDone = idx < activeStepIdx;
            return (
              <div
                key={stage.id}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition ${
                  isCurrent
                    ? 'border-accent/60 bg-accent/10 text-fg'
                    : isDone
                      ? 'border-gain/40 bg-gain/5 text-gain'
                      : 'border-border bg-bg text-fg-subtle'
                }`}
              >
                {isCurrent ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-accent" aria-hidden="true" />
                ) : isDone ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-gain" aria-hidden="true" />
                ) : (
                  <StageIcon id={stage.id} className="h-3.5 w-3.5 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="truncate font-semibold">{stage.label}</p>
                  <p className="truncate text-[10px] opacity-80">{stage.provider}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (!scanTrace || scanTrace.stages.length === 0) {
    return null;
  }

  return (
    <div
      data-testid="scan-pipeline-trace"
      className="mt-3 rounded-lg border border-border bg-bg/80 px-3 py-2 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-fg-muted">
          <CheckCircle2 className="h-3.5 w-3.5 text-gain" aria-hidden="true" />
          <span className="font-medium text-fg">
            Pipeline Trace: {scanTrace.stages.length} stages verified
          </span>
          <span className="num text-[11px] text-fg-subtle">
            ({formatDuration(scanTrace.totalDurationMs)}
            {cacheHit ? ' · served from cache' : ''}
            {dataSource === 'demo_fallback' ? ' · demo preset' : ''})
          </span>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          data-testid="toggle-pipeline-trace"
          className="inline-flex items-center gap-1 rounded border border-border bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-fg-muted transition hover:border-accent/50 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <Database className="h-3 w-3" aria-hidden="true" />
          <span>{expanded ? 'Hide Pipeline' : 'Inspect Pipeline'}</span>
          {expanded ? (
            <ChevronUp className="h-3 w-3" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
          )}
        </button>
      </div>

      {expanded ? (
        <div
          data-testid="pipeline-stages-grid"
          className="mt-2.5 grid gap-2 border-t border-border pt-2.5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {scanTrace.stages.map((stage, idx) => (
            <div
              key={stage.id}
              className="rounded-md border border-border bg-surface px-2.5 py-2"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 font-semibold text-fg">
                  <span className="num flex h-4 w-4 items-center justify-center rounded-full bg-surface-2 text-[10px] text-accent">
                    {idx + 1}
                  </span>
                  {stage.label}
                </span>
                <span
                  className={`num text-[10px] font-medium ${
                    stage.status === 'degraded'
                      ? 'text-warn'
                      : stage.status === 'skipped'
                        ? 'text-fg-subtle'
                        : 'text-gain'
                  }`}
                >
                  {formatDuration(stage.durationMs)}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-accent">{stage.provider}</p>
              <p className="mt-0.5 text-[11px] text-fg-muted">{stage.detail}</p>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
