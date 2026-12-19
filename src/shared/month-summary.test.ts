import { describe, expect, it } from 'vitest';
import { incomeShare, monthSummary } from './month-summary';
import type { Transaction } from './transactions';

/** An expense of R$ 10,00 on the 10th of March, with whatever a case changes. */
function tx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx',
    kind: 'expense',
    amount_cents: 1_000,
    date: '2026-03-10',
    account_id: 'wallet',
    to_account_id: null,
    category_id: 'market',
    member_id: 'member-a',
    description: null,
    status: 'confirmed',
    created_at: '2026-03-10T10:00:00.000Z',
    ...overrides,
  };
}

const NOTHING = { incomeCents: 0, expenseCents: 0, resultCents: 0 };

describe('FIN-10: summary of the month', () => {
  it('is all zero with no transactions', () => {
    expect(monthSummary([], '2026-03')).toEqual(NOTHING);
  });

  it('adds incomes and expenses apart, and the result is one minus the other', () => {
    const rows = [
      tx({ kind: 'income', amount_cents: 500_00 }),
      tx({ kind: 'income', amount_cents: 25_50 }),
      tx({ amount_cents: 120_00 }),
      tx({ amount_cents: 5_25 }),
    ];
    expect(monthSummary(rows, '2026-03')).toEqual({
      incomeCents: 525_50,
      expenseCents: 125_25,
      resultCents: 400_25,
    });
  });

  it('has a negative result when more was spent than received', () => {
    const rows = [tx({ kind: 'income', amount_cents: 100 }), tx({ amount_cents: 350 })];
    expect(monthSummary(rows, '2026-03').resultCents).toBe(-250);
  });

  it.each([
    ['2026-02-28', 0],
    ['2026-03-01', 1_000],
    ['2026-03-31', 1_000],
    ['2026-04-01', 0],
    ['2025-03-10', 0],
  ])('an expense on %s puts %i in March: the period is the calendar month', (date, cents) => {
    expect(monthSummary([tx({ date })], '2026-03').expenseCents).toBe(cents);
  });

  it('FIN-12: a card purchase is an expense of the month it was made, not of its invoice', () => {
    const purchase = tx({ card_id: 'card', invoice_month: '2026-04' });
    expect(monthSummary([purchase], '2026-03').expenseCents).toBe(1_000);
    expect(monthSummary([purchase], '2026-04')).toEqual(NOTHING);
  });

  it('FIN-15: paying an invoice is not an expense again', () => {
    const payment = tx({ kind: 'card_payment', card_id: 'card', category_id: null });
    expect(monthSummary([payment], '2026-03')).toEqual(NOTHING);
  });

  it('FIN-04: a transfer is neither income nor expense', () => {
    const transfer = tx({ kind: 'transfer', to_account_id: 'savings', category_id: null });
    expect(monthSummary([transfer], '2026-03')).toEqual(NOTHING);
  });

  it('FIN-08: an adjustment is neither income nor expense', () => {
    const adjustment = tx({ kind: 'adjustment', reported_balance_cents: 9_000 });
    expect(monthSummary([adjustment], '2026-03')).toEqual(NOTHING);
  });

  it('FIN-05: a deleted transaction does not count', () => {
    expect(monthSummary([tx({ deleted_at: '2026-03-11T00:00:00.000Z' })], '2026-03')).toEqual(
      NOTHING,
    );
  });

  it('a planned transaction has not happened and does not count', () => {
    expect(monthSummary([tx({ status: 'planned' })], '2026-03')).toEqual(NOTHING);
  });

  it('counts what was spent from an account or card that was put away since', () => {
    const rows = [tx({ account_id: 'archived' }), tx({ card_id: 'archived-card' })];
    expect(monthSummary(rows, '2026-03').expenseCents).toBe(2_000);
  });
});

describe('FIN-10: the bar that splits the month between income and expenses', () => {
  it('gives income the share it has of everything that moved', () => {
    expect(incomeShare(3_000, 1_000)).toBe(75);
  });

  it('is an even split when nothing moved, so the bar is never empty', () => {
    expect(incomeShare(0, 0)).toBe(50);
  });

  it('is all income or all expense when only one of them happened', () => {
    expect(incomeShare(1_000, 0)).toBe(100);
    expect(incomeShare(0, 1_000)).toBe(0);
  });
});
