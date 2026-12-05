import { describe, expect, it } from 'vitest';
import { evaluateSmoke, isBlockedByEdgeProtection, type SmokeObservation } from './smoke-test';

/** A healthy observation, overridable per test. */
function healthy(overrides: Partial<SmokeObservation> = {}): SmokeObservation {
  return {
    healthStatus: 200,
    healthBody: '{"status":"ok"}',
    pageStatus: 200,
    pageContentType: 'text/html; charset=utf-8',
    edgeMitigation: '',
    ...overrides,
  };
}

describe('evaluateSmoke', () => {
  it('SEG-07: passes when health answers ok and the page is html', () => {
    expect(evaluateSmoke(healthy())).toEqual([]);
  });

  it('SEG-07: fails when health is not 200, reporting only the status code', () => {
    expect(evaluateSmoke(healthy({ healthStatus: 503 }))).toEqual(['health returned status 503']);
  });

  it('SEG-07: fails when the health body is not the expected payload', () => {
    expect(evaluateSmoke(healthy({ healthBody: '<html>erro</html>' }))).toEqual([
      'health returned an unexpected body',
    ]);
  });

  it('SEG-07: fails when the page is not served as html with status 200', () => {
    expect(evaluateSmoke(healthy({ pageStatus: 404 }))).toEqual(['page returned status 404']);
    expect(evaluateSmoke(healthy({ pageContentType: 'application/json' }))).toEqual([
      'page is not html',
    ]);
  });

  it('SEG-07: never includes response content in the messages (public CI log)', () => {
    const problems = evaluateSmoke(healthy({ healthBody: 'https://casa.example.com/segredo' }));

    expect(problems.join(' ')).not.toMatch(/casa\.example|segredo/);
  });
});

describe('isBlockedByEdgeProtection', () => {
  it('SEG-07: recognises a Cloudflare challenge (403 with cf-mitigated) as inconclusive', () => {
    const blocked = healthy({ healthStatus: 403, pageStatus: 403, edgeMitigation: 'challenge' });

    expect(isBlockedByEdgeProtection(blocked)).toBe(true);
  });

  it('SEG-07: a plain 403 from the app without the header is a real failure', () => {
    expect(isBlockedByEdgeProtection(healthy({ healthStatus: 403 }))).toBe(false);
  });

  it('SEG-07: the header on a successful response does not hide anything', () => {
    expect(isBlockedByEdgeProtection(healthy({ edgeMitigation: 'challenge' }))).toBe(false);
  });
});
