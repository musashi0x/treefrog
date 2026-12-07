import { useId } from 'react';

export type TreefrogAnimationMode = 'none' | 'idle' | 'scan' | 'mascot';

export interface TreefrogLogoProps {
  className?: string;
  animate?: TreefrogAnimationMode;
}

export function TreefrogLogo({
  className = 'h-5 w-5',
  animate = 'none',
}: TreefrogLogoProps) {
  const id = useId();
  const bodyGradId = `treefrog-body-${id}`;
  const radarGradId = `treefrog-radar-${id}`;

  const isAnimated = animate !== 'none';
  const isScan = animate === 'scan';
  const isMascot = animate === 'mascot';
  const isIdle = animate === 'idle';

  const bodyClass = isScan
    ? 'treefrog-body-hop'
    : isMascot
      ? 'treefrog-body-float treefrog-body-hover-hop'
      : isIdle
        ? 'treefrog-body-hover-hop'
        : undefined;

  const eyeGroupClass = isAnimated ? 'treefrog-eye-blink' : undefined;
  const pupilClass = isScan ? 'treefrog-pupil-scan' : undefined;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      data-animation-mode={animate}
      className={`${isAnimated ? 'overflow-visible ' : ''}${className}`}
    >
      <defs>
        <linearGradient
          id={bodyGradId}
          x1="32"
          y1="19"
          x2="32"
          y2="52"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="color-mix(in srgb, var(--color-accent) 72%, white)" />
          <stop offset="55%" stopColor="var(--color-accent)" />
          <stop offset="100%" stopColor="var(--color-gain)" />
        </linearGradient>
        <linearGradient
          id={radarGradId}
          x1="14"
          y1="16"
          x2="50"
          y2="16"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--color-gain)" stopOpacity="0.45" />
          <stop offset="50%" stopColor="var(--color-accent)" stopOpacity="0.95" />
          <stop offset="100%" stopColor="var(--color-gain)" stopOpacity="0.45" />
        </linearGradient>
      </defs>

      {/* Grounded canopy shadow under hopping / floating frog */}
      {isScan || isMascot ? (
        <ellipse
          cx="32"
          cy="56.5"
          rx="14"
          ry="2.6"
          fill="var(--color-accent)"
          fillOpacity="0.28"
          className={isScan ? 'treefrog-shadow-pulse' : undefined}
        />
      ) : null}

      {/* Secondary pulsing canopy radar wave in scan / mascot modes */}
      {isScan || isMascot ? (
        <path
          d="M14 23C18.5 14 24.8 10 32 10C39.2 10 45.5 14 50 23"
          stroke={`url(#${radarGradId})`}
          strokeWidth="2.5"
          strokeLinecap="round"
          className="treefrog-arc-wave"
          style={isMascot ? { animationDuration: '2.6s' } : undefined}
        />
      ) : null}

      {/* Primary canopy radar arc */}
      <path
        d="M14 23C18.5 14 24.8 10 32 10C39.2 10 45.5 14 50 23"
        stroke={`url(#${radarGradId})`}
        strokeWidth="3"
        strokeLinecap="round"
      />

      {/* Animated frog head & features */}
      <g className={bodyClass}>
        {/* Treefrog head & brow silhouette */}
        <path
          d="M16 34C13 34 11 31.2 11 27.5C11 23 14.5 19.5 19 19.5C22.4 19.5 25.1 21.6 26.2 24.6C28.1 23.9 30 23.5 32 23.5C34 23.5 35.9 23.9 37.8 24.6C38.9 21.6 41.6 19.5 45 19.5C49.5 19.5 53 23 53 27.5C53 31.2 51 34 48 34C49.2 37.6 48.2 42.6 44.5 46.5C41 50.2 36.7 52 32 52C27.3 52 23 50.2 19.5 46.5C15.8 42.6 14.8 37.6 16 34Z"
          fill={`url(#${bodyGradId})`}
        />
        {/* Left bioluminescent eye */}
        <g className={eyeGroupClass}>
          <circle cx="19.5" cy="27.5" r="4.2" fill="#040806" />
          <circle
            cx="20.7"
            cy="26.3"
            r="1.4"
            fill="#eef6f0"
            className={pupilClass}
          />
        </g>
        {/* Right bioluminescent eye */}
        <g className={eyeGroupClass}>
          <circle cx="44.5" cy="27.5" r="4.2" fill="#040806" />
          <circle
            cx="45.7"
            cy="26.3"
            r="1.4"
            fill="#eef6f0"
            className={pupilClass}
          />
        </g>
        {/* Minimalist mouth & nostrils */}
        <circle cx="29" cy="36" r="1.2" fill="#040806" />
        <circle cx="35" cy="36" r="1.2" fill="#040806" />
        <path
          d="M23 41.5C26.2 44.2 37.8 44.2 41 41.5"
          stroke="#040806"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
