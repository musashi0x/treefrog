'use client';

import { useId, useMemo } from 'react';
import { computeAmmImpactCurvePoints } from '@/lib/exit-math';
import { formatCompactUsd } from '@/lib/trace-utils';
import type { ExitCurvePoint, TokenExitBreakdown } from '@/lib/types';

export function MiniImpactSparkline({ token }: { token: TokenExitBreakdown }) {
  const gradId = useId();
  const isTrapped =
    token.status === 'ILLIQUID_TRAPPED' ||
    !token.routeFound ||
    token.priceImpactPct > 0.95;

  const points = useMemo(
    () =>
      computeAmmImpactCurvePoints({
        paperValueUsd: token.paperValueUsd,
        realExitValueUsd: token.realExitValueUsd,
        priceImpactPct: token.priceImpactPct,
        reserveInUsd: token.primaryPool?.reserveInUsd,
        routeFound: token.routeFound,
      }),
    [
      token.paperValueUsd,
      token.realExitValueUsd,
      token.priceImpactPct,
      token.primaryPool?.reserveInUsd,
      token.routeFound,
    ],
  );

  const w = 64;
  const h = 22;
  const padX = 2;
  const padY = 3;
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;

  const coords = points.map((pt, idx) => {
    const x = padX + (idx / Math.max(1, points.length - 1)) * innerW;
    // Plot price impact ascending (0% at bottom, 100% at top)
    const y = padY + (1 - pt.impactPct) * innerH;
    return { x, y };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(h - padY).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(h - padY).toFixed(1)} Z`;

  const impactPct = token.priceImpactPct * 100;
  const strokeColor = isTrapped || impactPct >= 20
    ? 'var(--color-loss)'
    : impactPct >= 5
      ? 'var(--color-warn)'
      : 'var(--color-gain)';

  const ariaLabel = isTrapped
    ? `${token.symbol} exit impact curve: trapped across all sell sizes`
    : `${token.symbol} exit impact curve: ${(points[0].impactPct * 100).toFixed(0)}% at 10% size to ${(points[points.length - 1].impactPct * 100).toFixed(0)}% at 100% size`;

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={ariaLabel}
      data-testid="row-impact-sparkline"
      className="shrink-0 overflow-visible"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={isTrapped ? '3 2' : undefined}
      />
      <circle
        cx={coords[coords.length - 1].x}
        cy={coords[coords.length - 1].y}
        r="2"
        fill={strokeColor}
      />
    </svg>
  );
}

const SPLIT_TO_SELL_PCT: Record<1 | 4 | 10, 100 | 25 | 10> = {
  1: 100,
  4: 25,
  10: 10,
};

export function ExitImpactCurveChart({
  curve,
  selectedSplits,
  paperValueUsd,
}: {
  curve: ExitCurvePoint[];
  selectedSplits: 1 | 4 | 10;
  paperValueUsd: number;
}) {
  const gradId = useId();

  if (curve.length < 2) {
    return null;
  }

  const w = 420;
  const h = 152;
  const padLeft = 36;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 28;
  const plotW = w - padLeft - padRight;
  const plotH = h - padTop - padBottom;

  const activeSellPct = SPLIT_TO_SELL_PCT[selectedSplits];

  const sortedCurve = [...curve].sort((a, b) => a.sellPct - b.sellPct);
  const minSellPct = sortedCurve[0].sellPct;
  const maxSellPct = sortedCurve[sortedCurve.length - 1].sellPct;
  const sellSpan = Math.max(1, maxSellPct - minSellPct);

  const plotted = sortedCurve.map((pt) => {
    const x =
      padLeft +
      (sortedCurve.length === 1
        ? plotW / 2
        : ((pt.sellPct - minSellPct) / sellSpan) * plotW);
    const clampedImpact = Math.min(1, Math.max(0, pt.priceImpactPct));
    const y = padTop + (1 - clampedImpact) * plotH;
    return { ...pt, x, y, clampedImpact };
  });

  const linePath = plotted
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${plotted[plotted.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${plotted[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const activeNode =
    plotted.find((p) => p.sellPct === activeSellPct) ?? plotted[plotted.length - 1];

  const yGrid50 = padTop + 0.5 * plotH;
  const yGrid10 = padTop + 0.9 * plotH;

  return (
    <div
      data-testid="exit-impact-curve"
      className="mb-4 rounded-xl border border-border bg-bg p-3.5"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-display font-semibold text-fg">
            Exit-Size Price Impact Curve
          </span>
          <span className="text-[11px] text-fg-subtle">
            (Jupiter quotes: 10% → 100% of bag)
          </span>
        </div>
        {activeNode ? (
          <span className="num text-[11px] font-medium text-accent">
            {activeNode.sellPct}% chunk:{' '}
            {activeNode.routeAvailable
              ? `${formatCompactUsd(activeNode.expectedOutUsd)} out · ${(activeNode.clampedImpact * 100).toFixed(1)}% impact`
              : 'Trapped / No Route'}
          </span>
        ) : null}
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-36 w-full overflow-visible"
        role="img"
        aria-label={`Exit impact curve across ${curve.map((c) => `${c.sellPct}%`).join(', ')} of ${formatCompactUsd(paperValueUsd)} position`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-loss)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--color-gain)" stopOpacity="0.04" />
          </linearGradient>
        </defs>

        {/* Baseline 0% & 100% */}
        <line
          x1={padLeft}
          y1={padTop + plotH}
          x2={w - padRight}
          y2={padTop + plotH}
          stroke="var(--color-border)"
          strokeWidth="1"
        />
        {/* 10% and 50% dashed thresholds */}
        <line
          x1={padLeft}
          y1={yGrid10}
          x2={w - padRight}
          y2={yGrid10}
          stroke="var(--color-border)"
          strokeDasharray="3 3"
          strokeWidth="1"
        />
        <line
          x1={padLeft}
          y1={yGrid50}
          x2={w - padRight}
          y2={yGrid50}
          stroke="var(--color-border)"
          strokeDasharray="3 3"
          strokeWidth="1"
        />

        {/* Y labels */}
        <text
          x={padLeft - 6}
          y={padTop + 4}
          textAnchor="end"
          fill="var(--color-fg-subtle)"
          fontSize="9"
          fontFamily="var(--font-mono)"
        >
          100%
        </text>
        <text
          x={padLeft - 6}
          y={yGrid50 + 3}
          textAnchor="end"
          fill="var(--color-fg-subtle)"
          fontSize="9"
          fontFamily="var(--font-mono)"
        >
          50%
        </text>
        <text
          x={padLeft - 6}
          y={yGrid10 + 3}
          textAnchor="end"
          fill="var(--color-fg-subtle)"
          fontSize="9"
          fontFamily="var(--font-mono)"
        >
          10%
        </text>
        <text
          x={padLeft - 6}
          y={padTop + plotH + 3}
          textAnchor="end"
          fill="var(--color-fg-subtle)"
          fontSize="9"
          fontFamily="var(--font-mono)"
        >
          0%
        </text>

        {/* Curve area and stroke */}
        <path d={areaPath} fill={`url(#${gradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke="var(--color-loss)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Data nodes & X-axis labels */}
        {plotted.map((pt) => {
          const isActive = pt.sellPct === activeSellPct;
          const nodeColor = !pt.routeAvailable || pt.clampedImpact >= 0.2
            ? 'var(--color-loss)'
            : pt.clampedImpact >= 0.05
              ? 'var(--color-warn)'
              : 'var(--color-gain)';

          return (
            <g key={pt.sellPct}>
              {isActive ? (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="6.5"
                  fill="none"
                  stroke="var(--color-accent)"
                  strokeWidth="1.5"
                />
              ) : null}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isActive ? '3.5' : '2.8'}
                fill={isActive ? 'var(--color-accent)' : nodeColor}
              />
              <text
                x={pt.x}
                y={padTop + plotH + 15}
                textAnchor="middle"
                fill={isActive ? 'var(--color-accent)' : 'var(--color-fg-muted)'}
                fontSize="9.5"
                fontWeight={isActive ? '700' : '500'}
                fontFamily="var(--font-mono)"
              >
                {pt.sellPct}%
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
