import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface WebManifest {
  name: string;
  short_name: string;
  description: string;
  start_url: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: Array<{
    src: string;
    sizes: string;
    type: string;
    purpose?: string;
  }>;
}

describe('public/manifest.json', () => {
  it('parses cleanly with Treefrog branding and valid icon assets', () => {
    const publicDir = resolve(process.cwd(), 'public');
    const manifestPath = resolve(publicDir, 'manifest.json');
    expect(existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(
      readFileSync(manifestPath, 'utf8'),
    ) as WebManifest;

    expect(manifest.name).toContain('Treefrog');
    expect(manifest.short_name).toBe('Treefrog');
    expect(manifest.description.length).toBeGreaterThan(20);
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.background_color).toBe('#09080c');
    expect(manifest.theme_color).toBe('#09080c');
    expect(Array.isArray(manifest.icons)).toBe(true);
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);

    for (const icon of manifest.icons) {
      expect(icon.src.startsWith('/')).toBe(true);
      const assetPath = resolve(publicDir, icon.src.slice(1));
      expect(existsSync(assetPath)).toBe(true);
    }
  });
});
