import { describe, expect, it } from 'vitest';
import { installmentPlan, installmentsAfter, type InstallmentPurchase } from './installments';
import type { Transaction } from './transactions';

/** A card that closes on the 10th and is due on the 20th, so a purchase on the 5th is due the same month. */
const CARD = { closing_day: 10, due_day: 20 };

/** The plan of a purchase of R$ 100,00 on 2026-03-05 in 3 parts, with whatever a case changes. */
function plan(overrides: Partial<InstallmentPurchase> = {}, card = CARD) {
  return installmentPlan(
    { totalCents: 10_000, count: 3, date: '2026-03-05', invoiceMonth: '2026-03', ...overrides },
    card,
  );
}

describe('FIN-14: the installments of a purchase', () => {
  it('puts the cents that do not divide on the first one', () => {
    expect(plan().map((each) => each.amount_cents)).toEqual([3_334, 3_333, 3_333]);
  });

  it.each([
    [10_000, 3],
    [99_999, 7],
    [48, 48],
    [1_000_000_000, 11],
    [12_000, 12],
  ])('the installments of %i cents in %i parts add up to the total', (totalCents, count) => {
    const parts = plan({ totalCents, count });

    expect(parts).toHaveLength(count);
    expect(parts.reduce((sum, each) => sum + each.amount_cents, 0)).toBe(totalCents);
    expect(parts.every((each) => each.amount_cents > 0)).toBe(true);
  });

  it('numbers them from 1 to the count', () => {
    expect(plan().map((each) => [each.installment_number, each.installment_count])).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
  });

  it('dates each one a month after the other, across the year', () => {
    const parts = plan({ date: '2026-11-05', invoiceMonth: '2026-11' });

    expect(parts.map((each) => each.date)).toEqual(['2026-11-05', '2026-12-05', '2027-01-05']);
  });

  it('keeps the day of the purchase, or the last day of a shorter month', () => {
    const parts = plan({ count: 4, date: '2026-01-31', invoiceMonth: '2026-02' });

    expect(parts.map((each) => each.date)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
  });

  it('knows February of a leap year', () => {
    const parts = plan({ count: 2, date: '2028-01-31', invoiceMonth: '2028-02' });

    expect(parts[1]?.date).toBe('2028-02-29');
  });

  it('puts each one on the invoice after the previous one', () => {
    expect(plan().map((each) => each.invoice_month)).toEqual(['2026-03', '2026-04', '2026-05']);
  });

  it('marks none as corrected when the calculation agrees with every month', () => {
    expect(plan().map((each) => each.invoice_corrected)).toEqual([0, 0, 0]);
  });

  it('starts from an invoice picked by hand and marks every one as corrected', () => {
    const parts = plan({ invoiceMonth: '2026-05' });

    expect(parts.map((each) => each.invoice_month)).toEqual(['2026-05', '2026-06', '2026-07']);
    expect(parts.map((each) => each.invoice_corrected)).toEqual([1, 1, 1]);
  });

  it('counts the months from the first invoice, and marks the one whose clamped date would fall elsewhere', () => {
    const closesOn30 = { closing_day: 30, due_day: 31 };
    const parts = plan({ date: '2026-01-29', invoiceMonth: '2026-01' }, closesOn30);

    expect(parts.map((each) => each.invoice_month)).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(parts.map((each) => each.invoice_corrected)).toEqual([0, 1, 0]);
  });
});

describe('FIN-14: the installments after one', () => {
  /** A stored installment of the group `g1`, with whatever a case changes. */
  function stored(number: number, overrides: Partial<Transaction> = {}): Transaction {
    return {
      id: `p${number}`,
      kind: 'expense',
      amount_cents: 1_000,
      date: '2026-03-05',
      account_id: 'a1',
      to_account_id: null,
      category_id: 'c1',
      member_id: 'u1',
      card_id: 'k1',
      invoice_month: '2026-03',
      description: null,
      status: 'confirmed',
      created_at: '2026-03-05T12:00:00.000Z',
      installment_group_id: 'g1',
      installment_number: number,
      installment_count: 4,
      ...overrides,
    };
  }

  it('are the ones of the same purchase with a higher number, in order', () => {
    const all = [stored(4), stored(2), stored(1), stored(3)];

    expect(installmentsAfter(stored(2), all).map((each) => each.id)).toEqual(['p3', 'p4']);
  });

  it('leave out the deleted ones and those of another purchase', () => {
    const all = [
      stored(2, { deleted_at: '2026-03-06T12:00:00.000Z' }),
      stored(3, { id: 'alheia', installment_group_id: 'g2' }),
      stored(4),
    ];

    expect(installmentsAfter(stored(1), all).map((each) => each.id)).toEqual(['p4']);
  });

  it('are none for a purchase that was not split', () => {
    const single = stored(1, {
      installment_group_id: null,
      installment_number: null,
      installment_count: null,
    });

    expect(installmentsAfter(single, [single, { ...single, id: 'outra' }])).toEqual([]);
  });
});
