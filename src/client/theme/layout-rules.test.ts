import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The corner radii a component may use: the theme's card and control sizes, the top of a sheet, and the pill that makes chips and circles (docs/08). */
const ALLOWED_RADII = new Set([
  'rounded-card',
  'rounded-t-card',
  'rounded-control',
  'rounded-pill',
]);

/** Every non-test source file under a folder. */
function sourceFiles(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/u.test(path) && !/\.test\./u.test(path) ? [path] : [];
  });
}

describe('TEMA-01: corners come from the theme', () => {
  it('no component draws a corner radius the theme does not define', () => {
    const offenders = sourceFiles('src/client').flatMap((path) => {
      const radii = readFileSync(path, 'utf8').match(/\brounded-[a-z0-9[\]-]+/gu) ?? [];
      return radii
        .filter((radius) => !ALLOWED_RADII.has(radius))
        .map((radius) => `${path}: ${radius}`);
    });

    expect(offenders).toEqual([]);
  });
});
