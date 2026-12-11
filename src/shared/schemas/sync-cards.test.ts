import { describe, expect, it } from 'vitest';
import { MAX_AMOUNT_CENTS } from '../money';
import { MAX_SORT_ORDER, SYNC_TABLES, mutationSchema } from './sync';

const ID = '0192f0a0-0000-7000-8000-000000000001';
const ACCOUNT = '0192f0a0-0000-7000-8000-0000000000a1';

/** A credit card upsert with the given fields replaced. */
function upsert(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    table: 'credit_cards',
    op: 'upsert',
    record: {
      id: ID,
      created_at: '2026-01-01T00:00:00.000Z',
      client_updated_at: '2026-01-01T00:00:00.000Z',
      name: 'Cartão A',
      closing_day: 10,
      due_day: 20,
      payment_account_id: ACCOUNT,
      ...overrides,
    },
  };
}

const accepts = (overrides?: Record<string, unknown>) =>
  mutationSchema.safeParse(upsert(overrides)).success;

describe('FIN-11: card contract', () => {
  it('is a synced table, placed before the transactions that point to it', () => {
    expect(SYNC_TABLES).toContain('credit_cards');
    expect(SYNC_TABLES.indexOf('credit_cards')).toBeLessThan(SYNC_TABLES.indexOf('transactions'));
  });

  it('fills the optional columns', () => {
    expect(mutationSchema.parse(upsert())).toMatchObject({
      record: { limit_cents: null, color: null, sort_order: 0, archived_at: null },
    });
  });

  it('accepts the first and last day of the month, a limit, a color and an archive date', () => {
    expect(accepts({ closing_day: 1, due_day: 31 })).toBe(true);
    expect(accepts({ limit_cents: 1 })).toBe(true);
    expect(accepts({ limit_cents: MAX_AMOUNT_CENTS })).toBe(true);
    expect(accepts({ color: '#00796b', sort_order: MAX_SORT_ORDER })).toBe(true);
    expect(accepts({ archived_at: '2026-02-01T00:00:00.000Z' })).toBe(true);
  });

  it.each([
    ['a blank name', { name: '  ' }],
    ['a closing day of zero', { closing_day: 0 }],
    ['a closing day past 31', { closing_day: 32 }],
    ['a fractional closing day', { closing_day: 10.5 }],
    ['a closing day as text', { closing_day: '10' }],
    ['a due day of zero', { due_day: 0 }],
    ['a due day past 31', { due_day: 32 }],
    ['no payment account', { payment_account_id: undefined }],
    ['a payment account that is not an id', { payment_account_id: 'conta' }],
    ['a limit of zero', { limit_cents: 0 }],
    ['a negative limit', { limit_cents: -1 }],
    ['a limit above the maximum', { limit_cents: MAX_AMOUNT_CENTS + 1 }],
    ['a fraction of a cent', { limit_cents: 10.5 }],
    ['a free color', { color: 'red; background: url(x)' }],
    ['a negative order', { sort_order: -1 }],
    ['an archive date that is not one', { archived_at: 'ontem' }],
    ['an unknown column', { owner: 'u1' }],
  ])('SEG-02: refuses %s', (_label, overrides) => {
    expect(accepts(overrides)).toBe(false);
  });
});
