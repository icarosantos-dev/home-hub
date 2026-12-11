import { describe, expect, it } from 'vitest';
import { transactionsNewestFirst, type Transaction } from './transactions';

/** A transaction with only what the order depends on. */
function made(id: string, date: string, createdAt: string, deletedAt: string | null = null) {
  return {
    id,
    date,
    created_at: createdAt,
    deleted_at: deletedAt,
    kind: 'expense',
    amount_cents: 100,
    account_id: 'a1',
    to_account_id: null,
    category_id: 'c1',
    member_id: 'u1',
    description: null,
    status: 'confirmed',
  } satisfies Transaction;
}

describe('transactionsNewestFirst (FIN-05)', () => {
  it('orders by date, and within a day by when it was made', () => {
    const list = [
      made('old', '2026-03-01', '2026-03-01T09:00:00.000Z'),
      made('morning', '2026-03-05', '2026-03-05T08:00:00.000Z'),
      made('evening', '2026-03-05', '2026-03-05T20:00:00.000Z'),
    ];

    expect(transactionsNewestFirst(list).map((each) => each.id)).toEqual([
      'evening',
      'morning',
      'old',
    ]);
  });

  it('leaves out the deleted ones and does not change the list it was given', () => {
    const list = [
      made('gone', '2026-03-05', '2026-03-05T08:00:00.000Z', '2026-03-06T00:00:00.000Z'),
      made('kept', '2026-03-04', '2026-03-04T08:00:00.000Z'),
    ];

    expect(transactionsNewestFirst(list).map((each) => each.id)).toEqual(['kept']);
    expect(list).toHaveLength(2);
  });

  it('keeps a stable order for the same date and time', () => {
    const list = [
      made('b', '2026-03-05', '2026-03-05T08:00:00.000Z'),
      made('a', '2026-03-05', '2026-03-05T08:00:00.000Z'),
    ];

    expect(transactionsNewestFirst(list).map((each) => each.id)).toEqual(['a', 'b']);
  });
});
