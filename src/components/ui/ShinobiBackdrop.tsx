import type { CSSProperties } from 'react';

interface BackdropLeaf {
  /** Where along the top edge the leaf enters. */
  x: string;
  size: string;
  /** Seconds to cross the screen. */
  fall: number;
  /** Seconds for one sway from side to side. */
  sway: number;
  /** How far it is carried sideways on the way down. */
  drift: string;
  /** Head start, so the sky is already scattered with leaves on first paint. */
  delay: number;
}

/**
 * A fixed list (not random) so the server and the browser render the same markup.
 * The timings share no common factor, so the leaves never fall back into step.
 */
export const BACKDROP_LEAVES: readonly BackdropLeaf[] = [
  { x: '6%', size: '1.25rem', fall: 31, sway: 4.3, drift: '9vw', delay: -4 },
  { x: '21%', size: '0.95rem', fall: 43, sway: 5.9, drift: '-6vw', delay: -27 },
  { x: '38%', size: '1.5rem', fall: 27, sway: 3.7, drift: '-14vw', delay: -15 },
  { x: '57%', size: '1.35rem', fall: 37, sway: 5.1, drift: '-9vw', delay: -31 },
  { x: '74%', size: '1.05rem', fall: 29, sway: 4.7, drift: '-19vw', delay: -9 },
  { x: '88%', size: '1rem', fall: 47, sway: 6.3, drift: '-24vw', delay: -38 },
  { x: '97%', size: '1.6rem', fall: 33, sway: 4.1, drift: '-28vw', delay: -21 },
];

function leafStyle(leaf: BackdropLeaf): CSSProperties {
  return {
    '--leaf-x': leaf.x,
    '--leaf-size': leaf.size,
    '--leaf-fall': `${leaf.fall}s`,
    '--leaf-sway': `${leaf.sway}s`,
    '--leaf-drift': leaf.drift,
    '--leaf-delay': `${leaf.delay}s`,
  } as CSSProperties;
}

/**
 * The ink-wash landscape behind every page. Pure scenery: no state, no text, no
 * pointer events. Put it first inside the page root; page content sits above it.
 * Inside a `data-verdict` container the sun takes that verdict's colour.
 */
export function ShinobiBackdrop() {
  return (
    <div aria-hidden="true" data-testid="shinobi-backdrop" className="ink-backdrop">
      <div className="ink-backdrop-sun" />
      <div className="ink-backdrop-mist" />
      <div className="ink-backdrop-ridge ink-backdrop-ridge-far" />
      <div className="ink-backdrop-ridge ink-backdrop-ridge-near" />
      <div className="ink-backdrop-treeline" />
      <div className="ink-backdrop-leaves">
        {BACKDROP_LEAVES.map((leaf) => (
          <span
            key={leaf.x}
            data-testid="backdrop-leaf"
            className="ink-backdrop-leaf"
            style={leafStyle(leaf)}
          >
            <span className="ink-backdrop-leaf-blade" />
          </span>
        ))}
      </div>
      <div className="ink-backdrop-grain" />
    </div>
  );
}
