'use client';

import { useId, useMemo, useState } from 'react';
import { Activity, AlertTriangle, ExternalLink, ShieldCheck } from 'lucide-react';
import { formatSpotPrice } from '@/lib/trace-utils';
import type {
  DrainDetectionMethod,
  LiquidityRemoveEvent,
  OhlcvCandle,
} from '@/lib/types';

function formatPriceCompact(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0';
  if (price >= 1) return `$${price.toFixed(2)}`;
  if (price >= 0.01) return `$${price.toFixed(4)}`;
  if (price >= 0.0001) return `$${price.toFixed(6)}`;
  return formatSpotPrice(price);
}

function formatUsdCompact(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0';
  if (amount >= 1000) return `$${(amount / 1000).toFixed(1)}k`;
  return `$${amount.toFixed(0)}`;
}

function formatTimeShort(isoOrMs: string | number): string {
  const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  if (!Number.isFinite(ms)) return 'recent';
  const normalizedMs = ms < 1_000_000_000_000 ? ms * 1000 : ms;
  const diffMin = Math.max(0, Math.floor((Date.now() - normalizedMs) / 60_000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export function OhlcvSparkline({ candles }: { candles: OhlcvCandle[] }) {
  const gradId = useId();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const sortedCandles = useMemo(
    () => [...candles].sort((a, b) => a.timestamp - b.timestamp),
    [candles],
  );

  if (sortedCandles.length < 2) {
    return (
      <div
        data-testid="drain-ohlcv-empty"
        className="manga-panel shinobi-scroll-card flex min-h-[164px] flex-col rounded-xl border-2 border-border bg-bg/90 p-3.5"
      >
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="hanko-stamp inline-flex h-4 w-4 items-center justify-center rounded-sm border border-border font-display text-[9px] font-black text-fg-subtle"
            >
              波
            </span>
            <span className="font-display font-bold uppercase tracking-wide text-fg-muted">
              24h Pool Price
            </span>
            <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-fg-subtle">
              OHLCV
            </span>
          </div>
          <span className="rounded-md border border-border bg-bg/70 px-1.5 py-0.5 text-[10px] text-fg-subtle">
            Unavailable
          </span>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-1.5 py-3 text-center">
          <div className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface-2/80 text-fg-subtle">
            <Activity className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="text-xs font-medium text-fg-muted">
            24h price chart unavailable
          </p>
        </div>
      </div>
    );
  }

  const closes = sortedCandles.map((c) => c.close);
  const minPrice = Math.min(
    ...sortedCandles.map((c) => Math.min(c.low || c.close, c.close)),
  );
  const maxPrice = Math.max(
    ...sortedCandles.map((c) => Math.max(c.high || c.close, c.close)),
  );
  const span = maxPrice - minPrice || maxPrice * 0.01 || 1;

  const firstClose = closes[0];
  const lastClose = closes[closes.length - 1];
  const pctChange =
    firstClose > 0 ? ((lastClose - firstClose) / firstClose) * 100 : 0;
  const strokeColor =
    pctChange >= 0 ? 'var(--color-gain)' : 'var(--color-loss)';

  const coords = sortedCandles.map((c, idx) => {
    const xPct = (idx / (sortedCandles.length - 1)) * 100;
    const norm = (c.close - minPrice) / span;
    const yPct = 8 + (1 - norm) * 84;
    return { xPct, yPct };
  });

  const linePath = coords
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${p.xPct.toFixed(2)} ${p.yPct.toFixed(2)}`,
    )
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].xPct.toFixed(2)} 100 L ${coords[0].xPct.toFixed(2)} 100 Z`;

  const highY = 8;
  const lowY = 92;

  const activeIdx =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < sortedCandles.length
      ? hoveredIdx
      : null;
  const activeCandle =
    activeIdx !== null
      ? sortedCandles[activeIdx]
      : sortedCandles[sortedCandles.length - 1];
  const activeCoord =
    activeIdx !== null ? coords[activeIdx] : coords[coords.length - 1];
  const displayPctChange =
    activeIdx !== null && firstClose > 0
      ? ((activeCandle.close - firstClose) / firstClose) * 100
      : pctChange;

  const hoverPillAlign =
    activeCoord.xPct < 28
      ? 'left-0'
      : activeCoord.xPct > 72
        ? 'right-0'
        : '-translate-x-1/2';

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const idx = Math.round(ratio * (sortedCandles.length - 1));
    setHoveredIdx(idx);
  };

  return (
    <div
      data-testid="drain-ohlcv-sparkline"
      className="manga-panel shinobi-scroll-card flex min-h-[164px] flex-col justify-between rounded-xl border-2 border-border bg-bg/90 p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="hanko-stamp inline-flex h-4 w-4 items-center justify-center rounded-sm border border-accent/60 bg-accent/10 font-display text-[9px] font-black text-accent-text"
          >
            波
          </span>
          <span className="font-display font-bold uppercase tracking-wide text-fg">
            24h Pool Price
          </span>
          <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-fg-subtle">
            OHLCV
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {activeIdx !== null ? (
            <span className="text-[10px] text-fg-subtle">
              {formatTimeShort(activeCandle.timestamp)}
            </span>
          ) : null}
          <span className="num font-semibold text-fg">
            {formatPriceCompact(activeCandle.close)}
          </span>
          <span
            className={`num rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${
              displayPctChange >= 0
                ? 'border-gain/30 bg-gain/10 text-gain'
                : 'border-loss/30 bg-loss/10 text-loss'
            }`}
          >
            {displayPctChange >= 0 ? '+' : ''}
            {displayPctChange.toFixed(1)}%
          </span>
        </div>
      </div>

      {/* Reserved top gutter (pt-6) and dedicated right H/L column prevent any dot or pill overlap */}
      <div className="mt-1.5 flex items-end gap-2.5">
        <div
          className="relative min-w-0 flex-1 cursor-crosshair select-none pt-6"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {activeIdx !== null ? (
            <div
              data-testid="ohlcv-hover-readout"
              className={`num pointer-events-none absolute top-0 z-10 flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-surface-2/95 px-2 py-0.5 text-[10px] shadow-md backdrop-blur-sm ${hoverPillAlign}`}
              style={
                activeCoord.xPct >= 28 && activeCoord.xPct <= 72
                  ? { left: `${activeCoord.xPct}%` }
                  : undefined
              }
            >
              <span className="font-semibold text-fg">
                {formatPriceCompact(activeCandle.close)}
              </span>
              <span
                className={
                  displayPctChange >= 0 ? 'text-gain' : 'text-loss'
                }
              >
                {displayPctChange >= 0 ? '+' : ''}
                {displayPctChange.toFixed(1)}%
              </span>
              <span className="text-fg-subtle">
                · {formatTimeShort(activeCandle.timestamp)}
              </span>
            </div>
          ) : null}

          <div className="relative h-24 w-full">
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="h-full w-full overflow-visible"
              role="img"
              aria-label={`24-hour pool price chart, ${pctChange >= 0 ? 'up' : 'down'} ${Math.abs(pctChange).toFixed(1)}%, range ${formatPriceCompact(minPrice)} to ${formatPriceCompact(maxPrice)}`}
            >
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
                  <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
                </linearGradient>
              </defs>
              {/* High & Low dashed reference lines */}
              <line
                x1="0"
                y1={highY}
                x2="100"
                y2={highY}
                stroke="var(--color-border)"
                strokeOpacity="0.7"
                strokeDasharray="2 3"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1="0"
                y1={lowY}
                x2="100"
                y2={lowY}
                stroke="var(--color-border)"
                strokeOpacity="0.7"
                strokeDasharray="2 3"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
              {/* Open baseline reference */}
              <line
                x1="0"
                y1={coords[0].yPct.toFixed(2)}
                x2="100"
                y2={coords[0].yPct.toFixed(2)}
                stroke="var(--color-fg-subtle)"
                strokeOpacity="0.35"
                strokeDasharray="3 3"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
              <path d={areaPath} fill={`url(#${gradId})`} />
              <path
                d={linePath}
                fill="none"
                stroke={strokeColor}
                strokeWidth="5.5"
                strokeOpacity="0.22"
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={linePath}
                fill="none"
                stroke={strokeColor}
                strokeWidth="2.4"
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>

            {activeIdx !== null ? (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-accent/70"
                style={{ left: `${activeCoord.xPct}%` }}
              />
            ) : null}

            <span
              aria-hidden="true"
              className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-bg transition-[width,height] duration-100 ${
                activeIdx !== null ? 'h-3 w-3 shadow-sm' : 'h-2.5 w-2.5'
              }`}
              style={{
                left: `${activeCoord.xPct}%`,
                top: `${activeCoord.yPct}%`,
                backgroundColor: strokeColor,
              }}
            />
          </div>
        </div>

        {/* High / Low axis labels in a dedicated column outside the plot */}
        <div
          aria-hidden="true"
          className="num flex h-24 shrink-0 flex-col justify-between py-0.5 text-right text-[9px] font-medium text-fg-subtle"
        >
          <span>H {formatPriceCompact(maxPrice)}</span>
          <span>L {formatPriceCompact(minPrice)}</span>
        </div>
      </div>

      <div className="num mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-border/60 pt-2 text-[10px] text-fg-subtle">
        <span>24h ago</span>
        <span>
          Range {formatPriceCompact(minPrice)} – {formatPriceCompact(maxPrice)}
        </span>
        <span>Now</span>
      </div>
    </div>
  );
}

const SOLANA_SIG_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,96}$/;

export function LiquidityEventTimeline({
  events,
  poolAddress,
  detectionMethodLabel,
  detectionMethod,
  isDrained,
  reserveDropPct,
}: {
  events: LiquidityRemoveEvent[];
  poolAddress?: string;
  detectionMethodLabel?: string;
  detectionMethod?: DrainDetectionMethod | 'reserve_heuristic';
  isDrained?: boolean;
  reserveDropPct?: number;
}) {
  if (events.length === 0) {
    const isReserveDropWarning =
      detectionMethod === 'reserve_delta' && Boolean(isDrained);
    const isVerifiedNoLpDrain =
      detectionMethod === 'liquidity_events' && !isDrained;

    return (
      <div
        data-testid="drain-event-timeline-empty"
        className="manga-panel shinobi-scroll-card flex min-h-[164px] flex-col rounded-xl border-2 border-border bg-bg/90 p-3.5"
      >
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-display font-bold uppercase tracking-wide text-fg">
            <span
              aria-hidden="true"
              className="hanko-stamp inline-flex h-4 w-4 items-center justify-center rounded-sm border border-accent/60 bg-accent/10 text-[9px] font-black text-accent-text"
            >
              流
            </span>
            Liquidity Events (24h)
          </span>
          {isReserveDropWarning ? (
            <span className="explosive-tag num rounded-md border-2 border-warn bg-warn/15 px-1.5 py-0.5 text-[10px] font-bold text-warn">
              Reserve drop
            </span>
          ) : (
            <span className="num rounded-md border border-gain/40 bg-gain/10 px-1.5 py-0.5 text-[10px] font-bold text-gain">
              0 events
            </span>
          )}
        </div>

        <div className="flex flex-1 flex-col items-center justify-center gap-1.5 py-3 text-center">
          {isReserveDropWarning ? (
            <>
              <div className="flex h-8 w-8 items-center justify-center rounded-full border border-warn/35 bg-warn/10 text-warn">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              </div>
              <p className="text-xs font-medium text-fg">
                No per-tx LP event feed for this DEX
              </p>
              <p className="text-[11px] text-fg-subtle">
                USD pool reserve fell{' '}
                {reserveDropPct !== undefined
                  ? `${reserveDropPct.toFixed(1)}% `
                  : ''}
                from baseline (may include token price drop)
              </p>
            </>
          ) : isVerifiedNoLpDrain ? (
            <>
              <div className="flex h-8 w-8 items-center justify-center rounded-full border border-gain/25 bg-gain/10 text-gain">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </div>
              <p className="text-xs font-medium text-fg-muted">
                No LP withdrawals in the last 24h
              </p>
              <p className="text-[11px] text-fg-subtle">
                Verified via CoinGecko on-chain liquidity_events
              </p>
            </>
          ) : (
            <>
              <div className="flex h-8 w-8 items-center justify-center rounded-full border border-gain/25 bg-gain/10 text-gain">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </div>
              <p className="text-xs font-medium text-fg-muted">
                No recent liquidity add/remove events recorded
              </p>
              <p className="text-[11px] text-fg-subtle">
                No abnormal LP withdrawals detected in the last 24h
                {detectionMethodLabel ? ` · ${detectionMethodLabel}` : ''}
              </p>
            </>
          )}
          {poolAddress ? (
            <a
              href={`https://solscan.io/account/${encodeURIComponent(poolAddress)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-fg-muted transition hover:text-accent-text"
            >
              Inspect pool on Solscan
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          ) : null}
        </div>
      </div>
    );
  }

  const recent = events.slice(0, 6);
  const maxUsd = Math.max(1, ...recent.map((e) => e.amountUsd));
  const totalRemoveUsd = events
    .filter((e) => e.type === 'remove')
    .reduce((sum, e) => sum + e.amountUsd, 0);
  const totalAddUsd = events
    .filter((e) => e.type !== 'remove')
    .reduce((sum, e) => sum + e.amountUsd, 0);

  return (
    <div
      data-testid="drain-event-timeline"
      className="manga-panel shinobi-scroll-card flex min-h-[164px] flex-col justify-between rounded-xl border-2 border-border bg-bg/90 p-3.5"
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex min-w-0 items-center gap-1.5 font-display font-bold uppercase tracking-wide text-fg">
            <span
              aria-hidden="true"
              className="hanko-stamp inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-accent/60 bg-accent/10 text-[9px] font-black text-accent-text"
            >
              流
            </span>
            Liquidity Events (24h)
          </span>
          <div className="num flex flex-wrap items-center gap-2 whitespace-nowrap">
            {totalRemoveUsd > 0 ? (
              <span className="explosive-tag inline-flex items-center gap-1 rounded border border-loss/60 bg-loss/12 px-1.5 py-0.5 font-bold text-loss">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rotate-45 bg-loss"
                />
                -{formatUsdCompact(totalRemoveUsd)}
              </span>
            ) : null}
            {totalAddUsd > 0 ? (
              <span className="inline-flex items-center gap-1 font-semibold text-gain">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-gain"
                />
                +{formatUsdCompact(totalAddUsd)}
              </span>
            ) : null}
            <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] text-fg-muted">
              {events.length} event{events.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        <div className="mt-2.5 space-y-1.5">
          {recent.map((ev, idx) => {
            const widthPct = Math.max(8, Math.round((ev.amountUsd / maxUsd) * 100));
            const isRemove = ev.type === 'remove';
            const isValidTx = ev.txHash && SOLANA_SIG_REGEX.test(ev.txHash);

            return (
              <div
                key={`${ev.txHash ?? 'ev'}-${idx}`}
                className="group grid grid-cols-[58px_minmax(28px,1fr)_auto] items-center gap-2 rounded-md border border-transparent px-1.5 py-1 text-[11px] transition hover:border-border/80 hover:bg-surface-2/70"
              >
                <span
                  className={`inline-flex shrink-0 items-center justify-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    isRemove
                      ? 'bg-loss/12 text-loss group-hover:bg-loss/20'
                      : 'bg-gain/12 text-gain group-hover:bg-gain/20'
                  }`}
                >
                  {isRemove ? 'Remove' : 'Add'}
                </span>
                <div className="h-2 min-w-0 overflow-hidden rounded-full bg-surface-2/90 ring-1 ring-inset ring-border/40">
                  <div
                    className={`h-full rounded-full transition-all duration-150 ${
                      isRemove
                        ? 'bg-loss/80 group-hover:bg-loss'
                        : 'bg-gain/80 group-hover:bg-gain'
                    }`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
                <div className="num flex shrink-0 items-center gap-1.5 whitespace-nowrap text-fg-muted">
                  <span
                    className={`font-medium transition-colors ${
                      isRemove
                        ? 'text-loss group-hover:brightness-110'
                        : 'text-gain group-hover:brightness-110'
                    }`}
                  >
                    {isRemove ? '-' : '+'}
                    {formatUsdCompact(ev.amountUsd)}
                  </span>
                  <span className="text-[10px] text-fg-subtle">
                    {formatTimeShort(ev.timestamp)}
                  </span>
                  {isValidTx ? (
                    <a
                      href={`https://solscan.io/tx/${encodeURIComponent(ev.txHash!)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="View liquidity event on Solscan"
                      className="text-fg-subtle transition hover:text-accent-text"
                    >
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border/60 pt-2 text-[10px] text-fg-subtle">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-loss" />
            LP Remove
          </span>
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-gain" />
            LP Add
          </span>
        </div>
        <span className="num">Max {formatUsdCompact(maxUsd)}</span>
      </div>
    </div>
  );
}
