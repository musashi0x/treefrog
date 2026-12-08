import { describe, expect, it } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The app's atmosphere is an ink-wash landscape (sun, mist, ridges, drifting leaves),
 * not the stock "AI landing page" kit. These effects were removed on purpose and must
 * not creep back: blurred aurora orbs, colour-cycling gradient text, a conic light beam
 * orbiting a card border, and a triangle lattice behind the page.
 */
const SRC = join(import.meta.dir, '..');
const STYLES = join(SRC, 'app', 'styles');
const PUBLIC = join(SRC, '..', 'public');

const RETIRED_EFFECTS = [
  'hud-aurora',
  'hud-gradient-text',
  'hud-border-beam',
  'chakra-aura-beam',
  'hud-beam-spin',
  'shinobi-lattice-bg',
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    if (!/\.(tsx?|css)$/.test(entry.name)) return [];
    if (/\.test\.tsx?$/.test(entry.name)) return [];
    return [path];
  });
}

function css(file: string): string {
  return readFileSync(join(STYLES, file), 'utf8');
}

describe('page atmosphere', () => {
  for (const effect of RETIRED_EFFECTS) {
    it(`no longer uses ${effect}`, () => {
      const offenders = sourceFiles(SRC)
        .filter((file) => readFileSync(file, 'utf8').includes(effect))
        .map((file) => file.replace(`${SRC}/`, ''));

      expect(offenders).toEqual([]);
    });
  }

  it('gives every full page the ink-wash backdrop', () => {
    const pages = [
      'components/LandingClient.tsx',
      'components/TokenReportClient.tsx',
      'components/BlinkViewerClient.tsx',
      'app/token/[mint]/loading.tsx',
    ];

    for (const page of pages) {
      expect(readFileSync(join(SRC, page), 'utf8')).toContain('<ShinobiBackdrop');
    }
  });

  it('ships the backdrop artwork it points at', () => {
    const referenced = [...css('backdrop.css').matchAll(/url\('(\/backdrop\/[^']+)'\)/g)].map(
      (match) => match[1],
    );

    expect(referenced.length).toBeGreaterThanOrEqual(4);
    for (const asset of referenced) {
      expect(existsSync(join(PUBLIC, asset))).toBe(true);
    }
  });

  it('loads the backdrop stylesheet', () => {
    expect(readFileSync(join(SRC, 'app', 'globals.css'), 'utf8')).toContain(
      '@import "./styles/backdrop.css";',
    );
  });

  it('holds the scenery still for visitors who ask for reduced motion', () => {
    const reducedMotion = css('animations.css').split('@media (prefers-reduced-motion: reduce)')[1];

    for (const moving of ['.ink-backdrop-leaf', '.ink-backdrop-leaf-blade', '.ink-backdrop-mist']) {
      expect(reducedMotion).toContain(moving);
    }
  });

  it('never blurs a full-screen layer (the old orbs repainted the whole page every frame)', () => {
    expect(css('backdrop.css')).not.toMatch(/filter:\s*blur/);
  });
});
