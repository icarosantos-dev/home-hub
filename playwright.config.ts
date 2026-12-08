import { defineConfig, devices } from '@playwright/test';
import { E2E_ORIGIN } from './scripts/e2e/config.ts';

/**
 * Smoke E2E in a mobile viewport against the production-like build (docs/12). Chromium only: it treats
 * localhost as secure, so the `__Host-` session cookie works without HTTPS. No traces, screenshots or videos:
 * nothing from a run is kept, so no report can leak data (CLAUDE.md rule 3).
 */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: E2E_ORIGIN,
    ...devices['Pixel 7'],
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  webServer: {
    command: 'pnpm exec tsx scripts/e2e/server.ts',
    url: `${E2E_ORIGIN}/api/health`,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
