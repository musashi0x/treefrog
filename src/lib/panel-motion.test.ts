import { describe, expect, it } from 'bun:test';
import { panelSlamIn } from './panel-motion';

describe('panelSlamIn', () => {
  it('drops the panel in oversized and tilted, then lands it exactly at rest', () => {
    const motion = panelSlamIn(false);

    expect(motion.initial).toMatchObject({ opacity: 0 });
    expect((motion.initial as { scale: number }).scale).toBeGreaterThan(1);
    expect((motion.initial as { rotate: number }).rotate).not.toBe(0);
    expect(motion.animate).toEqual({ opacity: 1, scale: 1, rotate: 0, y: 0 });
  });

  it('lands with a spring (an impact), not a soft timed fade', () => {
    expect(panelSlamIn(false).transition).toMatchObject({ type: 'spring' });
  });

  it('staggers panels by the delay it is given', () => {
    expect(panelSlamIn(false, 0.12).transition).toMatchObject({ delay: 0.12 });
  });

  it('skips the entrance entirely when motion is off', () => {
    const motion = panelSlamIn(true, 0.12);

    expect(motion.initial).toBe(false);
    expect(motion.transition).toEqual({ duration: 0 });
  });
});
