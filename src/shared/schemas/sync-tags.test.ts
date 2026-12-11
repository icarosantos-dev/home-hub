import { describe, expect, it } from 'vitest';
import { mutationSchema } from './sync';

const ID = '0192f0a0-0000-7000-8000-000000000001';

/** A tag upsert with the given fields replaced. */
function upsert(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    table: 'tags',
    op: 'upsert',
    record: {
      id: ID,
      created_at: '2026-01-01T00:00:00.000Z',
      client_updated_at: '2026-01-01T00:00:00.000Z',
      name: 'Viagem',
      name_key: 'viagem',
      color: '#00796b',
      ...overrides,
    },
  };
}

const accepts = (overrides?: Record<string, unknown>) =>
  mutationSchema.safeParse(upsert(overrides)).success;

describe('FIN-07: tag contract', () => {
  it('fills the optional column', () => {
    expect(mutationSchema.parse(upsert())).toMatchObject({ record: { archived_at: null } });
  });

  it('accepts an archived tag', () => {
    expect(accepts({ archived_at: '2026-01-02T00:00:00.000Z' })).toBe(true);
  });

  it('accepts a name with accents whose key has none', () => {
    expect(accepts({ name: 'Férias da Praia', name_key: 'ferias da praia' })).toBe(true);
  });

  it.each([
    ['a key that is not the key of the name', { name_key: 'reforma' }],
    ['a key with capitals', { name_key: 'Viagem' }],
    ['a blank name', { name: '  ', name_key: '' }],
    ['a name longer than 30 characters', { name: 'x'.repeat(31), name_key: 'x'.repeat(31) }],
    ['a control character in the name', { name: 'via\ngem', name_key: 'via gem' }],
    ['a free color', { color: '#000000' }],
    ['no color', { color: null }],
    ['an unknown column', { kind: 'expense' }],
  ])('SEG-02: refuses %s', (_label, overrides) => {
    expect(accepts(overrides)).toBe(false);
  });

  it('accepts a name of exactly 30 characters', () => {
    expect(accepts({ name: 'x'.repeat(30), name_key: 'x'.repeat(30) })).toBe(true);
  });

  it('may be asked to be deleted, which the server answers as ignored', () => {
    const request = { id: ID, table: 'tags', op: 'delete', recordId: ID };

    expect(mutationSchema.safeParse(request).success).toBe(true);
  });
});

const ACCOUNT = '0192f0a0-0000-7000-8000-0000000000a1';
const CATEGORY = '0192f0a0-0000-7000-8000-0000000000c1';
const TAG_A = '0192f0a0-0000-7000-8000-0000000000d1';
const TAG_B = '0192f0a0-0000-7000-8000-0000000000d2';

/** An expense that carries the given `tag_ids` text. */
function expenseWith(tag_ids: string) {
  return mutationSchema.safeParse({
    id: ID,
    table: 'transactions',
    op: 'upsert',
    record: {
      id: ID,
      created_at: '2026-01-01T00:00:00.000Z',
      client_updated_at: '2026-01-01T00:00:00.000Z',
      kind: 'expense',
      amount_cents: 2_590,
      date: '2026-03-15',
      account_id: ACCOUNT,
      category_id: CATEGORY,
      member_id: 'u1',
      tag_ids,
    },
  }).success;
}

describe('FIN-07: tag_ids of a transaction', () => {
  it('accepts none, one and several tags', () => {
    expect(expenseWith('[]')).toBe(true);
    expect(expenseWith(JSON.stringify([TAG_A]))).toBe(true);
    expect(expenseWith(JSON.stringify([TAG_A, TAG_B]))).toBe(true);
  });

  it('accepts up to 10 tags and refuses the 11th', () => {
    const tags = (count: number) =>
      JSON.stringify(
        Array.from(
          { length: count },
          (_, index) => `0192f0a0-0000-7000-8000-${String(index).padStart(12, '0')}`,
        ),
      );

    expect(expenseWith(tags(10))).toBe(true);
    expect(expenseWith(tags(11))).toBe(false);
  });

  it.each([
    ['text that is not JSON', 'viagem'],
    ['an object', '{"a":1}'],
    ['ids that are not ids', '["x"]'],
    ['an injection attempt as an id', `["1' OR '1'='1"]`],
    ['a number', '[1]'],
    ['a nested array', `[["${TAG_A}"]]`],
    ['the same tag twice', JSON.stringify([TAG_A, TAG_A])],
    ['spaces the app never writes', `[ "${TAG_A}" ]`],
    ['a huge text', `["${'a'.repeat(5000)}"]`],
  ])('SEG-02: refuses %s', (_label, tagIds) => {
    expect(expenseWith(tagIds)).toBe(false);
  });
});
