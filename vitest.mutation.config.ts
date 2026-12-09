import { defineConfig } from 'vitest/config';

/** What StrykerJS runs against each mutant: only the pure `src/shared` tests, in plain Node, so a run stays fast (docs/12 > Testes de mutação). */
export default defineConfig({
  test: { name: 'mutation', environment: 'node', include: ['src/shared/**/*.test.ts'] },
});
