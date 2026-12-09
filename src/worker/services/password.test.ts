import { describe, expect, it } from 'vitest';
import {
  MIN_PASSWORD_LENGTH,
  PASSWORD_ITERATIONS,
  hashPassword,
  isPasswordLongEnough,
  verifyPassword,
} from './password';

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

  it('SEG-05: a password shorter than 12 characters is not long enough', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(12);
    expect(isPasswordLongEnough('a'.repeat(11))).toBe(false);
    expect(isPasswordLongEnough('a'.repeat(12))).toBe(true);
  });
});
