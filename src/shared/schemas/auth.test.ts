import { describe, expect, it } from 'vitest';
import { changePasswordSchema, loginSchema } from './auth';

const SAMPLE_PHRASE = 'qualquer-coisa';

describe('loginSchema', () => {
  it('AUTH-01: accepts an e-mail and a password and normalizes the e-mail', () => {
    const parsed = loginSchema.parse({
      email: '  Membro-A@Example.com ',
      password: SAMPLE_PHRASE,
    });

    expect(parsed.email).toBe('membro-a@example.com');
  });

  it('SEG-02: rejects unknown fields, missing fields and wrong types', () => {
    expect(
      loginSchema.safeParse({ email: 'membro-a@example.com', password: 'x', extra: 1 }).success,
    ).toBe(false);
    expect(loginSchema.safeParse({ email: 'membro-a@example.com' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'membro-a@example.com', password: 123 }).success).toBe(
      false,
    );
  });

  it('SEG-02: rejects an invalid or oversized e-mail and an oversized password', () => {
    expect(loginSchema.safeParse({ email: 'sem-arroba', password: 'x' }).success).toBe(false);
    expect(
      loginSchema.safeParse({ email: `${'a'.repeat(250)}@example.com`, password: 'x' }).success,
    ).toBe(false);
    expect(
      loginSchema.safeParse({ email: 'membro-a@example.com', password: 'x'.repeat(201) }).success,
    ).toBe(false);
  });

  it('AUTH-01: an empty password is rejected', () => {
    expect(loginSchema.safeParse({ email: 'membro-a@example.com', password: '' }).success).toBe(
      false,
    );
  });
});

describe('changePasswordSchema', () => {
  it('AUTH-05: the new password needs at least 12 characters', () => {
    expect(changePasswordSchema.safeParse({ current: 'x', next: 'a'.repeat(11) }).success).toBe(
      false,
    );
    expect(changePasswordSchema.safeParse({ current: 'x', next: 'a'.repeat(12) }).success).toBe(
      true,
    );
  });

  it('SEG-02: rejects unknown fields and oversized values', () => {
    expect(
      changePasswordSchema.safeParse({ current: 'x', next: 'a'.repeat(12), extra: 1 }).success,
    ).toBe(false);
    expect(changePasswordSchema.safeParse({ current: 'x', next: 'a'.repeat(201) }).success).toBe(
      false,
    );
  });

  it('AUTH-05, SEG-02: the current password must be present and is accepted up to the length limit', () => {
    const next = 'a'.repeat(12);

    expect(changePasswordSchema.safeParse({ current: '', next }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ current: 'x'.repeat(200), next }).success).toBe(true);
    expect(changePasswordSchema.safeParse({ current: 'x'.repeat(201), next }).success).toBe(false);
  });
});
