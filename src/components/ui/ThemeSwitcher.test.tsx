import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/ThemeProvider';
import { ThemeSwitcher } from '@/components/ui/ThemeSwitcher';
import { THEME_INIT_SCRIPT, THEME_STORAGE_KEY, THEMES } from '@/lib/theme';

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

  it('defaults to myoboku and switches between myoboku, sage, and scroll with shinobi labels', () => {
    render(
      <ThemeProvider>
        <ThemeSwitcher />
      </ThemeProvider>,
    );

    const myobokuBtn = screen.getByTestId('theme-option-myoboku');
    const sageBtn = screen.getByTestId('theme-option-sage');
    const scrollBtn = screen.getByTestId('theme-option-scroll');

    expect(myobokuBtn.getAttribute('aria-label')).toBe('Myōboku Sage theme');
    expect(sageBtn.getAttribute('aria-label')).toBe('Crimson Eclipse theme');
    expect(scrollBtn.getAttribute('aria-label')).toBe('Konoha Scroll theme');
    expect(THEMES.map((t) => t.shortLabel)).toEqual(['Sage', 'Crimson', 'Scroll']);

    expect(myobokuBtn.getAttribute('aria-pressed')).toBe('true');
    expect(document.documentElement.dataset.theme).toBe('myoboku');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    fireEvent.click(sageBtn);
    expect(sageBtn.getAttribute('aria-pressed')).toBe('true');
    expect(document.documentElement.dataset.theme).toBe('sage');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('sage');

    fireEvent.click(scrollBtn);
    expect(scrollBtn.getAttribute('aria-pressed')).toBe('true');
    expect(document.documentElement.dataset.theme).toBe('scroll');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('scroll');
  });

  it('migrates legacy localStorage theme values without flashing', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'daylight');
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement.dataset.theme).toBe('scroll');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('scroll');

    window.localStorage.setItem(THEME_STORAGE_KEY, 'canopy');
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement.dataset.theme).toBe('myoboku');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('myoboku');

    window.localStorage.setItem(THEME_STORAGE_KEY, 'sonar');
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement.dataset.theme).toBe('myoboku');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('myoboku');
  });
});
