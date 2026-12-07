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

export function HudCorners({
  tone = 'accent',
}: {
  tone?: SpotlightTone;
}) {
  const color = `rgb(${TONE_VAR[tone]} / 0.55)`;
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-10">
      <span
        style={{ borderColor: color }}
        className="absolute top-1.5 left-1.5 h-2.5 w-2.5 rounded-tl-[3px] border-t-[1.5px] border-l-[1.5px]"
      />
      <span
        style={{ borderColor: color }}
        className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-tr-[3px] border-t-[1.5px] border-r-[1.5px]"
      />
      <span
        style={{ borderColor: color }}
        className="absolute bottom-1.5 left-1.5 h-2.5 w-2.5 rounded-bl-[3px] border-b-[1.5px] border-l-[1.5px]"
      />
      <span
        style={{ borderColor: color }}
        className="absolute right-1.5 bottom-1.5 h-2.5 w-2.5 rounded-br-[3px] border-r-[1.5px] border-b-[1.5px]"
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
