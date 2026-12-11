import { describe, expect, it } from 'vitest';
import { cardInvoices, hasInvoiceDue, type CardInvoice } from './card-invoices';
import type { Transaction } from './transactions';

/** A confirmed transaction on card `k1`, overridable per case. */
function onCard(overrides: Partial<Transaction>): Transaction {
  return {
    id: 't',
    kind: 'expense',
    amount_cents: 1_000,
    date: '2026-03-05',
    account_id: 'a1',
    to_account_id: null,
    category_id: 'c1',
    member_id: 'u1',
    card_id: 'k1',
    invoice_month: '2026-04',
    description: null,
    status: 'confirmed',
    created_at: '2026-03-05T10:00:00.000Z',
    deleted_at: null,
    ...overrides,
  };
}

/** A payment of an invoice of card `k1`. */
function payment(overrides: Partial<Transaction>): Transaction {
  return onCard({ kind: 'card_payment', category_id: null, ...overrides });
}

describe('invoices of a card (FIN-13, FIN-15)', () => {
  it('FIN-13: the total of an invoice is the sum of the purchases on it', () => {
    const list = [
      onCard({ id: 't1', amount_cents: 1_000 }),
      onCard({ id: 't2', amount_cents: 2_500 }),
    ];

    expect(cardInvoices('k1', list)).toEqual<CardInvoice[]>([
      { month: '2026-04', totalCents: 3_500, paidCents: 0, dueCents: 3_500 },
    ]);
  });

  it('FIN-15: what was paid is the sum of the payments, and what is due is the rest', () => {
    const list = [
      onCard({ id: 't1', amount_cents: 10_000 }),
      payment({ id: 'p1', amount_cents: 4_000 }),
      payment({ id: 'p2', amount_cents: 1_000 }),
    ];

    expect(cardInvoices('k1', list)).toEqual<CardInvoice[]>([
      { month: '2026-04', totalCents: 10_000, paidCents: 5_000, dueCents: 5_000 },
    ]);
  });

  it('FIN-15: an invoice paid beyond its total has a negative balance, not a hidden one', () => {
    const list = [onCard({ amount_cents: 1_000 }), payment({ id: 'p1', amount_cents: 1_500 })];

    expect(cardInvoices('k1', list)[0]?.dueCents).toBe(-500);
  });

  it('FIN-13: lists each month apart, oldest first', () => {
    const list = [
      onCard({ id: 't1', invoice_month: '2026-06' }),
      onCard({ id: 't2', invoice_month: '2026-04' }),
      onCard({ id: 't3', invoice_month: '2026-05' }),
    ];

    expect(cardInvoices('k1', list).map((each) => each.month)).toEqual([
      '2026-04',
      '2026-05',
      '2026-06',
    ]);
  });

  it('FIN-13: leaves out other cards, deleted records, planned ones and incomes', () => {
    const list = [
      onCard({ id: 't1', amount_cents: 1_000 }),
      onCard({ id: 't2', card_id: 'k2' }),
      onCard({ id: 't3', deleted_at: '2026-03-06T00:00:00.000Z' }),
      onCard({ id: 't4', status: 'planned' }),
      onCard({ id: 't5', card_id: null }),
      payment({ id: 'p1', card_id: 'k2', amount_cents: 900 }),
    ];

    expect(cardInvoices('k1', list)).toEqual<CardInvoice[]>([
      { month: '2026-04', totalCents: 1_000, paidCents: 0, dueCents: 1_000 },
    ]);
  });

  it('FIN-15: a payment alone still shows its month, so the money is not lost from view', () => {
    expect(cardInvoices('k1', [payment({ amount_cents: 700 })])).toEqual<CardInvoice[]>([
      { month: '2026-04', totalCents: 0, paidCents: 700, dueCents: -700 },
    ]);
  });

  it('FIN-15: has an invoice due only while some month still owes money', () => {
    const owing = [onCard({ amount_cents: 1_000 })];
    const settled = [...owing, payment({ id: 'p1', amount_cents: 1_000 })];
    const overpaid = [...owing, payment({ id: 'p1', amount_cents: 1_500 })];

    expect(hasInvoiceDue('k1', owing)).toBe(true);
    expect(hasInvoiceDue('k1', settled)).toBe(false);
    expect(hasInvoiceDue('k1', overpaid)).toBe(false);
    expect(hasInvoiceDue('k1', [])).toBe(false);
  });
});
