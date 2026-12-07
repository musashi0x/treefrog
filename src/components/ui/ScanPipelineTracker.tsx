'use client';

import { useEffect, useState } from 'react';
import { useReducedMotion } from 'motion/react';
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
  const prefersReducedMotion = useReducedMotion();
  const skipAnimation =
    Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';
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
        className="rounded-xl border border-accent/35 bg-surface p-3.5 shadow-[inset_0_1px_0_0_rgba(101,232,88,0.12)]"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-2 font-display font-semibold text-fg">
            <Loader2
              className={`h-3.5 w-3.5 text-accent ${skipAnimation ? '' : 'animate-spin'}`}
              aria-hidden="true"
            />
            Tracing live exit liquidity across 4 data sources...
          </span>
          <span className="text-[11px] text-fg-muted">
            {LIVE_STAGES[activeStepIdx]?.activeText}
          </span>
        </div>

        <ol className="grid gap-2.5 sm:grid-cols-4 sm:gap-0">
          {LIVE_STAGES.map((stage, idx) => {
            const isCurrent = idx === activeStepIdx;
            const isDone = idx < activeStepIdx;
            const isLast = idx === LIVE_STAGES.length - 1;
            return (
              <li
                key={stage.id}
                className="relative flex flex-col sm:pr-3 sm:last:pr-0"
              >
                {/* Connected stepped progress rail */}
                <div className="mb-2 hidden items-center sm:flex" aria-hidden="true">
                  <div className="relative flex h-6 w-6 shrink-0 items-center justify-center">
                    {isCurrent && !skipAnimation ? (
                      <span className="absolute inset-0 animate-ping rounded-full bg-accent/30" />
                    ) : null}
                    <span
                      className={`relative z-10 flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-bold transition-colors ${
                        isCurrent
                          ? 'border-accent bg-accent/20 text-accent shadow-[0_0_12px_rgba(101,232,88,0.35)]'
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
                              ? 'w-1/2 bg-accent/70'
                              : 'w-0'
                        }`}
                      />
                    </div>
                  ) : null}
                </div>

                {/* Step card */}
                <div
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition ${
                    isCurrent
                      ? 'border-accent/55 bg-accent/10 text-fg shadow-[inset_0_1px_0_0_rgba(101,232,88,0.16)]'
                      : isDone
                        ? 'border-gain/35 bg-gain/5 text-gain'
                        : 'border-border/80 bg-bg/90 text-fg-subtle'
                  }`}
                >
                  <span className="shrink-0 sm:hidden">
                    {isCurrent ? (
                      <Loader2
                        className={`h-3.5 w-3.5 text-accent ${skipAnimation ? '' : 'animate-spin'}`}
                        aria-hidden="true"
                      />
                    ) : isDone ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 text-gain"
                        aria-hidden="true"
                      />
                    ) : (
                      <StageIcon id={stage.id} className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <span className="hidden shrink-0 sm:inline-flex">
                    <StageIcon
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
        <ol
          data-testid="pipeline-stages-grid"
          className="mt-2.5 grid gap-2.5 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0"
        >
          {scanTrace.stages.map((stage, idx) => {
            const isLast = idx === scanTrace.stages.length - 1;
            const nodeTone =
              stage.status === 'degraded'
                ? 'border-warn/50 bg-warn/15 text-warn'
                : stage.status === 'skipped'
                  ? 'border-border bg-surface-2 text-fg-subtle'
                  : 'border-gain/50 bg-gain/15 text-gain';
            const railTone =
              stage.status === 'degraded'
                ? 'bg-warn/45'
                : stage.status === 'skipped'
                  ? 'bg-border'
                  : 'bg-gain/45';

            return (
              <li
                key={stage.id}
                className="flex flex-col lg:pr-3 lg:last:pr-0"
              >
                {/* Connected stepped rail header on desktop */}
                <div
                  className="mb-2 hidden items-center lg:flex"
                  aria-hidden="true"
                >
                  <span
                    className={`num flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${nodeTone}`}
                  >
                    {idx + 1}
                  </span>
                  {!isLast ? (
                    <span
                      className={`ml-1.5 h-[2px] flex-1 rounded-full ${railTone}`}
                    />
                  ) : null}
                </div>

                <div className="flex-1 rounded-md border border-border bg-surface px-2.5 py-2 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.03)]">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-fg">
                      <span
                        className={`num flex h-4 w-4 items-center justify-center rounded-full border text-[10px] lg:hidden ${nodeTone}`}
                      >
                        {idx + 1}
                      </span>
                      <StageIcon
                        id={stage.id}
                        className="hidden h-3 w-3 shrink-0 text-fg-muted lg:inline-block"
                      />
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
                  <p className="mt-1 text-[11px] font-medium text-accent">
                    {stage.provider}
                  </p>
                  <p className="mt-0.5 text-[11px] text-fg-muted">
                    {stage.detail}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
}
