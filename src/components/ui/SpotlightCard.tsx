'use client';

import type { CSSProperties, HTMLAttributes, MouseEvent, ReactNode } from 'react';

export type SpotlightTone = 'accent' | 'gain' | 'warn' | 'loss' | 'verdict';

const TONE_VAR: Record<SpotlightTone, string> = {
  accent: 'var(--hud-accent-rgb)',
  gain: 'var(--hud-gain-rgb)',
  warn: 'var(--hud-warn-rgb)',
  loss: 'var(--hud-loss-rgb)',
  verdict: 'var(--verdict-rgb)',
};

function ScrollBracketSvg({
  color,
  tipColor,
  className,
}: {
  color: string;
  tipColor: string;
  className: string;
}) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Torii / scroll-bracket outer L-frame */}
      <path
        d="M1.5 14.5V3.5C1.5 2.4 2.4 1.5 3.5 1.5H14.5"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      {/* Inner stepped scroll-bracket accent */}
      <path
        d="M4.5 9.5V4.5H9.5"
        stroke={tipColor}
        strokeWidth="1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Vermilion/gold tip finial */}
      <circle cx="15.5" cy="1.5" r="1.1" fill={tipColor} />
      <circle cx="1.5" cy="15.5" r="1.1" fill={tipColor} />
    </svg>
  );
}

export function HudCorners({
  tone = 'accent',
}: {
  tone?: SpotlightTone;
}) {
  const color = `rgb(${TONE_VAR[tone]} / 0.58)`;
  const tipColor =
    tone === 'accent'
      ? 'rgb(var(--hud-warn-rgb) / 0.72)'
      : `rgb(${TONE_VAR[tone]} / 0.8)`;

  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-10">
      <ScrollBracketSvg
        color={color}
        tipColor={tipColor}
        className="absolute top-1.5 left-1.5 h-4 w-4"
      />
      <ScrollBracketSvg
        color={color}
        tipColor={tipColor}
        className="absolute top-1.5 right-1.5 h-4 w-4 -scale-x-100"
      />
      <ScrollBracketSvg
        color={color}
        tipColor={tipColor}
        className="absolute bottom-1.5 left-1.5 h-4 w-4 -scale-y-100"
      />
      <ScrollBracketSvg
        color={color}
        tipColor={tipColor}
        className="absolute right-1.5 bottom-1.5 h-4 w-4 -scale-x-100 -scale-y-100"
      />
    </span>
  );
}

export interface SpotlightCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  corners?: boolean;
  tone?: SpotlightTone;
}

export function updateSpotlightVars(e: MouseEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
}

export function SpotlightCard({
  children,
  className = '',
  corners = false,
  tone = 'accent',
  onMouseMove,
  style,
  ...rest
}: SpotlightCardProps) {
  const mergedStyle = {
    '--spot-rgb': TONE_VAR[tone],
    ...style,
  } as CSSProperties;

  return (
    <div
      onMouseMove={(e) => {
        updateSpotlightVars(e);
        onMouseMove?.(e);
      }}
      style={mergedStyle}
      className={`hud-spotlight-card ${className}`}
      {...rest}
    >
      {corners ? <HudCorners tone={tone} /> : null}
      {children}
    </div>
  );
}
