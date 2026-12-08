import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROUTES_DIR = 'src/worker/routes';
/** The variable names the Floorplan scanner treats as a Hono router; any other name hides the route from the map (R-02). */
const MAP_FRIENDLY_NAME = /^(app|router|[a-z]*Router)$/;
const ROUTE_CALL = /\b(\w+)\.(get|post|put|patch|delete)\('\//g;

/** The non-test source files that declare routes. */
function routeFiles(): string[] {
  const inRoutes = readdirSync(ROUTES_DIR)
    .filter((file) => file.endsWith('.ts') && !file.includes('test'))
    .map((file) => join(ROUTES_DIR, file));
  return ['src/worker/index.ts', ...inRoutes];
}

describe('R-02: routes the integration map can see', () => {
  it.each(routeFiles())(
    '%s declares routes only on a router named so the map finds them',
    (file) => {
      const names = [...readFileSync(file, 'utf8').matchAll(ROUTE_CALL)].map(
        (match) => match[1] ?? '',
      );

      expect(names.filter((name) => !MAP_FRIENDLY_NAME.test(name))).toEqual([]);
    },
  );

  it('finds the routes it is checking (the check is not vacuous)', () => {
    const total = routeFiles().flatMap((file) => [
      ...readFileSync(file, 'utf8').matchAll(ROUTE_CALL),
    ]);

    expect(total.length).toBeGreaterThanOrEqual(6);
  });
});
