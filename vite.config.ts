import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { buildManifest } from './scripts/build/manifest.ts';
import { securityHeadersPlugin } from './scripts/build/security-headers.ts';
import { E2E_STATE_DIR } from './scripts/e2e/config.ts';
import { readAppConfig } from './src/client/app/config.ts';

/**
 * Vite builds the SPA into dist/, which the Worker serves as static assets.
 * APP_* keys are exposed to the client by design (docs/15). The build fails here,
 * naming only the key, when one is missing, so a deploy with unset Secrets never ships a blank app (GER-06).
 */
export default defineConfig(({ mode }) => {
  const config = readAppConfig(loadEnv(mode, process.cwd(), 'APP_'));
  return {
    plugins: [
      react(),
      tailwindcss(),
      // The E2E mode keeps its local D1 in its own folder, never in the one `pnpm dev` uses.
      cloudflare(mode === 'e2e' ? { persistState: { path: E2E_STATE_DIR } } : {}),
      VitePWA({
        // The page asks before updating, so a new version never replaces the app under someone's hands.
        registerType: 'prompt',
        injectRegister: false,
        manifest: buildManifest(config),
        includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          navigateFallback: '/index.html',
          // Data never comes from the service worker: /api/* always goes to the network (docs/06).
          navigateFallbackDenylist: [/^\/api\//],
          cleanupOutdatedCaches: true,
        },
      }),
      securityHeadersPlugin(),
    ],
    build: {
      // Small fonts would be inlined as data: URIs, which the strict CSP (font-src 'self') blocks (SEG-03).
      assetsInlineLimit: (file: string) => (file.endsWith('.woff2') ? false : undefined),
    },
    envPrefix: 'APP_',
    server: { allowedHosts: ['.trycloudflare.com'] },
  };
});
