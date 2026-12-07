import { useId } from 'react';

export type TreefrogAnimationMode = 'none' | 'idle' | 'scan' | 'mascot';
export type TreefrogVariant = 'gamakichi' | 'gamabunta';

export interface TreefrogLogoProps {
  className?: string;
  animate?: TreefrogAnimationMode;
  variant?: TreefrogVariant;
}

export function TreefrogLogo({
  className = 'h-5 w-5',
  animate = 'none',
  variant = 'gamakichi',
}: TreefrogLogoProps) {
  const id = useId();
  const bodyGradId = `treefrog-body-${id}`;
  const auraGradId = `treefrog-aura-${id}`;
  const plateGradId = `treefrog-plate-${id}`;

  const isAnimated = animate !== 'none';
  const isScan = animate === 'scan';
  const isMascot = animate === 'mascot';
  const isIdle = animate === 'idle';
  const isBoss = variant === 'gamabunta';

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
      data-variant={variant}
      className={`${isAnimated ? 'overflow-visible ' : ''}${className}`}
    >
      <defs>
        <linearGradient
          id={bodyGradId}
          x1="32"
          y1="16"
          x2="32"
          y2="54"
          gradientUnits="userSpaceOnUse"
        >
          <stop
            offset="0%"
            stopColor={
              isBoss
                ? 'color-mix(in srgb, var(--color-accent) 88%, #ff9b54)'
                : 'color-mix(in srgb, var(--color-accent) 76%, #ffb36b)'
            }
          />
          <stop offset="58%" stopColor="var(--color-accent)" />
          <stop
            offset="100%"
            stopColor="color-mix(in srgb, var(--color-accent) 76%, #59160c)"
          />
        </linearGradient>

        <linearGradient
          id={auraGradId}
          x1="14"
          y1="14"
          x2="50"
          y2="14"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--color-warn)" stopOpacity="0.45" />
          <stop offset="50%" stopColor="var(--color-accent)" stopOpacity="0.95" />
          <stop offset="100%" stopColor="var(--color-warn)" stopOpacity="0.45" />
        </linearGradient>

        <linearGradient
          id={plateGradId}
          x1="24"
          y1="20"
          x2="40"
          y2="27"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#efe9dd" />
          <stop offset="50%" stopColor="#cfc7ba" />
          <stop offset="100%" stopColor="#9c9388" />
        </linearGradient>
      </defs>

      {/* Grounded sumi-ink shadow under hopping / floating shinobi toad */}
      {isScan || isMascot ? (
        <ellipse
          cx="32"
          cy="58"
          rx={isBoss ? 16 : 13.5}
          ry="2.5"
          fill="var(--color-accent)"
          fillOpacity="0.28"
          className={isScan ? 'treefrog-shadow-pulse' : undefined}
        />
      ) : null}

      {/* Pulsing chakra aura wave in scan / mascot modes */}
      {isScan || isMascot ? (
        <path
          d="M15 20.5C19.6 12.2 25.4 8.5 32 8.5C38.6 8.5 44.4 12.2 49 20.5"
          stroke={`url(#${auraGradId})`}
          strokeWidth="2.4"
          strokeLinecap="round"
          className="treefrog-arc-wave"
          style={isMascot ? { animationDuration: '2.8s' } : undefined}
        />
      ) : null}

      {/* Primary summoning chakra crest arc */}
      <path
        d="M15 20.5C19.6 12.2 25.4 8.5 32 8.5C38.6 8.5 44.4 12.2 49 20.5"
        stroke={`url(#${auraGradId})`}
        strokeWidth="2.6"
        strokeLinecap="round"
      />

      {/* Animated shinobi toad */}
      <g className={bodyClass}>
        {isBoss ? (
          /* Gamabunta — Stern Boss-Toad Guardian */
          <>
            {/* Headband trailing cloth knot on right */}
            <path
              d="M49 22.5L56.5 20.5L54.8 24.5L57.5 27.2L49.5 26.8Z"
              fill="#1b2033"
            />

            {/* Broad boss-toad head & jaw silhouette */}
            <path
              d="M14.5 34C11.4 33.4 9.5 30.5 9.5 26.8C9.5 22.2 13.2 18.6 18 18.6C21.6 18.6 24.4 20.6 25.6 23.2C27.7 22.6 29.8 22.3 32 22.3C34.2 22.3 36.3 22.6 38.4 23.2C39.6 20.6 42.4 18.6 46 18.6C50.8 18.6 54.5 22.2 54.5 26.8C54.5 30.5 52.6 33.4 49.5 34C51.2 38.2 49.8 43.8 45.6 47.4C41.8 50.6 37.2 52.2 32 52.2C26.8 52.2 22.2 50.6 18.4 47.4C14.2 43.8 12.8 38.2 14.5 34Z"
              fill={`url(#${bodyGradId})`}
            />

            {/* Warm parchment chin / throat patch */}
            <path
              d="M21 44.8C24.2 49.4 27.9 51.4 32 51.4C36.1 51.4 39.8 49.4 43 44.8C39.5 46.2 35.8 46.8 32 46.8C28.2 46.8 24.5 46.2 21 44.8Z"
              fill="#efe0c2"
              fillOpacity="0.9"
            />

            {/* Cheek war-markings */}
            <path
              d="M14.2 36.8L19.6 38.2L15.4 41.2Z"
              fill="#1b1520"
              fillOpacity="0.55"
            />
            <path
              d="M49.8 36.8L44.4 38.2L48.6 41.2Z"
              fill="#1b1520"
              fillOpacity="0.55"
            />

            {/* Dark indigo shinobi headband */}
            <path
              d="M13 21.6C19.2 19.6 25.5 18.8 32 18.8C38.5 18.8 44.8 19.6 51 21.6L50 26.2C44.2 24.6 38.2 24 32 24C25.8 24 19.8 24.6 14 26.2L13 21.6Z"
              fill="#1b2033"
              stroke="#0f121e"
              strokeWidth="1"
            />
            {/* Forehead metal plate with gold rim & toad-seal glyph */}
            <rect
              x="24.2"
              y="18.9"
              width="15.6"
              height="6.2"
              rx="1.6"
              fill={`url(#${plateGradId})`}
              stroke="#e5b95c"
              strokeWidth="1"
            />
            <circle cx="26.4" cy="22" r="0.7" fill="#2c2a30" />
            <circle cx="37.6" cy="22" r="0.7" fill="#2c2a30" />
            <path
              d="M29.4 22H34.6M32 20.2V23.8M30.2 20.8L33.8 23.2"
              stroke="#1b1520"
              strokeWidth="1.2"
              strokeLinecap="round"
            />

            {/* Left toad-sage eye (golden iris + horizontal bar pupil) */}
            <g className={eyeGroupClass}>
              <circle cx="19.2" cy="28.2" r="4.8" fill="#141016" />
              <circle cx="19.2" cy="28.2" r="3.7" fill="#f3c44d" />
              <rect
                x="16.2"
                y="27.2"
                width="6"
                height="2"
                rx="1"
                fill="#141016"
                className={pupilClass}
              />
              <circle cx="17.8" cy="26.4" r="0.85" fill="#fffaf0" />
            </g>

            {/* Right toad-sage eye (golden iris + horizontal bar pupil) */}
            <g className={eyeGroupClass}>
              <circle cx="44.8" cy="28.2" r="4.8" fill="#141016" />
              <circle cx="44.8" cy="28.2" r="3.7" fill="#f3c44d" />
              <rect
                x="41.8"
                y="27.2"
                width="6"
                height="2"
                rx="1"
                fill="#141016"
                className={pupilClass}
              />
              <circle cx="43.4" cy="26.4" r="0.85" fill="#fffaf0" />
            </g>

            {/* Heavy furrowed boss brow ridges */}
            <path
              d="M13.2 24.4L24.2 26.8"
              stroke="#141016"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d="M50.8 24.4L39.8 26.8"
              stroke="#141016"
              strokeWidth="2.5"
              strokeLinecap="round"
            />

            {/* Iconic Gamabunta left-eye battle scar */}
            <path
              d="M15.2 21.8L22.6 34.8"
              stroke="#4d1212"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            <path
              d="M15.8 21.8L23.2 34.8"
              stroke="#f6c7b0"
              strokeWidth="0.7"
              strokeLinecap="round"
              opacity="0.65"
            />

            {/* Nostrils & stern boss mouth */}
            <circle cx="29.4" cy="35.8" r="1.2" fill="#141016" />
            <circle cx="34.6" cy="35.8" r="1.2" fill="#141016" />
            <path
              d="M21.5 42.6C26 40.4 38 40.4 42.5 42.6"
              stroke="#141016"
              strokeWidth="2.7"
              strokeLinecap="round"
            />

            {/* Vermilion & scroll-gold haori collar + summoning scroll motif */}
            <path
              d="M14.5 47.6L25.5 55.6L21.5 57.5L12.5 50.8Z"
              fill="#1b2033"
              stroke="#e5b95c"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <path
              d="M49.5 47.6L38.5 55.6L42.5 57.5L51.5 50.8Z"
              fill="#1b2033"
              stroke="#e5b95c"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            {/* Compact golden scroll tube at chest */}
            <rect
              x="25.5"
              y="52.2"
              width="13"
              height="4.6"
              rx="2.3"
              fill="#e5b95c"
              stroke="#141016"
              strokeWidth="1"
            />
            <line
              x1="28.6"
              y1="52.4"
              x2="28.6"
              y2="56.6"
              stroke="var(--color-accent)"
              strokeWidth="1.4"
            />
            <line
              x1="35.4"
              y1="52.4"
              x2="35.4"
              y2="56.6"
              stroke="var(--color-accent)"
              strokeWidth="1.4"
            />
          </>
        ) : (
          /* Gamakichi — Agile Shinobi Toad (Default: navbar, compact badges, scan loader) */
          <>
            {/* Headband tie tail peeking right */}
            <path
              d="M48.5 22.8L55.2 21.2L53.8 24.8L55.8 26.8L48.8 26.4Z"
              fill="#1d2236"
            />

            {/* Crisp agile shinobi toad head silhouette */}
            <path
              d="M15.8 34.5C12.8 34.2 10.8 31.4 10.8 27.6C10.8 23.1 14.3 19.6 18.8 19.6C22.2 19.6 25 21.6 26.1 24.4C28 23.8 30 23.4 32 23.4C34 23.4 36 23.8 37.9 24.4C39 21.6 41.8 19.6 45.2 19.6C49.7 19.6 53.2 23.1 53.2 27.6C53.2 31.4 51.2 34.2 48.2 34.5C49.4 38.2 48.3 43.2 44.5 47C41 50.6 36.7 52.4 32 52.4C27.3 52.4 23 50.6 19.5 47C15.7 43.2 14.6 38.2 15.8 34.5Z"
              fill={`url(#${bodyGradId})`}
            />

            {/* Warm scroll-cream lower chin highlight */}
            <path
              d="M21.8 45.2C24.8 49.4 28.2 51.4 32 51.4C35.8 51.4 39.2 49.4 42.2 45.2C38.8 46.8 35.4 47.4 32 47.4C28.6 47.4 25.2 46.8 21.8 45.2Z"
              fill="#f5e6c8"
              fillOpacity="0.92"
            />

            {/* Agile cheek markings */}
            <path
              d="M16 37.5L21 39.2L17.4 41.6Z"
              fill="#1d2236"
              fillOpacity="0.52"
            />
            <path
              d="M48 37.5L43 39.2L46.6 41.6Z"
              fill="#1d2236"
              fillOpacity="0.52"
            />

            {/* Dark indigo shinobi headband */}
            <path
              d="M14 22C19.8 20.2 25.8 19.5 32 19.5C38.2 19.5 44.2 20.2 50 22L49.2 26.2C43.6 24.8 37.8 24.2 32 24.2C26.2 24.2 20.4 24.8 14.8 26.2L14 22Z"
              fill="#1d2236"
            />

            {/* Forehead metal plate with shinobi emblem glyph */}
            <rect
              x="25"
              y="19.6"
              width="14"
              height="5.6"
              rx="1.5"
              fill={`url(#${plateGradId})`}
              stroke="#141016"
              strokeWidth="0.9"
            />
            <path
              d="M29.2 22.4C30.4 21.2 33.6 21.2 34.8 22.4M32 20.8V24"
              stroke="#141016"
              strokeWidth="1.25"
              strokeLinecap="round"
            />

            {/* Left toad-sage eye (golden iris + horizontal bar pupil) */}
            <g className={eyeGroupClass}>
              <circle cx="19.5" cy="28.2" r="4.6" fill="#141016" />
              <circle cx="19.5" cy="28.2" r="3.5" fill="#f4c652" />
              <rect
                x="16.7"
                y="27.3"
                width="5.6"
                height="1.8"
                rx="0.9"
                fill="#141016"
                className={pupilClass}
              />
              <circle cx="18.2" cy="26.5" r="0.8" fill="#fffaf0" />
            </g>

            {/* Right toad-sage eye (golden iris + horizontal bar pupil) */}
            <g className={eyeGroupClass}>
              <circle cx="44.5" cy="28.2" r="4.6" fill="#141016" />
              <circle cx="44.5" cy="28.2" r="3.5" fill="#f4c652" />
              <rect
                x="41.7"
                y="27.3"
                width="5.6"
                height="1.8"
                rx="0.9"
                fill="#141016"
                className={pupilClass}
              />
              <circle cx="43.2" cy="26.5" r="0.8" fill="#fffaf0" />
            </g>

            {/* Confident shinobi nostrils & agile grin */}
            <circle cx="29.4" cy="36.2" r="1.15" fill="#141016" />
            <circle cx="34.6" cy="36.2" r="1.15" fill="#141016" />
            <path
              d="M22.8 41.6C26.4 44.4 37.6 44.4 41.2 41.6"
              stroke="#141016"
              strokeWidth="2.7"
              strokeLinecap="round"
            />
          </>
        )}
      </g>
    </svg>
  );
}
