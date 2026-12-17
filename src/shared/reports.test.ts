import { describe, expect, it } from 'vitest';
import { monthSummary } from './month-summary';
import { categoryTotals, monthlyEvolution, tagTotals } from './reports';
import type { Tag } from './tags';
import type { Transaction } from './transactions';

let made = 0;

/** A confirmed expense of R$ 100,00 on 10 March, with whatever a case changes. */
function movement(overrides: Partial<Transaction> = {}): Transaction {
  made += 1;
  return {
    id: `t${made}`,
    kind: 'expense',
    amount_cents: 10_000,
    date: '2026-03-10',
    account_id: 'a1',
    to_account_id: null,
    category_id: 'market',
    member_id: 'u1',
    description: null,
    status: 'confirmed',
    created_at: '2026-03-10T12:00:00.000Z',
    ...overrides,
  };
}

/** Things that must never show up as spending of a month. */
const NOT_SPENDING: [string, Partial<Transaction>][] = [
  ['an income', { kind: 'income' }],
  ['a transfer', { kind: 'transfer', category_id: null, to_account_id: 'a2' }],
  ['an invoice payment', { kind: 'card_payment', category_id: null, card_id: 'k1' }],
  ['an adjustment', { kind: 'adjustment', category_id: null, amount_cents: 0 }],
  ['a planned bill', { status: 'planned' }],
  ['a deleted expense', { deleted_at: '2026-03-11T00:00:00.000Z' }],
];

describe('FIN-23: spending by category in a month', () => {
  it('adds up each category, the largest first', () => {
    const transactions = [
      movement(),
      movement({ category_id: 'housing', amount_cents: 150_000 }),
      movement({ amount_cents: 5_000 }),
    ];

    expect(categoryTotals(transactions, '2026-03')).toEqual([
      { categoryId: 'housing', cents: 150_000 },
      { categoryId: 'market', cents: 15_000 },
    ]);
  });

  it.each(NOT_SPENDING)('leaves out %s', (_what, overrides) => {
    expect(categoryTotals([movement(overrides)], '2026-03')).toEqual([]);
  });

  it.each(['2026-02-28', '2026-04-01'])('leaves out what is dated %s', (date) => {
    expect(categoryTotals([movement({ date })], '2026-03')).toEqual([]);
  });

  it('counts a card purchase in the month it was made, whatever its invoice (FIN-12)', () => {
    const purchase = movement({ card_id: 'k1', invoice_month: '2026-04' });

    expect(categoryTotals([purchase], '2026-03')).toEqual([
      { categoryId: 'market', cents: 10_000 },
    ]);
  });

  it('keeps an expense without a category in a row of its own, so no money disappears', () => {
    expect(categoryTotals([movement({ category_id: null })], '2026-03')).toEqual([
      { categoryId: null, cents: 10_000 },
    ]);
  });

  it('gives the same order for a tie, whatever order the records come in', () => {
    const a = movement({ category_id: 'a' });
    const b = movement({ category_id: 'b' });

    expect(categoryTotals([b, a], '2026-03')).toEqual(categoryTotals([a, b], '2026-03'));
  });

  it('adds up to the expenses of the month summary, to the cent', () => {
    const transactions = [
      movement({ amount_cents: 3_333 }),
      movement({ category_id: 'housing', amount_cents: 7 }),
      movement({ category_id: null, amount_cents: 41 }),
      movement({ card_id: 'k1', invoice_month: '2026-04', category_id: 'pets' }),
      ...NOT_SPENDING.map(([, overrides]) => movement(overrides)),
    ];

    const sum = categoryTotals(transactions, '2026-03').reduce((all, row) => all + row.cents, 0);
    expect(sum).toBe(monthSummary(transactions, '2026-03').expenseCents);
  });
});

describe('FIN-24: the last twelve months', () => {
  it('is twelve calendar months ending in the given one, oldest first, across the turn of the year', () => {
    expect(monthlyEvolution([], '2026-03').map((row) => row.month)).toEqual([
      '2025-04',
      '2025-05',
      '2025-06',
      '2025-07',
      '2025-08',
      '2025-09',
      '2025-10',
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
      '2026-03',
    ]);
  });

  it('shows a month with nothing in it as zeros', () => {
    expect(monthlyEvolution([movement()], '2026-03').at(-2)).toEqual({
      month: '2026-02',
      incomeCents: 0,
      expenseCents: 0,
      resultCents: 0,
    });
  });

  it('has in every month exactly what the month summary says', () => {
    const transactions = [
      movement({ kind: 'income', amount_cents: 500_000, date: '2025-12-05' }),
      movement({ date: '2025-12-31' }),
      movement({ date: '2026-01-01', amount_cents: 99 }),
      movement(),
      ...NOT_SPENDING.map(([, overrides]) => movement(overrides)),
    ];

    for (const { month, ...row } of monthlyEvolution(transactions, '2026-03')) {
      expect(row).toEqual(monthSummary(transactions, month));
    }
  });

  it('narrowed to a category, has only what that category had', () => {
    const transactions = [
      movement(),
      movement({ category_id: 'housing', amount_cents: 150_000 }),
      movement({ kind: 'income', category_id: 'salary', amount_cents: 500_000 }),
    ];

    expect(monthlyEvolution(transactions, '2026-03', 'housing').at(-1)).toEqual({
      month: '2026-03',
      incomeCents: 0,
      expenseCents: 150_000,
      resultCents: -150_000,
    });
  });
});

describe('FIN-25: spending by tag over a range of months', () => {
  /** A tag in use, unless a case archives or deletes it. */
  const tag = (id: string, overrides: Partial<Tag> = {}): Tag => ({
    id,
    name: id,
    name_key: id,
    color: '#00796b',
    archived_at: null,
    ...overrides,
  });
  const tags = [tag('trip'), tag('baby')];
  const tagged = (ids: string[], overrides: Partial<Transaction> = {}) =>
    movement({ tag_ids: JSON.stringify(ids), ...overrides });
  const range = { from: '2026-01', to: '2026-03' };

  it('adds up each tag, the largest first', () => {
    const transactions = [tagged(['trip']), tagged(['baby'], { amount_cents: 80_000 })];

    expect(tagTotals(transactions, tags, range)).toEqual([
      { tagId: 'baby', cents: 80_000 },
      { tagId: 'trip', cents: 10_000 },
    ]);
  });

  it('counts an expense with two tags under both', () => {
    expect(tagTotals([tagged(['trip', 'baby'])], tags, range)).toEqual([
      { tagId: 'baby', cents: 10_000 },
      { tagId: 'trip', cents: 10_000 },
    ]);
  });

  it('counts an expense once for a tag it cites twice', () => {
    expect(tagTotals([tagged(['trip', 'trip'])], tags, range)).toEqual([
      { tagId: 'trip', cents: 10_000 },
    ]);
  });

  it.each([
    ['the first day of the range', '2026-01-01', 1],
    ['the last day of the range', '2026-03-31', 1],
    ['the day before it', '2025-12-31', 0],
    ['the day after it', '2026-04-01', 0],
  ])('counts %s as %i', (_what, date, rows) => {
    expect(tagTotals([tagged(['trip'], { date })], tags, range)).toHaveLength(rows);
  });

  it.each(NOT_SPENDING)('leaves out %s', (_what, overrides) => {
    expect(tagTotals([tagged(['trip'], overrides)], tags, range)).toEqual([]);
  });

  it.each([
    ['archived', [tag('trip', { archived_at: '2026-03-02T00:00:00.000Z' })]],
    ['deleted', [tag('trip', { deleted_at: '2026-03-02T00:00:00.000Z' })]],
    ['unknown', []],
  ])('ignores a tag that is %s', (_what, known) => {
    expect(tagTotals([tagged(['trip'])], known, range)).toEqual([]);
  });
});
