import { describe, expect, it } from 'vitest';
import { mutationSchema } from './sync';

const ID = '0192f0a0-0000-7000-8000-000000000001';

/** A category upsert with the given fields replaced. */
function upsert(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    table: 'categories',
    op: 'upsert',
    record: {
      id: ID,
      created_at: '2026-01-01T00:00:00.000Z',
      client_updated_at: '2026-01-01T00:00:00.000Z',
      name: 'Mercado',
      kind: 'expense',
      icon: 'market',
      color: '#00796b',
      ...overrides,
    },
  };
}

const accepts = (overrides?: Record<string, unknown>) =>
  mutationSchema.safeParse(upsert(overrides)).success;

describe('FIN-06: category contract', () => {
  it('fills the optional columns', () => {
    expect(mutationSchema.parse(upsert())).toMatchObject({
      record: { sort_order: 0, archived_at: null },
    });
  });

  it('accepts both kinds', () => {
    expect(accepts({ kind: 'income' })).toBe(true);
    expect(accepts({ kind: 'expense' })).toBe(true);
  });

  it.each([
    ['an unknown kind', { kind: 'transfer' }],
    ['an unknown icon', { icon: '<svg onload=alert(1)>' }],
    ['a free color', { color: '#000000' }],
    ['no color', { color: null }],
    ['a blank name', { name: '  ' }],
    ['an unknown column', { parent_id: ID }],
  ])('SEG-02: refuses %s', (_label, overrides) => {
    expect(accepts(overrides)).toBe(false);
  });
});
