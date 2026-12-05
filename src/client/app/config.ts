/** Themes the app ships with (TEMA-01..03). */
const KNOWN_THEMES = ['tema-a', 'tema-b'] as const;

export type ThemeName = (typeof KNOWN_THEMES)[number];

export interface AppConfig {
  name: string;
  shortName: string;
  description: string;
  themeColor: string;
  backgroundColor: string;
  defaultTheme: ThemeName;
}

type RawEnv = Record<string, string | undefined>;

/** Returns the value of a required key, or throws naming only the key (never a value; GER-06). */
function requireKey(env: RawEnv, key: string): string {
  const value = env[key];
  if (value === undefined || value === '') {
    throw new Error(`Missing required config key: ${key}`);
  }
  return value;
}

/** Narrows a raw string to a known theme, throwing without echoing the rejected value. */
function parseTheme(env: RawEnv, key: string): ThemeName {
  const value = requireKey(env, key);
  const theme = KNOWN_THEMES.find((known) => known === value);
  if (theme === undefined) {
    throw new Error(`Invalid config key: ${key}`);
  }
  return theme;
}

/** Builds the typed app identity from the environment, failing clearly on a bad key (GER-06). */
export function readAppConfig(env: RawEnv): AppConfig {
  return {
    name: requireKey(env, 'APP_NAME'),
    shortName: requireKey(env, 'APP_SHORT_NAME'),
    description: requireKey(env, 'APP_DESCRIPTION'),
    themeColor: requireKey(env, 'APP_THEME_COLOR'),
    backgroundColor: requireKey(env, 'APP_BACKGROUND_COLOR'),
    defaultTheme: parseTheme(env, 'APP_DEFAULT_THEME'),
  };
}
