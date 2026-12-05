import { describe, expect, it } from 'vitest';
import { readAppConfig } from './config';

const validEnv = {
  APP_NAME: 'Casa',
  APP_SHORT_NAME: 'Casa',
  APP_DESCRIPTION: 'Descrição',
  APP_THEME_COLOR: '#c2185b',
  APP_BACKGROUND_COLOR: '#ffffff',
  APP_DEFAULT_THEME: 'tema-a',
};

describe('readAppConfig', () => {
  it('GER-06: returns the identity keys from the environment', () => {
    expect(readAppConfig(validEnv)).toEqual({
      name: 'Casa',
      shortName: 'Casa',
      description: 'Descrição',
      themeColor: '#c2185b',
      backgroundColor: '#ffffff',
      defaultTheme: 'tema-a',
    });
  });

  it('GER-06: fails naming the missing key', () => {
    const incomplete: Record<string, string | undefined> = { ...validEnv, APP_NAME: undefined };

    expect(() => readAppConfig(incomplete)).toThrow('APP_NAME');
  });

  it('GER-06: treats an empty value as missing and never echoes any value', () => {
    const env = { ...validEnv, APP_THEME_COLOR: '' };

    expect(() => readAppConfig(env)).toThrow('APP_THEME_COLOR');
    expect(() => readAppConfig(env)).not.toThrow(/Casa|#c2185b/);
  });

  it('GER-06: rejects an unknown default theme without echoing it', () => {
    const env = { ...validEnv, APP_DEFAULT_THEME: 'segredo' };

    expect(() => readAppConfig(env)).toThrow('APP_DEFAULT_THEME');
    expect(() => readAppConfig(env)).not.toThrow(/segredo/);
  });
});
