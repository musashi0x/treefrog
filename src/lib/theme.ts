export type ThemeId = 'canopy' | 'sonar' | 'daylight';

export interface ThemeMeta {
  id: ThemeId;
  label: string;
  shortLabel: string;
  isDark: boolean;
  swatchHex: string;
}

export const THEME_STORAGE_KEY = 'treefrog-theme';
export const DEFAULT_THEME: ThemeId = 'canopy';

export const THEMES: readonly ThemeMeta[] = [
  {
    id: 'canopy',
    label: 'Bioluminescent Canopy',
    shortLabel: 'Canopy',
    isDark: true,
    swatchHex: '#65e858',
  },
  {
    id: 'sonar',
    label: 'Midnight Sonar',
    shortLabel: 'Sonar',
    isDark: true,
    swatchHex: '#38bdf8',
  },
  {
    id: 'daylight',
    label: 'Daylight Lab',
    shortLabel: 'Daylight',
    isDark: false,
    swatchHex: '#16a34a',
  },
] as const;

export function isValidTheme(value: unknown): value is ThemeId {
  return value === 'canopy' || value === 'sonar' || value === 'daylight';
}

export function isDarkTheme(theme: ThemeId): boolean {
  return theme !== 'daylight';
}

/**
 * Inline pre-hydration boot script to apply persisted theme before first paint,
 * avoiding any flash of default colors on reload.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var k='${THEME_STORAGE_KEY}';var t=localStorage.getItem(k);var v=(t==='canopy'||t==='sonar'||t==='daylight')?t:'${DEFAULT_THEME}';var d=document.documentElement;d.dataset.theme=v;if(v==='daylight'){d.classList.remove('dark');}else{d.classList.add('dark');}}catch(e){}})();`;
