'use client';

import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ChevronRight,
  HelpCircle,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { TRAP_VERDICT_NAMES } from '@/lib/copy';
import { formatCompactUsd } from '@/lib/trace-utils';
import {
  groupQuickVerdicts,
  type SafeListGroupKey,
} from '@/lib/quick-verdict-groups';
import type {
  DiscoveredSolanaPool,
  QuickVerdictResult,
  QuickVerdictStatus,
} from '@/lib/types';

export const QUICK_VERDICT_CLIENT_CONCURRENCY = 4;

function ShurikenIcon({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 1.5L14.6 9.4L22.5 12L14.6 14.6L12 22.5L9.4 14.6L1.5 12L9.4 9.4L12 1.5ZM12 9.4A2.6 2.6 0 1 0 12 14.6A2.6 2.6 0 1 0 12 9.4Z" />
    </svg>
  );
}

function KunaiIcon({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M21 3L11.5 7.5L8.5 12.5L11.5 15.5L16.5 12.5L21 3Z" fill="currentColor" fillOpacity="0.22" />
      <path d="M10 14L6.5 17.5" />
      <circle cx="5" cy="19" r="2" />
    </svg>
  );
}

const STATUS_BADGE: Record<
  QuickVerdictStatus,
  { rank: string; label: string; kanji: string; className: string }
> = {
  SAFE: {
    rank: 'C-Rank',
    label: TRAP_VERDICT_NAMES.SAFE,
    kanji: '安',
    className:
      'hanko-stamp shinobi-seal-badge border-gain/70 bg-gain/12 text-gain',
  },
  CAUTION: {
    rank: 'B-Rank',
    label: TRAP_VERDICT_NAMES.CAUTION,
    kanji: '警',
    className:
      'hanko-stamp shinobi-seal-badge border-warn/70 bg-warn/12 text-warn',
  },
  HIGH_RISK: {
    rank: 'A-Rank',
    label: TRAP_VERDICT_NAMES.HIGH_RISK,
    kanji: '危',
    className:
      'hanko-stamp shinobi-seal-badge border-loss/70 bg-loss/14 text-loss',
  },
  TRAP_UNSELLABLE: {
    rank: 'S-Rank',
    label: TRAP_VERDICT_NAMES.TRAP_UNSELLABLE,
    kanji: '罠',
    className:
      'hanko-stamp explosive-tag border-loss bg-loss/20 text-loss',
  },
  UNVERIFIED: {
    rank: 'Unranked',
    label: 'Unverified',
    kanji: '謎',
    className: 'border-border bg-surface text-fg-subtle',
  },
};

function resultKey(mint: string, sizeUsd: number): string {
  return `${mint}:${sizeUsd}`;
}

function localUnverified(mint: string, sizeUsd: number): QuickVerdictResult {
  return {
    mint,
    sizeUsd,
    status: 'UNVERIFIED',
    label: 'Unverified',
    topReason: 'Scan request failed — retry to verify.',
    unverifiedReason: 'UPSTREAM_ERROR',
    dataSource: 'live',
    cacheHit: false,
    scannedAt: new Date().toISOString(),
  };
}

async function fetchQuickVerdict(
  mint: string,
  sizeUsd: number,
  signal: AbortSignal,
  refresh = false,
): Promise<QuickVerdictResult> {
  try {
    const qs = new URLSearchParams({ mint, size: String(sizeUsd) });
    if (refresh) qs.set('refresh', '1');
    const res = await fetch(`/api/guard/quick-verdict?${qs.toString()}`, { signal });
    if (!res.ok) return localUnverified(mint, sizeUsd);
    return (await res.json()) as QuickVerdictResult;
  } catch (error) {
    if (signal.aborted) throw error;
    return localUnverified(mint, sizeUsd);
  }
}

function formatSizeShort(usd: number): string {
  return usd >= 1000 ? `$${usd / 1000}k` : `$${usd}`;
}

interface PoolRow {
  pool: DiscoveredSolanaPool;
  verdict?: QuickVerdictResult;
}

export interface DiscoverySafetyBoardProps {
  pools: readonly DiscoveredSolanaPool[];
  /** Snapped preset size used for the quick verdict scans. */
  scanSizeUsd: number;
  buildHref: (mint: string) => string;
  dimmed?: boolean;
}

export function DiscoverySafetyBoard({
  pools,
  scanSizeUsd,
  buildHref,
  dimmed = false,
}: DiscoverySafetyBoardProps) {
  const [results, setResults] = useState<Record<string, QuickVerdictResult>>({});
  const [retrying, setRetrying] = useState<Record<string, boolean>>({});
  const resultsRef = useRef(results);
  useEffect(() => {
    resultsRef.current = results;
  }, [results]);
  const retryControllers = useRef(new Set<AbortController>());

  const mints = useMemo(
    () => Array.from(new Set(pools.map((p) => p.mint))),
    [pools],
  );
  const mintsKey = mints.join(',');

  // Progressive scan: at most N requests in flight; aborts on pools/size change.
  useEffect(() => {
    if (typeof fetch !== 'function') return;
    const controller = new AbortController();
    const queue = mints.filter(
      (mint) => !resultsRef.current[resultKey(mint, scanSizeUsd)],
    );

    const worker = async () => {
      while (queue.length > 0 && !controller.signal.aborted) {
        const mint = queue.shift();
        if (!mint) break;
        try {
          const verdict = await fetchQuickVerdict(mint, scanSizeUsd, controller.signal);
          if (controller.signal.aborted) return;
          setResults((prev) => ({ ...prev, [resultKey(mint, scanSizeUsd)]: verdict }));
        } catch {
          return;
        }
      }
    };

    for (let i = 0; i < Math.min(QUICK_VERDICT_CLIENT_CONCURRENCY, queue.length); i += 1) {
      void worker();
    }

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mintsKey, scanSizeUsd]);

  useEffect(() => {
    const controllers = retryControllers.current;
    return () => {
      controllers.forEach((c) => c.abort());
      controllers.clear();
    };
  }, []);

  const retry = useCallback(
    async (mint: string) => {
      const key = resultKey(mint, scanSizeUsd);
      const controller = new AbortController();
      retryControllers.current.add(controller);
      setRetrying((prev) => ({ ...prev, [key]: true }));
      try {
        const verdict = await fetchQuickVerdict(mint, scanSizeUsd, controller.signal, true);
        setResults((prev) => ({ ...prev, [key]: verdict }));
      } catch {
        // aborted on unmount
      } finally {
        retryControllers.current.delete(controller);
        if (!controller.signal.aborted) {
          setRetrying((prev) => ({ ...prev, [key]: false }));
        }
      }
    },
    [scanSizeUsd],
  );

  const { scanning, groups } = useMemo(() => {
    const seen = new Set<string>();
    const scanningRows: PoolRow[] = [];
    const done: Array<Required<PoolRow>> = [];
    for (const pool of pools) {
      if (seen.has(pool.mint)) continue;
      seen.add(pool.mint);
      const verdict = results[resultKey(pool.mint, scanSizeUsd)];
      if (verdict) done.push({ pool, verdict });
      else scanningRows.push({ pool });
    }
    return {
      scanning: scanningRows,
      groups: groupQuickVerdicts(done, (row) => row.verdict),
    };
  }, [pools, results, scanSizeUsd]);

  const sizeLabel = formatSizeShort(scanSizeUsd);

  const renderRow = (row: PoolRow) => {
    const { pool, verdict } = row;
    const badge = verdict ? STATUS_BADGE[verdict.status] : null;
    const key = resultKey(pool.mint, scanSizeUsd);
    const cost = verdict?.roundTripLossPct;
    const isTrap = verdict?.status === 'TRAP_UNSELLABLE';
    return (
      <li
        key={pool.mint}
        data-testid={`safety-row-${pool.mint}`}
        data-status={verdict?.status ?? 'SCANNING'}
        className="flex min-w-0 items-stretch gap-2"
      >
        <Link
          href={buildHref(pool.mint)}
          data-testid={`discovery-pool-${pool.mint}`}
          className={`shinobi-scroll-card group flex min-w-0 flex-1 items-center gap-3 rounded-lg border-2 px-3 py-2.5 transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70 ${
            isTrap
              ? 'border-loss/65 bg-loss/5 hover:border-loss'
              : 'border-border bg-bg/90 hover:border-accent'
          }`}
        >
          {pool.logoUri ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={pool.logoUri}
              alt=""
              className="h-8 w-8 shrink-0 rounded-md border-2 border-border bg-surface object-cover"
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border-2 border-border bg-surface font-display text-[11px] font-black text-fg-muted"
            >
              {pool.symbol.slice(0, 2).toUpperCase()}
            </span>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="min-w-0 truncate font-display text-sm font-black tracking-tight text-fg group-hover:text-accent-text">
                {pool.symbol}
              </span>
              <span className="max-w-[96px] shrink-0 truncate rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-fg-subtle">
                {pool.dex}
              </span>
              {badge ? (
                <span
                  data-testid={`safety-badge-${pool.mint}`}
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-sm border px-1.5 py-0.5 font-display text-[10px] font-extrabold uppercase tracking-wider ${badge.className}`}
                >
                  <span aria-hidden="true" className="opacity-90">
                    {badge.kanji}
                  </span>
                  <span>
                    {badge.rank} · {badge.label}
                  </span>
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1 font-sans text-[10px] font-bold uppercase tracking-wider text-accent-text">
                  <ShurikenIcon className="shuriken-spin h-3 w-3" />
                  Scouting…
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[11px] text-fg-muted">
              {verdict ? verdict.topReason : pool.name}
            </p>
          </div>

          <div className="hidden shrink-0 flex-col items-end gap-0.5 text-[11px] sm:flex">
            <span className="text-fg-subtle">
              Round-trip{' '}
              <strong className="num font-bold text-fg">
                {typeof cost === 'number' ? `${cost.toFixed(1)}%` : '—'}
              </strong>{' '}
              <span className="text-fg-subtle">at {sizeLabel}</span>
            </span>
            <span className="text-fg-subtle">
              LP <strong className="num font-bold text-fg">{formatCompactUsd(pool.reserveInUsd)}</strong>
              {' · '}Vol{' '}
              <strong className="num font-bold text-fg">{formatCompactUsd(pool.volume24hUsd)}</strong>
            </span>
          </div>
          <KunaiIcon className="h-3.5 w-3.5 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-accent-text" />
        </Link>

        {verdict?.status === 'UNVERIFIED' ? (
          <button
            type="button"
            data-testid={`safety-retry-${pool.mint}`}
            onClick={() => void retry(pool.mint)}
            disabled={retrying[key]}
            aria-label={`Retry safety scan for ${pool.symbol}`}
            className="kunai-cta-btn inline-flex shrink-0 items-center gap-1 rounded-lg border-2 border-accent/70 bg-bg px-2.5 text-[11px] font-bold text-accent-text hover:text-accent-fg disabled:opacity-60"
          >
            <RotateCw
              className={`h-3.5 w-3.5 ${retrying[key] ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Retry
          </button>
        ) : null}
      </li>
    );
  };

  const renderGroup = (
    groupKey: SafeListGroupKey,
    title: string,
    kanji: string,
    icon: ReactNode,
    rows: PoolRow[],
    emptyText: string,
    toneClass: string,
    headerBorderClass: string,
  ) => (
    <section
      data-testid={`safety-group-${groupKey}`}
      aria-label={title}
      className="manga-panel space-y-2.5 rounded-xl border-2 border-border bg-surface/90 p-3.5"
    >
      <div className={`flex items-center justify-between gap-2 border-b-2 pb-2 ${headerBorderClass}`}>
        <h3 className={`flex items-center gap-2 font-display text-xs font-black uppercase tracking-wider ${toneClass}`}>
          <span
            aria-hidden="true"
            className="hanko-stamp inline-flex h-5 w-5 items-center justify-center rounded-sm border border-current text-[11px] font-black leading-none"
          >
            {kanji}
          </span>
          {icon}
          <span>{title}</span>
        </h3>
        <span className="num rounded border-2 border-border bg-bg px-1.5 py-0.5 text-[10px] font-bold text-fg">
          {rows.length}
        </span>
      </div>
      {rows.length > 0 ? (
        <ul className="space-y-2">{rows.map(renderRow)}</ul>
      ) : (
        <p className="rounded-lg border-2 border-dashed border-border bg-bg/50 px-3 py-3 text-[11px] text-fg-subtle">
          {emptyText}
        </p>
      )}
    </section>
  );

  return (
    <div
      data-testid="discovery-safety-board"
      className={`space-y-4 transition-opacity duration-200 ${dimmed ? 'opacity-60' : 'opacity-100'}`}
    >
      {/* Shinobi Mission Board Header */}
      <div className="manga-panel manga-halftone relative overflow-hidden rounded-xl border-2 border-border bg-surface p-3.5 sm:p-4">
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className="hanko-stamp flex h-9 w-9 shrink-0 items-center justify-center rounded-md border-2 border-accent bg-accent/15 font-display text-base font-black text-accent-text"
            >
              任
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm font-black uppercase tracking-wider text-fg">
                  Shinobi Mission Board
                </h2>
                <span className="headband-plate inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-fg">
                  <ShurikenIcon className="h-2.5 w-2.5 text-accent-text" />
                  {sizeLabel} Jutsu Probe
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-fg-muted">
                Every Solana pool is field-scouted with a live round-trip jutsu quote (buy, then sell back) at{' '}
                <strong className="num font-bold text-fg">{sizeLabel}</strong>, plus mint/freeze seal checks
                and LP drain traps. Select any bounty scroll for the full Myōboku audit.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider">
            <span className="rounded border border-gain/50 bg-gain/10 px-1.5 py-0.5 text-gain">
              C-Rank Safe
            </span>
            <span className="rounded border border-warn/50 bg-warn/10 px-1.5 py-0.5 text-warn">
              B-Rank Caution
            </span>
            <span className="rounded border border-loss/50 bg-loss/10 px-1.5 py-0.5 text-loss">
              A/S-Rank Ambush
            </span>
          </div>
        </div>
      </div>

      {scanning.length > 0 ? (
        <section
          data-testid="safety-group-scanning"
          aria-label="Scanning"
          className="manga-panel space-y-2 rounded-xl border-2 border-accent/55 bg-surface/90 p-3.5"
        >
          <h3 className="flex items-center gap-2 font-display text-xs font-black uppercase tracking-wider text-accent-text">
            <ShurikenIcon className="shuriken-spin h-4 w-4" />
            Scouting {scanning.length} bounty scroll{scanning.length === 1 ? '' : 's'}…
          </h3>
          <ul className="space-y-2">{scanning.map(renderRow)}</ul>
        </section>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {renderGroup(
          'safe',
          'C-Rank · Clear Paths',
          '安',
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />,
          groups.safe,
          scanning.length > 0
            ? 'Summoning scout intel…'
            : `No bounty scrolls cleared C-Rank safety at ${sizeLabel}.`,
          'text-gain',
          'border-gain/35',
        )}
        {renderGroup(
          'avoid',
          'A / S-Rank · Avoid / Ambush Traps',
          '危',
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />,
          groups.avoid,
          scanning.length > 0
            ? 'Summoning scout intel…'
            : 'No A-Rank danger or S-Rank ambush traps detected.',
          'text-loss',
          'border-loss/40',
        )}
      </div>

      {groups.caution.length > 0 ? (
        <details
          data-testid="safety-group-caution"
          className="manga-panel group/caution space-y-2 rounded-xl border-2 border-warn/45 bg-surface/90 p-3.5"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-display text-xs font-black uppercase tracking-wider text-warn">
            <span className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="hanko-stamp inline-flex h-5 w-5 items-center justify-center rounded-sm border border-warn text-[11px] font-black leading-none"
              >
                警
              </span>
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              B-Rank · Tread Lightly
            </span>
            <span className="flex items-center gap-1.5">
              <span className="num rounded border-2 border-border bg-bg px-1.5 py-0.5 text-[10px] font-bold text-fg">
                {groups.caution.length}
              </span>
              <ChevronRight
                className="h-3.5 w-3.5 transition-transform group-open/caution:rotate-90"
                aria-hidden="true"
              />
            </span>
          </summary>
          <ul className="mt-2.5 space-y-2">{groups.caution.map(renderRow)}</ul>
        </details>
      ) : null}

      {groups.unverified.length > 0
        ? renderGroup(
            'unverified',
            'Unranked · Unverified Scrolls',
            '謎',
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />,
            groups.unverified,
            '',
            'text-fg-subtle',
            'border-border',
          )
        : null}
    </div>
  );
}
