import { describe, expect, it } from 'vitest';
import { mutationSchema } from './sync';

const ID = '0192f0a0-0000-7000-8000-000000000001';
const ACCOUNT = '0192f0a0-0000-7000-8000-0000000000a1';
const OTHER_ACCOUNT = '0192f0a0-0000-7000-8000-0000000000a2';
const CATEGORY = '0192f0a0-0000-7000-8000-0000000000c1';

/** An expense upsert with the given fields replaced. */
function upsert(overrides: Record<string, unknown> = {}) {
  return {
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
      ...overrides,
    },
  };
}

const accepts = (overrides?: Record<string, unknown>) =>
  mutationSchema.safeParse(upsert(overrides)).success;

describe('FIN-02..05: transaction contract', () => {
  it('fills what an expense leaves out', () => {
    expect(mutationSchema.parse(upsert())).toMatchObject({
      record: {
        to_account_id: null,
        card_id: null,
        invoice_month: null,
        reported_balance_cents: null,
        tag_ids: '[]',
        description: null,
        notes: null,
        status: 'confirmed',
      },
    });
  });

  it('FIN-03: accepts an income to an account with an income category', () => {
    expect(accepts({ kind: 'income' })).toBe(true);
  });

  it('FIN-04: accepts a transfer between two accounts without a category', () => {
    const transfer = { kind: 'transfer', to_account_id: OTHER_ACCOUNT, category_id: null };

    expect(accepts(transfer)).toBe(true);
  });

  it('FIN-04: refuses a transfer to the same account', () => {
    const transfer = { kind: 'transfer', to_account_id: ACCOUNT, category_id: null };

    expect(accepts(transfer)).toBe(false);
  });

  it.each([
    ['a transfer without a destination', { kind: 'transfer', category_id: null }],
    ['a transfer with a category', { kind: 'transfer', to_account_id: OTHER_ACCOUNT }],
    ['an expense without a category', { category_id: null }],
    ['an income without a category', { kind: 'income', category_id: null }],
    ['an expense with a destination account', { to_account_id: OTHER_ACCOUNT }],
    ['an income with a destination account', { kind: 'income', to_account_id: OTHER_ACCOUNT }],
  ])('FIN-02..04: refuses %s', (_label, overrides) => {
    expect(accepts(overrides)).toBe(false);
  });

  it.each([
    ['an adjustment, which comes with FIN-08', { kind: 'adjustment' }],
    ['a card payment, which comes with the cards', { kind: 'card_payment' }],
    ['a card, which comes with the cards', { card_id: ID }],
    ['an invoice month', { invoice_month: '2026-03' }],
    ['a reported balance', { reported_balance_cents: 100 }],
    ['tags, which come with FIN-07', { tag_ids: '["x"]' }],
    ['a planned status, which comes in phase 6', { status: 'planned' }],
    ['an unknown column', { installment_count: 3 }],
  ])('SEG-02: refuses %s for now', (_label, overrides) => {
    expect(accepts(overrides)).toBe(false);
  });

  it.each([
    ['zero', 0],
    ['a negative amount', -1],
    ['a fraction of a cent', 10.5],
    ['more than R$ 10 million', 1_000_000_001],
    ['text', '25,90'],
    ['not a number', Number.NaN],
  ])('SEG-02: refuses an amount of %s', (_label, amount_cents) => {
    expect(accepts({ amount_cents })).toBe(false);
  });

  it('SEG-02: accepts the largest amount', () => {
    expect(accepts({ amount_cents: 1_000_000_000 })).toBe(true);
  });

  it.each([
    ['a day that does not exist', '2026-02-30'],
    ['a date with a time', '2026-03-15T10:00:00Z'],
    ['a date before 2000', '1999-12-31'],
    ['a date after 2100', '2101-01-01'],
    ['text', 'hoje'],
  ])('SEG-02: refuses %s as the date', (_label, date) => {
    expect(accepts({ date })).toBe(false);
  });

  it('SEG-02: bounds the description and the notes, and refuses control characters in the description', () => {
    expect(accepts({ description: 'x'.repeat(200) })).toBe(true);
    expect(accepts({ description: 'x'.repeat(201) })).toBe(false);
    expect(accepts({ description: '   ' })).toBe(false);
    expect(accepts({ description: 'linha\nnova' })).toBe(false);
    expect(accepts({ notes: 'x'.repeat(1000) })).toBe(true);
    expect(accepts({ notes: 'x'.repeat(1001) })).toBe(false);
  });

  it('SEG-02: refuses ids that are not ids', () => {
    expect(accepts({ account_id: 'a1' })).toBe(false);
    expect(accepts({ category_id: "1' OR '1'='1" })).toBe(false);
    expect(accepts({ member_id: '' })).toBe(false);
    expect(accepts({ member_id: 'x'.repeat(65) })).toBe(false);
  });
});
