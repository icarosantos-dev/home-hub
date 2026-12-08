import { createContext, useContext, useEffect, type ReactNode } from 'react';
import type { ThemeDefinition } from './contract';
import { storeThemeId } from './storage';
import { THEMES } from './themes';

const ThemeContext = createContext<ThemeDefinition | null>(null);

interface ThemeProviderProps {
  themeId: string;
  children: ReactNode;
}

/** Applies the user's theme: sets data-theme on <html> and remembers it for the next first paint (TEMA-01, TEMA-02). */
export function ThemeProvider({ themeId, children }: ThemeProviderProps) {
  const theme = THEMES.find((candidate) => candidate.meta.id === themeId) ?? THEMES[0];
  useEffect(() => {
    if (theme === undefined) return;
    document.documentElement.dataset.theme = theme.meta.id;
    storeThemeId(theme.meta.id);
  }, [theme]);
  return <ThemeContext.Provider value={theme ?? null}>{children}</ThemeContext.Provider>;
}

/** Gives components the active theme definition; throws if used outside a ThemeProvider. */
export function useTheme(): ThemeDefinition {
  const theme = useContext(ThemeContext);
  if (theme === null) throw new Error('useTheme needs a ThemeProvider');
  return theme;
}
