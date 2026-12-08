import { describe, expect, it } from 'bun:test';
import { THEMES } from '@/lib/theme';
import { contrast, hueDistance, renderStyles, resolveToken } from '../../../test/color';

/*
 * Design contract for the color tokens of every theme:
 * - primary buttons (accent fill + accent-fg label) are readable,
 * - accent-colored text is readable on both surface levels,
 * - the brand accent sits in a different color family from the danger color,
 *   so a call to action never reads as a risk warning.
 */
const TEXT_MIN = 4.5;
const MIN_ACCENT_DANGER_HUE_GAP = 25;

describe('theme color tokens', () => {
  for (const { id: theme } of THEMES) {
    describe(`${theme} theme`, () => {
      const page = renderStyles(['src/app/styles/tokens.css'], theme);
      const token = (name: string) => resolveToken(page, name);

      it('keeps primary button labels readable on the accent fill', () => {
        const ratio = contrast(token('--color-accent-fg'), token('--color-accent'));
        expect(Number(ratio.toFixed(2))).toBeGreaterThanOrEqual(TEXT_MIN);
      });

      it('keeps accent-colored text readable on both surfaces', () => {
        const text = token('--color-accent-text');
        expect(Number(contrast(text, token('--color-surface')).toFixed(2))).toBeGreaterThanOrEqual(TEXT_MIN);
        expect(Number(contrast(text, token('--color-surface-2')).toFixed(2))).toBeGreaterThanOrEqual(TEXT_MIN);
      });

      it('keeps the brand accent out of the danger color family', () => {
        const gap = hueDistance(token('--color-accent'), token('--color-loss'));
        expect(Math.round(gap)).toBeGreaterThanOrEqual(MIN_ACCENT_DANGER_HUE_GAP);
      });
    });
  }
});
