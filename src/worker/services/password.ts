/** PBKDF2 iterations for new passwords: the Workers maximum (docs/07; R-06 decision: keep until error 1102). */
export const PASSWORD_ITERATIONS = 100_000;

const SALT_BYTES = 16;
const HASH_BITS = 256;

export interface StoredPassword {
  hash: string;
  salt: string;
  iterations: number;
}

/** Encodes bytes as base64 text for storage. */
function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

/** Decodes base64 text back into bytes. */
function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

/** Decodes base64 text from the database, or null when it is damaged (a bad stored value must read as "no match", never as an error). */
function fromBase64OrNull(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    return fromBase64(text);
  } catch {
    return null;
  }
}

/** Derives the PBKDF2-SHA-256 bytes of a password with a given salt and iteration count. */
async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    HASH_BITS,
  );
  return new Uint8Array(bits);
}

/** Hashes a password with a fresh random salt; the iterations are returned to be stored (R-06). */
export async function hashPassword(
  password: string,
  iterations: number = PASSWORD_ITERATIONS,
): Promise<StoredPassword> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await derive(password, salt, iterations);
  return { hash: toBase64(hash), salt: toBase64(salt), iterations };
}

/** Checks a password against a stored hash in constant time, using the stored iterations; a damaged stored value never matches. */
export async function verifyPassword(password: string, stored: StoredPassword): Promise<boolean> {
  const salt = fromBase64OrNull(stored.salt);
  const expected = fromBase64OrNull(stored.hash);
  if (salt === null || expected === null) return false;
  const candidate = await derive(password, salt, stored.iterations);
  if (candidate.length !== expected.length) return false;
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual(a: BufferSource, b: BufferSource): boolean;
  };
  return subtle.timingSafeEqual(candidate, expected);
}
