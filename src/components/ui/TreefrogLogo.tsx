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
  const chakraGradId = `treefrog-chakra-${id}`;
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
          y1="14"
          x2="32"
          y2="54"
          gradientUnits="userSpaceOnUse"
        >
          <stop
            offset="0%"
            stopColor={
              isBoss
                ? 'color-mix(in srgb, var(--color-accent) 92%, #ffaa55)'
                : 'color-mix(in srgb, var(--color-accent) 82%, #ffba6b)'
            }
          />
          <stop offset="56%" stopColor="var(--color-accent)" />
          <stop
            offset="100%"
            stopColor="color-mix(in srgb, var(--color-accent) 72%, #3a0d08)"
          />
        </linearGradient>

        <linearGradient
          id={auraGradId}
          x1="12"
          y1="14"
          x2="52"
          y2="14"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--color-chakra)" stopOpacity="0.92" />
          <stop offset="50%" stopColor="var(--color-accent)" stopOpacity="1" />
          <stop offset="100%" stopColor="var(--color-warn)" stopOpacity="0.92" />
        </linearGradient>

        <linearGradient
          id={chakraGradId}
          x1="14"
          y1="10"
          x2="50"
          y2="24"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--color-chakra)" stopOpacity="0.95" />
          <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0.85" />
        </linearGradient>

        <linearGradient
          id={plateGradId}
          x1="23"
          y1="18"
          x2="41"
          y2="26"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#f5f1e8" />
          <stop offset="48%" stopColor="#d4cdc0" />
          <stop offset="100%" stopColor="#948c82" />
        </linearGradient>
      </defs>

      {/* Grounded sumi-ink shadow under hopping / floating shinobi toad */}
      {isScan || isMascot ? (
        <ellipse
          cx="32"
          cy="58.5"
          rx={isBoss ? 17 : 14}
          ry="2.6"
          fill="#09080c"
          fillOpacity="0.55"
          className={isScan ? 'treefrog-shadow-pulse' : undefined}
        />
      ) : null}

      {/* Pulsing chakra flame aura wave in scan / mascot modes */}
      {isScan || isMascot ? (
        <path
          d="M12.5 21.5C17.2 11.2 24.2 6.8 32 6.8C39.8 6.8 46.8 11.2 51.5 21.5"
          stroke={`url(#${chakraGradId})`}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeDasharray="6 4"
          className="treefrog-arc-wave"
          style={isMascot ? { animationDuration: '2.6s' } : undefined}
        />
      ) : null}

      {/* Primary Sage chakra flame crest arc + anime flame wisps */}
      <path
        d="M14 20.5C18.8 11.6 25 7.8 32 7.8C39 7.8 45.2 11.6 50 20.5"
        stroke={`url(#${auraGradId})`}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M28.5 8.5L32 3.2L35.5 8.5"
        fill="var(--color-chakra)"
        stroke="#09080c"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />

      {/* Animated cel-shaded shinobi toad */}
      <g className={bodyClass}>
        {isBoss ? (
          /* Gamabunta — Stern Cel-Shaded Boss-Toad Guardian */
          <>
            {/* Headband trailing cloth knot on right */}
            <path
              d="M49 22L57.5 19.6L55.2 24.4L58.4 27.6L49.4 26.8Z"
              fill="#181c2e"
              stroke="#09080c"
              strokeWidth="2"
              strokeLinejoin="round"
            />

            {/* Broad boss-toad head & jaw silhouette with heavy cel-shaded ink outline */}
            <path
              d="M14.2 34C11 33.4 9 30.4 9 26.6C9 21.8 12.8 18.2 17.8 18.2C21.5 18.2 24.4 20.3 25.6 23C27.7 22.3 29.8 22 32 22C34.2 22 36.3 22.3 38.4 23C39.6 20.3 42.5 18.2 46.2 18.2C51.2 18.2 55 21.8 55 26.6C55 30.4 53 33.4 49.8 34C51.5 38.4 50 44 45.6 47.6C41.8 50.8 37.2 52.4 32 52.4C26.8 52.4 22.2 50.8 18.4 47.6C14 44 12.5 38.4 14.2 34Z"
              fill={`url(#${bodyGradId})`}
              stroke="#09080c"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />

            {/* Warm parchment chin / throat patch */}
            <path
              d="M20.8 44.6C24 49.4 27.8 51.4 32 51.4C36.2 51.4 40 49.4 43.2 44.6C39.6 46 35.8 46.7 32 46.7C28.2 46.7 24.4 46 20.8 44.6Z"
              fill="#f5e6c8"
              stroke="#09080c"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />

            {/* Cheek war-markings */}
            <path
              d="M14.2 36.6L20 38.2L15.4 41.4Z"
              fill="#09080c"
              fillOpacity="0.68"
            />
            <path
              d="M49.8 36.6L44 38.2L48.6 41.4Z"
              fill="#09080c"
              fillOpacity="0.68"
            />

            {/* Sage Mode crimson/orange eye pigmentation markings */}
            <path
              d="M12.2 27.2C13 23.4 16 21.6 19.4 22.2L24.5 24.2L23.8 31.8C20.2 33.4 14.6 32.8 12.2 27.2Z"
              fill="#ff4500"
              fillOpacity="0.82"
            />
            <path
              d="M51.8 27.2C51 23.4 48 21.6 44.6 22.2L39.5 24.2L40.2 31.8C43.8 33.4 49.4 32.8 51.8 27.2Z"
              fill="#ff4500"
              fillOpacity="0.82"
            />

            {/* Dark indigo shinobi headband */}
            <path
              d="M12.5 21.4C18.8 19.3 25.4 18.5 32 18.5C38.6 18.5 45.2 19.3 51.5 21.4L50.4 26.2C44.4 24.6 38.2 23.9 32 23.9C25.8 23.9 19.6 24.6 13.6 26.2L12.5 21.4Z"
              fill="#181c2e"
              stroke="#09080c"
              strokeWidth="2"
              strokeLinejoin="round"
            />

            {/* Detailed brushed-metal forehead plate with rivets & spiral emblem */}
            <rect
              x="23.5"
              y="18.3"
              width="17"
              height="6.8"
              rx="1.6"
              fill={`url(#${plateGradId})`}
              stroke="#09080c"
              strokeWidth="1.8"
            />
            <circle cx="25.8" cy="20.4" r="0.8" fill="#09080c" />
            <circle cx="25.8" cy="23" r="0.8" fill="#09080c" />
            <circle cx="38.2" cy="20.4" r="0.8" fill="#09080c" />
            <circle cx="38.2" cy="23" r="0.8" fill="#09080c" />
            {/* Konoha-inspired spiral emblem */}
            <path
              d="M32 20.1C33.4 20.1 34.4 21 34.4 22.1C34.4 23.1 33.5 23.7 32.5 23.7C31.4 23.7 30.7 23 30.7 22.1C30.7 21.4 31.3 20.9 32 20.9M29.4 23.3L31 21.7"
              stroke="#09080c"
              strokeWidth="1.35"
              strokeLinecap="round"
            />

            {/* Left toad-sage eye (golden iris + horizontal bar pupil) */}
            <g className={eyeGroupClass}>
              <circle cx="19.2" cy="28.4" r="5" fill="#09080c" />
              <circle cx="19.2" cy="28.4" r="3.6" fill="#fbbf24" />
              <rect
                x="16.1"
                y="27.4"
                width="6.2"
                height="2"
                rx="1"
                fill="#09080c"
                className={pupilClass}
              />
              <circle cx="17.8" cy="26.5" r="0.95" fill="#fffaf0" />
            </g>

            {/* Right toad-sage eye (golden iris + horizontal bar pupil) */}
            <g className={eyeGroupClass}>
              <circle cx="44.8" cy="28.4" r="5" fill="#09080c" />
              <circle cx="44.8" cy="28.4" r="3.6" fill="#fbbf24" />
              <rect
                x="41.7"
                y="27.4"
                width="6.2"
                height="2"
                rx="1"
                fill="#09080c"
                className={pupilClass}
              />
              <circle cx="43.4" cy="26.5" r="0.95" fill="#fffaf0" />
            </g>

            {/* Heavy furrowed boss brow ridges */}
            <path
              d="M12.8 24.4L24.4 26.9"
              stroke="#09080c"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <path
              d="M51.2 24.4L39.6 26.9"
              stroke="#09080c"
              strokeWidth="2.6"
              strokeLinecap="round"
            />

            {/* Iconic Gamabunta left-eye battle scar */}
            <path
              d="M15 21.8L22.6 35"
              stroke="#4d1212"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M15.7 21.8L23.3 35"
              stroke="#f6c7b0"
              strokeWidth="0.8"
              strokeLinecap="round"
              opacity="0.72"
            />

            {/* Nostrils & stern boss mouth */}
            <circle cx="29.4" cy="36" r="1.3" fill="#09080c" />
            <circle cx="34.6" cy="36" r="1.3" fill="#09080c" />
            <path
              d="M21 42.8C25.8 40.4 38.2 40.4 43 42.8"
              stroke="#09080c"
              strokeWidth="2.8"
              strokeLinecap="round"
            />

            {/* Vermilion & scroll-gold haori collar + summoning scroll motif */}
            <path
              d="M14.2 47.5L25.5 55.6L21.4 57.6L12.2 50.8Z"
              fill="#181c2e"
              stroke="#09080c"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path
              d="M49.8 47.5L38.5 55.6L42.6 57.6L51.8 50.8Z"
              fill="#181c2e"
              stroke="#09080c"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            {/* Compact golden scroll tube at chest */}
            <rect
              x="25.2"
              y="52"
              width="13.6"
              height="4.8"
              rx="2.4"
              fill="#f59e0b"
              stroke="#09080c"
              strokeWidth="1.8"
            />
            <line
              x1="28.6"
              y1="52.4"
              x2="28.6"
              y2="56.4"
              stroke="#09080c"
              strokeWidth="1.5"
            />
            <line
              x1="35.4"
              y1="52.4"
              x2="35.4"
              y2="56.4"
              stroke="#09080c"
              strokeWidth="1.5"
            />
          </>
        ) : (
          /* Gamakichi — Agile Cel-Shaded Shinobi Toad (Default: navbar, compact badges, scan loader) */
          <>
            {/* Headband tie tail peeking right */}
            <path
              d="M48.5 22.4L56.2 20.6L54.4 24.6L56.8 27L48.8 26.4Z"
              fill="#181c2e"
              stroke="#09080c"
              strokeWidth="2"
              strokeLinejoin="round"
            />

            {/* Crisp agile shinobi toad head silhouette with bold cel-shaded ink outline */}
            <path
              d="M15.6 34.5C12.5 34.2 10.4 31.3 10.4 27.5C10.4 22.9 14 19.3 18.6 19.3C22.1 19.3 25 21.4 26.1 24.2C28 23.6 30 23.2 32 23.2C34 23.2 36 23.6 37.9 24.2C39 21.4 41.9 19.3 45.4 19.3C50 19.3 53.6 22.9 53.6 27.5C53.6 31.3 51.5 34.2 48.4 34.5C49.6 38.3 48.4 43.4 44.6 47.2C41 50.8 36.7 52.6 32 52.6C27.3 52.6 23 50.8 19.4 47.2C15.6 43.4 14.4 38.3 15.6 34.5Z"
              fill={`url(#${bodyGradId})`}
              stroke="#09080c"
              strokeWidth="2.3"
              strokeLinejoin="round"
            />

            {/* Warm scroll-cream lower chin highlight */}
            <path
              d="M21.6 45C24.7 49.4 28.2 51.4 32 51.4C35.8 51.4 39.3 49.4 42.4 45C38.9 46.6 35.4 47.3 32 47.3C28.6 47.3 25.1 46.6 21.6 45Z"
              fill="#f5e6c8"
              stroke="#09080c"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />

            {/* Agile cheek markings */}
            <path
              d="M15.8 37.4L21.2 39.2L17.4 41.8Z"
              fill="#09080c"
              fillOpacity="0.62"
            />
            <path
              d="M48.2 37.4L42.8 39.2L46.6 41.8Z"
              fill="#09080c"
              fillOpacity="0.62"
            />

            {/* Sage Mode orange/vermilion eye markings */}
            <path
              d="M13 27.6C13.8 24.1 16.5 22.4 19.6 22.9L24.2 24.7L23.5 31.6C20 33 15 32.4 13 27.6Z"
              fill="#ff4500"
              fillOpacity="0.82"
            />
            <path
              d="M51 27.6C50.2 24.1 47.5 22.4 44.4 22.9L39.8 24.7L40.5 31.6C44 33 49 32.4 51 27.6Z"
              fill="#ff4500"
              fillOpacity="0.82"
            />

            {/* Dark indigo shinobi headband */}
            <path
              d="M13.6 21.8C19.6 19.9 25.8 19.2 32 19.2C38.2 19.2 44.4 19.9 50.4 21.8L49.5 26.2C43.7 24.7 37.8 24.1 32 24.1C26.2 24.1 20.3 24.7 14.5 26.2L13.6 21.8Z"
              fill="#181c2e"
              stroke="#09080c"
              strokeWidth="2"
              strokeLinejoin="round"
            />

            {/* Forehead brushed-metal plate with rivets & spiral emblem */}
            <rect
              x="24.2"
              y="19"
              width="15.6"
              height="6.4"
              rx="1.6"
              fill={`url(#${plateGradId})`}
              stroke="#09080c"
              strokeWidth="1.8"
            />
            <circle cx="26.4" cy="22.2" r="0.85" fill="#09080c" />
            <circle cx="37.6" cy="22.2" r="0.85" fill="#09080c" />
            <path
              d="M32 20.6C33.2 20.6 34.1 21.4 34.1 22.3C34.1 23.2 33.3 23.8 32.4 23.8C31.5 23.8 30.8 23.2 30.8 22.4C30.8 21.8 31.3 21.3 32 21.3M29.6 23.4L31.1 22"
              stroke="#09080c"
              strokeWidth="1.3"
              strokeLinecap="round"
            />

            {/* Left toad-sage eye (golden iris + horizontal bar pupil) */}
            <g className={eyeGroupClass}>
              <circle cx="19.5" cy="28.3" r="4.8" fill="#09080c" />
              <circle cx="19.5" cy="28.3" r="3.5" fill="#fbbf24" />
              <rect
                x="16.6"
                y="27.3"
                width="5.8"
                height="2"
                rx="1"
                fill="#09080c"
                className={pupilClass}
              />
              <circle cx="18.2" cy="26.5" r="0.9" fill="#fffaf0" />
            </g>

            {/* Right toad-sage eye (golden iris + horizontal bar pupil) */}
            <g className={eyeGroupClass}>
              <circle cx="44.5" cy="28.3" r="4.8" fill="#09080c" />
              <circle cx="44.5" cy="28.3" r="3.5" fill="#fbbf24" />
              <rect
                x="41.6"
                y="27.3"
                width="5.8"
                height="2"
                rx="1"
                fill="#09080c"
                className={pupilClass}
              />
              <circle cx="43.2" cy="26.5" r="0.9" fill="#fffaf0" />
            </g>

            {/* Confident shinobi nostrils & agile grin */}
            <circle cx="29.4" cy="36.2" r="1.25" fill="#09080c" />
            <circle cx="34.6" cy="36.2" r="1.25" fill="#09080c" />
            <path
              d="M22.4 41.6C26.2 44.6 37.8 44.6 41.6 41.6"
              stroke="#09080c"
              strokeWidth="2.7"
              strokeLinecap="round"
            />
          </>
        )}
      </g>
    </svg>
  );
}
