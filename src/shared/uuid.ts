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
