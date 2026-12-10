import { describe, expect, it } from 'vitest';
import { MAX_AMOUNT_CENTS } from '../money';
import { MAX_SORT_ORDER, SYNC_TABLES, mutationSchema } from './sync';

const ID = '0192f0a0-0000-7000-8000-000000000001';

/** An account upsert with the given fields replaced. */
function upsert(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    table: 'accounts',
    op: 'upsert',
    record: {
      id: ID,
      created_at: '2026-01-01T00:00:00.000Z',
      client_updated_at: '2026-01-01T00:00:00.000Z',
      name: 'Carteira',
      type: 'wallet',
      opening_balance_cents: 1000,
      opening_date: '2026-01-01',
      ...overrides,
    },
  };
}

const accepts = (overrides?: Record<string, unknown>) =>
  mutationSchema.safeParse(upsert(overrides)).success;

describe('FIN-01: account contract', () => {
  it('is a synced table', () => {
    expect(SYNC_TABLES).toContain('accounts');
  });

  it('fills the optional columns', () => {
    expect(mutationSchema.parse(upsert())).toMatchObject({
      record: { color: null, sort_order: 0, archived_at: null },
    });
  });

  it.each(['checking', 'savings', 'wallet', 'other'])('accepts the type %s', (type) => {
    expect(accepts({ type })).toBe(true);
  });

  it('accepts a negative balance and the limits, either sign', () => {
    expect(accepts({ opening_balance_cents: -MAX_AMOUNT_CENTS })).toBe(true);
    expect(accepts({ opening_balance_cents: MAX_AMOUNT_CENTS })).toBe(true);
    expect(accepts({ color: '#00796b', sort_order: MAX_SORT_ORDER })).toBe(true);
    expect(accepts({ sort_order: 0, archived_at: '2026-02-01T00:00:00.000Z' })).toBe(true);
  });

  it.each([
    ['an unknown type', { type: 'credit' }],
    ['a blank name', { name: '   ' }],
    ['a fraction of a cent', { opening_balance_cents: 10.5 }],
    ['a balance above the limit', { opening_balance_cents: MAX_AMOUNT_CENTS + 1 }],
    ['a balance below the limit', { opening_balance_cents: -MAX_AMOUNT_CENTS - 1 }],
    ['a balance as text', { opening_balance_cents: '10' }],
    ['no balance', { opening_balance_cents: undefined }],
    ['a day that does not exist', { opening_date: '2026-02-30' }],
    ['a date with time', { opening_date: '2026-01-01T00:00:00Z' }],
    ['a free color', { color: 'red; background: url(x)' }],
    ['a negative order', { sort_order: -1 }],
    ['an order above the limit', { sort_order: MAX_SORT_ORDER + 1 }],
    ['a fractional order', { sort_order: 1.5 }],
    ['an archive date that is not one', { archived_at: 'ontem' }],
    ['an unknown column', { balance_cents: 1 }],
  ])('SEG-02: refuses %s', (_label, overrides) => {
    expect(accepts(overrides)).toBe(false);
  });
});
