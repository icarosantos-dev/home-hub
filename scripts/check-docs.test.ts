import { describe, expect, it } from 'vitest';
import { checkDocs, type CheckDocsInput } from './check-docs';

const requirements = '- **FIN-01** Contas.\n- **FIN-02** Despesas.\n- **SEG-01** Injeção.';

/** Builds a minimal valid input, overridable per test. */
function buildInput(overrides: Partial<CheckDocsInput> = {}): CheckDocsInput {
  return {
    requirementsText: requirements,
    documents: { 'docs/a.md': 'texto simples' },
    testSources: {},
    existingPaths: new Set(['docs/a.md', 'docs/b.md', 'src/x.ts']),
    plannedPaths: new Set(),
    ...overrides,
  };
}

describe('checkDocs', () => {
  it('GER-08: passes when links, paths and requirement ids all exist', () => {
    const input = buildInput({
      documents: { 'docs/a.md': 'Veja [b](b.md) e `src/x.ts`; cobre FIN-01 e FIN-01..02.' },
    });

    expect(checkDocs(input)).toEqual([]);
  });

  it('GER-08: reports a markdown link to a missing file', () => {
    const input = buildInput({ documents: { 'docs/a.md': 'Veja [c](c.md).' } });

    expect(checkDocs(input)).toEqual(['docs/a.md: link to missing file "c.md"']);
  });

  it('GER-08: resolves links relative to the citing document, ignoring anchors and urls', () => {
    const input = buildInput({
      documents: { 'docs/a.md': '[b](b.md#secao) [web](https://example.com/x.md)' },
    });

    expect(checkDocs(input)).toEqual([]);
  });

  it('GER-08: accepts a link to a directory that holds files', () => {
    const input = buildInput({ documents: { 'docs/a.md': '[pasta](sub/)' } });
    input.existingPaths = new Set([...input.existingPaths, 'docs/sub/f.md']);

    expect(checkDocs(input)).toEqual([]);
  });

  it('GER-08: reports a backtick path that does not exist and is not planned', () => {
    const input = buildInput({ documents: { 'docs/a.md': 'Usa `src/shared/nada.ts`.' } });

    expect(checkDocs(input)).toEqual(['docs/a.md: cited path "src/shared/nada.ts" does not exist']);
  });

  it('GER-08: accepts a planned path that does not exist yet', () => {
    const input = buildInput({
      documents: { 'docs/a.md': 'Usa `src/shared/futuro.ts`.' },
      plannedPaths: new Set(['src/shared/futuro.ts']),
    });

    expect(checkDocs(input)).toEqual([]);
  });

  it('GER-08: reports a planned path that now exists, so the list shrinks', () => {
    const input = buildInput({ plannedPaths: new Set(['src/x.ts']) });

    expect(checkDocs(input)).toEqual([
      'planned path "src/x.ts" exists now: remove it from the planned list',
    ]);
  });

  it('GER-08: resolves a bare file name by its base name anywhere in the repository', () => {
    const input = buildInput({
      documents: { 'docs/a.md': 'Roda `x.ts`.' },
    });

    expect(checkDocs(input)).toEqual([]);
  });

  it('GER-08: reports a requirement id that is not defined, including range ends', () => {
    const input = buildInput({ documents: { 'docs/a.md': 'FIN-09 e SEG-01..12' } });

    expect(checkDocs(input)).toEqual([
      'docs/a.md: unknown requirement id FIN-09',
      'docs/a.md: unknown requirement id SEG-12',
    ]);
  });

  it('GER-08: ignores ids whose prefix is not a requirement prefix (risks, decisions)', () => {
    const input = buildInput({ documents: { 'docs/a.md': 'Risco R-05 e decisão D-01.' } });

    expect(checkDocs(input)).toEqual([]);
  });

  it('GER-08: checks ids cited in test names', () => {
    const input = buildInput({
      testSources: { 'src/x.test.ts': "it('FIN-77: faz algo', () => {})" },
    });

    expect(checkDocs(input)).toEqual(['src/x.test.ts: unknown requirement id FIN-77']);
  });
});
