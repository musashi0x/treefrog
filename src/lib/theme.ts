export type ThemeId = 'myoboku' | 'sage' | 'scroll';

export interface ThemeMeta {
  id: ThemeId;
  label: string;
  shortLabel: string;
  isDark: boolean;
  swatchHex: string;
}

export const THEME_STORAGE_KEY = 'treefrog-theme';
export const DEFAULT_THEME: ThemeId = 'myoboku';

export const THEMES: readonly ThemeMeta[] = [
  {
    id: 'myoboku',
    label: 'Myōboku Sage',
    shortLabel: 'Sage',
    isDark: true,
    swatchHex: '#ff5a1f',
  },
  {
    id: 'sage',
    label: 'Crimson Eclipse',
    shortLabel: 'Crimson',
    isDark: true,
    swatchHex: '#ef233c',
  },
  {
    id: 'scroll',
    label: 'Konoha Scroll',
    shortLabel: 'Scroll',
    isDark: false,
    swatchHex: '#dc3c14',
  },
] as const;

export function isValidTheme(value: unknown): value is ThemeId {
  return value === 'myoboku' || value === 'sage' || value === 'scroll';
}

export function resolveTheme(value: unknown): ThemeId {
  if (isValidTheme(value)) return value;
  if (value === 'daylight') return 'scroll';
  if (value === 'canopy' || value === 'sonar') return 'myoboku';
  return DEFAULT_THEME;
}

export function isDarkTheme(theme: ThemeId): boolean {
  return theme !== 'scroll';
}

/**
 * Inline pre-hydration boot script to apply persisted theme before first paint,
 * migrating legacy theme keys ('daylight' -> 'scroll', 'canopy'/'sonar' -> 'myoboku')
 * to avoid any flash of default colors on reload.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var k='${THEME_STORAGE_KEY}';var t=localStorage.getItem(k);var v=(t==='myoboku'||t==='sage'||t==='scroll')?t:(t==='daylight'?'scroll':(t==='canopy'||t==='sonar'?'myoboku':'${DEFAULT_THEME}'));if(t&&t!==v){localStorage.setItem(k,v);}var d=document.documentElement;d.dataset.theme=v;if(v==='scroll'){d.classList.remove('dark');}else{d.classList.add('dark');}}catch(e){}})();`;
