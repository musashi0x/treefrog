'use client';

import { Fragment, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Flame,
  Loader2,
  Radar,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Split,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Address } from '@/components/ui/Address';
import {
  LiquidityEventTimeline,
  OhlcvSparkline,
} from '@/components/ui/DrainRadarCharts';
import { MiniImpactSparkline } from '@/components/ui/ExitCurveChart';
import { InfoTip } from '@/components/ui/InfoTip';
import { TokenTracePanel } from '@/components/ui/TokenTracePanel';
import { TERMS } from '@/lib/copy';
import {
  formatDetectionMethodLabel,
  formatSpotPrice,
  isTokenDrained,
} from '@/lib/trace-utils';
import {
  type DrainRadarResponse,
  type ExitRiskAssessment,
  type PoolDrainSummary,
  type PriceCollapseSeverity,
  type TokenExitBreakdown,
  USDC_MINT,
} from '@/lib/types';
import {
  formatTokenAmount,
  formatUsd,
  isTokenTrapped,
} from '@/components/WowHeroCards';

export type TokenFilterKey = 'all' | 'trapped' | 'drained' | 'healthy';
export type TokenSortKey =
  | 'symbol'
  | 'paperValue'
  | 'realExit'
  | 'haircut'
  | 'priceImpact';
export type SortDirection = 'asc' | 'desc';

export interface TokenExitTableProps {
  tokens: TokenExitBreakdown[];
  isLoading?: boolean;
  onSelectSmartSplit: (token: TokenExitBreakdown) => void;
  onSelectExitNow: (token: TokenExitBreakdown) => void;
  onInspectDrain?: (token: TokenExitBreakdown, pool: PoolDrainSummary) => void;
  inspectingPoolAddress?: string | null;
  drainInspection?: DrainRadarResponse | null;
  onCloseDrain?: () => void;
  expandedTraceMint?: string | null;
  onToggleTrace?: (mint: string | null) => void;
}

function TokenAvatar({
  symbol,
  logoUri,
}: {
  symbol: string;
  logoUri?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (logoUri && !imgFailed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUri}
        alt={`${symbol} logo`}
        width={36}
        height={36}
        onError={() => setImgFailed(true)}
        className="h-9 w-9 shrink-0 rounded-full border border-border bg-surface-2 object-cover"
      />
    );
  }

  const initials = (symbol || 'TK').slice(0, 3).toUpperCase();
  return (
    <div
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface-2 font-mono text-xs font-bold text-fg"
    >
      {initials}
    </div>
  );
}

function getRowHaircutUsd(token: TokenExitBreakdown): number {
  if (Number.isFinite(token.lossUsd)) {
    return token.lossUsd;
  }
  return Math.max(0, token.paperValueUsd - token.realExitValueUsd);
}

function isPoolDrained(pool?: PoolDrainSummary): boolean {
  if (!pool) return false;
  return isTokenDrained(pool);
}

function ExitRiskInline({ risk }: { risk: ExitRiskAssessment }) {
  const tone =
    risk.level === 'CRITICAL' || risk.level === 'HIGH'
      ? 'text-loss'
      : risk.level === 'MEDIUM'
        ? 'text-warn'
        : 'text-gain';

  const Icon = risk.level === 'LOW' ? ShieldCheck : ShieldAlert;

  return (
    <span
      title={`${risk.label} (${risk.score}/100) · Powered by CoinGecko`}
      className={`num inline-flex items-center gap-1 font-medium ${tone}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>Risk {risk.score}/100</span>
    </span>
  );
}

function RecoverableMicroBar({
  paperValueUsd,
  realExitValueUsd,
  trapped,
  testId,
}: {
  paperValueUsd: number;
  realExitValueUsd: number;
  trapped: boolean;
  testId?: string;
}) {
  const pct = trapped
    ? 0
    : paperValueUsd > 0
      ? Math.min(100, Math.max(0, (realExitValueUsd / paperValueUsd) * 100))
      : realExitValueUsd > 0
        ? 100
        : 0;
  const tone =
    pct >= 90
      ? { bar: 'bg-gain', text: 'text-gain' }
      : pct >= 60
        ? { bar: 'bg-warn', text: 'text-warn' }
        : { bar: 'bg-loss', text: 'text-loss' };

  return (
    <div data-testid={testId} className="pt-1">
      <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
        <span className="font-sans text-fg-subtle">Recoverable</span>
        <span className={`num font-semibold ${tone.text}`}>
          {Math.round(pct)}%
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2 ring-1 ring-inset ring-border/40">
        <div
          className={`h-full rounded-full transition-all duration-200 ${tone.bar}`}
          style={{ width: `${pct > 0 ? Math.max(4, pct) : 0}%` }}
        />
      </div>
    </div>
  );
}

function PriceCollapseBadge({
  severity,
  dropPct,
}: {
  severity?: PriceCollapseSeverity;
  dropPct?: number;
}) {
  const tone =
    severity === 'CRITICAL'
      ? 'border-loss/50 bg-loss/15 text-loss'
      : 'border-warn/45 bg-warn/10 text-warn';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${tone}`}
    >
      <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span className="num">
        Price Collapse
        {dropPct !== undefined && dropPct > 0 ? ` (-${dropPct.toFixed(1)}%)` : ''}
      </span>
    </span>
  );
}

function getSortValue(token: TokenExitBreakdown, key: TokenSortKey): number | string {
  switch (key) {
    case 'symbol':
      return token.symbol.toLowerCase();
    case 'paperValue':
      return Number.isFinite(token.paperValueUsd) ? token.paperValueUsd : 0;
    case 'realExit':
      return isTokenTrapped(token)
        ? 0
        : Number.isFinite(token.realExitValueUsd)
          ? token.realExitValueUsd
          : 0;
    case 'haircut':
      return getRowHaircutUsd(token);
    case 'priceImpact':
      return Number.isFinite(token.priceImpactPct) ? token.priceImpactPct : 0;
  }
}

function formatPoolAge(poolCreatedAt?: string): { label: string; isNew: boolean } | null {
  if (!poolCreatedAt) return null;
  const createdMs = Date.parse(poolCreatedAt);
  if (!Number.isFinite(createdMs)) return null;
  const ageHours = Math.max(0, (Date.now() - createdMs) / (60 * 60 * 1000));
  if (ageHours < 24) {
    return { label: `${Math.max(1, Math.round(ageHours))}h old`, isNew: true };
  }
  const ageDays = Math.floor(ageHours / 24);
  if (ageDays < 30) {
    return { label: `${ageDays}d old`, isNew: ageDays < 7 };
  }
  const ageMonths = Math.floor(ageDays / 30);
  return { label: `${ageMonths}mo old`, isNew: false };
}

function formatBagToPoolPct(paperUsd: number, reserveUsd: number): string | null {
  if (!Number.isFinite(paperUsd) || !Number.isFinite(reserveUsd) || paperUsd <= 0 || reserveUsd <= 0) {
    return null;
  }
  const pct = (paperUsd / reserveUsd) * 100;
  if (pct >= 999) return '>999%';
  if (pct >= 10) return `${pct.toFixed(0)}%`;
  if (pct >= 1) return `${pct.toFixed(1)}%`;
  return `${pct.toFixed(2)}%`;
}

function DrainRadarDetailPanel({
  drain,
  token,
  onClose,
  testId,
}: {
  drain: DrainRadarResponse;
  token?: TokenExitBreakdown;
  onClose?: () => void;
  testId?: string;
}) {
  const poolAge = formatPoolAge(drain.poolCreatedAt);
  const bagToPoolPct = token
    ? formatBagToPoolPct(token.paperValueUsd, drain.reserveInUsd)
    : null;
  const bagToPoolHigh = Boolean(
    token && drain.reserveInUsd > 0 && token.paperValueUsd / drain.reserveInUsd >= 0.1,
  );
  const buys = drain.txns24hBuys ?? 0;
  const sells = drain.txns24hSells ?? 0;
  const totalTxns = buys + sells;
  const buyPct = totalTxns > 0 ? Math.round((buys / totalTxns) * 100) : 50;

  return (
    <div
      data-testid={testId}
      className="overflow-hidden rounded-lg border border-border bg-bg p-3.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {drain.isDrained ? (
            <Flame className="h-4 w-4 text-loss" aria-hidden="true" />
          ) : (
            <Radar className="h-4 w-4 text-accent" aria-hidden="true" />
          )}
          <span className="font-semibold text-fg">
            Drain Radar: {drain.dex} ({drain.status})
          </span>
          {drain.isDrained ? (
            <span className="rounded border border-loss/50 bg-loss/15 px-2 py-0.5 text-[11px] font-semibold text-loss">
              {drain.detectionMethod === 'reserve_delta'
                ? `Reserve Drop${drain.reserveDropPct !== undefined ? ` (-${drain.reserveDropPct.toFixed(1)}%)` : ''}`
                : TERMS.RECENTLY_DRAINED}
            </span>
          ) : null}
          {drain.isPriceCollapsed ? (
            <PriceCollapseBadge
              severity={drain.priceCollapseSeverity}
              dropPct={drain.priceDrop24hPct}
            />
          ) : null}
          {drain.dataSource === 'demo_fallback' ? (
            <span className="rounded border border-warn/45 bg-warn/10 px-1.5 py-0.5 text-[10px] font-medium text-warn">
              Simulated Demo
            </span>
          ) : null}
          <Address
            address={drain.poolAddress}
            type="account"
            label={`${drain.dex} pool`}
          />
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drain radar detail"
            title="Close drain radar detail"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface-2 text-fg-muted transition hover:border-fg-subtle hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-4">
        <div className="rounded-md border border-border bg-surface px-2.5 py-2">
          <span className="text-[11px] text-fg-subtle">Reserve</span>
          <strong className="num mt-0.5 block text-fg">
            {formatUsd(drain.reserveInUsd)}
          </strong>
        </div>
        <div className="rounded-md border border-border bg-surface px-2.5 py-2">
          <span className="text-[11px] text-fg-subtle">24h Volume</span>
          <strong className="num mt-0.5 block text-fg">
            {formatUsd(drain.volume24hUsd)}
          </strong>
        </div>
        <div className="rounded-md border border-border bg-surface px-2.5 py-2">
          <span className="text-[11px] text-fg-subtle">Recent Removals</span>
          <strong className="num mt-0.5 block text-loss">
            {drain.recentRemoveCount} ({formatUsd(drain.recentRemoveTotalUsd)})
          </strong>
        </div>
        <div className="rounded-md border border-border bg-surface px-2.5 py-2">
          <span className="text-[11px] text-fg-subtle">Method</span>
          <strong className="mt-0.5 block text-fg">
            {formatDetectionMethodLabel(drain.detectionMethod)}
          </strong>
          <span className="mt-0.5 block font-mono text-[10px] text-fg-subtle">
            {drain.detectionMethod}
          </span>
        </div>
      </div>

      {/* Zero-latency CoinGecko pool signals */}
      {(poolAge ||
        drain.priceChange24hPct !== undefined ||
        totalTxns > 0 ||
        bagToPoolPct) ? (
        <div
          data-testid="drain-pool-signals"
          className="mt-2 grid gap-2 sm:grid-cols-4"
        >
          <div className="rounded-md border border-border bg-surface px-2.5 py-2">
            <span className="text-[11px] text-fg-subtle">Pool Age</span>
            <strong
              className={`num mt-0.5 block ${
                poolAge?.isNew ? 'text-warn' : 'text-fg'
              }`}
            >
              {poolAge ? poolAge.label : 'Unknown'}
            </strong>
          </div>
          <div className="rounded-md border border-border bg-surface px-2.5 py-2">
            <span className="text-[11px] text-fg-subtle">24h Price Change</span>
            <strong
              className={`num mt-0.5 block ${
                drain.priceChange24hPct === undefined
                  ? 'text-fg-muted'
                  : drain.priceChange24hPct >= 0
                    ? 'text-gain'
                    : 'text-loss'
              }`}
            >
              {drain.priceChange24hPct === undefined
                ? '—'
                : `${drain.priceChange24hPct >= 0 ? '+' : ''}${drain.priceChange24hPct.toFixed(1)}%`}
            </strong>
          </div>
          <div className="rounded-md border border-border bg-surface px-2.5 py-2">
            <span className="text-[11px] text-fg-subtle">24h Buys / Sells</span>
            {totalTxns > 0 ? (
              <div className="mt-1 space-y-1">
                <div className="num flex items-center justify-between text-[11px]">
                  <span className="text-gain">{buys}B</span>
                  <span className="text-loss">{sells}S</span>
                </div>
                <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-loss/70">
                  <div
                    className="h-full bg-gain"
                    style={{ width: `${buyPct}%` }}
                  />
                </div>
              </div>
            ) : (
              <strong className="mt-0.5 block text-fg-muted">—</strong>
            )}
          </div>
          <div className="rounded-md border border-border bg-surface px-2.5 py-2">
            <span className="text-[11px] text-fg-subtle">Bag vs. Pool</span>
            <strong
              className={`num mt-0.5 block ${
                bagToPoolHigh ? 'text-loss' : 'text-fg'
              }`}
            >
              {bagToPoolPct ? `${bagToPoolPct} of pool` : '—'}
            </strong>
          </div>
        </div>
      ) : null}

      {/* On-demand 24h OHLCV sparkline & Liquidity Event Timeline */}
      <div className="mt-2 grid gap-2 lg:grid-cols-2">
        <OhlcvSparkline candles={drain.ohlcv24h ?? []} />
        <LiquidityEventTimeline
          events={drain.events}
          poolAddress={drain.poolAddress}
          detectionMethodLabel={formatDetectionMethodLabel(drain.detectionMethod)}
          detectionMethod={drain.detectionMethod}
          isDrained={drain.isDrained}
          reserveDropPct={drain.reserveDropPct}
        />
      </div>
    </div>
  );
}

function SortIcon({
  active,
  dir,
}: {
  active: boolean;
  dir: SortDirection;
}) {
  if (!active) {
    return (
      <ArrowUpDown
        className="h-3 w-3 text-fg-subtle opacity-60 transition-opacity group-hover:opacity-100"
        aria-hidden="true"
      />
    );
  }
  return dir === 'asc' ? (
    <ArrowUp className="h-3 w-3 text-accent" aria-hidden="true" />
  ) : (
    <ArrowDown className="h-3 w-3 text-accent" aria-hidden="true" />
  );
}

export function TokenExitTable({
  tokens,
  isLoading = false,
  onSelectSmartSplit,
  onSelectExitNow,
  onInspectDrain,
  inspectingPoolAddress = null,
  drainInspection = null,
  onCloseDrain,
  expandedTraceMint,
  onToggleTrace,
}: TokenExitTableProps) {
  const prefersReducedMotion = useReducedMotion();
  const instantMotion =
    Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';
  const [filter, setFilter] = useState<TokenFilterKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [internalTraceMint, setInternalTraceMint] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: TokenSortKey; dir: SortDirection }>({
    key: 'haircut',
    dir: 'desc',
  });

  const activeTraceMint =
    expandedTraceMint !== undefined ? expandedTraceMint : internalTraceMint;
  const setTraceMint = (mint: string | null) => {
    if (onToggleTrace) {
      onToggleTrace(mint);
    } else {
      setInternalTraceMint(mint);
    }
  };

  const counts = useMemo(() => {
    let trapped = 0;
    let drained = 0;
    let healthy = 0;
    for (const token of tokens) {
      const isTrapped = isTokenTrapped(token);
      const isDrained = isPoolDrained(token.primaryPool);
      if (isTrapped) trapped += 1;
      if (isDrained) drained += 1;
      if (!isTrapped && !isDrained) healthy += 1;
    }
    return {
      all: tokens.length,
      trapped,
      drained,
      healthy,
    };
  }, [tokens]);

  const viewTokens = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = tokens.filter((token) => {
      if (q) {
        const matchesQuery =
          token.symbol.toLowerCase().includes(q) ||
          token.name.toLowerCase().includes(q) ||
          token.mint.toLowerCase().includes(q);
        if (!matchesQuery) return false;
      }
      if (filter === 'all') return true;
      const isTrapped = isTokenTrapped(token);
      const isDrained = isPoolDrained(token.primaryPool);
      if (filter === 'trapped') return isTrapped;
      if (filter === 'drained') return isDrained;
      return !isTrapped && !isDrained;
    });

    return [...filtered].sort((a, b) => {
      const valA = getSortValue(a, sort.key);
      const valB = getSortValue(b, sort.key);
      let cmp = 0;
      if (typeof valA === 'string' && typeof valB === 'string') {
        cmp = valA.localeCompare(valB);
      } else {
        cmp = Number(valA) - Number(valB);
      }
      return sort.dir === 'asc' ? cmp : -cmp;
    });
  }, [tokens, filter, searchQuery, sort]);

  const toggleSort = (key: TokenSortKey) => {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
        : { key, dir: key === 'symbol' ? 'asc' : 'desc' },
    );
  };

  if (isLoading && tokens.length === 0) {
    return (
      <section
        data-testid="token-table-skeleton"
        aria-busy="true"
        className="rounded-xl border border-border bg-surface p-5"
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="h-5 w-52 animate-pulse rounded bg-surface-2" />
          <div className="h-4 w-36 animate-pulse rounded bg-surface-2" />
        </div>
        <div className="space-y-3">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-16 animate-pulse rounded-lg bg-surface-2/70"
            />
          ))}
        </div>
      </section>
    );
  }

  if (tokens.length === 0) {
    return (
      <section
        data-testid="empty-wallet-notice"
        className="rounded-xl border border-border bg-surface p-8 text-center"
      >
        <p className="text-base font-semibold text-fg">
          No fungible tokens found in this wallet
        </p>
        <p className="mt-1.5 text-sm text-fg-muted">
          This Solana address currently holds zero SPL or Token-2022 balances above 0. Try pasting another wallet or choosing one of the mainnet wallets above.
        </p>
      </section>
    );
  }

  const filterChips: Array<{ key: TokenFilterKey; label: string; count: number }> = [
    { key: 'all', label: 'All', count: counts.all },
    { key: 'trapped', label: 'Trapped', count: counts.trapped },
    { key: 'drained', label: 'Drained', count: counts.drained },
    { key: 'healthy', label: 'Healthy', count: counts.healthy },
  ];

  const col2SortKeys: TokenSortKey[] = [
    'paperValue',
    'realExit',
    'haircut',
    'priceImpact',
  ];
  const col2AriaSort: 'ascending' | 'descending' | 'none' = col2SortKeys.includes(
    sort.key,
  )
    ? sort.dir === 'asc'
      ? 'ascending'
      : 'descending'
    : 'none';

  return (
    <section className="rounded-xl border border-border bg-surface">
      {/* Header & Filter Chips */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-6">
        <div>
          <h2 className="font-display text-base font-semibold text-fg">
            Token Breakdown &amp; Drain Radar
          </h2>
          <p className="text-xs text-fg-muted">
            All positions shown transparently, including trapped or no-route tokens.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search token or mint..."
              aria-label="Search tokens"
              data-testid="token-search-input"
              className="h-7 w-44 rounded-md border border-border bg-bg pr-2.5 pl-8 text-xs text-fg placeholder-fg-subtle transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:w-52"
            />
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter tokens"
          >
            {filterChips.map((chip) => {
              const active = filter === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setFilter(chip.key)}
                  aria-pressed={active}
                  data-testid={`filter-chip-${chip.key}`}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                    active
                      ? 'border-accent bg-accent/15 text-accent'
                      : 'border-border bg-bg text-fg-muted hover:border-fg-subtle hover:text-fg'
                  }`}
                >
                  <span>{chip.label}</span>
                  <span className="num rounded bg-surface-2 px-1.5 py-0.2 text-[10px] text-fg-muted">
                    {chip.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Empty Filter State */}
      {viewTokens.length === 0 ? (
        <div
          data-testid="filter-empty-state"
          className="flex flex-col items-center justify-center gap-3 px-6 py-10 text-center"
        >
          <p className="text-sm font-medium text-fg">
            No tokens match this filter
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setSearchQuery('');
            }}
            data-testid="filter-empty-reset"
            aria-label="Reset to All"
            title="Reset to All"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-accent/50 bg-accent/15 text-accent transition hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Table (md+) */}
          <div className="hidden w-full md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="sticky top-[var(--topbar-h)] z-20 bg-surface-2/95 backdrop-blur-sm">
                <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
                  <th
                    scope="col"
                    aria-sort={
                      sort.key === 'symbol'
                        ? sort.dir === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                    className="px-4 py-2.5 align-top sm:px-6"
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort('symbol')}
                      className={`group inline-flex cursor-pointer items-center gap-1.5 text-left uppercase tracking-wider transition focus-visible:text-accent focus-visible:outline-none ${
                        sort.key === 'symbol' ? 'text-accent' : 'hover:text-fg'
                      }`}
                    >
                      <span>Token &amp; Balance</span>
                      <SortIcon active={sort.key === 'symbol'} dir={sort.dir} />
                    </button>
                  </th>

                  <th
                    scope="col"
                    aria-sort={col2AriaSort}
                    className="px-4 py-2.5 align-top"
                  >
                    <div className="flex flex-col gap-1">
                      <span>Paper vs. Exit</span>
                      <div
                        role="group"
                        aria-label="Sort by Paper vs. Exit metric"
                        className="-ml-1.5 inline-flex items-center gap-0.5 whitespace-nowrap text-[11px] font-medium normal-case tracking-normal"
                      >
                        {(
                          [
                            {
                              key: 'paperValue',
                              shortLabel: 'Paper',
                              label: 'Paper Value',
                            },
                            {
                              key: 'realExit',
                              shortLabel: 'Exit',
                              label: 'Real Exit Value',
                            },
                            {
                              key: 'haircut',
                              shortLabel: 'Haircut',
                              label: 'Haircut',
                            },
                            {
                              key: 'priceImpact',
                              shortLabel: 'Impact',
                              label: 'Price Impact',
                            },
                          ] as const
                        ).map((opt) => {
                          const isActive = sort.key === opt.key;
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() => toggleSort(opt.key)}
                              aria-pressed={isActive}
                              aria-label={opt.label}
                              title={`Sort by ${opt.label}`}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 leading-4 transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent ${
                                isActive
                                  ? 'bg-accent/15 font-semibold text-accent ring-1 ring-inset ring-accent/30'
                                  : 'text-fg-muted/75 hover:bg-bg/70 hover:text-fg'
                              }`}
                            >
                              <span>{opt.shortLabel}</span>
                              {isActive ? (
                                <SortIcon active={true} dir={sort.dir} />
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </th>

                  <th scope="col" className="px-4 py-2.5 align-top">
                    Pool &amp; Drain Status
                  </th>

                  <th scope="col" className="px-4 py-2.5 align-top">
                    Liquidity Status
                  </th>

                  <th
                    scope="col"
                    className="px-4 py-2.5 text-right align-top sm:px-6"
                  >
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-border">
                {viewTokens.map((token) => {
                  const trapped = isTokenTrapped(token);
                  const isUsdc = token.mint === USDC_MINT;
                  const drained = isPoolDrained(token.primaryPool);
                  const isUrgentExit =
                    !trapped &&
                    (drained || Boolean(token.primaryPool?.isPriceCollapsed));
                  const haircutUsd = getRowHaircutUsd(token);
                  const impactPct = Number.isFinite(token.priceImpactPct)
                    ? token.priceImpactPct * 100
                    : 0;
                  const displayRealExit = trapped ? 0 : token.realExitValueUsd;
                  const actionsDisabled = trapped || isUsdc;
                  const isTraceExpanded = activeTraceMint === token.mint;
                  const isDrainExpanded = Boolean(
                    drainInspection &&
                      token.primaryPool &&
                      drainInspection.poolAddress ===
                        token.primaryPool.poolAddress,
                  );

                  return (
                    <Fragment key={token.mint}>
                      <tr
                        id={`token-row-${token.mint}`}
                        data-testid={`token-row-${token.mint}`}
                        className={`transition hover:bg-surface-2/60 ${
                          trapped
                            ? 'border-l-2 border-l-loss/70 bg-loss/5'
                            : drained
                              ? 'border-l-2 border-l-warn/70 bg-warn/5'
                              : ''
                        }`}
                      >
                        {/* Column 1: Token & Balance */}
                        <td className="px-4 py-4 align-top sm:px-6">
                          <div className="flex items-start gap-3">
                            <TokenAvatar
                              symbol={token.symbol}
                              logoUri={token.logoUri}
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Link
                                  href={`/token/${encodeURIComponent(token.mint)}`}
                                  onClick={(e) => e.stopPropagation()}
                                  data-testid={`token-report-link-${token.mint}`}
                                  title={`Open full Token Risk Report for ${token.symbol}`}
                                  className="group/link inline-flex items-center gap-0.5 rounded font-semibold text-fg transition hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                                >
                                  <span>{token.symbol}</span>
                                  <ArrowUpRight
                                    className="h-3 w-3 text-fg-subtle opacity-60 transition group-hover/link:translate-x-0.5 group-hover/link:-translate-y-0.5 group-hover/link:text-accent group-hover/link:opacity-100"
                                    aria-hidden="true"
                                  />
                                </Link>
                                {token.tokenProgram === 'token-2022' ? (
                                  <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-fg-muted">
                                    Token-2022
                                  </span>
                                ) : null}
                              </div>
                              <p className="max-w-[180px] truncate text-xs text-fg-muted">
                                {token.name}
                              </p>
                              <div className="mt-1">
                                <Address
                                  address={token.mint}
                                  type="token"
                                  label={token.symbol}
                                />
                              </div>
                              <p className="num mt-1 text-xs text-fg">
                                {formatTokenAmount(token.uiBalance)} {token.symbol}
                              </p>
                              {token.spotPriceUsd > 0 ? (
                                <p className="num text-[11px] text-fg-subtle">
                                  @ {formatSpotPrice(token.spotPriceUsd)}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        </td>

                        {/* Column 2: Paper vs. Exit */}
                        <td className="px-4 py-4 align-top">
                          <div className="num space-y-1 text-xs">
                            <div className="flex items-center justify-between gap-3">
                              <span className="font-sans text-fg-muted">
                                {TERMS.PAPER_VALUE}:
                              </span>
                              <span className="text-fg">
                                {formatUsd(token.paperValueUsd)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                              <span className="font-sans text-fg-muted">
                                {TERMS.REAL_EXIT_VALUE}:
                              </span>
                              <span
                                className={`font-semibold ${
                                  trapped
                                    ? 'text-loss'
                                    : impactPct >= 10
                                      ? 'text-warn'
                                      : 'text-gain'
                                }`}
                              >
                                {formatUsd(displayRealExit)}
                              </span>
                            </div>
                            <RecoverableMicroBar
                              paperValueUsd={token.paperValueUsd}
                              realExitValueUsd={displayRealExit}
                              trapped={trapped}
                              testId={`recoverable-bar-${token.mint}`}
                            />
                            <div className="flex items-center justify-between gap-3 pt-0.5">
                              <span className="font-sans text-fg-muted">
                                {TERMS.PRICE_IMPACT}:
                              </span>
                              {trapped && !token.routeFound ? (
                                <span className="font-semibold text-loss">
                                  No Route
                                </span>
                              ) : impactPct <= 0.05 ? (
                                <span className="text-gain">0%</span>
                              ) : (
                                <span
                                  className={`font-semibold ${
                                    impactPct >= 20
                                      ? 'text-loss'
                                      : impactPct >= 5
                                        ? 'text-warn'
                                        : 'text-gain'
                                  }`}
                                >
                                  Impact -{impactPct.toFixed(1)}%
                                </span>
                              )}
                            </div>
                            {haircutUsd > 0.01 ? (
                              <div className="flex items-center justify-between gap-2 pt-0.5">
                                <span className="text-[11px] text-loss">
                                  Loss: -{formatUsd(haircutUsd)}
                                </span>
                                <MiniImpactSparkline token={token} />
                              </div>
                            ) : (
                              <div className="flex justify-end pt-0.5">
                                <MiniImpactSparkline token={token} />
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Column 3: Pool & Drain Status */}
                        <td className="px-4 py-4 align-top">
                          {token.primaryPool ? (
                            <div className="space-y-1.5">
                              {/* Line 1: Pool identity + Drain Radar action */}
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-medium text-fg">
                                  {token.primaryPool.dex}
                                </span>
                                <Address
                                  address={token.primaryPool.poolAddress}
                                  type="account"
                                  label={`${token.symbol} pool`}
                                />
                                {onInspectDrain ? (
                                  <button
                                    type="button"
                                    aria-expanded={isDrainExpanded}
                                    aria-label={
                                      inspectingPoolAddress ===
                                      token.primaryPool.poolAddress
                                        ? 'Checking Drain Radar'
                                        : 'Drain Radar'
                                    }
                                    title={
                                      inspectingPoolAddress ===
                                      token.primaryPool.poolAddress
                                        ? 'Checking Drain Radar...'
                                        : isDrainExpanded
                                          ? 'Hide Drain Radar'
                                          : 'Drain Radar'
                                    }
                                    onClick={() => {
                                      if (isDrainExpanded && onCloseDrain) {
                                        onCloseDrain();
                                      } else {
                                        onInspectDrain(token, token.primaryPool!);
                                      }
                                    }}
                                    disabled={
                                      inspectingPoolAddress ===
                                      token.primaryPool.poolAddress
                                    }
                                    className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50 ${
                                      isDrainExpanded
                                        ? 'border-accent bg-accent/15 text-accent'
                                        : 'border-border bg-surface-2 text-accent hover:border-accent/60 hover:bg-accent/10'
                                    }`}
                                  >
                                    {inspectingPoolAddress ===
                                    token.primaryPool.poolAddress ? (
                                      <Loader2
                                        className="h-3.5 w-3.5 animate-spin"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <Radar
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                    )}
                                  </button>
                                ) : null}
                              </div>

                              {/* Line 2: Single primary status pill */}
                              <div className="flex flex-wrap items-center gap-2">
                                {drained ? (
                                  <>
                                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-loss/50 bg-loss/15 px-2 py-0.5 text-xs font-semibold text-loss">
                                      <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                                      Liquidity Drained
                                    </span>
                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-loss">
                                      {TERMS.RECENTLY_DRAINED}
                                      {token.primaryPool.recentRemoveUsd > 0
                                        ? ` (-${formatUsd(token.primaryPool.recentRemoveUsd)})`
                                        : ''}
                                      <InfoTip term="RECENTLY_DRAINED" />
                                    </span>
                                  </>
                                ) : token.primaryPool.isPriceCollapsed ? (
                                  <PriceCollapseBadge
                                    severity={token.primaryPool.priceCollapseSeverity}
                                    dropPct={token.primaryPool.priceDrop24hPct}
                                  />
                                ) : token.primaryPool.drainSeverity === 'WARNING' ? (
                                  <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-warn/45 bg-warn/10 px-2 py-0.5 text-[11px] font-medium text-warn">
                                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                    Thin Pool / Drain Risk
                                  </span>
                                ) : token.primaryPool.status === 'Unknown' ? (
                                  <span className="inline-flex items-center whitespace-nowrap rounded border border-border bg-surface-2 px-2 py-0.5 text-[11px] text-fg-muted">
                                    Drain Status: Unknown
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center whitespace-nowrap rounded border border-gain/40 bg-gain/10 px-2 py-0.5 text-[11px] text-gain">
                                    Pool Healthy
                                  </span>
                                )}
                              </div>

                              {/* Line 3: Compact single-line secondary metadata */}
                              <div className="num flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-fg-muted">
                                <span>
                                  Liquidity: {formatUsd(token.primaryPool.reserveInUsd)}
                                </span>
                                {(() => {
                                  const bagPct = formatBagToPoolPct(
                                    token.paperValueUsd,
                                    token.primaryPool.reserveInUsd,
                                  );
                                  if (!bagPct) return null;
                                  const highRatio =
                                    token.primaryPool.reserveInUsd > 0 &&
                                    token.paperValueUsd / token.primaryPool.reserveInUsd >= 0.1;
                                  return (
                                    <>
                                      <span aria-hidden="true" className="text-border">·</span>
                                      <span
                                        className={
                                          highRatio
                                            ? 'font-semibold text-loss'
                                            : 'text-fg-muted'
                                        }
                                      >
                                        Bag {bagPct}
                                      </span>
                                    </>
                                  );
                                })()}
                                {drained && token.primaryPool.isPriceCollapsed ? (
                                  <>
                                    <span aria-hidden="true" className="text-border">·</span>
                                    <span
                                      title="24h price collapse detected"
                                      className="font-medium text-loss"
                                    >
                                      Price Collapse
                                      {token.primaryPool.priceDrop24hPct !== undefined &&
                                      token.primaryPool.priceDrop24hPct > 0
                                        ? ` (-${token.primaryPool.priceDrop24hPct.toFixed(1)}%)`
                                        : ''}
                                    </span>
                                  </>
                                ) : null}
                                {token.exitRisk ? (
                                  <>
                                    <span aria-hidden="true" className="text-border">·</span>
                                    <ExitRiskInline risk={token.exitRisk} />
                                  </>
                                ) : null}
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <span className="inline-flex items-center whitespace-nowrap rounded border border-border bg-surface-2 px-2 py-0.5 text-[11px] text-fg-muted">
                                No Active Pool
                              </span>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-fg-subtle">
                                <span>Drain Status: Unknown</span>
                                {token.exitRisk ? (
                                  <>
                                    <span aria-hidden="true" className="text-border">·</span>
                                    <ExitRiskInline risk={token.exitRisk} />
                                  </>
                                ) : null}
                              </div>
                            </div>
                          )}
                        </td>

                        {/* Column 4: Liquidity Status */}
                        <td className="px-4 py-4 align-top">
                          {trapped ? (
                            <div className="flex flex-col items-start gap-1.5">
                              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-loss/50 bg-loss/15 px-2 py-0.5 text-xs font-semibold text-loss">
                                <AlertOctagon className="h-3.5 w-3.5" aria-hidden="true" />
                                {TERMS.TRAPPED}
                                <InfoTip term="TRAPPED" />
                              </span>
                              <span className="num text-[11px] font-semibold text-loss">
                                $0 Real Exit
                              </span>
                            </div>
                          ) : isUrgentExit ? (
                            <div className="flex flex-col items-start gap-1">
                              {token.status === 'HIGH_IMPACT' || impactPct >= 5 ? (
                                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-warn/45 bg-warn/10 px-2 py-0.5 text-xs font-semibold text-warn">
                                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                  High Impact
                                </span>
                              ) : (
                                <span className="inline-flex items-center whitespace-nowrap rounded border border-gain/40 bg-gain/10 px-2 py-0.5 text-xs font-semibold text-gain">
                                  Liquid
                                </span>
                              )}
                              <span className="whitespace-nowrap text-[11px] font-medium text-loss">
                                Exit now recommended
                              </span>
                            </div>
                          ) : token.status === 'HIGH_IMPACT' || impactPct >= 5 ? (
                            <div className="flex flex-col items-start gap-1">
                              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-warn/45 bg-warn/10 px-2 py-0.5 text-xs font-semibold text-warn">
                                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                High Impact
                              </span>
                              <span className="text-[11px] text-fg-muted">
                                Split recommended
                              </span>
                            </div>
                          ) : (
                            <span className="inline-flex items-center whitespace-nowrap rounded border border-gain/40 bg-gain/10 px-2 py-0.5 text-xs font-semibold text-gain">
                              Liquid
                            </span>
                          )}
                        </td>

                        {/* Column 5: Actions */}
                        <td className="px-4 py-4 text-right align-top sm:px-6">
                          <div className="flex flex-col items-end gap-2">
                            <div className="flex flex-wrap justify-end gap-1.5">
                              <button
                                type="button"
                                data-testid={`trace-btn-${token.mint}`}
                                aria-expanded={isTraceExpanded}
                                aria-label={isTraceExpanded ? 'Hide Trace' : 'Trace'}
                                onClick={() =>
                                  setTraceMint(isTraceExpanded ? null : token.mint)
                                }
                                title={
                                  isTraceExpanded
                                    ? 'Hide visual trace'
                                    : 'Trace — Inspect calculation math, swap route hops, and What-If simulator'
                                }
                                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                                  isTraceExpanded
                                    ? 'border-accent bg-accent/15 text-accent'
                                    : 'border-border bg-surface-2 text-fg-muted hover:border-accent/50 hover:text-fg'
                                }`}
                              >
                                {isTraceExpanded ? (
                                  <ChevronUp className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => onSelectSmartSplit(token)}
                                disabled={actionsDisabled}
                                aria-label="Smart Split"
                                title={
                                  trapped
                                    ? 'Blocked: Trapped / No Route'
                                    : isUsdc
                                      ? 'Already held in USDC'
                                      : 'Smart Split — Simulate 1x / 4x / 10x Exit'
                                }
                                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-2 disabled:text-fg-subtle ${
                                  isUrgentExit
                                    ? 'border-border bg-surface-2 text-fg-muted hover:border-accent/50 hover:text-accent'
                                    : 'border-accent/50 bg-accent/15 text-accent hover:bg-accent/25'
                                }`}
                              >
                                <Split className="h-4 w-4" aria-hidden="true" />
                              </button>

                              <button
                                type="button"
                                onClick={() => onSelectExitNow(token)}
                                disabled={actionsDisabled}
                                aria-label="Exit Now"
                                title={
                                  trapped
                                    ? 'Blocked: Trapped / No Route'
                                    : isUsdc
                                      ? 'Already held in USDC'
                                      : 'Exit Now — Prepare 1x swap transaction'
                                }
                                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-2 disabled:text-fg-subtle ${
                                  isUrgentExit
                                    ? 'border-loss/55 bg-loss/15 text-loss hover:bg-loss/25 focus-visible:ring-loss/60'
                                    : 'border-warn/50 bg-warn/15 text-warn hover:bg-warn/25 focus-visible:ring-warn/60'
                                }`}
                              >
                                <Zap className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>

                            {trapped ? (
                              <span className="text-[11px] text-loss">
                                Swap blocked — no liquid route
                              </span>
                            ) : isUsdc ? (
                              <span className="text-[11px] text-fg-subtle">
                                Already USDC
                              </span>
                            ) : null}
                          </div>
                        </td>
                      </tr>

                      {instantMotion ? (
                        isTraceExpanded ? (
                          <tr
                            key={`trace-${token.mint}`}
                            className="bg-surface-2/40"
                          >
                            <td colSpan={5} className="px-4 py-3 sm:px-6">
                              <TokenTracePanel
                                token={token}
                                drainInspection={drainInspection}
                                isLoadingDrain={
                                  Boolean(token.primaryPool) &&
                                  inspectingPoolAddress ===
                                    token.primaryPool?.poolAddress
                                }
                                onInspectDrain={onInspectDrain}
                                onSelectSmartSplit={onSelectSmartSplit}
                                onClose={() => setTraceMint(null)}
                              />
                            </td>
                          </tr>
                        ) : null
                      ) : (
                        <AnimatePresence initial={false}>
                          {isTraceExpanded ? (
                            <motion.tr
                              key={`trace-${token.mint}`}
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.16 }}
                              className="bg-surface-2/40"
                            >
                              <td colSpan={5} className="px-4 py-3 sm:px-6">
                                <TokenTracePanel
                                  token={token}
                                  drainInspection={drainInspection}
                                  isLoadingDrain={
                                    Boolean(token.primaryPool) &&
                                    inspectingPoolAddress ===
                                      token.primaryPool?.poolAddress
                                  }
                                  onInspectDrain={onInspectDrain}
                                  onSelectSmartSplit={onSelectSmartSplit}
                                  onClose={() => setTraceMint(null)}
                                />
                              </td>
                            </motion.tr>
                          ) : null}
                        </AnimatePresence>
                      )}

                      {instantMotion ? (
                        isDrainExpanded && drainInspection ? (
                          <tr
                            key={`drain-${token.mint}`}
                            className="bg-surface-2/40"
                          >
                            <td colSpan={5} className="px-4 py-3 sm:px-6">
                              <DrainRadarDetailPanel
                                drain={drainInspection}
                                token={token}
                                onClose={onCloseDrain}
                                testId="drain-radar-detail"
                              />
                            </td>
                          </tr>
                        ) : null
                      ) : (
                        <AnimatePresence>
                          {isDrainExpanded && drainInspection ? (
                            <motion.tr
                              key={`drain-${token.mint}`}
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={
                                prefersReducedMotion
                                  ? { duration: 0.01 }
                                  : { duration: 0.15 }
                              }
                              className="bg-surface-2/40"
                            >
                              <td colSpan={5} className="px-4 py-3 sm:px-6">
                                <DrainRadarDetailPanel
                                  drain={drainInspection}
                                  token={token}
                                  onClose={onCloseDrain}
                                  testId="drain-radar-detail"
                                />
                              </td>
                            </motion.tr>
                          ) : null}
                        </AnimatePresence>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards (< md) */}
          <div className="divide-y divide-border md:hidden">
            {viewTokens.map((token) => {
              const trapped = isTokenTrapped(token);
              const isUsdc = token.mint === USDC_MINT;
              const drained = isPoolDrained(token.primaryPool);
              const isUrgentExit =
                !trapped &&
                (drained || Boolean(token.primaryPool?.isPriceCollapsed));
              const haircutUsd = getRowHaircutUsd(token);
              const impactPct = Number.isFinite(token.priceImpactPct)
                ? token.priceImpactPct * 100
                : 0;
              const displayRealExit = trapped ? 0 : token.realExitValueUsd;
              const actionsDisabled = trapped || isUsdc;
              const isTraceExpanded = activeTraceMint === token.mint;
              const isDrainExpanded = Boolean(
                drainInspection &&
                  token.primaryPool &&
                  drainInspection.poolAddress ===
                    token.primaryPool.poolAddress,
              );

              return (
                <article
                  key={token.mint}
                  id={`token-card-${token.mint}`}
                  data-testid={`token-card-${token.mint}`}
                  className={`space-y-3 p-4 ${
                    trapped
                      ? 'border-l-2 border-l-loss/70 bg-loss/5'
                      : drained
                        ? 'border-l-2 border-l-warn/70 bg-warn/5'
                        : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <TokenAvatar symbol={token.symbol} logoUri={token.logoUri} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            href={`/token/${encodeURIComponent(token.mint)}`}
                            onClick={(e) => e.stopPropagation()}
                            title={`Open full Token Risk Report for ${token.symbol}`}
                            className="inline-flex items-center gap-0.5 rounded font-semibold text-fg transition hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                          >
                            <span>{token.symbol}</span>
                            <ArrowUpRight
                              className="h-3 w-3 text-fg-subtle"
                              aria-hidden="true"
                            />
                          </Link>
                          {token.tokenProgram === 'token-2022' ? (
                            <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-fg-muted">
                              Token-2022
                            </span>
                          ) : null}
                        </div>
                        <p className="num text-xs text-fg-muted">
                          {formatTokenAmount(token.uiBalance)} {token.symbol}
                        </p>
                        <Address
                          address={token.mint}
                          type="token"
                          label={token.symbol}
                        />
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      {trapped ? (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-loss/50 bg-loss/15 px-2 py-0.5 text-[11px] font-semibold text-loss">
                          {TERMS.TRAPPED}
                        </span>
                      ) : token.status === 'HIGH_IMPACT' || impactPct >= 5 ? (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-warn/45 bg-warn/10 px-2 py-0.5 text-[11px] font-semibold text-warn">
                          High Impact
                        </span>
                      ) : (
                        <span className="inline-flex items-center whitespace-nowrap rounded border border-gain/40 bg-gain/10 px-2 py-0.5 text-[11px] font-semibold text-gain">
                          Liquid
                        </span>
                      )}
                      {isUrgentExit ? (
                        <span className="mt-1 block whitespace-nowrap text-[11px] font-medium text-loss">
                          Exit now recommended
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {/* Paper -> Real Exit & Haircut */}
                  <div className="num space-y-2 rounded-lg border border-border bg-bg p-2.5 text-xs">
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <p className="font-sans text-[10px] uppercase text-fg-subtle">
                          {TERMS.PAPER_VALUE}
                        </p>
                        <p className="font-semibold text-fg">
                          {formatUsd(token.paperValueUsd)}
                        </p>
                      </div>
                      <div>
                        <p className="font-sans text-[10px] uppercase text-fg-subtle">
                          {TERMS.REAL_EXIT_VALUE}
                        </p>
                        <p
                          className={`font-semibold ${
                            trapped
                              ? 'text-loss'
                              : impactPct >= 10
                                ? 'text-warn'
                                : 'text-gain'
                          }`}
                        >
                          {formatUsd(displayRealExit)}
                        </p>
                      </div>
                      <div>
                        <p className="font-sans text-[10px] uppercase text-fg-subtle">
                          Haircut
                        </p>
                        <div className="flex items-center justify-between gap-2">
                          <p
                            className={`font-semibold ${
                              haircutUsd > 0.01 ? 'text-loss' : 'text-fg-muted'
                            }`}
                          >
                            {haircutUsd > 0.01 ? `-${formatUsd(haircutUsd)}` : '$0'}
                          </p>
                          <MiniImpactSparkline token={token} />
                        </div>
                      </div>
                    </div>
                    <RecoverableMicroBar
                      paperValueUsd={token.paperValueUsd}
                      realExitValueUsd={displayRealExit}
                      trapped={trapped}
                    />
                  </div>

                  {/* Pool & Drain indicator */}
                  {token.primaryPool ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-medium text-fg">
                          {token.primaryPool.dex}
                        </span>
                        <span className="num text-fg-muted">
                          {formatUsd(token.primaryPool.reserveInUsd)}
                        </span>
                        {drained ? (
                          <span className="inline-flex items-center gap-1 rounded border border-loss/50 bg-loss/15 px-1.5 py-0.5 text-[11px] font-semibold text-loss">
                            <Flame className="h-3 w-3" aria-hidden="true" />
                            Liquidity Drained
                          </span>
                        ) : token.primaryPool.isPriceCollapsed ? (
                          <PriceCollapseBadge
                            severity={token.primaryPool.priceCollapseSeverity}
                            dropPct={token.primaryPool.priceDrop24hPct}
                          />
                        ) : null}
                        {token.exitRisk ? (
                          <ExitRiskInline risk={token.exitRisk} />
                        ) : null}
                      </div>
                      {onInspectDrain ? (
                        <button
                          type="button"
                          aria-expanded={isDrainExpanded}
                          aria-label={
                            inspectingPoolAddress ===
                            token.primaryPool.poolAddress
                              ? 'Checking Drain Radar'
                              : 'Drain Radar'
                          }
                          title={
                            isDrainExpanded
                              ? 'Hide Drain Radar'
                              : 'Drain Radar'
                          }
                          onClick={() => {
                            if (isDrainExpanded && onCloseDrain) {
                              onCloseDrain();
                            } else {
                              onInspectDrain(token, token.primaryPool!);
                            }
                          }}
                          disabled={
                            inspectingPoolAddress ===
                            token.primaryPool.poolAddress
                          }
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50 ${
                            isDrainExpanded
                              ? 'border-accent bg-accent/15 text-accent'
                              : 'border-border bg-surface-2 text-accent hover:border-accent/60 hover:bg-accent/10'
                          }`}
                        >
                          {inspectingPoolAddress ===
                          token.primaryPool.poolAddress ? (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <Radar className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  <AnimatePresence initial={false}>
                    {isDrainExpanded && drainInspection ? (
                      <motion.div
                        key={drainInspection.poolAddress}
                        initial={
                          instantMotion
                            ? { opacity: 0 }
                            : { opacity: 0, height: 0 }
                        }
                        animate={
                          instantMotion
                            ? { opacity: 1 }
                            : { opacity: 1, height: 'auto' }
                        }
                        exit={
                          instantMotion
                            ? { opacity: 0 }
                            : { opacity: 0, height: 0 }
                        }
                        transition={{ duration: instantMotion ? 0.01 : 0.18 }}
                        className="overflow-hidden"
                      >
                        <DrainRadarDetailPanel
                          drain={drainInspection}
                          token={token}
                          onClose={onCloseDrain}
                          testId="drain-radar-detail-mobile"
                        />
                      </motion.div>
                    ) : null}
                  </AnimatePresence>

                  {/* Actions */}
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setTraceMint(isTraceExpanded ? null : token.mint)
                      }
                      aria-expanded={isTraceExpanded}
                      aria-label={isTraceExpanded ? 'Hide Trace' : 'Trace'}
                      title={
                        isTraceExpanded ? 'Hide visual trace' : 'Visual Trace'
                      }
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                        isTraceExpanded
                          ? 'border-accent bg-accent/15 text-accent'
                          : 'border-border bg-surface-2 text-fg-muted hover:border-accent/50 hover:text-fg'
                      }`}
                    >
                      {isTraceExpanded ? (
                        <ChevronUp className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectSmartSplit(token)}
                      disabled={actionsDisabled}
                      aria-label="Smart Split"
                      title={
                        trapped
                          ? 'Blocked: Trapped / No Route'
                          : isUsdc
                            ? 'Already held in USDC'
                            : 'Smart Split'
                      }
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-2 disabled:text-fg-subtle ${
                        isUrgentExit
                          ? 'border-border bg-surface-2 text-fg-muted hover:border-accent/50 hover:text-accent'
                          : 'border-accent/50 bg-accent/15 text-accent hover:bg-accent/25'
                      }`}
                    >
                      <Split className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectExitNow(token)}
                      disabled={actionsDisabled}
                      aria-label="Exit Now"
                      title={
                        trapped
                          ? 'Blocked: Trapped / No Route'
                          : isUsdc
                            ? 'Already held in USDC'
                            : 'Exit Now'
                      }
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-2 disabled:text-fg-subtle ${
                        isUrgentExit
                          ? 'border-loss/55 bg-loss/15 text-loss hover:bg-loss/25 focus-visible:ring-loss/60'
                          : 'border-warn/50 bg-warn/15 text-warn hover:bg-warn/25 focus-visible:ring-warn/60'
                      }`}
                    >
                      <Zap className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  {instantMotion ? (
                    isTraceExpanded ? (
                      <TokenTracePanel
                        token={token}
                        drainInspection={drainInspection}
                        isLoadingDrain={
                          Boolean(token.primaryPool) &&
                          inspectingPoolAddress ===
                            token.primaryPool?.poolAddress
                        }
                        onInspectDrain={onInspectDrain}
                        onSelectSmartSplit={onSelectSmartSplit}
                        onClose={() => setTraceMint(null)}
                      />
                    ) : null
                  ) : (
                    <AnimatePresence initial={false}>
                      {isTraceExpanded ? (
                        <motion.div
                          key={`trace-mobile-${token.mint}`}
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.18 }}
                          className="overflow-hidden"
                        >
                          <TokenTracePanel
                            token={token}
                            drainInspection={drainInspection}
                            isLoadingDrain={
                              Boolean(token.primaryPool) &&
                              inspectingPoolAddress ===
                                token.primaryPool?.poolAddress
                            }
                            onInspectDrain={onInspectDrain}
                            onSelectSmartSplit={onSelectSmartSplit}
                            onClose={() => setTraceMint(null)}
                          />
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
