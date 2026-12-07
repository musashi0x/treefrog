import { useId } from 'react';

export interface TreefrogLogoProps {
  className?: string;
}

export function TreefrogLogo({ className = 'h-5 w-5' }: TreefrogLogoProps) {
  const id = useId();
  const bodyGradId = `treefrog-body-${id}`;
  const radarGradId = `treefrog-radar-${id}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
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
          <stop offset="0%" stopColor="#82f575" />
          <stop offset="55%" stopColor="#65e858" />
          <stop offset="100%" stopColor="#2dd4bf" />
        </linearGradient>
        <linearGradient
          id={radarGradId}
          x1="14"
          y1="16"
          x2="50"
          y2="16"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.45" />
          <stop offset="50%" stopColor="#65e858" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.45" />
        </linearGradient>
      </defs>
      {/* Canopy radar arc */}
      <path
        d="M14 23C18.5 14 24.8 10 32 10C39.2 10 45.5 14 50 23"
        stroke={`url(#${radarGradId})`}
        strokeWidth="3"
        strokeLinecap="round"
      />
      {/* Treefrog head & brow silhouette */}
      <path
        d="M16 34C13 34 11 31.2 11 27.5C11 23 14.5 19.5 19 19.5C22.4 19.5 25.1 21.6 26.2 24.6C28.1 23.9 30 23.5 32 23.5C34 23.5 35.9 23.9 37.8 24.6C38.9 21.6 41.6 19.5 45 19.5C49.5 19.5 53 23 53 27.5C53 31.2 51 34 48 34C49.2 37.6 48.2 42.6 44.5 46.5C41 50.2 36.7 52 32 52C27.3 52 23 50.2 19.5 46.5C15.8 42.6 14.8 37.6 16 34Z"
        fill={`url(#${bodyGradId})`}
      />
      {/* Left bioluminescent eye */}
      <circle cx="19.5" cy="27.5" r="4.2" fill="#050907" />
      <circle cx="20.7" cy="26.3" r="1.4" fill="#edf4ef" />
      {/* Right bioluminescent eye */}
      <circle cx="44.5" cy="27.5" r="4.2" fill="#050907" />
      <circle cx="45.7" cy="26.3" r="1.4" fill="#edf4ef" />
      {/* Minimalist mouth & nostrils */}
      <circle cx="29" cy="36" r="1.2" fill="#050907" />
      <circle cx="35" cy="36" r="1.2" fill="#050907" />
      <path
        d="M23 41.5C26.2 44.2 37.8 44.2 41 41.5"
        stroke="#050907"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
