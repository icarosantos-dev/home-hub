const RANDOM_BYTES = 10;
const TIMESTAMP_HEX_DIGITS = 12;
const VERSION_7 = 0x70;
const VARIANT = 0x80;

/** Writes one byte as two hex digits. */
function hex(byte: number): string {
  return byte.toString(16).padStart(2, '0');
}

/**
 * A UUID v7 (time-ordered): 48 bits of milliseconds, then the version, the variant and random bits.
 * Records made offline get ids that sort by creation time and never collide between devices (docs/04).
 * The random bytes come from the caller so this stays a pure function.
 */
export function uuidV7(timestampMs: number, random: Uint8Array): string {
  if (random.length !== RANDOM_BYTES) throw new Error('uuidV7 needs exactly 10 random bytes');
  const time = timestampMs.toString(16).padStart(TIMESTAMP_HEX_DIGITS, '0');
  const [r0, r1, r2, r3, r4, r5, r6, r7, r8, r9] = random as unknown as number[] & Uint8Array;
  const tail = [r4, r5, r6, r7, r8, r9].map((byte) => hex(byte as number)).join('');
  return [
    time.slice(0, 8),
    time.slice(8),
    hex(VERSION_7 | ((r0 as number) & 0x0f)) + hex(r1 as number),
    hex(VARIANT | ((r2 as number) & 0x3f)) + hex(r3 as number),
    tail,
  ].join('-');
}

const SHA1_BLOCK_BYTES = 64;
const SHA1_LENGTH_BYTES = 8;
const SHA1_INITIAL = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0] as const;
const VERSION_5 = 0x50;
const UUID_BYTES = 16;

/** Rotates a 32-bit word left. */
function rotateLeft(word: number, bits: number): number {
  return ((word << bits) | (word >>> (32 - bits))) >>> 0;
}

/** The round function and constant of SHA-1 for step `step` (0-79). */
function sha1Round(step: number, b: number, c: number, d: number): [number, number] {
  if (step < 20) return [(b & c) | (~b & d), 0x5a827999];
  if (step < 40) return [b ^ c ^ d, 0x6ed9eba1];
  if (step < 60) return [(b & c) | (b & d) | (c & d), 0x8f1bbcdc];
  return [b ^ c ^ d, 0xca62c1d6];
}

/** Pads a message to whole 64-byte SHA-1 blocks: a 1 bit, zeros, then the bit length as 64 bits. */
function sha1Pad(message: Uint8Array): Uint8Array {
  const total =
    Math.ceil((message.length + 1 + SHA1_LENGTH_BYTES) / SHA1_BLOCK_BYTES) * SHA1_BLOCK_BYTES;
  const padded = new Uint8Array(total);
  padded.set(message);
  padded[message.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(total - SHA1_LENGTH_BYTES, Math.floor((message.length * 8) / 2 ** 32));
  view.setUint32(total - SHA1_LENGTH_BYTES / 2, (message.length * 8) >>> 0);
  return padded;
}

/** Mixes one 64-byte block into the SHA-1 state. */
function sha1Block(state: number[], view: DataView, offset: number): void {
  const words = new Array<number>(80);
  for (let index = 0; index < 16; index += 1) words[index] = view.getUint32(offset + index * 4);
  for (let index = 16; index < 80; index += 1) {
    words[index] = rotateLeft(
      (words[index - 3] as number) ^
        (words[index - 8] as number) ^
        (words[index - 14] as number) ^
        (words[index - 16] as number),
      1,
    );
  }
  let [a, b, c, d, e] = state as [number, number, number, number, number];
  for (let step = 0; step < 80; step += 1) {
    const [mix, constant] = sha1Round(step, b, c, d);
    const next = (rotateLeft(a, 5) + mix + e + constant + (words[step] as number)) >>> 0;
    e = d;
    d = c;
    c = rotateLeft(b, 30);
    b = a;
    a = next;
  }
  [a, b, c, d, e].forEach((value, index) => {
    state[index] = ((state[index] as number) + value) >>> 0;
  });
}

/** SHA-1 of the bytes, as 20 bytes. Only used to derive ids (UUID v5), never for security. */
function sha1(message: Uint8Array): Uint8Array {
  const padded = sha1Pad(message);
  const view = new DataView(padded.buffer);
  const state: number[] = [...SHA1_INITIAL];
  for (let offset = 0; offset < padded.length; offset += SHA1_BLOCK_BYTES) {
    sha1Block(state, view, offset);
  }
  const digest = new Uint8Array(20);
  const out = new DataView(digest.buffer);
  state.forEach((value, index) => out.setUint32(index * 4, value));
  return digest;
}

/**
 * A UUID v5 (name-based, SHA-1): the same namespace and name always give the same id. Both phones compute the
 * same id for a record they create on their own, so it never duplicates (docs/04 › listas fixas, etiquetas).
 */
export function uuidV5(namespace: string, name: string): string {
  const namespaceBytes = Uint8Array.from(
    (namespace.replaceAll('-', '').match(/../g) ?? []).map((pair) => Number.parseInt(pair, 16)),
  );
  const nameBytes = new TextEncoder().encode(name);
  const input = new Uint8Array(namespaceBytes.length + nameBytes.length);
  input.set(namespaceBytes);
  input.set(nameBytes, namespaceBytes.length);
  const bytes = sha1(input).slice(0, UUID_BYTES);
  bytes[6] = VERSION_5 | ((bytes[6] as number) & 0x0f);
  bytes[8] = VARIANT | ((bytes[8] as number) & 0x3f);
  const digits = Array.from(bytes, hex).join('');
  return [
    digits.slice(0, 8),
    digits.slice(8, 12),
    digits.slice(12, 16),
    digits.slice(16, 20),
    digits.slice(20),
  ].join('-');
}
