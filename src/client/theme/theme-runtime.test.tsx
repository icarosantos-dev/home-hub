import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { Icon } from './Icon';
import { ThemeProvider } from './ThemeProvider';
import { THEMES } from './themes';
import { THEME_STORAGE_KEY, isThemeId, readStoredThemeId, storeThemeId } from './storage';

describe('theme storage', () => {
  beforeEach(() => localStorage.clear());

  it('TEMA-02: only the two shipped theme ids are valid', () => {
    expect(isThemeId('tema-a')).toBe(true);
    expect(isThemeId('tema-b')).toBe(true);
    expect(isThemeId('outro')).toBe(false);
    expect(isThemeId(null)).toBe(false);
  });

  it('TEMA-02: remembers the chosen theme on this device', () => {
    storeThemeId('tema-b');

    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('tema-b');
    expect(readStoredThemeId()).toBe('tema-b');
  });

  it('TEMA-02: ignores a stored value that is not a known theme', () => {
    localStorage.setItem(THEME_STORAGE_KEY, '<script>');

    expect(readStoredThemeId()).toBeNull();
  });
});

describe('ThemeProvider and Icon', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    document.head.replaceChildren();
    const bar = document.createElement('meta');
    bar.name = 'theme-color';
    bar.content = '#f3e8ee';
    document.head.appendChild(bar);
  });

  it('TEMA-01: the browser bar color follows the active theme, back and forth', () => {
    const bar = () => document.querySelector('meta[name="theme-color"]')?.getAttribute('content');
    const view = render(
      <ThemeProvider themeId="tema-b">
        <p>conteúdo</p>
      </ThemeProvider>,
    );
    const dark = bar();

    view.rerender(
      <ThemeProvider themeId="tema-a">
        <p>conteúdo</p>
      </ThemeProvider>,
    );

    expect(dark).toBe(THEMES.find((theme) => theme.meta.id === 'tema-b')?.meta.barColor);
    expect(bar()).toBe(THEMES.find((theme) => theme.meta.id === 'tema-a')?.meta.barColor);
    expect(dark).not.toBe(bar());
  });

  it('TEMA-01: sets data-theme on <html> and stores the choice', () => {
    render(
      <ThemeProvider themeId="tema-b">
        <p>conteúdo</p>
      </ThemeProvider>,
    );

    expect(document.documentElement.dataset.theme).toBe('tema-b');
    expect(readStoredThemeId()).toBe('tema-b');
  });

  it('TEMA-01: switching the theme changes the attribute without touching the content', () => {
    const { rerender } = render(
      <ThemeProvider themeId="tema-a">
        <p>conteúdo</p>
      </ThemeProvider>,
    );

    rerender(
      <ThemeProvider themeId="tema-b">
        <p>conteúdo</p>
      </ThemeProvider>,
    );

    expect(document.documentElement.dataset.theme).toBe('tema-b');
    expect(screen.getByText('conteúdo')).toBeTruthy();
  });

  it('TEMA-01: Icon draws the active theme stroke and hides itself from screen readers', () => {
    const { container, rerender } = render(
      <ThemeProvider themeId="tema-a">
        <Icon name="add" />
      </ThemeProvider>,
    );
    const stroke = () => container.querySelector('svg')?.getAttribute('stroke-width');

    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(stroke()).toBe('2.4');

    rerender(
      <ThemeProvider themeId="tema-b">
        <Icon name="add" />
      </ThemeProvider>,
    );
    expect(stroke()).toBe('1.8');
  });
});
