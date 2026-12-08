import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../../src/client/app/config';
import { buildManifest } from './manifest';

const CONFIG: AppConfig = {
  name: 'Casa',
  shortName: 'Casa',
  description: 'Finanças, compras e afazeres da casa',
  themeColor: '#c2185b',
  backgroundColor: '#ffffff',
  defaultTheme: 'tema-a',
};

describe('buildManifest', () => {
  it('PWA: takes name, colors and description from the configuration, never from code', () => {
    const manifest = buildManifest(CONFIG);

    expect(manifest).toMatchObject({
      name: 'Casa',
      short_name: 'Casa',
      description: 'Finanças, compras e afazeres da casa',
      theme_color: '#c2185b',
      background_color: '#ffffff',
    });
  });

  it('PWA: opens standalone at the root, in Portuguese', () => {
    expect(buildManifest(CONFIG)).toMatchObject({
      display: 'standalone',
      start_url: '/',
      scope: '/',
      lang: 'pt-BR',
    });
  });

  it('PWA: offers 192, 512 and a maskable 512 icon, which Android needs to install', () => {
    const icons = buildManifest(CONFIG).icons ?? [];

    expect(icons).toEqual([
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ]);
  });

  it('GER-06: a short name over 12 characters fails naming the key, not the value', () => {
    const tooLong = { ...CONFIG, shortName: 'Nome comprido demais' };

    expect(() => buildManifest(tooLong)).toThrow('APP_SHORT_NAME');
    expect(() => buildManifest(tooLong)).not.toThrow(/comprido/);
  });
});
