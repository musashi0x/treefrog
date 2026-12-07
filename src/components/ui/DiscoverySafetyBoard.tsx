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
  Loader2,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { TRAP_VERDICT_LABELS } from '@/lib/copy';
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

const STATUS_BADGE: Record<QuickVerdictStatus, { label: string; className: string }> = {
  SAFE: {
    label: TRAP_VERDICT_LABELS.SAFE,
    className:
      'shinobi-seal-badge border-gain/55 bg-gain/12 text-gain ring-1 ring-inset ring-gain/25',
  },
  CAUTION: {
    label: TRAP_VERDICT_LABELS.CAUTION,
    className:
      'shinobi-seal-badge border-warn/55 bg-warn/12 text-warn ring-1 ring-inset ring-warn/25',
  },
  HIGH_RISK: {
    label: TRAP_VERDICT_LABELS.HIGH_RISK,
    className:
      'shinobi-seal-badge border-loss/55 bg-loss/12 text-loss ring-1 ring-inset ring-loss/25',
  },
  TRAP_UNSELLABLE: {
    label: TRAP_VERDICT_LABELS.TRAP_UNSELLABLE,
    className:
      'shinobi-seal-badge border-loss/65 bg-loss/20 text-loss ring-1 ring-inset ring-loss/35',
  },
  UNVERIFIED: {
    label: 'Unverified',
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
          className="canopy-card-interactive group flex min-w-0 flex-1 items-center gap-3 rounded-lg border border-border bg-bg/85 px-3 py-2.5 hover:border-accent/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          {pool.logoUri ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={pool.logoUri}
              alt=""
              className="h-7 w-7 shrink-0 rounded-full border border-border bg-surface object-cover"
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-surface font-display text-[11px] font-bold text-fg-muted"
            >
              {pool.symbol.slice(0, 2).toUpperCase()}
            </span>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="min-w-0 truncate font-display text-sm font-bold text-fg group-hover:text-accent">
                {pool.symbol}
              </span>
              <span className="max-w-[96px] shrink-0 truncate rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] font-medium text-fg-subtle">
                {pool.dex}
              </span>
              {badge ? (
                <span
                  data-testid={`safety-badge-${pool.mint}`}
                  className={`shrink-0 whitespace-nowrap rounded-sm border px-1.5 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider ${badge.className}`}
                >
                  {badge.label}
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-medium text-accent">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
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
              <strong className="num text-fg">
                {typeof cost === 'number' ? `${cost.toFixed(1)}%` : '—'}
              </strong>{' '}
              <span className="text-fg-subtle">at {sizeLabel}</span>
            </span>
            <span className="text-fg-subtle">
              LP <strong className="num text-fg">{formatCompactUsd(pool.reserveInUsd)}</strong>
              {' · '}Vol{' '}
              <strong className="num text-fg">{formatCompactUsd(pool.volume24hUsd)}</strong>
            </span>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-fg-subtle group-hover:text-accent" aria-hidden="true" />
        </Link>

        {verdict?.status === 'UNVERIFIED' ? (
          <button
            type="button"
            data-testid={`safety-retry-${pool.mint}`}
            onClick={() => void retry(pool.mint)}
            disabled={retrying[key]}
            aria-label={`Retry safety scan for ${pool.symbol}`}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-bg px-2.5 text-[11px] font-semibold text-fg-muted hover:border-accent/55 hover:text-accent disabled:opacity-60"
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
    icon: ReactNode,
    rows: PoolRow[],
    emptyText: string,
    toneClass: string,
  ) => (
    <section
      data-testid={`safety-group-${groupKey}`}
      aria-label={title}
      className="space-y-2"
    >
      <h3 className={`flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider ${toneClass}`}>
        {icon}
        {title}
        <span className="num rounded border border-border bg-bg px-1.5 py-0.5 text-[10px] font-semibold text-fg-subtle">
          {rows.length}
        </span>
      </h3>
      {rows.length > 0 ? (
        <ul className="space-y-1.5">{rows.map(renderRow)}</ul>
      ) : (
        <p className="rounded-lg border border-dashed border-border px-3 py-3 text-[11px] text-fg-subtle">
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
      <p className="text-[11px] text-fg-subtle">
        Each pool is scouted with a live round-trip quote (buy, then sell back) at{' '}
        <strong className="text-fg">{sizeLabel}</strong>, plus mint/freeze authority
        and LP drain flags. Open a token for the full Myōboku audit scroll.
      </p>

      {scanning.length > 0 ? (
        <section data-testid="safety-group-scanning" aria-label="Scanning" className="space-y-2">
          <h3 className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider text-accent">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Scouting {scanning.length} pool{scanning.length === 1 ? '' : 's'}…
          </h3>
          <ul className="space-y-1.5">{scanning.map(renderRow)}</ul>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {renderGroup(
          'safe',
          'Clear Paths',
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />,
          groups.safe,
          scanning.length > 0 ? 'Waiting for scouts…' : `No pools pass the safety check at ${sizeLabel}.`,
          'text-gain',
        )}
        {renderGroup(
          'avoid',
          'Avoid / Ambush Traps',
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />,
          groups.avoid,
          scanning.length > 0 ? 'Waiting for scouts…' : 'No high-danger or ambush trap pools detected.',
          'text-loss',
        )}
      </div>

      {groups.caution.length > 0 ? (
        <details data-testid="safety-group-caution" className="group/caution space-y-2">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider text-warn">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            Tread Lightly
            <span className="num rounded border border-border bg-bg px-1.5 py-0.5 text-[10px] font-semibold text-fg-subtle">
              {groups.caution.length}
            </span>
            <ChevronRight
              className="h-3.5 w-3.5 transition-transform group-open/caution:rotate-90"
              aria-hidden="true"
            />
          </summary>
          <ul className="mt-2 space-y-1.5">{groups.caution.map(renderRow)}</ul>
        </details>
      ) : null}

      {groups.unverified.length > 0
        ? renderGroup(
            'unverified',
            'Unverified',
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />,
            groups.unverified,
            '',
            'text-fg-subtle',
          )
        : null}
    </div>
  );
}
