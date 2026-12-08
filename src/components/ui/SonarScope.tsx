'use client';

import { useReducedMotion } from 'motion/react';
import { SpotlightCard } from '@/components/ui/SpotlightCard';
import { TreefrogLogo } from '@/components/ui/TreefrogLogo';

export function SonarScope({ instant = false }: { instant?: boolean }) {
  const prefersReducedMotion = useReducedMotion();
  const skipMotion =
    instant || Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';

  return (
    <SpotlightCard
      corners
      halftone
      kanji="封"
      data-testid="hero-frog-mascot"
      aria-hidden="true"
      className="group flex flex-col justify-between gap-3 rounded-xl bg-surface p-4"
    >
      {/* Top Shinobi Headband Plate Telemetry Bar */}
      <div className="headband-plate relative z-10 flex items-center justify-between gap-2 rounded-md border-2 border-border px-2.5 py-1.5">
        <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-accent-text">
          <span
            className={`h-2 w-2 rounded-full bg-accent ring-2 ring-accent/30 ${
              skipMotion ? '' : 'animate-pulse'
            }`}
          />
          SUMMONING SEAL · ACTIVE
        </div>
        <span className="num font-mono text-[10px] font-bold text-fg-muted">
          口寄せ · 360°
        </span>
      </div>

      {/* Summoning Seal & Chakra Eye Scanner */}
      <div className="relative z-10 mx-auto my-0.5 flex h-44 w-44 items-center justify-center rounded-full border-2 border-accent/65 bg-bg/95 shadow-[inset_0_0_32px_rgb(var(--hud-accent-rgb)/0.22),0_0_36px_-10px_rgb(var(--hud-accent-rgb)/0.45)]">
        {/* Static Cel-Shaded Sealing-Jutsu Geometric Circle */}
        <svg
          viewBox="0 0 200 200"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          {/* Outer ink sealing rings */}
          <circle
            cx="100"
            cy="100"
            r="92"
            stroke="var(--color-accent)"
            strokeOpacity="0.6"
            strokeWidth="2"
          />
          <circle
            cx="100"
            cy="100"
            r="83"
            stroke="var(--color-warn)"
            strokeOpacity="0.45"
            strokeWidth="1.25"
            strokeDasharray="6 4"
          />
          <circle
            cx="100"
            cy="100"
            r="64"
            stroke="var(--color-fg-subtle)"
            strokeOpacity="0.55"
            strokeWidth="1.5"
          />
          <circle
            cx="100"
            cy="100"
            r="46"
            stroke="var(--color-accent)"
            strokeOpacity="0.45"
            strokeWidth="1.5"
          />

          {/* Interlocking 8-point sealing-jutsu star */}
          <polygon
            points="100,26 174,100 100,174 26,100"
            stroke="var(--color-warn)"
            strokeOpacity="0.32"
            strokeWidth="1.4"
          />
          <polygon
            points="48,48 152,48 152,152 48,152"
            stroke="var(--color-accent)"
            strokeOpacity="0.28"
            strokeWidth="1.4"
          />

          {/* Cardinal seal spoke marks */}
          <line
            x1="12"
            y1="100"
            x2="38"
            y2="100"
            stroke="var(--color-accent)"
            strokeOpacity="0.6"
            strokeWidth="1.6"
          />
          <line
            x1="162"
            y1="100"
            x2="188"
            y2="100"
            stroke="var(--color-accent)"
            strokeOpacity="0.6"
            strokeWidth="1.6"
          />
          <line
            x1="100"
            y1="12"
            x2="100"
            y2="38"
            stroke="var(--color-accent)"
            strokeOpacity="0.6"
            strokeWidth="1.6"
          />
          <line
            x1="100"
            y1="162"
            x2="100"
            y2="188"
            stroke="var(--color-accent)"
            strokeOpacity="0.6"
            strokeWidth="1.6"
          />
        </svg>

        {/* Orbiting Chakra-Eye Tomoe Ring (3 stylized tomoe nodes) */}
        <svg
          viewBox="0 0 200 200"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          style={skipMotion ? undefined : { animationDuration: '14s' }}
          className={`pointer-events-none absolute inset-0 h-full w-full ${
            skipMotion ? '' : 'hud-sonar-sweep'
          }`}
        >
          <circle
            cx="100"
            cy="100"
            r="64"
            stroke="var(--color-accent)"
            strokeOpacity="0.7"
            strokeWidth="1.6"
            strokeDasharray="18 14 4 14"
            strokeLinecap="round"
          />
          {/* 3 Orbiting Tomoe / Chakra-Eye Comma Nodes at 0°, 120°, 240° */}
          {[0, 120, 240].map((deg) => (
            <g key={deg} transform={`rotate(${deg} 100 100)`}>
              {/* Tomoe tail + bulb */}
              <path
                d="M100 30C104.5 30 107.2 33.4 106.4 37.5C105.7 40.9 102.3 42.8 99 42.1C96.2 41.5 94.3 39.2 94.3 36.4C94.3 33.4 96.8 31.3 99.6 31.3C98.2 32.1 97.6 33.5 98.1 34.8"
                fill="var(--color-accent)"
                stroke="var(--color-bg)"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
              <circle
                cx="100"
                cy="36.2"
                r="2.2"
                fill="var(--color-warn)"
              />
            </g>
          ))}
        </svg>

        {/* Counter-rotating 4-Point Shuriken Chakra Pulse */}
        <svg
          viewBox="0 0 200 200"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`pointer-events-none absolute inset-0 h-full w-full opacity-45 ${
            skipMotion ? '' : 'shuriken-spin'
          }`}
          style={skipMotion ? undefined : { animationDuration: '10s' }}
        >
          <path
            d="M100 44 L110 88 L156 100 L110 112 L100 156 L90 112 L44 100 L90 88 Z"
            stroke="var(--color-accent)"
            strokeWidth="1.5"
            fill="rgb(var(--hud-accent-rgb) / 0.08)"
          />
        </svg>

        {/* Vermilion/Gold Chakra Sweep Mist */}
        {!skipMotion ? (
          <span
            style={{
              background:
                'conic-gradient(from 0deg, rgb(var(--hud-accent-rgb) / 0.28) 0deg, rgb(var(--hud-warn-rgb) / 0.16) 40deg, transparent 90deg, transparent 360deg)',
              animationDuration: '6.5s',
            }}
            className="hud-sonar-sweep pointer-events-none absolute inset-2 rounded-full"
          />
        ) : null}

        {/* Cardinal Sealing Kanji (封 Seal · 忍 Shinobi · 術 Jutsu · 蛙 Toad) */}
        <span className="hanko-stamp font-display pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 rounded border border-accent/60 bg-bg/95 px-1 py-0.5 text-[10px] font-black leading-none text-accent-text">
          封
        </span>
        <span className="hanko-stamp font-display pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 rounded border border-warn/60 bg-bg/95 px-1 py-0.5 text-[10px] font-black leading-none text-warn">
          忍
        </span>
        <span className="hanko-stamp font-display pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 rounded border border-accent/60 bg-bg/95 px-1 py-0.5 text-[10px] font-black leading-none text-accent-text">
          術
        </span>
        <span className="hanko-stamp font-display pointer-events-none absolute top-1/2 left-1.5 -translate-y-1/2 rounded border border-warn/60 bg-bg/95 px-1 py-0.5 text-[10px] font-black leading-none text-warn">
          蛙
        </span>

        {/* Center Gamabunta Toad Sage Medallion */}
        <div className="relative z-10 flex h-[68px] w-[68px] items-center justify-center rounded-2xl border-2 border-accent bg-surface shadow-[0_0_24px_-4px_rgb(var(--hud-accent-rgb)/0.6),3px_3px_0_0_var(--hud-shadow)] transition group-hover:scale-105 group-hover:border-warn">
          {!skipMotion ? (
            <span className="summoning-poof treefrog-radar-ring pointer-events-none absolute inset-1 rounded-xl border-2 border-accent/55" />
          ) : null}
          <TreefrogLogo
            variant="gamabunta"
            className="relative z-10 h-12 w-12"
            animate={skipMotion ? 'none' : 'mascot'}
          />
        </div>
      </div>

      {/* Bottom Shinobi Scroll Footer */}
      <div className="relative z-10 flex items-center justify-between border-t-2 border-border/80 pt-2 font-mono text-[10px] font-bold text-fg-subtle">
        <span className="text-fg-muted">CHAKRA EYE · SCANNER</span>
        <span className="num text-accent-text">JUPITER V2 · LIVE</span>
      </div>
    </SpotlightCard>
  );
}
