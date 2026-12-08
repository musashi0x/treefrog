'use client';

import { useId } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Flame } from 'lucide-react';
import { TRAP_VERDICT_NAMES } from '@/lib/copy';
import type { TrapVerdict } from '@/lib/types';

export interface RiskGaugeProps {
  roundTripLossPct: number;
  riskScore: number;
  verdict: TrapVerdict;
  isTrapped: boolean;
  onInspectRisk?: () => void;
  instant?: boolean;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function getToneMeta(verdict: TrapVerdict, isTrapped: boolean) {
  if (isTrapped || verdict === 'TRAP_UNSELLABLE') {
    return {
      stroke: 'var(--color-loss)',
      rgbVar: 'var(--hud-loss-rgb)',
      textClass: 'text-loss',
      pillClass: 'border-loss bg-loss/16 text-loss',
      sealClass: 'border-loss bg-loss/18 text-loss',
      rank: 'S-RANK',
      kanji: '封',
      isExplosive: true,
      explosiveLabel: '起爆札 · TRAP SEAL',
    };
  }
  if (verdict === 'HIGH_RISK') {
    return {
      stroke: 'var(--color-loss)',
      rgbVar: 'var(--hud-loss-rgb)',
      textClass: 'text-loss',
      pillClass: 'border-loss bg-loss/16 text-loss',
      sealClass: 'border-loss bg-loss/18 text-loss',
      rank: 'A-RANK',
      kanji: '危',
      isExplosive: true,
      explosiveLabel: '起爆札 · HIGH DANGER',
    };
  }
  if (verdict === 'CAUTION') {
    return {
      stroke: 'var(--color-warn)',
      rgbVar: 'var(--hud-warn-rgb)',
      textClass: 'text-warn',
      pillClass: 'border-warn bg-warn/16 text-warn',
      sealClass: 'border-warn bg-warn/18 text-warn',
      rank: 'B-RANK',
      kanji: '戒',
      isExplosive: false,
      explosiveLabel: '',
    };
  }
  return {
    stroke: 'var(--color-gain)',
    rgbVar: 'var(--hud-gain-rgb)',
    textClass: 'text-gain',
    pillClass: 'border-gain bg-gain/16 text-gain',
    sealClass: 'border-gain bg-gain/18 text-gain',
    rank: 'C-RANK',
    kanji: '忍',
    isExplosive: false,
    explosiveLabel: '',
  };
}

const START_ANGLE = -120;
const END_ANGLE = 120;
const TOTAL_SWEEP = END_ANGLE - START_ANGLE; // 240°
const CX = 90;
const CY = 88;
const RADIUS = 64;
const SEGMENT_COUNT = 10;
const SEGMENT_GAP = 4;

export function RiskGauge({
  roundTripLossPct,
  riskScore,
  verdict,
  isTrapped,
  onInspectRisk,
  instant = false,
}: RiskGaugeProps) {
  const glowId = useId();
  const prefersReducedMotion = useReducedMotion();
  const skipMotion =
    instant || Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';

  const clampedScore = isTrapped
    ? 100
    : Math.min(100, Math.max(0, Math.round(riskScore)));
  const fillFraction = isTrapped ? 1 : Math.max(0.04, clampedScore / 100);
  const tone = getToneMeta(verdict, isTrapped);

  const trackPath = describeArc(CX, CY, RADIUS, START_ANGLE, END_ANGLE);
  const arcLength = (TOTAL_SWEEP / 360) * 2 * Math.PI * RADIUS;
  const dashOffset = arcLength * (1 - fillFraction);
  const tipAngle = START_ANGLE + TOTAL_SWEEP * fillFraction;
  const tipPoint = polarToCartesian(CX, CY, RADIUS, tipAngle);

  const segmentSweep =
    (TOTAL_SWEEP - SEGMENT_GAP * (SEGMENT_COUNT - 1)) / SEGMENT_COUNT;
  const segments = Array.from({ length: SEGMENT_COUNT }, (_, idx) => {
    const segStart = START_ANGLE + idx * (segmentSweep + SEGMENT_GAP);
    const segEnd = segStart + segmentSweep;
    const threshold = ((idx + 1) / SEGMENT_COUNT) * 100;
    const isLit = clampedScore >= threshold - 5 || (idx === 0 && clampedScore > 0);
    return {
      idx,
      path: describeArc(CX, CY, RADIUS, segStart, segEnd),
      isLit,
    };
  });

  const verdictLabel = TRAP_VERDICT_NAMES[verdict];
  const roundTripText = isTrapped ? '100.0%' : `${roundTripLossPct.toFixed(1)}%`;

  return (
    <div
      data-testid="hud-risk-gauge"
      className="manga-panel relative flex flex-col items-center justify-between overflow-hidden rounded-xl border-2 border-border bg-surface px-4 pt-3 pb-3.5 shadow-[4px_4px_0_0_var(--hud-shadow)]"
    >
      {/* Manga halftone & chakra ambient aura */}
      <div
        aria-hidden="true"
        className="manga-halftone pointer-events-none absolute inset-0 opacity-25"
      />
      <div
        aria-hidden="true"
        style={{
          background: `radial-gradient(circle at 50% 54%, rgb(${tone.rgbVar} / 0.18) 0%, transparent 66%)`,
        }}
        className="pointer-events-none absolute inset-0"
      />

      {/* Top Header: Title + Mission Rank + Kanji Hanko Stamp */}
      <div className="relative z-10 flex w-full items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider">
        <span className="font-display tracking-wider text-fg-muted">
          Chakra Threat Seal
        </span>
        <div className="flex items-center gap-1.5">
          <span
            data-testid="hud-risk-gauge-rank"
            className={`rounded border-2 px-1.5 py-0.5 font-mono text-[10px] font-black leading-none ${tone.pillClass}`}
          >
            {tone.rank}
          </span>
          <span
            data-testid="hud-risk-gauge-kanji"
            aria-hidden="true"
            className={`hanko-stamp font-display inline-flex h-5 w-5 items-center justify-center rounded border-2 text-[11px] font-black leading-none ${tone.sealClass}`}
          >
            {tone.kanji}
          </span>
        </div>
      </div>

      {/* Explosive Tag Warning Flare on High Danger / Trap */}
      {tone.isExplosive ? (
        <div
          data-testid="hud-risk-gauge-explosive-tag"
          className="explosive-tag relative z-10 mt-2 inline-flex items-center gap-1 rounded border-2 border-loss bg-loss/15 px-2.5 py-0.5 font-mono text-[10px] font-black uppercase tracking-wider text-loss"
        >
          <Flame className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{tone.explosiveLabel}</span>
        </div>
      ) : null}

      {/* Cel-Shaded Segmented Arc SVG */}
      <div className="relative z-10 mt-1 flex items-center justify-center">
        <svg
          width={180}
          height={152}
          viewBox="0 0 180 158"
          role="img"
          aria-label={`Chakra threat score ${clampedScore} out of 100 (${tone.rank} ${verdictLabel}), round-trip cost ${roundTripText}`}
          className="overflow-visible"
        >
          <defs>
            <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow
                dx="0"
                dy="0"
                stdDeviation="3.5"
                floodColor={tone.stroke}
                floodOpacity="0.65"
              />
            </filter>
          </defs>

          {/* Outer sealing-jutsu dashed ring */}
          <path
            d={describeArc(CX, CY, RADIUS + 10, START_ANGLE, END_ANGLE)}
            fill="none"
            stroke="var(--color-border)"
            strokeWidth="1.5"
            strokeDasharray="4 4"
            opacity="0.85"
          />

          {/* Bold cel-shaded ink outline behind segmented track */}
          {segments.map((seg) => (
            <g key={seg.idx}>
              <path
                d={seg.path}
                fill="none"
                stroke="var(--color-bg)"
                strokeWidth="14"
                strokeLinecap="butt"
              />
              <path
                d={seg.path}
                fill="none"
                stroke={seg.isLit ? tone.stroke : 'var(--color-surface-2)'}
                strokeOpacity={seg.isLit ? 0.25 : 1}
                strokeWidth="10"
                strokeLinecap="butt"
              />
            </g>
          ))}

          {/* Animated Chakra Fill Arc */}
          <motion.path
            d={trackPath}
            fill="none"
            stroke={tone.stroke}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={arcLength}
            filter={`url(#${glowId})`}
            initial={
              skipMotion
                ? { strokeDashoffset: dashOffset }
                : { strokeDashoffset: arcLength }
            }
            animate={{ strokeDashoffset: dashOffset }}
            transition={{
              duration: skipMotion ? 0 : 0.65,
              ease: [0.22, 1, 0.36, 1],
            }}
          />

          {/* Kunai Diamond Tip Marker at current score */}
          <motion.g
            initial={skipMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{
              duration: skipMotion ? 0 : 0.3,
              delay: skipMotion ? 0 : 0.4,
            }}
          >
            <circle
              cx={tipPoint.x}
              cy={tipPoint.y}
              r="8"
              fill={tone.stroke}
              fillOpacity="0.24"
            />
            <polygon
              points={`${tipPoint.x},${tipPoint.y - 5.5} ${tipPoint.x + 5.5},${tipPoint.y} ${tipPoint.x},${tipPoint.y + 5.5} ${tipPoint.x - 5.5},${tipPoint.y}`}
              fill="var(--color-fg)"
              stroke={tone.stroke}
              strokeWidth="2"
            />
          </motion.g>
        </svg>

        {/* Center Numeric Readout */}
        <div className="pointer-events-none absolute inset-x-0 top-[42px] flex flex-col items-center text-center">
          <div className="flex items-baseline gap-0.5">
            <span
              data-testid="hud-risk-gauge-score"
              className={`num font-display text-3xl font-black tracking-normal ${tone.textClass}`}
            >
              {clampedScore}
            </span>
            <span className="num font-mono text-xs font-bold text-fg-subtle">
              /100
            </span>
          </div>
          <span
            className={`num mt-1 inline-flex items-center gap-1 rounded-md border-2 px-2 py-0.5 font-mono text-[10px] font-bold ${tone.pillClass}`}
          >
            RT {roundTripText}
          </span>
          <span
            data-testid="hud-risk-gauge-verdict"
            className={`hanko-stamp mt-1.5 inline-flex items-center rounded-sm border-2 px-2 py-0.5 font-display text-[10px] font-black uppercase tracking-wider ${tone.sealClass}`}
          >
            {verdictLabel}
          </span>
        </div>
      </div>

      {onInspectRisk ? (
        <button
          type="button"
          data-testid="hud-risk-gauge-trigger"
          onClick={onInspectRisk}
          className="relative z-10 mt-1.5 inline-flex items-center gap-1 rounded-md border-2 border-accent/60 bg-accent/10 px-2.5 py-1 text-[11px] font-bold text-accent-text shadow-[2px_2px_0_0_var(--hud-shadow)] transition hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <span>Unseal Risk Breakdown</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
