'use client';

import { useId, useMemo, useState } from 'react';
import { computeAmmImpactCurvePoints } from '@/lib/exit-math';
import { formatCompactUsd, formatUsd } from '@/lib/trace-utils';
import type {
  ExitCurvePoint,
  MaxSafeBuyThresholds,
  RoundTripQuotePoint,
  TokenExitBreakdown,
} from '@/lib/types';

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
  const h = 180;
  const padLeft = 42;
  const padRight = 22;
  const padTop = 22;
  const padBottom = 42;
  const xInset = 14;
  const plotW = w - padLeft - padRight;
  const plotH = h - padTop - padBottom;
  const xSpan = plotW - xInset * 2;

  const activeSellPct = SPLIT_TO_SELL_PCT[selectedSplits];

  const sortedCurve = [...curve].sort((a, b) => a.sellPct - b.sellPct);
  const minSellPct = sortedCurve[0].sellPct;
  const maxSellPct = sortedCurve[sortedCurve.length - 1].sellPct;
  const sellSpan = Math.max(1, maxSellPct - minSellPct);

  const plotted = sortedCurve.map((pt) => {
    const x =
      padLeft +
      xInset +
      (sortedCurve.length === 1
        ? xSpan / 2
        : ((pt.sellPct - minSellPct) / sellSpan) * xSpan);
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
  const tooltipText = hoveredNode
    ? hoveredNode.routeAvailable
      ? `${formatCompactUsd(hoveredNode.expectedOutUsd)} · ${(hoveredNode.clampedImpact * 100).toFixed(1)}%`
      : 'Trapped / No Route'
    : '';
  const tooltipW = hoveredNode
    ? Math.min(plotW, Math.max(128, Math.ceil(tooltipText.length * 6.0) + 20))
    : 0;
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
      className="manga-panel shinobi-scroll-card mb-4 rounded-xl border-2 border-border bg-bg p-3.5"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span
            aria-hidden="true"
            className="hanko-stamp inline-flex h-5 w-5 items-center justify-center rounded-sm border border-accent bg-accent/12 font-display text-[10px] font-black text-accent-text"
          >
            衝
          </span>
          <span className="font-display font-black uppercase tracking-wide text-fg">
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
            className={`num inline-flex items-center gap-1 rounded-md border-2 px-2 py-0.5 text-[11px] font-bold ${
              !displayNode.routeAvailable || displayNode.clampedImpact >= 0.2
                ? 'explosive-tag border-loss bg-loss/15 text-loss'
                : hoveredNode
                  ? 'border-accent bg-accent/15 text-accent-text'
                  : 'border-border bg-surface text-accent-text'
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

        {/* Bold ink axes (Y + baseline 0%) */}
        <line
          x1={padLeft}
          y1={padTop}
          x2={padLeft}
          y2={padTop + plotH}
          stroke="var(--color-border)"
          strokeWidth="1.6"
        />
        <line
          x1={padLeft}
          y1={padTop + plotH}
          x2={w - padRight}
          y2={padTop + plotH}
          stroke="var(--color-border)"
          strokeWidth="1.6"
        />
        {/* 25% and 50% dashed thresholds */}
        <line
          x1={padLeft}
          y1={yGrid25}
          x2={w - padRight}
          y2={yGrid25}
          stroke="var(--color-border)"
          strokeDasharray="4 3"
          strokeWidth="1.2"
        />
        <line
          x1={padLeft}
          y1={yGrid50}
          x2={w - padRight}
          y2={yGrid50}
          stroke="var(--color-loss)"
          strokeOpacity="0.4"
          strokeDasharray="4 3"
          strokeWidth="1.2"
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

        {/* Curve area, chakra aura glow, and bold cel-shaded stroke */}
        <path d={areaPath} fill={`url(#${areaGradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={`url(#${strokeGradId})`}
          strokeWidth="6.5"
          strokeOpacity="0.22"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={linePath}
          fill="none"
          stroke={`url(#${strokeGradId})`}
          strokeWidth="2.6"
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
              {/* Kunai diamond outer frame + chakra core circle */}
              {isActive || isHovered ? (
                <polygon
                  points={`${pt.x},${pt.y - 8} ${pt.x + 8},${pt.y} ${pt.x},${pt.y + 8} ${pt.x - 8},${pt.y}`}
                  fill="none"
                  stroke={isActive ? 'var(--color-accent)' : nodeColor}
                  strokeOpacity={isActive ? '0.95' : '0.7'}
                  strokeWidth="1.6"
                />
              ) : null}
              <polygon
                points={`${pt.x},${pt.y - 5} ${pt.x + 5},${pt.y} ${pt.x},${pt.y + 5} ${pt.x - 5},${pt.y}`}
                fill="var(--color-bg)"
                stroke={isActive ? 'var(--color-accent)' : nodeColor}
                strokeWidth="1.6"
              />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isActive || isHovered ? '2.4' : '1.9'}
                fill={isActive ? 'var(--color-accent)' : nodeColor}
              />
              <text
                x={pt.x}
                y={padTop + plotH + 18}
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
                  y={padTop + plotH + 33}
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
              {tooltipText}
            </text>
          </g>
        ) : null}
      </svg>
    </div>
  );
}

export interface RoundTripCurveChartProps {
  curve: RoundTripQuotePoint[];
  activeBuyUsd: number;
  maxSafeBuy?: MaxSafeBuyThresholds;
  onSelectBuyUsd?: (buyUsd: number) => void;
}

export function RoundTripCurveChart({
  curve,
  activeBuyUsd,
  maxSafeBuy,
  onSelectBuyUsd,
}: RoundTripCurveChartProps) {
  const areaGradId = useId();
  const strokeGradId = useId();
  const [hoveredBuyUsd, setHoveredBuyUsd] = useState<number | null>(null);

  const sortedCurve = useMemo(
    () =>
      [...curve]
        .filter((pt) => Number.isFinite(pt.buyUsd) && pt.buyUsd > 0)
        .sort((a, b) => a.buyUsd - b.buyUsd),
    [curve],
  );

  if (sortedCurve.length < 2) {
    return null;
  }

  const w = 480;
  const h = 210;
  const padLeft = 46;
  const padRight = 24;
  const padTop = 26;
  const padBottom = 44;
  const xInset = 18;
  const plotW = w - padLeft - padRight;
  const plotH = h - padTop - padBottom;
  const xSpan = plotW - xInset * 2;

  const maxLossSeen = Math.max(
    15,
    ...sortedCurve.map((pt) => (pt.trapped ? 100 : pt.roundTripLossPct)),
  );
  const yMax = maxLossSeen <= 20 ? 25 : maxLossSeen <= 50 ? 50 : 100;

  // Use log-spaced X positioning inset from the Y-axis and right edge so corner labels never touch
  const logMin = Math.log10(Math.max(10, sortedCurve[0].buyUsd));
  const logMax = Math.log10(
    Math.max(sortedCurve[0].buyUsd + 1, sortedCurve[sortedCurve.length - 1].buyUsd),
  );
  const logSpan = Math.max(0.01, logMax - logMin);

  const plotted = sortedCurve.map((pt) => {
    const xRatio = (Math.log10(Math.max(10, pt.buyUsd)) - logMin) / logSpan;
    const x = padLeft + xInset + Math.min(1, Math.max(0, xRatio)) * xSpan;
    const lossPct = pt.trapped
      ? yMax
      : Math.min(yMax, Math.max(0, pt.roundTripLossPct));
    const y = padTop + (1 - lossPct / yMax) * plotH;
    return { ...pt, x, y, plottedLossPct: lossPct };
  });

  const linePath = plotted
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${plotted[plotted.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${plotted[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const activeNode =
    plotted.find((p) => Math.abs(p.buyUsd - activeBuyUsd) < 0.5) ??
    plotted.reduce((best, curr) =>
      Math.abs(curr.buyUsd - activeBuyUsd) < Math.abs(best.buyUsd - activeBuyUsd)
        ? curr
        : best,
    );
  const hoveredNode =
    hoveredBuyUsd !== null
      ? plotted.find((p) => Math.abs(p.buyUsd - hoveredBuyUsd) < 0.5) ?? null
      : null;
  const displayNode = hoveredNode ?? activeNode;

  const yForPct = (pct: number) =>
    padTop + (1 - Math.min(yMax, Math.max(0, pct)) / yMax) * plotH;

  // Keep Y ticks well separated (>= 35px) so 0% and 5% never crowd or collide
  const yTicks =
    yMax === 25
      ? [0, 10, 25]
      : yMax === 50
        ? [0, 15, 30, 50]
        : [0, 25, 50, 75, 100];

  const y5 = yForPct(5);
  const showSeparateSafeLine = !yTicks.includes(5);
  const rightCapOccupied = plotted.some(
    (pt) => pt.x > w - padRight - 54 && Math.abs(pt.y - (y5 - 6)) < 14,
  );
  const leftCapOccupied = plotted.some(
    (pt) => pt.x < padLeft + 54 && Math.abs(pt.y - (y5 - 6)) < 14,
  );
  const capTagPlacement: 'right' | 'left' | null = !showSeparateSafeLine
    ? null
    : !rightCapOccupied
      ? 'right'
      : !leftCapOccupied
        ? 'left'
        : null;

  // Prevent adjacent X-axis labels from colliding when custom sizes sit near presets
  const activeIndex = plotted.indexOf(activeNode);
  const hoveredIndex = hoveredNode ? plotted.indexOf(hoveredNode) : -1;
  const minXLabelGap = 48;
  const visibleXLabelIndices = new Set<number>();
  const priorityIndices: number[] = [];
  if (hoveredIndex !== -1) priorityIndices.push(hoveredIndex);
  if (activeIndex !== -1 && activeIndex !== hoveredIndex) {
    priorityIndices.push(activeIndex);
  }
  for (const idx of priorityIndices) {
    const x = plotted[idx].x;
    const collides = Array.from(visibleXLabelIndices).some(
      (shownIdx) => Math.abs(plotted[shownIdx].x - x) < minXLabelGap,
    );
    if (!collides) visibleXLabelIndices.add(idx);
  }
  for (let idx = 0; idx < plotted.length; idx++) {
    if (visibleXLabelIndices.has(idx)) continue;
    const x = plotted[idx].x;
    const collides = Array.from(visibleXLabelIndices).some(
      (shownIdx) => Math.abs(plotted[shownIdx].x - x) < minXLabelGap,
    );
    if (!collides) visibleXLabelIndices.add(idx);
  }

  const tooltipText = hoveredNode
    ? hoveredNode.trapped
      ? 'Unsellable Trap ($0 exit)'
      : `In ${hoveredNode.entryImpactPct.toFixed(1)}% · Out ${hoveredNode.exitImpactPct.toFixed(1)}% · Net ${formatCompactUsd(hoveredNode.roundTripProceedsUsd)}`
    : '';
  const tooltipW = hoveredNode
    ? Math.min(plotW, Math.max(132, Math.ceil(tooltipText.length * 6.0) + 22))
    : 0;
  const tooltipH = 24;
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
      data-testid="round-trip-curve-chart"
      className="manga-panel shinobi-scroll-card manga-halftone flex h-full flex-col justify-between rounded-xl border-2 border-border bg-surface p-4 sm:p-5"
    >
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2 text-xs">
        <div className="flex min-w-0 items-start gap-2">
          <span
            aria-hidden="true"
            className="hanko-stamp mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border border-accent bg-accent/12 font-display text-xs font-black text-accent-text"
          >
            術
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-sm font-black uppercase tracking-wide text-fg">
              Jutsu Round-Trip Cost Curve (Buy → Sell)
            </h3>
            <p className="mt-0.5 text-[11px] text-fg-muted">
              {onSelectBuyUsd
                ? 'Select any kunai marker to probe buy size'
                : 'Chained Jupiter Swap V2 chakra quotes'}
            </p>
          </div>
        </div>

        {displayNode ? (
          <span
            data-testid="round-trip-curve-readout"
            className={`num inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-md border-2 px-2 py-0.5 font-mono text-[11px] font-bold ${
              displayNode.trapped || displayNode.roundTripLossPct >= 15
                ? 'explosive-tag border-loss bg-loss/15 text-loss'
                : displayNode.roundTripLossPct >= 5
                  ? 'border-warn/65 bg-warn/12 text-warn'
                  : 'border-gain/65 bg-gain/12 text-gain'
            }`}
          >
            <span>{formatCompactUsd(displayNode.buyUsd)} buy:</span>
            {displayNode.trapped ? (
              <span>Trapped ($0 exit)</span>
            ) : (
              <span>
                -{displayNode.roundTripLossPct.toFixed(1)}% ({formatUsd(displayNode.roundTripProceedsUsd)} back)
              </span>
            )}
          </span>
        ) : null}
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-48 w-full overflow-visible"
        role="img"
        aria-label={`Round-trip cost curve from ${formatCompactUsd(sortedCurve[0].buyUsd)} to ${formatCompactUsd(sortedCurve[sortedCurve.length - 1].buyUsd)}`}
        onMouseLeave={() => setHoveredBuyUsd(null)}
      >
        <defs>
          <linearGradient
            id={strokeGradId}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1={padTop + plotH}
            x2="0"
            y2={padTop}
          >
            <stop offset="0%" stopColor="var(--color-gain)" />
            <stop offset="25%" stopColor="var(--color-warn)" />
            <stop offset="65%" stopColor="var(--color-loss)" />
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
            <stop offset="0%" stopColor="var(--color-loss)" stopOpacity="0.26" />
            <stop offset="65%" stopColor="var(--color-warn)" stopOpacity="0.12" />
            <stop offset="100%" stopColor="var(--color-gain)" stopOpacity="0.03" />
          </linearGradient>
        </defs>

        {/* Grid lines and Y labels */}
        {yTicks.map((tick) => {
          const y = yForPct(tick);
          const isSafeLine = tick === 5;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={w - padRight}
                y2={y}
                stroke={isSafeLine ? 'var(--color-accent)' : 'var(--color-border)'}
                strokeOpacity={isSafeLine ? '0.55' : '0.9'}
                strokeDasharray={tick === 0 ? undefined : '3 3'}
                strokeWidth="1"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                fill={isSafeLine ? 'var(--color-accent)' : 'var(--color-fg-subtle)'}
                fontSize="9"
                fontFamily="var(--font-mono)"
              >
                {tick}%
              </text>
            </g>
          );
        })}

        {/* 5% Safe Cap dashed reference line when omitted from Y ticks */}
        {showSeparateSafeLine ? (
          <g>
            <line
              x1={padLeft}
              y1={y5}
              x2={w - padRight}
              y2={y5}
              stroke="var(--color-accent)"
              strokeOpacity="0.55"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            {capTagPlacement ? (
              <text
                x={capTagPlacement === 'right' ? w - padRight - 2 : padLeft + 4}
                y={y5 - 4}
                textAnchor={capTagPlacement === 'right' ? 'end' : 'start'}
                fill="var(--color-accent)"
                fontSize="8"
                fontWeight="600"
                fontFamily="var(--font-mono)"
              >
                5% cap
              </text>
            ) : null}
          </g>
        ) : null}

        {/* Area, chakra glow trail, and crisp curve */}
        <path d={areaPath} fill={`url(#${areaGradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={`url(#${strokeGradId})`}
          strokeWidth="6.5"
          strokeOpacity="0.22"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={linePath}
          fill="none"
          stroke={`url(#${strokeGradId})`}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Active / hovered vertical guide */}
        {displayNode ? (
          <line
            x1={displayNode.x}
            y1={displayNode.y}
            x2={displayNode.x}
            y2={padTop + plotH}
            stroke="var(--color-accent)"
            strokeOpacity={hoveredNode ? '0.55' : '0.3'}
            strokeDasharray="2 2"
            strokeWidth="1"
          />
        ) : null}

        {/* Nodes & X labels */}
        {plotted.map((pt, idx) => {
          const isActive = Math.abs(pt.buyUsd - activeNode.buyUsd) < 0.5;
          const isHovered =
            hoveredBuyUsd !== null && Math.abs(pt.buyUsd - hoveredBuyUsd) < 0.5;
          const showXLabel = visibleXLabelIndices.has(idx);
          const nodeColor =
            pt.trapped || pt.roundTripLossPct >= 15
              ? 'var(--color-loss)'
              : pt.roundTripLossPct >= 5
                ? 'var(--color-warn)'
                : 'var(--color-gain)';

          const handleActivate = () => {
            if (onSelectBuyUsd) {
              onSelectBuyUsd(pt.buyUsd);
            }
          };

          return (
            <g
              key={pt.buyUsd}
              data-testid={`round-trip-node-${Math.round(pt.buyUsd)}`}
              className={onSelectBuyUsd ? 'cursor-pointer' : undefined}
              role={onSelectBuyUsd ? 'button' : undefined}
              tabIndex={onSelectBuyUsd ? 0 : undefined}
              aria-label={
                onSelectBuyUsd
                  ? `Simulate ${formatCompactUsd(pt.buyUsd)} buy (${pt.trapped ? 'Unsellable Trap' : `${pt.roundTripLossPct.toFixed(1)}% round-trip cost`})`
                  : undefined
              }
              aria-pressed={onSelectBuyUsd ? isActive : undefined}
              onMouseEnter={() => setHoveredBuyUsd(pt.buyUsd)}
              onMouseLeave={() => setHoveredBuyUsd(null)}
              onFocus={() => setHoveredBuyUsd(pt.buyUsd)}
              onBlur={() => setHoveredBuyUsd(null)}
              onClick={onSelectBuyUsd ? handleActivate : undefined}
              onKeyDown={
                onSelectBuyUsd
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleActivate();
                      }
                    }
                  : undefined
              }
            >
              <rect
                x={pt.x - 18}
                y={padTop}
                width={36}
                height={plotH + 26}
                fill="none"
                pointerEvents="all"
              />
              {isActive || isHovered ? (
                <polygon
                  points={`${pt.x},${pt.y - 8.5} ${pt.x + 8.5},${pt.y} ${pt.x},${pt.y + 8.5} ${pt.x - 8.5},${pt.y}`}
                  fill="none"
                  stroke={isActive ? 'var(--color-accent)' : nodeColor}
                  strokeOpacity={isActive ? '0.95' : '0.7'}
                  strokeWidth="1.6"
                />
              ) : null}
              <polygon
                points={`${pt.x},${pt.y - 5.2} ${pt.x + 5.2},${pt.y} ${pt.x},${pt.y + 5.2} ${pt.x - 5.2},${pt.y}`}
                fill="var(--color-bg)"
                stroke={isActive ? 'var(--color-accent)' : nodeColor}
                strokeWidth="1.6"
              />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isActive || isHovered ? '2.5' : '2'}
                fill={isActive ? 'var(--color-accent)' : nodeColor}
              />
              {showXLabel ? (
                <>
                  <text
                    x={pt.x}
                    y={padTop + plotH + 18}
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
                    {formatCompactUsd(pt.buyUsd)}
                  </text>
                  <text
                    x={pt.x}
                    y={padTop + plotH + 34}
                    textAnchor="middle"
                    fill={nodeColor}
                    fontSize="8"
                    fontFamily="var(--font-mono)"
                  >
                    {pt.trapped ? 'TRAP' : `-${pt.roundTripLossPct.toFixed(1)}%`}
                  </text>
                </>
              ) : null}
            </g>
          );
        })}

        {/* Floating hover tooltip */}
        {hoveredNode ? (
          <g
            data-testid="round-trip-curve-tooltip"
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
              y={tooltipY + 15}
              textAnchor="middle"
              fill="var(--color-fg)"
              fontSize="9"
              fontWeight="600"
              fontFamily="var(--font-mono)"
            >
              {tooltipText}
            </text>
          </g>
        ) : null}
      </svg>

      {maxSafeBuy ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2 text-[11px] text-fg-muted">
          <span>
            5% Safe Cap:{' '}
            <strong className="num font-mono text-accent-text">
              {maxSafeBuy.at5Pct.exceedsSampledMax
                ? `≥ ${formatCompactUsd(maxSafeBuy.at5Pct.maxBuyUsd)}`
                : formatUsd(maxSafeBuy.at5Pct.maxBuyUsd)}
            </strong>
          </span>
          <span className="text-[10px] text-fg-subtle">
            Dashed green line = 5% round-trip tolerance
          </span>
        </div>
      ) : null}
    </div>
  );
}
