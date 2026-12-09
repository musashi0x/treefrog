import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/*
 * Tailwind's utilities live in a cascade layer, and any rule outside a layer beats them
 * whatever its specificity. So a shared class that sets `position` in plain CSS silently
 * cancels `sticky`, `absolute` or `fixed` on the same element. That is how the page
 * header, `headband-plate sticky top-0`, stopped following the scroll.
 */
const css = readFileSync(join(import.meta.dir, 'manga.css'), 'utf8');
const SRC = join(import.meta.dir, '../..');

/** The stylesheet with every `@layer name { ... }` block cut out. */
function outsideLayers(source: string): string {
  let result = '';
  let index = 0;
  while (index < source.length) {
    const start = source.indexOf('@layer', index);
    if (start === -1) return result + source.slice(index);
    result += source.slice(index, start);
    let depth = 0;
    let cursor = source.indexOf('{', start);
    for (; cursor < source.length; cursor += 1) {
      if (source[cursor] === '{') depth += 1;
      if (source[cursor] === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    index = cursor + 1;
  }
  return result;
}

describe('shared manga classes and positioning utilities', () => {
  it('give their default position from the components layer, where a utility can override it', () => {
    const layered = css.slice(css.indexOf('@layer components'));

    expect(css).toContain('@layer components');
    for (const name of ['headband-plate', 'hanko-stamp', 'manga-panel', 'shinobi-scroll-card']) {
      expect(layered.slice(0, layered.indexOf('}'))).toContain(`.${name}`);
    }
  });

  it('never set a resting position outside a layer', () => {
    expect(outsideLayers(css)).not.toMatch(/position:\s*relative/);
  });
});

describe('page header', () => {
  it('stays at the top of every page while it scrolls', () => {
    for (const file of ['LandingClient.tsx', 'TokenReportClient.tsx', 'BlinkViewerClient.tsx']) {
      const source = readFileSync(join(SRC, 'components', file), 'utf8');
      const header = source.match(/<header className="([^"]*)"/)?.[1] ?? '';

      expect(header.split(' ')).toEqual(expect.arrayContaining(['sticky', 'top-0']));
    }
  });
});
