'use client';

import { motion, useReducedMotion } from 'motion/react';
import { Flame, Moon, ScrollText } from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';
import { THEMES, type ThemeId } from '@/lib/theme';

const THEME_ICONS: Record<ThemeId, typeof Flame> = {
  myoboku: Flame,
  sage: Moon,
  scroll: ScrollText,
};

export function ThemeSwitcher({ className = '' }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const prefersReducedMotion = useReducedMotion();
  const isInstant = Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';

  return (
    <div
      role="group"
      aria-label="Color theme"
      data-testid="theme-switcher"
      className={`headband-plate inline-flex h-9 shrink-0 items-center gap-0.5 rounded-lg px-2.5 py-0.5 ${className}`}
    >
      {THEMES.map((item) => {
        const Icon = THEME_ICONS[item.id];
        const isActive = theme === item.id;
        return (
          <button
            key={item.id}
            type="button"
            data-testid={`theme-option-${item.id}`}
            aria-pressed={isActive}
            aria-label={`${item.label} theme`}
            title={item.label}
            onClick={() => setTheme(item.id)}
            className={`relative inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[11px] font-bold tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70 ${
              isActive
                ? 'text-accent-fg'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            {isActive ? (
              isInstant ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-md border border-[var(--ink-border)] bg-accent shadow-[1.5px_1.5px_0_0_var(--manga-shadow)]"
                />
              ) : (
                <motion.span
                  layoutId="theme-switcher-pill"
                  aria-hidden="true"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className="absolute inset-0 rounded-md border border-[var(--ink-border)] bg-accent shadow-[1.5px_1.5px_0_0_var(--manga-shadow)]"
                />
              )
            ) : null}
            <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="relative z-10 hidden sm:inline">{item.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
}
