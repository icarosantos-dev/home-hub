import type { ManifestOptions } from 'vite-plugin-pwa';
import type { AppConfig } from '../../src/client/app/config';

const MAX_SHORT_NAME_LENGTH = 12;

/** Builds the web app manifest from the app identity, which lives outside the repository (GER-06, docs/15). */
export function buildManifest(config: AppConfig): Partial<ManifestOptions> {
  if (config.shortName.length > MAX_SHORT_NAME_LENGTH) {
    throw new Error('Invalid config key: APP_SHORT_NAME (at most 12 characters)');
  }
  return {
    name: config.name,
    short_name: config.shortName,
    description: config.description,
    theme_color: config.themeColor,
    background_color: config.backgroundColor,
    display: 'standalone',
    start_url: '/',
    scope: '/',
    lang: 'pt-BR',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
