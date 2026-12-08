import type { MotionProps } from 'motion/react';

type PanelEntrance = Required<Pick<MotionProps, 'initial' | 'animate' | 'transition'>>;

/**
 * Entrance for a page panel: it drops in slightly oversized and tilted and snaps flat,
 * like a manga panel being slapped onto the page, instead of a soft fade-up.
 * Spread the result onto a `motion` element. `delay` (seconds) staggers a row of panels.
 */
export function panelSlamIn(instant: boolean, delay = 0): PanelEntrance {
  if (instant) {
    return {
      initial: false,
      animate: { opacity: 1, scale: 1, rotate: 0, y: 0 },
      transition: { duration: 0 },
    };
  }

  return {
    initial: { opacity: 0, scale: 1.04, rotate: -0.7, y: -10 },
    animate: { opacity: 1, scale: 1, rotate: 0, y: 0 },
    transition: {
      type: 'spring',
      stiffness: 560,
      damping: 27,
      mass: 0.7,
      delay,
      // The panel is fully inked by the time it lands; only the first frames are faint.
      opacity: { duration: 0.08, delay },
    },
  };
}
