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
      <div className="relative z-10 flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 rounded-md border border-accent/35 bg-accent/10 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-accent">
          <span
            className={`h-1.5 w-1.5 rounded-full bg-accent ${
              instant ? '' : 'animate-pulse'
            }`}
          />
          HUD Guard Active
        </div>
        <span className="num font-mono text-[10px] text-fg-subtle">
          RADAR · 360°
        </span>
      </div>

      {/* Tactical Sweeping Sonar Scope */}
      <div className="relative z-10 mx-auto my-0.5 flex h-40 w-40 items-center justify-center rounded-full border border-border/90 bg-bg/90 shadow-[inset_0_0_28px_rgb(var(--hud-accent-rgb)/0.14),0_0_32px_-12px_rgb(var(--hud-accent-rgb)/0.35)]">
        {/* Outer dashed azimuth ring */}
        <span className="pointer-events-none absolute inset-1.5 rounded-full border border-dashed border-accent/25" />
        {/* Middle range ring */}
        <span className="pointer-events-none absolute inset-7 rounded-full border border-border/80" />
        {/* Inner range ring */}
        <span className="pointer-events-none absolute inset-12 rounded-full border border-accent/25" />

        {/* Crosshairs */}
        <span className="pointer-events-none absolute inset-x-3 top-1/2 h-px -translate-y-1/2 bg-border/70" />
        <span className="pointer-events-none absolute inset-y-3 left-1/2 w-px -translate-x-1/2 bg-border/70" />

        {/* Rotating conic radar sweep beam */}
        {!instant ? (
          <span
            style={{
              background:
                'conic-gradient(from 0deg, rgb(var(--hud-accent-rgb) / 0.34) 0deg, rgb(var(--hud-gain-rgb) / 0.14) 36deg, transparent 78deg, transparent 360deg)',
            }}
            className="hud-sonar-sweep pointer-events-none absolute inset-1.5 rounded-full"
          />
        ) : null}

        {/* Target Blips (Safe / Caution / Trap) */}
        <span
          className={`pointer-events-none absolute top-6 right-9 h-2 w-2 rounded-full bg-gain shadow-[0_0_8px_var(--color-gain)] ${
            instant ? '' : 'hud-blip-pulse'
          }`}
        />
        <span
          style={{ animationDelay: '0.7s' }}
          className={`pointer-events-none absolute bottom-7 left-7 h-1.5 w-1.5 rounded-full bg-warn shadow-[0_0_8px_var(--color-warn)] ${
            instant ? '' : 'hud-blip-pulse'
          }`}
        />
        <span
          style={{ animationDelay: '1.3s' }}
          className={`pointer-events-none absolute top-11 left-6 h-1.5 w-1.5 rounded-full bg-loss shadow-[0_0_8px_var(--color-loss)] ${
            instant ? '' : 'hud-blip-pulse'
          }`}
        />

        {/* Center Bioluminescent Mascot Reticle */}
        <div className="relative z-10 flex h-16 w-16 items-center justify-center rounded-2xl border border-accent/45 bg-surface/95 shadow-[0_0_24px_-4px_rgb(var(--hud-accent-rgb)/0.5),inset_0_1px_0_0_var(--hud-specular)] transition group-hover:scale-105 group-hover:border-accent/80">
          {!instant ? (
            <span className="treefrog-radar-ring pointer-events-none absolute inset-1 rounded-xl border border-accent/40" />
          ) : null}
          <TreefrogLogo
            className="relative z-10 h-11 w-11"
            animate={instant ? 'none' : 'mascot'}
          />
        </div>
      </div>

      {/* Bottom Telemetry Bar */}
      <div className="relative z-10 flex items-center justify-between border-t border-border/75 pt-2 font-mono text-[10px] text-fg-subtle">
        <span className="text-fg-muted">PRE-TRADE RADAR</span>
        <span className="num text-accent">JUPITER V2 · LIVE</span>
      </div>
    </SpotlightCard>
  );
}
