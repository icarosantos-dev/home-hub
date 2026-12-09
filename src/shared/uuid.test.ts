import { describe, expect, it } from 'vitest';
import { uuidV7 } from './uuid';

const FIXED_RANDOM = Uint8Array.from([0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a]);

describe('uuidV7', () => {
  it('SYNC-01: puts the millisecond time first, then version 7 and the variant bits', () => {
    const id = uuidV7(0x0192f0a00000, FIXED_RANDOM);

    expect(id).toBe('0192f0a0-0000-7102-8304-05060708090a');
  });

  it('SYNC-01: is accepted as an id by the sync schemas', async () => {
    const { mutationSchema } = await import('./schemas/sync');
    const id = uuidV7(Date.UTC(2026, 11, 9), FIXED_RANDOM);

    const parsed = mutationSchema.safeParse({
      id,
      table: 'shopping_items',
      op: 'delete',
      recordId: id,
    });

    expect(parsed.success).toBe(true);
  });

  it('SYNC-01: ids made later sort after ids made earlier', () => {
    const earlier = uuidV7(1_000, FIXED_RANDOM);
    const later = uuidV7(2_000, FIXED_RANDOM);

    expect(earlier < later).toBe(true);
  });

  it('SYNC-01: the random part changes the id', () => {
    const other = Uint8Array.from(FIXED_RANDOM).fill(0xff);

    expect(uuidV7(5, FIXED_RANDOM)).not.toBe(uuidV7(5, other));
  });

  it('SYNC-01: needs exactly 10 random bytes', () => {
    expect(() => uuidV7(5, new Uint8Array(9))).toThrow('uuidV7 needs exactly 10 random bytes');
    expect(() => uuidV7(5, new Uint8Array(11))).toThrow();
  });
});

describe('uuidV5', () => {
  it('SYNC-01: matches the published RFC 4122 example for the DNS namespace', async () => {
    const { uuidV5 } = await import('./uuid');
    const dnsNamespace = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

    expect(uuidV5(dnsNamespace, 'python.org')).toBe('886313e1-3b8a-5372-9b90-0c9aee199e5d');
  });

  it('SYNC-01: gives the same id for the same input and another id for another input', async () => {
    const { uuidV5 } = await import('./uuid');
    const namespace = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

    expect(uuidV5(namespace, 'a')).toBe(uuidV5(namespace, 'a'));
    expect(uuidV5(namespace, 'a')).not.toBe(uuidV5(namespace, 'b'));
  });

  it('SYNC-01: hashes names longer than one SHA-1 block and non-ASCII text', async () => {
    const { uuidV5 } = await import('./uuid');
    const namespace = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

    expect(uuidV5(namespace, 'x'.repeat(200))).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(uuidV5(namespace, 'açaí')).not.toBe(uuidV5(namespace, 'acai'));
  });
});
