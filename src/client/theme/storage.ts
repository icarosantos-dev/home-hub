import { THEMES } from './themes';

/** Where this device remembers the theme, so the first paint already uses it (TEMA-02). */
export const THEME_STORAGE_KEY = 'home-hub-theme';

/** Tells whether a value is the id of a shipped theme. */
export function isThemeId(value: unknown): value is string {
  return THEMES.some((theme) => theme.meta.id === value);
}

/** Reads the remembered theme; a missing, damaged or unknown value gives null. */
export function readStoredThemeId(): string | null {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeId(stored) ? stored : null;
  } catch {
    return null;
  }
}

/** Remembers the theme on this device; storage may be blocked, which is not an error for the app. */
export function storeThemeId(themeId: string): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, themeId);
  } catch {
    // Private mode or blocked storage: the theme still applies for this session.
  }
}
