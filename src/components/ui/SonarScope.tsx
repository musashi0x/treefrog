'use client';

import { SpotlightCard } from '@/components/ui/SpotlightCard';
import { TreefrogLogo } from '@/components/ui/TreefrogLogo';

export function SonarScope({ instant = false }: { instant?: boolean }) {
  return (
    <SpotlightCard
      corners
      data-testid="hero-frog-mascot"
      aria-hidden="true"
      className="hud-panel group flex flex-col justify-between gap-3 rounded-xl border border-border/90 p-4"
    >
      {/* Top Shinobi Telemetry Bar */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-accent">
          <span
            className={`h-1.5 w-1.5 rounded-full bg-accent ${
              instant ? '' : 'animate-pulse'
            }`}
          />
          MYŌBOKU SEAL ACTIVE
        </div>
        <span className="num font-mono text-[10px] text-fg-subtle">
          KUCHIYOSE · 360°
        </span>
      </div>

      {/* Kuchiyose Summoning Seal */}
      <div className="relative z-10 mx-auto my-0.5 flex h-40 w-40 items-center justify-center rounded-full border border-accent/35 bg-bg/92 shadow-[inset_0_0_30px_rgb(var(--hud-accent-rgb)/0.16),0_0_36px_-12px_rgb(var(--hud-accent-rgb)/0.38)]">
        {/* Static Concentric Geometric Summoning Seal SVG */}
        <svg
          viewBox="0 0 180 180"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          {/* Outer summoning boundary & inner double seal rings */}
          <circle
            cx="90"
            cy="90"
            r="83"
            stroke="var(--color-accent)"
            strokeOpacity="0.32"
            strokeWidth="1"
          />
          <circle
            cx="90"
            cy="90"
            r="74"
            stroke="var(--color-warn)"
            strokeOpacity="0.28"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <circle
            cx="90"
            cy="90"
            r="56"
            stroke="var(--color-border)"
            strokeOpacity="0.9"
            strokeWidth="1"
          />
          <circle
            cx="90"
            cy="90"
            r="46"
            stroke="var(--color-accent)"
            strokeOpacity="0.28"
            strokeWidth="1"
          />

          {/* Geometric seal diamond & cardinal lines */}
          <polygon
            points="90,34 146,90 90,146 34,90"
            stroke="var(--color-warn)"
            strokeOpacity="0.2"
            strokeWidth="1"
          />
          <polygon
            points="50.4,50.4 129.6,50.4 129.6,129.6 50.4,129.6"
            stroke="var(--color-accent)"
            strokeOpacity="0.16"
            strokeWidth="1"
          />
          <line
            x1="16"
            y1="90"
            x2="42"
            y2="90"
            stroke="var(--color-border)"
            strokeOpacity="0.8"
          />
          <line
            x1="138"
            y1="90"
            x2="164"
            y2="90"
            stroke="var(--color-border)"
            strokeOpacity="0.8"
          />
          <line
            x1="90"
            y1="16"
            x2="90"
            y2="42"
            stroke="var(--color-border)"
            strokeOpacity="0.8"
          />
          <line
            x1="90"
            y1="138"
            x2="90"
            y2="164"
            stroke="var(--color-border)"
            strokeOpacity="0.8"
          />
        </svg>

        {/* Slow-rotating outer chakra ring */}
        <svg
          viewBox="0 0 180 180"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          style={instant ? undefined : { animationDuration: '18s' }}
          className={`pointer-events-none absolute inset-0 h-full w-full ${
            instant ? '' : 'hud-sonar-sweep'
          }`}
        >
          <circle
            cx="90"
            cy="90"
            r="79"
            stroke="var(--color-accent)"
            strokeOpacity="0.45"
            strokeWidth="1.4"
            strokeDasharray="14 22 4 14"
            strokeLinecap="round"
          />
          <circle
            cx="90"
            cy="11"
            r="2.4"
            fill="var(--color-accent)"
            fillOpacity="0.9"
          />
          <circle
            cx="90"
            cy="169"
            r="2"
            fill="var(--color-warn)"
            fillOpacity="0.85"
          />
        </svg>

        {/* Subtle vermilion/gold chakra mist sweep */}
        {!instant ? (
          <span
            style={{
              background:
                'conic-gradient(from 0deg, rgb(var(--hud-accent-rgb) / 0.24) 0deg, rgb(var(--hud-warn-rgb) / 0.14) 38deg, transparent 84deg, transparent 360deg)',
              animationDuration: '8s',
            }}
            className="hud-sonar-sweep pointer-events-none absolute inset-2 rounded-full"
          />
        ) : null}

        {/* Four Cardinal Seal Kanji (蛙 Toad · 守 Guard · 契 Pact · 術 Technique) */}
        <span className="font-display pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 text-[11px] font-bold leading-none text-warn/80">
          蛙
        </span>
        <span className="font-display pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[11px] font-bold leading-none text-accent/80">
          守
        </span>
        <span className="font-display pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 text-[11px] font-bold leading-none text-warn/80">
          契
        </span>
        <span className="font-display pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[11px] font-bold leading-none text-accent/80">
          術
        </span>

        {/* Subtle Verdict Chakra Nodes (Clear Path / Tread Lightly / Ambush) */}
        <span
          className={`pointer-events-none absolute top-7 right-8 h-1.5 w-1.5 rounded-full bg-gain shadow-[0_0_8px_var(--color-gain)] ${
            instant ? '' : 'hud-blip-pulse'
          }`}
        />
        <span
          style={{ animationDelay: '0.8s' }}
          className={`pointer-events-none absolute bottom-7 left-8 h-1.5 w-1.5 rounded-full bg-warn shadow-[0_0_8px_var(--color-warn)] ${
            instant ? '' : 'hud-blip-pulse'
          }`}
        />
        <span
          style={{ animationDelay: '1.5s' }}
          className={`pointer-events-none absolute top-10 left-7 h-1.5 w-1.5 rounded-full bg-loss shadow-[0_0_8px_var(--color-loss)] ${
            instant ? '' : 'hud-blip-pulse'
          }`}
        />

        {/* Center Gamabunta Guardian Emblem */}
        <div className="relative z-10 flex h-16 w-16 items-center justify-center rounded-2xl border border-accent/55 bg-surface/95 shadow-[0_0_26px_-4px_rgb(var(--hud-accent-rgb)/0.52),inset_0_1px_0_0_var(--hud-specular)] transition group-hover:scale-105 group-hover:border-warn/80">
          {!instant ? (
            <span className="treefrog-radar-ring pointer-events-none absolute inset-1 rounded-xl border border-accent/45" />
          ) : null}
          <TreefrogLogo
            variant="gamabunta"
            className="relative z-10 h-12 w-12"
            animate={instant ? 'none' : 'mascot'}
          />
        </div>
      </div>

      {/* Bottom Telemetry Bar */}
      <div className="relative z-10 flex items-center justify-between border-t border-border/75 pt-2 font-mono text-[10px] text-fg-subtle">
        <span className="text-fg-muted">PRE-TRADE SCROLL</span>
        <span className="num text-accent">JUPITER V2 · LIVE</span>
      </div>
    </SpotlightCard>
  );
}
