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

function HeadbandRivetCorner({
  inkColor,
  rivetColor,
  className,
}: {
  inkColor: string;
  rivetColor: string;
  className: string;
}) {
  return (
    <svg
      viewBox="0 0 22 22"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Bold cel-shaded manga ink L-frame */}
      <path
        d="M2 18V4C2 2.9 2.9 2 4 2H18"
        stroke={inkColor}
        strokeWidth="2.4"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      {/* Metallic shinobi headband corner rivet */}
      <circle
        cx="7.2"
        cy="7.2"
        r="2.4"
        fill={rivetColor}
        stroke="var(--color-bg)"
        strokeWidth="1.2"
      />
      {/* Specular highlight glint on rivet */}
      <circle cx="6.5" cy="6.5" r="0.7" fill="var(--color-fg)" fillOpacity="0.85" />
    </svg>
  );
}

export function HudCorners({
  tone = 'accent',
}: {
  tone?: SpotlightTone;
}) {
  const inkColor = `rgb(${TONE_VAR[tone]} / 0.85)`;
  const rivetColor =
    tone === 'accent'
      ? 'rgb(var(--hud-warn-rgb) / 0.92)'
      : `rgb(${TONE_VAR[tone]} / 0.92)`;

  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-10">
      <HeadbandRivetCorner
        inkColor={inkColor}
        rivetColor={rivetColor}
        className="absolute top-1 left-1 h-4 w-4"
      />
      <HeadbandRivetCorner
        inkColor={inkColor}
        rivetColor={rivetColor}
        className="absolute top-1 right-1 h-4 w-4 -scale-x-100"
      />
      <HeadbandRivetCorner
        inkColor={inkColor}
        rivetColor={rivetColor}
        className="absolute bottom-1 left-1 h-4 w-4 -scale-y-100"
      />
      <HeadbandRivetCorner
        inkColor={inkColor}
        rivetColor={rivetColor}
        className="absolute right-1 bottom-1 h-4 w-4 -scale-x-100 -scale-y-100"
      />
    </span>
  );
}

export interface SpotlightCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  corners?: boolean;
  tone?: SpotlightTone;
  /** Optional manga kanji watermark rendered in the corner background (e.g. "忍", "封", "術"). */
  kanji?: string;
  /** Optional subtle halftone comic dot overlay. */
  halftone?: boolean;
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
  kanji,
  halftone = false,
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
      className={`manga-panel hud-spotlight-card relative border-2 border-border shadow-[4px_4px_0_0_var(--hud-shadow)] ${className}`}
      {...rest}
    >
      {halftone ? (
        <span
          aria-hidden="true"
          className="manga-halftone pointer-events-none absolute inset-0 z-0 opacity-35"
        />
      ) : null}
      {kanji ? (
        <span
          aria-hidden="true"
          className="font-display pointer-events-none absolute right-2.5 bottom-1 z-0 select-none text-5xl font-black leading-none text-fg/[0.05]"
        >
          {kanji}
        </span>
      ) : null}
      {corners ? <HudCorners tone={tone} /> : null}
      {children}
    </div>
  );
}
