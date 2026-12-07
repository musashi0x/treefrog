'use client';

import { useId } from 'react';
import { motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { TRAP_VERDICT_LABELS } from '@/lib/copy';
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
  if (isTrapped || verdict === 'TRAP_UNSELLABLE' || verdict === 'HIGH_RISK') {
    return {
      stroke: 'var(--color-loss)',
      rgbVar: 'var(--hud-loss-rgb)',
      textClass: 'text-loss',
      pillClass: 'border-loss/45 bg-loss/14 text-loss',
      sealClass:
        'shinobi-seal-badge border-loss/60 bg-loss/16 text-loss ring-1 ring-inset ring-loss/30',
    };
  }
  if (verdict === 'CAUTION') {
    return {
      stroke: 'var(--color-warn)',
      rgbVar: 'var(--hud-warn-rgb)',
      textClass: 'text-warn',
      pillClass: 'border-warn/45 bg-warn/14 text-warn',
      sealClass:
        'shinobi-seal-badge border-warn/60 bg-warn/16 text-warn ring-1 ring-inset ring-warn/30',
    };
  }
  return {
    stroke: 'var(--color-gain)',
    rgbVar: 'var(--hud-gain-rgb)',
    textClass: 'text-gain',
    pillClass: 'border-gain/45 bg-gain/14 text-gain',
    sealClass:
      'shinobi-seal-badge border-gain/60 bg-gain/16 text-gain ring-1 ring-inset ring-gain/30',
  };
}

const START_ANGLE = -120;
const END_ANGLE = 120;
const TOTAL_SWEEP = END_ANGLE - START_ANGLE; // 240°
const CX = 90;
const CY = 86;
const RADIUS = 64;

export function RiskGauge({
  roundTripLossPct,
  riskScore,
  verdict,
  isTrapped,
  onInspectRisk,
  instant = false,
}: RiskGaugeProps) {
  const glowId = useId();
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

  const ticks = Array.from({ length: 13 }, (_, idx) => {
    const angle = START_ANGLE + (idx / 12) * TOTAL_SWEEP;
    const isMajor = idx % 3 === 0;
    const inner = polarToCartesian(CX, CY, RADIUS - (isMajor ? 10 : 7), angle);
    const outer = polarToCartesian(CX, CY, RADIUS - 3, angle);
    return { inner, outer, isMajor, idx };
  });

  const verdictLabel = TRAP_VERDICT_LABELS[verdict];
  const roundTripText = isTrapped ? '100.0%' : `${roundTripLossPct.toFixed(1)}%`;

  return (
    <div
      data-testid="hud-risk-gauge"
      className="relative flex flex-col items-center justify-between overflow-hidden rounded-xl border border-border/90 bg-bg/85 px-4 pt-3 pb-3.5 shadow-[inset_0_1px_0_0_var(--hud-specular)]"
    >
      {/* Verdict-reactive core ambient aura */}
      <div
        aria-hidden="true"
        style={{
          background: `radial-gradient(circle at 50% 54%, rgb(${tone.rgbVar} / 0.16) 0%, transparent 66%)`,
        }}
        className="pointer-events-none absolute inset-0"
      />

      <div className="relative z-10 flex w-full items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
        <span className="font-display tracking-wider">Shinobi Risk Index</span>
        <span className="num font-mono text-fg-muted">0–100</span>
      </div>

      <div className="relative z-10 mt-1 flex items-center justify-center">
        <svg
          width={180}
          height={150}
          viewBox="0 0 180 156"
          role="img"
          aria-label={`Guard risk score ${clampedScore} out of 100 (${verdictLabel}), round-trip cost ${roundTripText}`}
          className="overflow-visible"
        >
          <defs>
            <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow
                dx="0"
                dy="0"
                stdDeviation="4"
                floodColor={tone.stroke}
                floodOpacity="0.6"
              />
            </filter>
          </defs>

          {/* Outer hairline ring */}
          <path
            d={describeArc(CX, CY, RADIUS + 8, START_ANGLE, END_ANGLE)}
            fill="none"
            stroke="var(--color-border)"
            strokeWidth="1"
            strokeDasharray="2 4"
            opacity="0.7"
          />

          {/* Perimeter tick marks */}
          {ticks.map((t) => (
            <line
              key={t.idx}
              x1={t.inner.x}
              y1={t.inner.y}
              x2={t.outer.x}
              y2={t.outer.y}
              stroke={t.isMajor ? 'var(--color-fg-subtle)' : 'var(--color-border)'}
              strokeWidth={t.isMajor ? 1.5 : 1}
              strokeLinecap="round"
              opacity={t.isMajor ? 0.75 : 0.6}
            />
          ))}

          {/* Base track arc */}
          <path
            d={trackPath}
            fill="none"
            stroke="var(--color-surface-2)"
            strokeWidth="10"
            strokeLinecap="round"
          />

          {/* Active verdict-colored arc */}
          <motion.path
            d={trackPath}
            fill="none"
            stroke={tone.stroke}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={arcLength}
            filter={`url(#${glowId})`}
            initial={
              instant
                ? { strokeDashoffset: dashOffset }
                : { strokeDashoffset: arcLength }
            }
            animate={{ strokeDashoffset: dashOffset }}
            transition={{
              duration: instant ? 0 : 0.7,
              ease: [0.22, 1, 0.36, 1],
            }}
          />

          {/* Luminous tip beacon at current value */}
          <motion.g
            initial={instant ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: instant ? 0 : 0.35, delay: instant ? 0 : 0.45 }}
          >
            <circle
              cx={tipPoint.x}
              cy={tipPoint.y}
              r="7.5"
              fill={tone.stroke}
              fillOpacity="0.25"
            />
            <circle
              cx={tipPoint.x}
              cy={tipPoint.y}
              r="3.2"
              fill="var(--color-fg)"
              stroke={tone.stroke}
              strokeWidth="1.5"
            />
          </motion.g>
        </svg>

        {/* Center numeric readout */}
        <div className="pointer-events-none absolute inset-x-0 top-[42px] flex flex-col items-center text-center">
          <div className="flex items-baseline gap-0.5">
            <span
              data-testid="hud-risk-gauge-score"
              className={`num font-display text-3xl font-bold tracking-normal ${tone.textClass}`}
            >
              {clampedScore}
            </span>
            <span className="num font-mono text-xs text-fg-subtle">/100</span>
          </div>
          <span
            className={`num mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${tone.pillClass}`}
          >
            RT {roundTripText}
          </span>
          <span
            data-testid="hud-risk-gauge-verdict"
            className={`mt-1.5 inline-flex items-center rounded-sm border px-2 py-0.5 font-display text-[9px] font-bold uppercase tracking-wider ${tone.sealClass}`}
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
          className="mt-1 inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-accent transition hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <span>Unroll Risk Breakdown</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
