'use client';

import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Calculator,
  ExternalLink,
  Flame,
  Radar,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { Address } from '@/components/ui/Address';
import {
  LiquidityEventTimeline,
  OhlcvSparkline,
} from '@/components/ui/DrainRadarCharts';
import { SwapRouteDiagram } from '@/components/ui/SwapRouteDiagram';
import { WhatIfExitSlider } from '@/components/ui/WhatIfExitSlider';
import {
  formatDetectionMethodLabel,
  formatPriceSourceLabel,
  formatSpotPrice,
  formatTokenBalance,
  formatUsdValue,
  getExitRiskGridColsClass,
} from '@/lib/trace-utils';
import type {
  DrainRadarResponse,
  PoolDrainSummary,
  TokenExitBreakdown,
} from '@/lib/types';

function formatPoolAgeShort(createdAt?: string): {
  label: string;
  isNew: boolean;
} | null {
  if (!createdAt) return null;
  const ms = Date.parse(createdAt);
  if (!Number.isFinite(ms)) return null;
  const ageHours = Math.max(0, Math.floor((Date.now() - ms) / 3_600_000));
  if (ageHours < 24) return { label: `${ageHours}h old`, isNew: true };
  const ageDays = Math.floor(ageHours / 24);
  if (ageDays < 30) return { label: `${ageDays}d old`, isNew: ageDays < 7 };
  return { label: `${Math.floor(ageDays / 30)}mo old`, isNew: false };
}

export type TraceTabKey = 'math' | 'what-if' | 'pool';

export interface TokenTracePanelProps {
  token: TokenExitBreakdown;
  initialTab?: TraceTabKey;
  drainInspection?: DrainRadarResponse | null;
  isLoadingDrain?: boolean;
  onInspectDrain?: (token: TokenExitBreakdown, pool: PoolDrainSummary) => void;
  onSelectSmartSplit?: (token: TokenExitBreakdown) => void;
  onClose: () => void;
}

export function TokenTracePanel({
  token,
  initialTab = 'math',
  drainInspection,
  isLoadingDrain = false,
  onInspectDrain,
  onSelectSmartSplit,
  onClose,
}: TokenTracePanelProps) {
  const prefersReducedMotion = useReducedMotion();
  const instantMotion =
    Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';
  const [activeTab, setActiveTab] = useState<TraceTabKey>(initialTab);

  const isTrapped =
    token.status === 'ILLIQUID_TRAPPED' ||
    !token.routeFound ||
    token.priceImpactPct > 0.95;

  const poolReserve = token.primaryPool?.reserveInUsd ?? 0;
  const bagToPoolPct =
    poolReserve > 0 && token.paperValueUsd > 0
      ? (token.paperValueUsd / poolReserve) * 100
      : null;

  const matchingDrain =
    drainInspection &&
    token.primaryPool &&
    drainInspection.poolAddress === token.primaryPool.poolAddress
      ? drainInspection
      : null;

  const reasonSummary = (() => {
    if (token.quoteTrace?.source === 'usdc_direct') {
      return 'USDC is already cash-equivalent ($1.00 peg), so there is zero round-trip slippage.';
    }
    if (isTrapped) {
      return 'Jupiter Swap V2 could not find an exit route under 95% price impact, meaning selling this bag would destroy nearly all value.';
    }
    if (token.primaryPool?.isDrained) {
      if (
        token.primaryPool.detectionMethod === 'reserve_delta' ||
        token.primaryPool.recentRemoveUsd <= 0
      ) {
        const dropText =
          token.primaryPool.reserveDropPct !== undefined
            ? ` (${token.primaryPool.reserveDropPct.toFixed(1)}% drop)`
            : '';
        return `Pool USD reserve fell sharply${dropText} on ${token.primaryPool.dex} (may include token price drop), leaving thin depth for your exit.`;
      }
      return `Large liquidity removals (-${formatUsdValue(token.primaryPool.recentRemoveUsd)}) drained the ${token.primaryPool.dex} pool, leaving thin reserves for your exit.`;
    }
    if (token.primaryPool?.isPriceCollapsed) {
      const dropStr =
        token.primaryPool.priceDrop24hPct !== undefined
          ? `${token.primaryPool.priceDrop24hPct.toFixed(1)}%`
          : 'sharply';
      return `Token price collapsed (-${dropStr} in 24h) on ${token.primaryPool.dex}, shrinking USD pool depth without abnormal LP withdrawals.`;
    }
    if (bagToPoolPct !== null && bagToPoolPct >= 10) {
      return `Your position equals ${bagToPoolPct.toFixed(0)}% of the ${token.primaryPool?.dex ?? 'pool'} reserve (${formatUsdValue(poolReserve)}), causing ${(token.priceImpactPct * 100).toFixed(1)}% AMM slippage if sold all at once.`;
    }
    if (token.lossUsd > 0.01) {
      return `Live Jupiter routing quotes ${formatUsdValue(token.realExitValueUsd)} after ${(token.priceImpactPct * 100).toFixed(1)}% price impact and swap fees.`;
    }
    return 'Deep pool liquidity easily absorbs your entire position with negligible slippage.';
  })();

  const handleTabClick = (tab: TraceTabKey) => {
    setActiveTab(tab);
    if (
      tab === 'pool' &&
      token.primaryPool &&
      !matchingDrain &&
      !isLoadingDrain &&
      onInspectDrain
    ) {
      onInspectDrain(token, token.primaryPool);
    }
  };

  const activePool = token.primaryPool;
  const activeReserve =
    matchingDrain?.reserveInUsd ?? activePool?.reserveInUsd ?? 0;
  const activeVolume =
    matchingDrain?.volume24hUsd ?? activePool?.volume24hUsd ?? 0;
  const activeMethod =
    matchingDrain?.detectionMethod ?? activePool?.detectionMethod;
  const activeMethodLabel = formatDetectionMethodLabel(activeMethod);
  const isPoolDrained = Boolean(
    matchingDrain?.isDrained ?? activePool?.isDrained,
  );
  const poolSeverity =
    matchingDrain?.drainSeverity ?? activePool?.drainSeverity ?? 'NONE';
  const isPriceCollapsed = Boolean(
    matchingDrain?.isPriceCollapsed ?? activePool?.isPriceCollapsed,
  );
  const priceCollapseSeverity =
    matchingDrain?.priceCollapseSeverity ??
    activePool?.priceCollapseSeverity ??
    'NONE';
  const priceDrop24hPct =
    matchingDrain?.priceDrop24hPct ?? activePool?.priceDrop24hPct;
  const removeUsd =
    matchingDrain?.recentRemoveTotalUsd ?? activePool?.recentRemoveUsd ?? 0;
  const removeCount = matchingDrain?.recentRemoveCount ?? 0;
  const poolAge = formatPoolAgeShort(
    matchingDrain?.poolCreatedAt ?? activePool?.poolCreatedAt,
  );
  const buys24h = matchingDrain?.txns24hBuys ?? activePool?.txns24hBuys ?? 0;
  const sells24h =
    matchingDrain?.txns24hSells ?? activePool?.txns24hSells ?? 0;
  const totalTxns24h = buys24h + sells24h;
  const buyPct24h =
    totalTxns24h > 0 ? Math.round((buys24h / totalTxns24h) * 100) : 50;
  const fdvUsd = matchingDrain?.fdvUsd ?? activePool?.fdvUsd;
  const reserveDropPct =
    matchingDrain?.reserveDropPct ?? activePool?.reserveDropPct;
  const poolStatus = matchingDrain?.status ?? activePool?.status;
  const turnoverRatio =
    activeReserve > 0 && activeVolume > 0 ? activeVolume / activeReserve : null;
  const bagTier =
    bagToPoolPct === null
      ? null
      : bagToPoolPct >= 10
        ? {
            label: 'Heavy — split exit',
            text: 'text-loss',
            bar: 'bg-loss',
          }
        : bagToPoolPct >= 2
          ? {
              label: 'Moderate impact',
              text: 'text-warn',
              bar: 'bg-warn',
            }
          : {
              label: 'Low impact',
              text: 'text-gain',
              bar: 'bg-gain',
            };

  return (
    <motion.div
      data-testid={`token-trace-panel-${token.mint}`}
      initial={instantMotion ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        instantMotion
          ? { duration: 0 }
          : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
      }
      className="manga-panel shinobi-scroll-card relative overflow-hidden rounded-xl border-2 border-accent/65 bg-bg p-4 text-xs sm:p-5"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-accent to-transparent"
      />
      {/* Header + Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-border pb-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            aria-hidden="true"
            className="hanko-stamp inline-flex h-6 w-6 items-center justify-center rounded-sm border border-accent bg-accent/15 font-display text-xs font-black text-accent-text"
          >
            術
          </span>
          <span className="font-display text-sm font-black uppercase tracking-wide text-fg">
            Jutsu Route Trace — {token.symbol}
          </span>
          <span className="headband-plate rounded border border-border bg-surface-2/90 px-2 py-0.5 font-mono text-[10px] font-bold text-fg-muted">
            {formatPriceSourceLabel(token.priceSource)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label={`Trace views for ${token.symbol}`}
            className="inline-flex gap-0.5 rounded-lg border border-border bg-surface p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'math'}
              aria-label="Math & Route"
              title="Math & Route"
              onClick={() => handleTabClick('math')}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                activeTab === 'math'
                  ? 'border-accent/35 bg-accent/15 text-accent-text shadow-xs'
                  : 'border-transparent text-fg-muted hover:bg-surface-2/60 hover:text-fg'
              }`}
            >
              <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'what-if'}
              aria-label="What-If Simulator"
              title="What-If Simulator"
              onClick={() => handleTabClick('what-if')}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                activeTab === 'what-if'
                  ? 'border-accent/35 bg-accent/15 text-accent-text shadow-xs'
                  : 'border-transparent text-fg-muted hover:bg-surface-2/60 hover:text-fg'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'pool'}
              aria-label="Pool Health"
              title="Pool Health"
              onClick={() => handleTabClick('pool')}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                activeTab === 'pool'
                  ? 'border-accent/35 bg-accent/15 text-accent-text shadow-xs'
                  : 'border-transparent text-fg-muted hover:bg-surface-2/60 hover:text-fg'
              }`}
            >
              <Radar className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={`Close visual trace for ${token.symbol}`}
            title="Close"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-fg-muted transition hover:border-fg-subtle hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Tab 1: Math & Route */}
      {activeTab === 'math' ? (
        <motion.div
          key="tab-math"
          initial={instantMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={instantMotion ? { duration: 0 } : { duration: 0.16 }}
          className="mt-4 space-y-3"
          data-testid="trace-tab-math"
        >
          <div className="grid gap-2.5 md:grid-cols-3">
            {/* Step 1: Spot Value */}
            <div className="shinobi-scroll-card rounded-lg border-2 border-border bg-surface p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                  <span aria-hidden="true" className="hanko-stamp rounded-sm border border-border px-1 text-[9px] font-black text-accent-text">壱</span>
                  1. Displayed Spot Value
                </span>
                <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-fg-muted">
                  {formatPriceSourceLabel(token.priceSource)}
                </span>
              </div>
              <p className="num mt-1.5 text-base font-bold text-fg">
                {formatUsdValue(token.paperValueUsd)}
              </p>
              <p className="num mt-1 rounded border border-border/80 bg-bg px-2 py-1 text-[11px] text-fg-muted">
                {formatTokenBalance(token.uiBalance)} {token.symbol} ×{' '}
                {formatSpotPrice(token.spotPriceUsd)}
              </p>
            </div>

            {/* Step 2: Real Exit */}
            <div className="shinobi-scroll-card rounded-lg border-2 border-border bg-surface p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                  <span aria-hidden="true" className="hanko-stamp rounded-sm border border-border px-1 text-[9px] font-black text-accent-text">弐</span>
                  2. Executable Exit Quote
                </span>
                <span className="rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] font-semibold text-accent-text">
                  Jupiter Swap V2
                </span>
              </div>
              <p
                className={`num mt-1.5 text-base font-bold ${
                  isTrapped ? 'text-loss' : 'text-gain'
                }`}
              >
                {isTrapped ? '$0' : formatUsdValue(token.realExitValueUsd)}
              </p>
              <p className="num mt-1 rounded border border-border/80 bg-bg px-2 py-1 text-[11px] text-fg-muted">
                100% sell impact:{' '}
                {isTrapped
                  ? 'No viable route (>95%)'
                  : `${(token.priceImpactPct * 100).toFixed(1)}%`}
              </p>
            </div>

            {/* Step 3: Slippage Impact Reason */}
            <div className="shinobi-scroll-card rounded-lg border-2 border-border bg-surface p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                  <span aria-hidden="true" className="hanko-stamp rounded-sm border border-border px-1 text-[9px] font-black text-loss">参</span>
                  3. Slippage Impact
                </span>
                <span className="num text-[10px] font-bold text-loss">
                  {token.haircutPct > 0 ? `-${token.haircutPct.toFixed(1)}%` : '0%'}
                </span>
              </div>
              <p
                className={`num mt-1.5 text-base font-bold ${
                  token.lossUsd > 0.01 ? 'text-loss' : 'text-gain'
                }`}
              >
                {token.lossUsd > 0.01 ? `-${formatUsdValue(token.lossUsd)}` : '$0'}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-fg-muted">
                {reasonSummary}
              </p>
            </div>
          </div>

          <SwapRouteDiagram token={token} />

          {token.exitRisk ? (
            <div
              className="manga-panel rounded-xl border-2 border-border bg-surface p-3"
              data-testid="exit-risk-breakdown"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`hanko-stamp inline-flex h-5 w-5 items-center justify-center rounded-sm border font-display text-[10px] font-black ${
                      token.exitRisk.level === 'LOW'
                        ? 'border-gain bg-gain/12 text-gain'
                        : token.exitRisk.level === 'MEDIUM'
                          ? 'border-warn bg-warn/12 text-warn'
                          : 'border-loss bg-loss/12 text-loss'
                    }`}
                  >
                    {token.exitRisk.level === 'LOW' ? '安' : '危'}
                  </span>
                  {token.exitRisk.level === 'LOW' ? (
                    <ShieldCheck className="h-4 w-4 text-gain" aria-hidden="true" />
                  ) : (
                    <ShieldAlert
                      className={`h-4 w-4 ${
                        token.exitRisk.level === 'MEDIUM' ? 'text-warn' : 'text-loss'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <span className="font-display text-xs font-bold text-fg">
                    Exit Risk Score: {token.exitRisk.score}/100 ({token.exitRisk.label})
                  </span>
                </div>
                <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-fg-muted">
                  Powered by CoinGecko
                </span>
              </div>

              <div
                data-testid="exit-risk-factors-grid"
                className={`mt-2.5 grid gap-2 ${getExitRiskGridColsClass(token.exitRisk.factors.length)}`}
              >
                {token.exitRisk.factors.map((factor) => {
                  const tone =
                    factor.severity === 'danger'
                      ? 'border-loss/35 bg-loss/5 text-loss'
                      : factor.severity === 'warn'
                        ? 'border-warn/35 bg-warn/5 text-warn'
                        : 'border-border/80 bg-bg/60 text-gain';
                  return (
                    <div
                      key={factor.id}
                      className={`rounded-md border px-2.5 py-1.5 text-[11px] ${tone}`}
                    >
                      <div className="flex items-center justify-between gap-1 font-semibold">
                        <span className="text-fg">{factor.label}</span>
                        <span className="num">
                          +{factor.points}/{factor.maxPoints}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-fg-muted">
                        {factor.detail}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </motion.div>
      ) : null}

      {/* Tab 2: What-If Simulator */}
      {activeTab === 'what-if' ? (
        <motion.div
          key="tab-what-if"
          initial={instantMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={instantMotion ? { duration: 0 } : { duration: 0.16 }}
          className="mt-4"
          data-testid="trace-tab-what-if"
        >
          <WhatIfExitSlider
            token={token}
            onOpenSmartSplit={
              !isTrapped && onSelectSmartSplit
                ? () => onSelectSmartSplit(token)
                : undefined
            }
          />
        </motion.div>
      ) : null}

      {/* Tab 3: Pool Health */}
      {activeTab === 'pool' ? (
        <motion.div
          key="tab-pool"
          initial={instantMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={instantMotion ? { duration: 0 } : { duration: 0.16 }}
          className="mt-4 space-y-3"
          data-testid="trace-tab-pool"
        >
          {!activePool ? (
            <div className="rounded-lg border border-border bg-surface p-3.5 text-fg-muted">
              No active DEX pool was indexed for this token (e.g. native USDC or unpooled mint).
            </div>
          ) : (
            <>
              {/* Row 1: Pool Identity & Health Status Strip */}
              <div
                className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border-2 px-3.5 py-2.5 ${
                  isPoolDrained
                    ? 'explosive-tag border-loss bg-loss/8'
                    : poolSeverity === 'WARNING'
                      ? 'border-warn/60 bg-warn/8'
                      : 'border-border bg-surface/90'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  {isPoolDrained ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-loss/40 bg-loss/15 px-2 py-0.5 text-[11px] font-semibold text-loss">
                      <Flame className="h-3 w-3" aria-hidden="true" />
                      Liquidity Drained
                    </span>
                  ) : poolSeverity === 'WARNING' ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-warn/40 bg-warn/15 px-2 py-0.5 text-[11px] font-semibold text-warn">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      Watch Liquidity
                    </span>
                  ) : poolStatus === 'Unknown' ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-fg-muted">
                      Drain Status: Unknown
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md border border-gain/35 bg-gain/10 px-2 py-0.5 text-[11px] font-semibold text-gain">
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      Pool Healthy
                    </span>
                  )}

                  {isPriceCollapsed ? (
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                        priceCollapseSeverity === 'CRITICAL'
                          ? 'border-loss/40 bg-loss/15 text-loss'
                          : 'border-warn/40 bg-warn/15 text-warn'
                      }`}
                    >
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      <span className="num">
                        Price Collapse
                        {priceDrop24hPct !== undefined && priceDrop24hPct > 0
                          ? ` (-${priceDrop24hPct.toFixed(1)}%)`
                          : ''}
                      </span>
                    </span>
                  ) : null}

                  <span className="font-semibold text-fg">
                    {activePool.dex}
                  </span>

                  <Address
                    address={activePool.poolAddress}
                    type="account"
                    label={`${activePool.dex} pool`}
                    className="text-[11px]"
                  />

                  {poolAge ? (
                    <span
                      className={`num rounded border border-border/80 bg-bg/60 px-1.5 py-0.5 text-[10px] ${
                        poolAge.isNew ? 'text-warn' : 'text-fg-muted'
                      }`}
                    >
                      {poolAge.label}
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {totalTxns24h > 0 ? (
                    <div className="flex items-center gap-1.5 text-[10px]">
                      <span className="num text-fg-muted">
                        <span className="text-gain">{buys24h}B</span>
                        {' / '}
                        <span className="text-loss">{sells24h}S</span>
                      </span>
                      <div className="flex h-1.5 w-14 overflow-hidden rounded-full bg-loss/70">
                        <div
                          className="h-full bg-gain"
                          style={{ width: `${buyPct24h}%` }}
                        />
                      </div>
                    </div>
                  ) : null}

                  <span className="rounded border border-border/80 bg-bg/70 px-2 py-0.5 text-[10px] text-fg-muted">
                    {activeMethodLabel}
                  </span>
                </div>
              </div>

              {/* Row 2: 4-Column KPI Grid */}
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="shinobi-scroll-card rounded-lg border-2 border-border bg-surface px-3.5 py-3">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                    Pool Reserve
                  </span>
                  <strong className="num mt-1 block text-base font-bold text-fg">
                    {formatUsdValue(activeReserve)}
                  </strong>
                  <span className="num mt-1 block text-[11px] text-fg-muted">
                    {reserveDropPct !== undefined && reserveDropPct > 0
                      ? `-${reserveDropPct.toFixed(0)}% vs baseline`
                      : fdvUsd !== undefined && fdvUsd > 0
                        ? `FDV ${formatUsdValue(fdvUsd)}`
                        : `Active ${activePool.dex} liquidity`}
                  </span>
                </div>

                <div className="rounded-lg border border-border bg-surface px-3.5 py-3">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                    24h Volume
                  </span>
                  <strong className="num mt-1 block text-base font-bold text-fg">
                    {formatUsdValue(activeVolume)}
                  </strong>
                  <span className="num mt-1 block text-[11px] text-fg-muted">
                    {turnoverRatio !== null
                      ? `${turnoverRatio.toFixed(2)}x reserve turnover`
                      : '24h DEX swap volume'}
                  </span>
                </div>

                <div className="rounded-lg border border-border bg-surface px-3.5 py-3">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                      Your Bag vs Pool
                    </span>
                    {bagTier ? (
                      <span className={`text-[10px] font-medium ${bagTier.text}`}>
                        {bagTier.label}
                      </span>
                    ) : null}
                  </div>
                  <strong
                    className={`num mt-1 block text-base font-bold ${
                      bagTier ? bagTier.text : 'text-fg'
                    }`}
                  >
                    {bagToPoolPct !== null ? `${bagToPoolPct.toFixed(1)}%` : '—'}
                  </strong>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                    <div
                      className={`h-full rounded-full ${
                        bagTier ? bagTier.bar : 'bg-fg-subtle'
                      }`}
                      style={{
                        width: `${
                          bagToPoolPct !== null
                            ? Math.min(100, Math.max(4, bagToPoolPct))
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-surface px-3.5 py-3">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                    LP Removals (24h)
                  </span>
                  <strong
                    className={`num mt-1 block text-base font-bold ${
                      removeUsd > 0 ? 'text-loss' : 'text-gain'
                    }`}
                  >
                    {removeUsd > 0 ? `-${formatUsdValue(removeUsd)}` : '$0'}
                  </strong>
                  <span className="mt-1 block text-[11px] text-fg-muted">
                    {removeCount > 0
                      ? `${removeCount} removal${removeCount === 1 ? '' : 's'} · ${activeMethodLabel}`
                      : removeUsd > 0
                        ? `Recent removals · ${activeMethodLabel}`
                        : isPoolDrained && activeMethod === 'reserve_delta'
                          ? `Reserve drop (no LP feed) · ${activeMethodLabel}`
                          : `No LP drain · ${activeMethodLabel}`}
                  </span>
                </div>
              </div>

              {/* Row 3: 2-Column Data Visualization Grid */}
              {isLoadingDrain && !matchingDrain ? (
                <div className="grid items-stretch gap-3 lg:grid-cols-2">
                  <div className="flex min-h-[172px] flex-col justify-between rounded-lg border border-border bg-surface p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-fg-muted">
                        24h Pool Price
                      </span>
                      <span className="h-4 w-20 animate-pulse rounded bg-surface-2" />
                    </div>
                    <div className="h-20 w-full animate-pulse rounded bg-surface-2/60" />
                    <span className="text-[11px] text-fg-subtle">
                      Loading live 24h OHLCV candles...
                    </span>
                  </div>
                  <div className="flex min-h-[172px] flex-col justify-between rounded-lg border border-border bg-surface p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-fg-muted">
                        Liquidity Events (24h)
                      </span>
                      <span className="h-4 w-16 animate-pulse rounded bg-surface-2" />
                    </div>
                    <div className="h-20 w-full animate-pulse rounded bg-surface-2/60" />
                    <span className="text-[11px] text-fg-subtle">
                      Scanning on-chain LP add/remove history...
                    </span>
                  </div>
                </div>
              ) : matchingDrain ? (
                <div className="grid items-stretch gap-3 lg:grid-cols-2">
                  <OhlcvSparkline candles={matchingDrain.ohlcv24h ?? []} />
                  <LiquidityEventTimeline
                    events={matchingDrain.events}
                    poolAddress={matchingDrain.poolAddress}
                    detectionMethodLabel={activeMethodLabel}
                    detectionMethod={activeMethod}
                    isDrained={isPoolDrained}
                    reserveDropPct={matchingDrain.reserveDropPct}
                  />
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3.5 py-3">
                  <span className="flex items-center gap-2 text-fg-muted">
                    <Radar className="h-4 w-4 text-accent-text" aria-hidden="true" />
                    Inspect full 24h price chart and on-chain LP add/remove history for this pool.
                  </span>
                  <div className="flex items-center gap-2">
                    <a
                      href={`https://solscan.io/account/${encodeURIComponent(activePool.poolAddress)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Solscan"
                      title="View pool on Solscan"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-bg text-fg-muted transition hover:border-accent/50 hover:text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                    {onInspectDrain ? (
                      <button
                        type="button"
                        onClick={() => onInspectDrain(token, activePool)}
                        aria-label="Load Pool History"
                        title="Load Pool History"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-accent/50 bg-accent/15 text-accent-text transition hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                      >
                        <Radar className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                </div>
              )}
            </>
          )}
        </motion.div>
      ) : null}
    </motion.div>
  );
}
