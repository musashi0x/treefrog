import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Every dialog opens by unrolling from its centre and closes by rolling back up. One
 * animated number, --unroll (0 = rolled shut, 1 = fully open), drives both the app's own
 * scroll frame and the wallet picker, which comes from a library and can only be styled.
 */
const css = readFileSync(join(import.meta.dir, 'scroll-modal.css'), 'utf8');
const walletCss = readFileSync(join(import.meta.dir, 'wallet-adapter.css'), 'utf8');

function block(source: string, start: string): string {
  const from = source.indexOf(start);
  if (from === -1) return '';
  let depth = 0;
  for (let i = source.indexOf('{', from); i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(from, i + 1);
    }
  }
  return '';
}

describe('scroll dialog unroll', () => {
  it('registers --unroll as a number that rests fully open', () => {
    const property = block(css, '@property --unroll');

    expect(property).toContain("syntax: '<number>'");
    expect(property).toContain('initial-value: 1');
    expect(property).toContain('inherits: true');
  });

  it('unrolls from shut to open, and rolls up from open to shut', () => {
    const unroll = block(css, '@keyframes scroll-unroll').replace(/\s+/g, ' ');
    const rollUp = block(css, '@keyframes scroll-rollup').replace(/\s+/g, ' ');

    expect(unroll).toMatch(/from \{[^}]*--unroll: 0;/);
    expect(unroll).toMatch(/to \{[^}]*--unroll: 1;/);
    expect(rollUp).toMatch(/from \{[^}]*--unroll: 1;/);
    expect(rollUp).toMatch(/to \{[^}]*--unroll: 0;/);
  });

  it('moves both rolls with the same number', () => {
    expect(css).toMatch(/\.scroll-roll-top[^{]*\{[^}]*top:[^;]*var\(--unroll\)/s);
    expect(css).toMatch(/\.scroll-roll-bottom[^{]*\{[^}]*bottom:[^;]*var\(--unroll\)/s);
  });

  it('plays on the app frame, and rolls it up when it is dismissed', () => {
    expect(block(css, ".scroll-frame[data-motion='on'] {")).toContain('scroll-unroll');
    expect(block(css, ".scroll-frame[data-motion='on'][data-closing] {")).toContain('scroll-rollup');
  });

  it('plays on the wallet picker too, keyed to the class the library toggles', () => {
    expect(
      block(walletCss, '.wallet-adapter-modal-fade-in .wallet-adapter-modal-wrapper {'),
    ).toContain('scroll-unroll');
    expect(
      block(walletCss, '.wallet-adapter-modal:not(.wallet-adapter-modal-fade-in) .wallet-adapter-modal-wrapper {'),
    ).toContain('scroll-rollup');
  });

  it('clips the paper only while it moves, so the resting sheet keeps its drop shadow', () => {
    const outsideKeyframes = [css, walletCss]
      .join('\n')
      .replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');

    expect(outsideKeyframes).not.toContain('clip-path');
  });
});
