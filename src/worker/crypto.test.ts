import { describe, expect, it } from 'vitest';
import { fromBase64, sha256, toBase64, toBase64Url, toHex } from './crypto';

/** Bytes whose base64 uses the characters that differ between base64 and base64url ("+", "/", padding). */
const EDGE_BYTES = Uint8Array.from([251, 255, 254, 0, 1, 2, 3]);
const SHA256_OF_ABC_HEX = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

describe('crypto helpers (formats already stored in production)', () => {
  it('AUTH-01: toBase64 is standard base64 with padding, the format of stored salts and hashes', () => {
    expect(toBase64(EDGE_BYTES)).toBe('+//+AAECAw==');
  });

  it('AUTH-01: fromBase64 reads it back to the same bytes', () => {
    expect(Array.from(fromBase64('+//+AAECAw=='))).toEqual(Array.from(EDGE_BYTES));
  });

  it('AUTH-02: toBase64Url is base64url without padding, the format of session tokens and ids', () => {
    expect(toBase64Url(EDGE_BYTES)).toBe('-__-AAECAw');
  });

  it('SEG-05: toHex is lowercase hex, the format of the attempt keys', () => {
    expect(toHex(EDGE_BYTES)).toBe('fbfffe00010203');
  });

  it('sha256 digests the UTF-8 text', async () => {
    expect(toHex(await sha256('abc'))).toBe(SHA256_OF_ABC_HEX);
  });
});
