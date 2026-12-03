'use client';

import { useId } from 'react';
import { ExternalLink } from 'lucide-react';
import type { LiquidityRemoveEvent, OhlcvCandle } from '@/lib/types';

function formatPriceCompact(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0';
  if (price >= 1) return `$${price.toFixed(2)}`;
  if (price >= 0.01) return `$${price.toFixed(4)}`;
  return `$${price.toFixed(6)}`;
}

function formatUsdCompact(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0';
  if (amount >= 1000) return `$${(amount / 1000).toFixed(1)}k`;
  return `$${amount.toFixed(0)}`;
}

function formatTimeShort(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'recent';
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60_000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export function OhlcvSparkline({ candles }: { candles: OhlcvCandle[] }) {
  const gradId = useId();

  if (candles.length < 2) {
    return (
      <div
        data-testid="drain-ohlcv-empty"
        className="flex h-16 items-center justify-center rounded-md border border-border bg-surface px-3 text-[11px] text-fg-subtle"
      >
        24h price chart unavailable
      </div>
    );
  }

  const closes = candles.map((c) => c.close);
  const minPrice = Math.min(...candles.map((c) => Math.min(c.low || c.close, c.close)));
  const maxPrice = Math.max(...candles.map((c) => Math.max(c.high || c.close, c.close)));
  const span = maxPrice - minPrice || maxPrice * 0.01 || 1;

  const firstClose = closes[0];
  const lastClose = closes[closes.length - 1];
  const pctChange = firstClose > 0 ? ((lastClose - firstClose) / firstClose) * 100 : 0;
  const strokeColor = pctChange >= 0 ? 'var(--color-gain)' : 'var(--color-loss)';

  const w = 260;
  const h = 54;
  const padX = 4;
  const padY = 5;
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;

  const coords = candles.map((c, idx) => {
    const x = padX + (idx / (candles.length - 1)) * innerW;
    const norm = (c.close - minPrice) / span;
    const y = padY + (1 - norm) * innerH;
    return { x, y };
  });

  const linePath = coords
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(h - padY).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(h - padY).toFixed(1)} Z`;

  return (
    <div
      data-testid="drain-ohlcv-sparkline"
      className="rounded-md border border-border bg-surface px-3 py-2"
    >
      <div className="mb-1 flex items-center justify-between text-[11px]">
        <span className="text-fg-subtle">24h Pool Price (OHLCV)</span>
        <span
          className={`num font-semibold ${
            pctChange >= 0 ? 'text-gain' : 'text-loss'
          }`}
        >
          {pctChange >= 0 ? '+' : ''}
          {pctChange.toFixed(1)}% ({formatPriceCompact(minPrice)} –{' '}
          {formatPriceCompact(maxPrice)})
        </span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-12 w-full overflow-visible"
        role="img"
        aria-label={`24-hour pool price chart, ${pctChange >= 0 ? 'up' : 'down'} ${Math.abs(pctChange).toFixed(1)}%`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.26" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill={`url(#${gradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          cx={coords[coords.length - 1].x}
          cy={coords[coords.length - 1].y}
          r="2.4"
          fill={strokeColor}
        />
      </svg>
    </div>
  );
}

const SOLANA_SIG_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,96}$/;

export function LiquidityEventTimeline({
  events,
}: {
  events: LiquidityRemoveEvent[];
}) {
  if (events.length === 0) {
    return (
      <div
        data-testid="drain-event-timeline-empty"
        className="flex h-16 items-center justify-center rounded-md border border-border bg-surface px-3 text-[11px] text-fg-subtle"
      >
        No recent liquidity add/remove events recorded
      </div>
    );
  }

  const recent = events.slice(0, 6);
  const maxUsd = Math.max(1, ...recent.map((e) => e.amountUsd));

  return (
    <div
      data-testid="drain-event-timeline"
      className="rounded-md border border-border bg-surface px-3 py-2"
    >
      <div className="mb-1.5 flex items-center justify-between text-[11px]">
        <span className="text-fg-subtle">Liquidity Event Timeline (24h)</span>
        <span className="num text-fg-muted">{events.length} event(s)</span>
      </div>
      <div className="space-y-1.5">
        {recent.map((ev, idx) => {
          const widthPct = Math.max(8, Math.round((ev.amountUsd / maxUsd) * 100));
          const isRemove = ev.type === 'remove';
          const isValidTx = ev.txHash && SOLANA_SIG_REGEX.test(ev.txHash);

          return (
            <div
              key={`${ev.txHash ?? 'ev'}-${idx}`}
              className="grid grid-cols-[54px_1fr_auto] items-center gap-2 text-[11px]"
            >
              <span
                className={`font-semibold uppercase ${
                  isRemove ? 'text-loss' : 'text-gain'
                }`}
              >
                {isRemove ? 'Remove' : 'Add'}
              </span>
              <div className="h-2 overflow-hidden rounded-full bg-surface-2">
                <div
                  className={`h-full rounded-full ${
                    isRemove ? 'bg-loss/80' : 'bg-gain/80'
                  }`}
                  style={{ width: `${widthPct}%` }}
                />
              </div>
              <div className="num flex items-center gap-1.5 text-fg-muted">
                <span className={isRemove ? 'text-loss' : 'text-gain'}>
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
                    className="text-fg-subtle hover:text-accent"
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
  );
}
