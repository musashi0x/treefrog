import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/ThemeProvider';
import { ThemeSwitcher } from '@/components/ui/ThemeSwitcher';
import { THEME_STORAGE_KEY } from '@/lib/theme';

describe('ThemeSwitcher & ThemeProvider', () => {
  beforeEach(() => {
    window.localStorage.removeItem(THEME_STORAGE_KEY);
    delete document.documentElement.dataset.theme;
    document.documentElement.classList.add('dark');
  });

  afterEach(() => {
    window.localStorage.removeItem(THEME_STORAGE_KEY);
    delete document.documentElement.dataset.theme;
    document.documentElement.classList.add('dark');
  });

  it('defaults to canopy and switches between canopy, sonar, and daylight', () => {
    render(
      <ThemeProvider>
        <ThemeSwitcher />
      </ThemeProvider>,
    );

    const canopyBtn = screen.getByTestId('theme-option-canopy');
    const sonarBtn = screen.getByTestId('theme-option-sonar');
    const daylightBtn = screen.getByTestId('theme-option-daylight');

    expect(canopyBtn.getAttribute('aria-pressed')).toBe('true');
    expect(document.documentElement.dataset.theme).toBe('canopy');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    fireEvent.click(sonarBtn);
    expect(sonarBtn.getAttribute('aria-pressed')).toBe('true');
    expect(document.documentElement.dataset.theme).toBe('sonar');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('sonar');

    fireEvent.click(daylightBtn);
    expect(daylightBtn.getAttribute('aria-pressed')).toBe('true');
    expect(document.documentElement.dataset.theme).toBe('daylight');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('daylight');
  });
});
