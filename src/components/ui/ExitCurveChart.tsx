'use client';

import { useId, useMemo, useState } from 'react';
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

const SELL_PCT_TO_SPLIT: Partial<Record<number, 1 | 4 | 10>> = {
  100: 1,
  25: 4,
  10: 10,
};

export interface ExitImpactCurveChartProps {
  curve: ExitCurvePoint[];
  selectedSplits: 1 | 4 | 10;
  paperValueUsd: number;
  onSelectSplits?: (splits: 1 | 4 | 10) => void;
}

export function ExitImpactCurveChart({
  curve,
  selectedSplits,
  paperValueUsd,
  onSelectSplits,
}: ExitImpactCurveChartProps) {
  const areaGradId = useId();
  const strokeGradId = useId();
  const [hoveredSellPct, setHoveredSellPct] = useState<number | null>(null);

  if (curve.length < 2) {
    return null;
  }

  const w = 420;
  const h = 168;
  const padLeft = 38;
  const padRight = 18;
  const padTop = 22;
  const padBottom = 30;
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
    const mappedSplit = SELL_PCT_TO_SPLIT[pt.sellPct];
    return { ...pt, x, y, clampedImpact, mappedSplit };
  });

  const linePath = plotted
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${plotted[plotted.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${plotted[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const activeNode =
    plotted.find((p) => p.sellPct === activeSellPct) ?? plotted[plotted.length - 1];
  const hoveredNode =
    hoveredSellPct !== null
      ? plotted.find((p) => p.sellPct === hoveredSellPct) ?? null
      : null;
  const displayNode = hoveredNode ?? activeNode;

  // Evenly spaced Y-axis gridlines (100%, 50%, 25%, 0%) prevent bottom-left 0%/10% overlap
  const yGrid50 = padTop + 0.5 * plotH;
  const yGrid25 = padTop + 0.75 * plotH;

  // Position floating tooltip cleanly inside SVG bounds when hovering a node
  const tooltipW = 132;
  const tooltipH = 22;
  const tooltipX = hoveredNode
    ? Math.min(
        Math.max(hoveredNode.x - tooltipW / 2, padLeft),
        w - padRight - tooltipW,
      )
    : 0;
  const tooltipY = hoveredNode
    ? hoveredNode.y > padTop + 34
      ? hoveredNode.y - tooltipH - 10
      : Math.min(hoveredNode.y + 12, padTop + plotH - tooltipH - 4)
    : 0;

  return (
    <div
      data-testid="exit-impact-curve"
      className="mb-4 rounded-xl border border-border bg-bg p-3.5"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-display font-semibold text-fg">
            Exit-Size Price Impact Curve
          </span>
          <span className="text-[11px] text-fg-subtle">
            {onSelectSplits
              ? '(Click 10% / 25% / 100% nodes to switch)'
              : '(Jupiter quotes: 10% → 100% of bag)'}
          </span>
        </div>
        {displayNode ? (
          <span
            data-testid="exit-curve-readout"
            className={`num inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
              hoveredNode
                ? 'border-accent/50 bg-accent/15 text-accent'
                : 'border-border bg-surface text-accent'
            }`}
          >
            {displayNode.sellPct}% chunk
            {displayNode.mappedSplit ? ` (${displayNode.mappedSplit}x)` : ''}:{' '}
            {displayNode.routeAvailable
              ? `${formatCompactUsd(displayNode.expectedOutUsd)} out · ${(displayNode.clampedImpact * 100).toFixed(1)}% impact`
              : 'Trapped / No Route'}
          </span>
        ) : null}
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-40 w-full overflow-visible"
        role="img"
        aria-label={`Exit impact curve across ${curve.map((c) => `${c.sellPct}%`).join(', ')} of ${formatCompactUsd(paperValueUsd)} position`}
        onMouseLeave={() => setHoveredSellPct(null)}
      >
        <defs>
          {/* Severity-aware vertical gradient mapped directly to 0% -> 100% impact */}
          <linearGradient
            id={strokeGradId}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1={padTop + plotH}
            x2="0"
            y2={padTop}
          >
            <stop offset="0%" stopColor="var(--color-gain)" />
            <stop offset="12%" stopColor="var(--color-warn)" />
            <stop offset="35%" stopColor="var(--color-loss)" />
            <stop offset="100%" stopColor="var(--color-loss)" />
          </linearGradient>
          <linearGradient
            id={areaGradId}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1={padTop}
            x2="0"
            y2={padTop + plotH}
          >
            <stop offset="0%" stopColor="var(--color-loss)" stopOpacity="0.28" />
            <stop offset="65%" stopColor="var(--color-warn)" stopOpacity="0.14" />
            <stop offset="100%" stopColor="var(--color-gain)" stopOpacity="0.03" />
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
        {/* 25% and 50% dashed thresholds */}
        <line
          x1={padLeft}
          y1={yGrid25}
          x2={w - padRight}
          y2={yGrid25}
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

        {/* Y labels (100%, 50%, 25%, 0% — non-overlapping) */}
        <text
          x={padLeft - 6}
          y={padTop + 3}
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
          y={yGrid25 + 3}
          textAnchor="end"
          fill="var(--color-fg-subtle)"
          fontSize="9"
          fontFamily="var(--font-mono)"
        >
          25%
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

        {/* Curve area and severity-gradient stroke */}
        <path d={areaPath} fill={`url(#${areaGradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={`url(#${strokeGradId})`}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Active / hovered vertical guide line */}
        {displayNode ? (
          <line
            x1={displayNode.x}
            y1={displayNode.y}
            x2={displayNode.x}
            y2={padTop + plotH}
            stroke="var(--color-accent)"
            strokeOpacity={hoveredNode ? '0.55' : '0.28'}
            strokeDasharray="2 2"
            strokeWidth="1"
          />
        ) : null}

        {/* Data nodes & interactive X-axis labels */}
        {plotted.map((pt) => {
          const isActive = pt.sellPct === activeSellPct;
          const isHovered = pt.sellPct === hoveredSellPct;
          const canSelect = Boolean(onSelectSplits && pt.mappedSplit);
          const nodeColor =
            !pt.routeAvailable || pt.clampedImpact >= 0.2
              ? 'var(--color-loss)'
              : pt.clampedImpact >= 0.05
                ? 'var(--color-warn)'
                : 'var(--color-gain)';

          const handleActivate = () => {
            if (onSelectSplits && pt.mappedSplit) {
              onSelectSplits(pt.mappedSplit);
            }
          };

          return (
            <g
              key={pt.sellPct}
              data-testid={`exit-curve-node-${pt.sellPct}`}
              className={canSelect ? 'cursor-pointer' : undefined}
              role={canSelect ? 'button' : undefined}
              tabIndex={canSelect ? 0 : undefined}
              aria-label={
                canSelect && pt.mappedSplit
                  ? `Select ${pt.mappedSplit}x split (${pt.sellPct}% chunk, ${(pt.clampedImpact * 100).toFixed(1)}% impact)`
                  : undefined
              }
              aria-pressed={canSelect ? isActive : undefined}
              onMouseEnter={() => setHoveredSellPct(pt.sellPct)}
              onMouseLeave={() => setHoveredSellPct(null)}
              onFocus={() => setHoveredSellPct(pt.sellPct)}
              onBlur={() => setHoveredSellPct(null)}
              onClick={canSelect ? handleActivate : undefined}
              onKeyDown={
                canSelect
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleActivate();
                      }
                    }
                  : undefined
              }
            >
              {/* Invisible hit target rect so hover/click is effortless without adding filled circles */}
              <rect
                x={pt.x - 16}
                y={padTop}
                width={32}
                height={plotH + 24}
                fill="none"
                pointerEvents="all"
              />
              {isActive || isHovered ? (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isActive ? '7' : '6'}
                  fill="none"
                  stroke={isActive ? 'var(--color-accent)' : nodeColor}
                  strokeOpacity={isActive ? '0.9' : '0.65'}
                  strokeWidth="1.5"
                />
              ) : null}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isActive || isHovered ? '3.8' : '3'}
                fill={isActive ? 'var(--color-accent)' : nodeColor}
              />
              <text
                x={pt.x}
                y={padTop + plotH + 15}
                textAnchor="middle"
                fill={
                  isActive || isHovered
                    ? 'var(--color-accent)'
                    : 'var(--color-fg-muted)'
                }
                fontSize="9.5"
                fontWeight={isActive || isHovered ? '700' : '500'}
                fontFamily="var(--font-mono)"
              >
                {pt.sellPct}%
              </text>
              {pt.mappedSplit ? (
                <text
                  x={pt.x}
                  y={padTop + plotH + 25}
                  textAnchor="middle"
                  fill={
                    isActive
                      ? 'var(--color-accent)'
                      : 'var(--color-fg-subtle)'
                  }
                  fontSize="8"
                  fontFamily="var(--font-mono)"
                >
                  {pt.mappedSplit}x
                </text>
              ) : null}
            </g>
          );
        })}

        {/* Floating hover tooltip inside SVG */}
        {hoveredNode ? (
          <g
            data-testid="exit-curve-tooltip"
            className="pointer-events-none"
          >
            <rect
              x={tooltipX}
              y={tooltipY}
              width={tooltipW}
              height={tooltipH}
              rx={5}
              fill="var(--color-surface-2)"
              stroke="var(--color-accent)"
              strokeOpacity="0.55"
              strokeWidth="1"
            />
            <text
              x={tooltipX + tooltipW / 2}
              y={tooltipY + 14}
              textAnchor="middle"
              fill="var(--color-fg)"
              fontSize="9"
              fontWeight="600"
              fontFamily="var(--font-mono)"
            >
              {hoveredNode.routeAvailable
                ? `${formatCompactUsd(hoveredNode.expectedOutUsd)} · ${(hoveredNode.clampedImpact * 100).toFixed(1)}%`
                : 'Trapped / No Route'}
            </text>
          </g>
        ) : null}
      </svg>
    </div>
  );
}
