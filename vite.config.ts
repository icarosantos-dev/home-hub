import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { securityHeadersPlugin } from './scripts/build/security-headers.ts';
import { readAppConfig } from './src/client/app/config.ts';

/**
 * Vite builds the SPA into dist/, which the Worker serves as static assets.
 * APP_* keys are exposed to the client by design (docs/15). The build fails here,
 * naming only the key, when one is missing, so a deploy with unset Secrets never ships a blank app (GER-06).
 */
export default defineConfig(({ mode }) => {
  readAppConfig(loadEnv(mode, process.cwd(), 'APP_'));
  return {
    plugins: [react(), tailwindcss(), cloudflare(), securityHeadersPlugin()],
    envPrefix: 'APP_',
    server: { allowedHosts: ['.trycloudflare.com'] },
  };
});
