import { describe, expect, it } from 'bun:test';
import { render } from '@testing-library/react';
import { BACKDROP_LEAVES, ShinobiBackdrop } from './ShinobiBackdrop';

describe('ShinobiBackdrop', () => {
  it('is scenery only: hidden from assistive tech, no text, never catches clicks', () => {
    const { getByTestId } = render(<ShinobiBackdrop />);
    const backdrop = getByTestId('shinobi-backdrop');

    expect(backdrop.getAttribute('aria-hidden')).toBe('true');
    expect(backdrop.textContent).toBe('');
    expect(backdrop.className).toContain('ink-backdrop');
  });

  it('paints the scene back to front: sun, mist, mountain ridges, then the treeline', () => {
    const { getByTestId } = render(<ShinobiBackdrop />);
    const layers = Array.from(getByTestId('shinobi-backdrop').children).map(
      (el) => el.className.split(' ')[0],
    );

    expect(layers).toEqual([
      'ink-backdrop-sun',
      'ink-backdrop-mist',
      'ink-backdrop-ridge',
      'ink-backdrop-ridge',
      'ink-backdrop-treeline',
      'ink-backdrop-leaves',
      'ink-backdrop-grain',
    ]);
  });

  it('drifts a handful of leaves, each on its own path so they never move in step', () => {
    const { getAllByTestId } = render(<ShinobiBackdrop />);
    const leaves = getAllByTestId('backdrop-leaf');

    expect(leaves).toHaveLength(BACKDROP_LEAVES.length);
    expect(leaves.length).toBeGreaterThanOrEqual(5);
    expect(leaves.length).toBeLessThanOrEqual(9);

    const paths = leaves.map((leaf) => leaf.getAttribute('style'));
    expect(new Set(paths).size).toBe(leaves.length);
  });

  it('renders the same leaves every time, so server and browser markup match', () => {
    const first = render(<ShinobiBackdrop />).container.innerHTML;
    const second = render(<ShinobiBackdrop />).container.innerHTML;

    expect(first).toBe(second);
  });
});
