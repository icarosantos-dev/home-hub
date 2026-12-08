import { cloudflareTest } from '@cloudflare/vitest-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/** Three test projects: Workers runtime (API), plain Node (shared/scripts) and jsdom (client). */
export default defineConfig({
  test: {
    projects: [
      {
        plugins: [
          cloudflareTest({
            wrangler: { configPath: './wrangler.jsonc' },
            // Local, empty D1 for tests only; the production binding arrives once the database exists.
            miniflare: { d1Databases: ['DB'] },
          }),
        ],
        test: { name: 'worker', include: ['src/worker/**/*.test.ts'] },
      },
      {
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/shared/**/*.test.ts', 'scripts/**/*.test.ts'],
        },
      },
      {
        plugins: [react()],
        test: {
          name: 'client',
          environment: 'jsdom',
          setupFiles: ['src/client/test-setup.ts'],
          include: ['src/client/**/*.test.{ts,tsx}'],
        },
      },
    ],
  },
});
