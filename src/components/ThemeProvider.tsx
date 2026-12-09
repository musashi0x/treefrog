'use client';

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useSyncExternalStore,
} from 'react';
import {
  DEFAULT_THEME,
  isDarkTheme,
  isValidTheme,
  resolveTheme,
  THEME_STORAGE_KEY,
  type ThemeId,
} from '@/lib/theme';

interface ThemeContextValue {
  theme: ThemeId;
  setTheme: (next: ThemeId) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: DEFAULT_THEME,
  setTheme: () => {},
});

/*
 * The `data-theme` attribute on <html> is the source of truth. THEME_INIT_SCRIPT
 * sets it from localStorage before hydration, so reading it through
 * useSyncExternalStore lets React hydrate with the server's default snapshot and
 * then re-render with the stored theme, instead of failing hydration.
 */
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ThemeId {
  const fromDom = document.documentElement.dataset.theme;
  return isValidTheme(fromDom) ? fromDom : DEFAULT_THEME;
}

function getServerSnapshot(): ThemeId {
  return DEFAULT_THEME;
}

function applyThemeToDom(theme: ThemeId) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  if (isDarkTheme(theme)) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  listeners.forEach((listener) => listener());
}

function readStoredTheme(): ThemeId {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (!stored) return DEFAULT_THEME;
    const resolved = resolveTheme(stored);
    if (resolved !== stored) {
      window.localStorage.setItem(THEME_STORAGE_KEY, resolved);
    }
    return resolved;
  } catch {
    return DEFAULT_THEME;
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  // Fallback for when the boot script did not run (e.g. storage blocked).
  useEffect(() => {
    if (!isValidTheme(document.documentElement.dataset.theme)) {
      applyThemeToDom(readStoredTheme());
    }
  }, []);

  const setTheme = useCallback((next: ThemeId) => {
    applyThemeToDom(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
