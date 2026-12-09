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
  Radar,
  Route,
} from 'lucide-react';
import { ShurikenSpinner } from '@/components/ui/LoadingStates';
import type {
  PortfolioDataSource,
  PortfolioScanTrace,
  ScanStageId,
} from '@/lib/types';

const LIVE_STAGES: Array<{
  id: ScanStageId;
  kanji: string;
  sealName: string;
  label: string;
  provider: string;
  activeText: string;
}> = [
  {
    id: 'discover',
    kanji: '探',
    sealName: 'Boar · 亥',
    label: 'Discover Tokens',
    provider: 'Helius DAS',
    activeText: 'Weaving Boar seal — reading wallet token scrolls...',
  },
  {
    id: 'pricing',
    kanji: '値',
    sealName: 'Dog · 戌',
    label: 'Spot Pricing',
    provider: 'CoinGecko Onchain',
    activeText: 'Weaving Dog seal — fetching spot prices per token...',
  },
  {
    id: 'routing',
    kanji: '路',
    sealName: 'Bird · 酉',
    label: 'Exit Quotes',
    provider: 'Jupiter Swap V2',
    activeText: 'Weaving Bird seal — simulating 100% exit routes...',
  },
  {
    id: 'drain',
    kanji: '封',
    sealName: 'Ram · 未',
    label: 'Pool Drain Radar',
    provider: 'CoinGecko Pools',
    activeText: 'Weaving Ram seal — scouting liquidity drain ambushes...',
  },
];

const STAGE_KANJI: Record<ScanStageId, string> = {
  discover: '探',
  pricing: '値',
  routing: '路',
  drain: '封',
};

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
    if (!isScanning || skipAnimation) return;
    const id = setInterval(() => {
      setActiveStepIdx((prev) => (prev + 1) % LIVE_STAGES.length);
    }, 650);
    return () => clearInterval(id);
  }, [isScanning, skipAnimation]);

  if (isScanning) {
    return (
      <div
        data-testid="scan-pipeline-live"
        aria-live="polite"
        className="manga-panel relative overflow-hidden rounded-xl border-2 border-accent/65 bg-surface p-3.5 shadow-[4px_4px_0_0_var(--hud-shadow)]"
      >
        <div
          aria-hidden="true"
          className="manga-halftone pointer-events-none absolute inset-0 opacity-20"
        />

        <div className="headband-plate relative z-10 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border-2 border-border px-2.5 py-1.5 text-xs">
          <span className="inline-flex items-center gap-2 font-display font-black text-fg">
            <ShurikenSpinner
              className="h-3.5 w-3.5 text-accent-text"
              spin={!skipAnimation}
            />
            Hand-Seal Weaving: Tracing 4 Chakra Sources
          </span>
          <span className="text-[11px] font-medium text-fg-muted">
            {LIVE_STAGES[activeStepIdx]?.activeText}
          </span>
        </div>

        <ol className="relative z-10 grid gap-2.5 sm:grid-cols-4 sm:gap-0">
          {LIVE_STAGES.map((stage, idx) => {
            const isCurrent = idx === activeStepIdx;
            const isDone = idx < activeStepIdx;
            const isLast = idx === LIVE_STAGES.length - 1;
            return (
              <li
                key={stage.id}
                className="relative flex flex-col sm:pr-3 sm:last:pr-0"
              >
                {/* Connected Chakra Thread Progress Rail */}
                <div
                  className="mb-2 hidden items-center sm:flex"
                  aria-hidden="true"
                >
                  <div className="relative flex h-7 w-7 shrink-0 items-center justify-center">
                    {isCurrent && !skipAnimation ? (
                      <span className="absolute inset-0 animate-ping rounded-md bg-accent/30" />
                    ) : null}
                    <span
                      className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-md border-2 text-[11px] font-black transition-colors ${
                        isCurrent
                          ? 'border-accent bg-accent/20 text-accent-text shadow-[0_0_12px_rgb(var(--hud-accent-rgb)/0.45)]'
                          : isDone
                            ? 'border-gain bg-gain/18 text-gain'
                            : 'border-border bg-bg text-fg-subtle'
                      }`}
                    >
                      {isCurrent ? (
                        <ShurikenSpinner
                          className="h-3.5 w-3.5 text-accent-text"
                          spin={!skipAnimation}
                        />
                      ) : isDone ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <span className="font-display leading-none">
                          {stage.kanji}
                        </span>
                      )}
                    </span>
                  </div>
                  {!isLast ? (
                    <div className="ml-1.5 h-[3px] flex-1 overflow-hidden rounded-full bg-border">
                      <div
                        className={`h-full transition-all duration-300 ${
                          isDone
                            ? 'w-full bg-gain'
                            : isCurrent
                              ? 'w-1/2 bg-accent shadow-[0_0_8px_rgb(var(--hud-accent-rgb)/0.65)]'
                              : 'w-0'
                        }`}
                      />
                    </div>
                  ) : null}
                </div>

                {/* Hand-Seal Node Card */}
                <div
                  className={`flex items-center gap-2 rounded-lg border-2 px-2.5 py-2 text-xs transition ${
                    isCurrent
                      ? 'border-accent bg-accent/12 text-fg shadow-[2px_2px_0_0_var(--hud-shadow)]'
                      : isDone
                        ? 'border-gain/60 bg-gain/8 text-gain'
                        : 'border-border bg-bg/90 text-fg-subtle'
                  }`}
                >
                  <span className="shrink-0 sm:hidden">
                    {isCurrent ? (
                      <ShurikenSpinner
                        className="h-3.5 w-3.5 text-accent-text"
                        spin={!skipAnimation}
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
                          ? 'text-accent-text'
                          : isDone
                            ? 'text-gain'
                            : 'text-fg-subtle'
                      }`}
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{stage.label}</p>
                    <p className="truncate text-[10px] opacity-80">
                      {stage.provider}
                    </p>
                  </div>
                  <span
                    aria-hidden="true"
                    className="hanko-stamp font-display shrink-0 rounded border border-current/40 px-1 py-0.5 text-[10px] font-black leading-none opacity-85"
                  >
                    {stage.kanji}
                  </span>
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
      className="shinobi-scroll-card mt-3 rounded-xl border-2 border-border bg-surface px-3 py-2.5 text-xs shadow-[3px_3px_0_0_var(--hud-shadow)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-fg-muted">
          <CheckCircle2 className="h-3.5 w-3.5 text-gain" aria-hidden="true" />
          <span className="font-display font-bold text-fg">
            Jutsu Seal Trace: {scanTrace.stages.length} stages verified
          </span>
          <span className="num text-[11px] text-fg-subtle">
            ({formatDuration(scanTrace.totalDurationMs)}
            {cacheHit ? ' · scroll cache' : ''}
            {dataSource === 'demo_fallback' ? ' · training scroll' : ''})
          </span>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          data-testid="toggle-pipeline-trace"
          className="inline-flex items-center gap-1 rounded-md border-2 border-border bg-surface-2 px-2 py-0.5 text-[11px] font-bold text-fg-muted shadow-[2px_2px_0_0_var(--hud-shadow)] transition hover:border-accent hover:text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <Database className="h-3 w-3" aria-hidden="true" />
          <span>{expanded ? 'Seal Trace' : 'Unseal Trace'}</span>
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
          className="mt-2.5 grid gap-2.5 border-t-2 border-border pt-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0"
        >
          {scanTrace.stages.map((stage, idx) => {
            const isLast = idx === scanTrace.stages.length - 1;
            const kanji = STAGE_KANJI[stage.id] ?? '術';
            const nodeTone =
              stage.status === 'degraded'
                ? 'border-warn bg-warn/18 text-warn'
                : stage.status === 'skipped'
                  ? 'border-border bg-surface-2 text-fg-subtle'
                  : 'border-gain bg-gain/18 text-gain';
            const railTone =
              stage.status === 'degraded'
                ? 'bg-warn/65'
                : stage.status === 'skipped'
                  ? 'bg-border'
                  : 'bg-gain/65';

            return (
              <li
                key={stage.id}
                className="flex flex-col lg:pr-3 lg:last:pr-0"
              >
                {/* Connected chakra thread header on desktop */}
                <div
                  className="mb-2 hidden items-center lg:flex"
                  aria-hidden="true"
                >
                  <span
                    className={`font-display flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 text-[11px] font-black leading-none ${nodeTone}`}
                  >
                    {kanji}
                  </span>
                  {!isLast ? (
                    <span
                      className={`ml-1.5 h-[3px] flex-1 rounded-full ${railTone}`}
                    />
                  ) : null}
                </div>

                <div className="flex-1 rounded-lg border-2 border-border bg-bg px-2.5 py-2 shadow-[2px_2px_0_0_var(--hud-shadow)]">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5 font-bold text-fg">
                      <span
                        className={`font-display flex h-5 w-5 items-center justify-center rounded border-2 text-[10px] font-black leading-none lg:hidden ${nodeTone}`}
                      >
                        {kanji}
                      </span>
                      <StageIcon
                        id={stage.id}
                        className="hidden h-3 w-3 shrink-0 text-fg-muted lg:inline-block"
                      />
                      {stage.label}
                    </span>
                    <span
                      className={`num text-[10px] font-bold ${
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
                  <p className="mt-1 text-[11px] font-bold text-accent-text">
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
