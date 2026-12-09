import { describe, expect, it } from 'vitest';
import { PASSWORD_ITERATIONS, hashPassword, verifyPassword } from './password';

const SAMPLE_PHRASE = 'frase-senha-de-exemplo';

describe('password service', () => {
  it('AUTH-01: a hashed password verifies with the same password only', async () => {
    const stored = await hashPassword(SAMPLE_PHRASE);

    expect(await verifyPassword(SAMPLE_PHRASE, stored)).toBe(true);
    expect(await verifyPassword('outra-frase-senha', stored)).toBe(false);
  });

  it('AUTH-01: stores the iterations used, so they can change in the future (R-06)', async () => {
    const stored = await hashPassword(SAMPLE_PHRASE);

    expect(stored.iterations).toBe(PASSWORD_ITERATIONS);
    expect(PASSWORD_ITERATIONS).toBe(100_000);
  });

  it('AUTH-01: the same password gets a different salt and hash every time', async () => {
    const first = await hashPassword(SAMPLE_PHRASE);
    const second = await hashPassword(SAMPLE_PHRASE);

    expect(first.salt).not.toBe(second.salt);
    expect(first.hash).not.toBe(second.hash);
  });

  it('AUTH-01: verifies against the iterations saved with the account, not the current default', async () => {
    const stored = await hashPassword(SAMPLE_PHRASE, 1_000);

    expect(await verifyPassword(SAMPLE_PHRASE, stored)).toBe(true);
  });

  it('AUTH-01: a damaged stored hash never matches and never throws', async () => {
    const stored = await hashPassword(SAMPLE_PHRASE, 1_000);

    expect(await verifyPassword(SAMPLE_PHRASE, { ...stored, hash: 'AAAA' })).toBe(false);
    expect(await verifyPassword(SAMPLE_PHRASE, { ...stored, hash: '%%%' })).toBe(false);
  });

  it('AUTH-01: a password stored by an earlier version still verifies (stored formats must not change)', async () => {
    // Made outside the app: PBKDF2-SHA-256, salt = bytes 0..15, 1000 iterations.
    const stored = {
      salt: 'AAECAwQFBgcICQoLDA0ODw==',
      hash: 'V4T+dr6C2jBbngJDUsHYO+vBBXu/eRAdTMkCPb1RKfs=',
      iterations: 1_000,
    };

    expect(await verifyPassword(SAMPLE_PHRASE, stored)).toBe(true);
    expect(await verifyPassword('outra-frase-senha', stored)).toBe(false);
  });
});
