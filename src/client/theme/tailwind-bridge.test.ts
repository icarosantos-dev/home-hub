import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REQUIRED_TOKENS } from './contract';

const css = readFileSync('src/client/index.css', 'utf8');

describe('Tailwind bridge', () => {
  it('TEMA-01: every contract token is reachable from Tailwind, so components never need raw values', () => {
    const unused = REQUIRED_TOKENS.filter((token) => !css.includes(`var(${token})`));

    expect(unused).toEqual([]);
  });
});
