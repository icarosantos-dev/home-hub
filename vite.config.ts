import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Vite builds the SPA into dist/, which the Worker serves as static assets. APP_* keys are exposed to the client by design (docs/15). */
export default defineConfig({
  plugins: [react(), tailwindcss(), cloudflare()],
  envPrefix: 'APP_',
  server: { allowedHosts: ['.trycloudflare.com'] },
});
