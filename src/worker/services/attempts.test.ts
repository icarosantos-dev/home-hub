import { describe, expect, it } from 'vitest';
import { hashAttemptKey } from './attempts';

describe('attempt keys', () => {
  it('SEG-05: the key stays the SHA-256 in lowercase hex, so counters already stored keep matching', async () => {
    expect(await hashAttemptKey('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
