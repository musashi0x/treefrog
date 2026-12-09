import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';

/** Color math and stylesheet helpers shared by the theme contrast tests. */

const repoRoot = join(import.meta.dir, '..');

type Rgb = [number, number, number];

const NAMED_COLORS: Record<string, string> = { white: '#ffffff', black: '#000000' };

export function parseColor(raw: string): Rgb {
  const value = NAMED_COLORS[raw.toLowerCase()] ?? raw;
  const hex = value.match(/^#([0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-f])/i)?.[1];
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb;
  }
  const rgb = value.match(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  throw new Error(`Unresolved color: "${value}"`);
}

function linear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(color: string): number {
  const [r, g, b] = parseColor(color).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** OKLCH hue angle in degrees: the perceptual "which color family" of a color. */
export function oklchHue(color: string): number {
  const [r, g, b] = parseColor(color).map(linear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360;
}

export function hueDistance(a: string, b: string): number {
  const d = Math.abs(oklchHue(a) - oklchHue(b)) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * Loads repo stylesheets into a fresh happy-dom window with the given theme on <html>.
 * happy-dom cannot hover or focus, so `:hover` / `:focus-visible` become `.__hover` / `.__focus`.
 */
export function renderStyles(files: string[], theme: string, bodyHtml = '') {
  const css = files
    .map((file) => readFileSync(join(repoRoot, file), 'utf8'))
    .join('\n')
    .replaceAll(':hover', '.__hover')
    .replaceAll(':focus-visible', '.__focus');
  const window = new Window();
  const { document } = window;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
  document.documentElement.dataset.theme = theme;
  document.body.innerHTML = bodyHtml;
  return { window, document };
}

/** Resolves a theme token to a concrete color by painting it onto a probe element. */
export function resolveToken(
  { window, document }: ReturnType<typeof renderStyles>,
  token: string,
): string {
  const probe = document.createElement('span');
  probe.setAttribute('style', `color: var(${token})`);
  document.body.appendChild(probe);
  const value = window.getComputedStyle(probe).color;
  probe.remove();
  if (!value || value.includes('var(')) throw new Error(`Token ${token} did not resolve`);
  return value;
}
