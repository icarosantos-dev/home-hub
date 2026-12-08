import { describe, expect, it } from 'vitest';
import {
  MEMBER_COLORS,
  assertValidDisplayName,
  assertValidEmail,
  generateTemporaryPassword,
  pickMemberColor,
  sqlString,
} from './accounts';

describe('sqlString', () => {
  it('SEG-01: doubles single quotes so a value can never close the literal', () => {
    expect(sqlString("O'Brien")).toBe("'O''Brien'");
    expect(sqlString("'); DROP TABLE users; --")).toBe("'''); DROP TABLE users; --'");
  });
});

describe('input validation', () => {
  it('AUTH-05: accepts a plain e-mail and lowercases it', () => {
    expect(assertValidEmail(' Membro-A@Example.com ')).toBe('membro-a@example.com');
  });

  it('SEG-01: rejects e-mails with quotes, spaces, semicolons or no domain', () => {
    for (const bad of ["a'b@example.com", 'a b@example.com', 'a;b@example.com', 'sem-arroba', '']) {
      expect(() => assertValidEmail(bad)).toThrow();
    }
  });

  it('AUTH-05: display names are 1 to 60 characters without control characters', () => {
    expect(assertValidDisplayName('  Membro A ')).toBe('Membro A');
    expect(() => assertValidDisplayName('')).toThrow();
    expect(() => assertValidDisplayName('a'.repeat(61))).toThrow();
    expect(() => assertValidDisplayName('linha\nquebrada')).toThrow();
  });
});

describe('generateTemporaryPassword', () => {
  it('AUTH-05: is long enough for the 12-character minimum, readable, and never repeats', () => {
    const first = generateTemporaryPassword();
    const second = generateTemporaryPassword();

    expect(first.length).toBeGreaterThanOrEqual(16);
    expect(first).toMatch(/^[A-HJ-NP-Za-km-z2-9-]+$/);
    expect(first).not.toBe(second);
  });
});

describe('pickMemberColor', () => {
  it('AUTH-04: gives each new member a color the others do not have', () => {
    expect(MEMBER_COLORS).toHaveLength(8);
    const first = pickMemberColor([]);
    const second = pickMemberColor([first]);

    expect(second).not.toBe(first);
    expect(MEMBER_COLORS).toContain(second);
  });

  it('AUTH-04: starts over when all 8 colors are taken', () => {
    expect(MEMBER_COLORS).toContain(pickMemberColor([...MEMBER_COLORS]));
  });
});
