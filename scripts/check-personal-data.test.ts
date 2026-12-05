import { describe, expect, it } from 'vitest';
import { findDenylistHits, parseDenylist } from './check-personal-data';

describe('parseDenylist', () => {
  it('GER-07: splits on commas, trims and drops empty entries', () => {
    expect(parseDenylist(' alfa, beta ,,')).toEqual(['alfa', 'beta']);
  });

  it('GER-07: returns an empty list for undefined or blank input', () => {
    expect(parseDenylist(undefined)).toEqual([]);
    expect(parseDenylist('  ')).toEqual([]);
  });
});

describe('findDenylistHits', () => {
  const words = ['segredo'];

  it('GER-07: finds a word case-insensitively and reports file and line only', () => {
    const hits = findDenylistHits({ 'a.ts': 'ok\nlinha com SEGREDO aqui' }, words);

    expect(hits).toEqual([{ file: 'a.ts', line: 2 }]);
  });

  it('GER-07: never exposes the matched word in the result', () => {
    const hits = findDenylistHits({ 'a.ts': 'segredo' }, words);

    expect(JSON.stringify(hits)).not.toMatch(/segredo/i);
  });

  it('GER-07: also checks the file name', () => {
    const hits = findDenylistHits({ 'segredo.md': 'limpo' }, words);

    expect(hits).toEqual([{ file: 'segredo.md', line: 0 }]);
  });

  it('GER-07: reports nothing for clean files and an empty list', () => {
    expect(findDenylistHits({ 'a.ts': 'limpo' }, words)).toEqual([]);
    expect(findDenylistHits({ 'a.ts': 'segredo' }, [])).toEqual([]);
  });

  it('GER-07: treats regex metacharacters in a word literally', () => {
    expect(findDenylistHits({ 'a.ts': 'x a.b y' }, ['a.b'])).toEqual([{ file: 'a.ts', line: 1 }]);
    expect(findDenylistHits({ 'a.ts': 'x axb y' }, ['a.b'])).toEqual([]);
  });
});

describe('findDenylistHits on commit messages', () => {
  it('GER-07: labels a hit in a commit message by its label, without the word', () => {
    const hits = findDenylistHits({ 'commit abc1234': 'feat: ajuste\n\ncorpo com SEGREDO' }, [
      'segredo',
    ]);

    expect(hits).toEqual([{ file: 'commit abc1234', line: 3 }]);
  });
});
