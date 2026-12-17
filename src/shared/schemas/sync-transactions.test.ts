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
        invoice_corrected: 0,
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
    ['a reported balance on an expense', { reported_balance_cents: 100 }],
    ['a planned status, which comes in phase 6', { status: 'planned' }],
    ['an unknown column', { recurring_rule_id: ID }],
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

const CARD = '0192f0a0-0000-7000-8000-0000000000b1';

describe('FIN-11, FIN-12: card purchase contract', () => {
  const purchase = { card_id: CARD, invoice_month: '2026-04' };

  it('accepts an expense on a card with its invoice month', () => {
    expect(accepts(purchase)).toBe(true);
  });

  it('accepts a purchase whose invoice a person picked by hand', () => {
    expect(mutationSchema.parse(upsert({ ...purchase, invoice_corrected: 1 }))).toMatchObject({
      record: { invoice_corrected: 1 },
    });
  });

  it('accepts a record from an app that does not know the correction mark yet (queued before the update)', () => {
    expect(mutationSchema.parse(upsert(purchase))).toMatchObject({
      record: { invoice_corrected: 0 },
    });
  });

  it.each([
    ['a card without an invoice month', { card_id: CARD }],
    ['an invoice month without a card', { invoice_month: '2026-04' }],
    ['a correction mark without a card', { invoice_corrected: 1 }],
    ['an income on a card', { kind: 'income', ...purchase }],
    [
      'a transfer on a card',
      { kind: 'transfer', to_account_id: OTHER_ACCOUNT, category_id: null, ...purchase },
    ],
    ['a month that does not exist', { ...purchase, invoice_month: '2026-13' }],
    ['a month with a day', { ...purchase, invoice_month: '2026-04-01' }],
    ['a month with one digit', { ...purchase, invoice_month: '2026-4' }],
    ['a month before the supported years', { ...purchase, invoice_month: '1999-12' }],
    ['a month after the supported years', { ...purchase, invoice_month: '2101-01' }],
    ['a correction mark that is not 0 or 1', { ...purchase, invoice_corrected: 2 }],
    ['a card that is not an id', { ...purchase, card_id: 'cartao' }],
  ])('SEG-02: refuses %s', (_label, overrides) => {
    expect(accepts(overrides)).toBe(false);
  });

  it('accepts the first and the last supported invoice month', () => {
    expect(accepts({ ...purchase, invoice_month: '2000-01' })).toBe(true);
    expect(accepts({ ...purchase, invoice_month: '2100-12' })).toBe(true);
  });
});

describe('FIN-15: invoice payment contract', () => {
  const payment = {
    kind: 'card_payment',
    card_id: CARD,
    invoice_month: '2026-04',
    category_id: null,
  };

  it('accepts a payment from an account to the invoice of a card', () => {
    expect(accepts(payment)).toBe(true);
  });

  it.each([
    ['a payment without a card', { ...payment, card_id: null }],
    ['a payment without an invoice month', { ...payment, invoice_month: null }],
    ['a payment with a category', { ...payment, category_id: CATEGORY }],
    ['a payment with a destination account', { ...payment, to_account_id: OTHER_ACCOUNT }],
    ['a payment with a correction mark', { ...payment, invoice_corrected: 1 }],
  ])('SEG-02: refuses %s', (_label, overrides) => {
    expect(accepts(overrides)).toBe(false);
  });
});

describe('FIN-08: adjustment contract', () => {
  const adjustment = {
    kind: 'adjustment',
    amount_cents: 0,
    reported_balance_cents: 80_000,
    category_id: null,
  };
  const acceptsWith = (overrides: Record<string, unknown>) =>
    accepts({ ...adjustment, ...overrides });

  it.each([
    ['a positive balance', 80_000],
    ['zero', 0],
    ['a negative balance', -2_500],
    ['the largest balance', 1_000_000_000],
    ['the lowest balance', -1_000_000_000],
  ])('accepts %s', (_label, reported_balance_cents) => {
    expect(acceptsWith({ reported_balance_cents })).toBe(true);
  });

  it.each([
    ['no reported balance', { reported_balance_cents: null }],
    ['a fraction of a cent', { reported_balance_cents: 10.5 }],
    ['text as the balance', { reported_balance_cents: '800' }],
    ['more than R$ 10 million', { reported_balance_cents: 1_000_000_001 }],
    ['less than minus R$ 10 million', { reported_balance_cents: -1_000_000_001 }],
    ['an amount', { amount_cents: 100 }],
    ['a category', { category_id: CATEGORY }],
    ['a destination account', { to_account_id: OTHER_ACCOUNT }],
    ['a card', { card_id: CARD }],
    ['a card with an invoice', { card_id: CARD, invoice_month: '2026-04' }],
    ['an invoice month', { invoice_month: '2026-04' }],
    ['an invoice marked as picked by hand', { invoice_corrected: 1 }],
    ['tags', { tag_ids: JSON.stringify([CATEGORY]) }],
  ])('SEG-02: refuses an adjustment with %s', (_label, overrides) => {
    expect(acceptsWith(overrides)).toBe(false);
  });

  it.each([
    ['an income', { kind: 'income' }],
    ['a transfer', { kind: 'transfer', to_account_id: OTHER_ACCOUNT, category_id: null }],
    [
      'a card payment',
      { kind: 'card_payment', category_id: null, card_id: CARD, invoice_month: '2026-04' },
    ],
  ])('SEG-02: refuses a reported balance on %s', (_label, overrides) => {
    expect(accepts(overrides)).toBe(true);
    expect(accepts({ ...overrides, reported_balance_cents: 100 })).toBe(false);
  });
});

describe('FIN-14: installment contract', () => {
  const GROUP = '0192f0a0-0000-7000-8000-0000000000d1';
  const part = {
    card_id: CARD,
    invoice_month: '2026-04',
    installment_group_id: GROUP,
    installment_number: 3,
    installment_count: 10,
  };

  it('accepts an installment of a card purchase', () => {
    expect(accepts(part)).toBe(true);
  });

  it('fills the three columns with null on anything else', () => {
    expect(mutationSchema.parse(upsert())).toMatchObject({
      record: { installment_group_id: null, installment_number: null, installment_count: null },
    });
  });

  it.each([
    ['the first of two', { installment_number: 1, installment_count: 2 }],
    ['the last of the most allowed', { installment_number: 48, installment_count: 48 }],
  ])('SEG-02: accepts %s', (_label, overrides) => {
    expect(accepts({ ...part, ...overrides })).toBe(true);
  });

  it.each([
    ['no group', { installment_group_id: null }],
    ['no number', { installment_number: null }],
    ['no count', { installment_count: null }],
    ['a group that is not an id', { installment_group_id: "1' OR '1'='1" }],
    ['number zero', { installment_number: 0 }],
    ['a number above the count', { installment_number: 11 }],
    ['a fractional number', { installment_number: 1.5 }],
    ['a count of one', { installment_number: 1, installment_count: 1 }],
    ['a count above the most allowed', { installment_count: 49 }],
    ['a fractional count', { installment_count: 10.5 }],
  ])('SEG-02: refuses an installment with %s', (_label, overrides) => {
    expect(accepts({ ...part, ...overrides })).toBe(false);
  });

  it.each([
    ['an expense paid from an account', { card_id: null, invoice_month: null }],
    ['an income', { kind: 'income', card_id: null, invoice_month: null }],
    [
      'a transfer',
      {
        kind: 'transfer',
        to_account_id: OTHER_ACCOUNT,
        category_id: null,
        card_id: null,
        invoice_month: null,
      },
    ],
    ['an invoice payment', { kind: 'card_payment', category_id: null }],
    [
      'an adjustment',
      {
        kind: 'adjustment',
        amount_cents: 0,
        reported_balance_cents: 1,
        category_id: null,
        card_id: null,
        invoice_month: null,
      },
    ],
  ])('refuses installment columns on %s', (_label, overrides) => {
    expect(accepts({ ...part, ...overrides })).toBe(false);
  });
});
