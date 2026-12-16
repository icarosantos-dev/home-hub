import { describe, expect, it } from 'vitest';
import {
  NO_FILTERS,
  activeFilterCount,
  monthOf,
  statementDays,
  usableFilters,
  type StatementFilters,
} from './statement';
import { todayInTimeZone } from './date';
import type { Transaction } from './transactions';

const WALLET = 'wallet';
const SAVINGS = 'savings';

/** An expense of the wallet on the 10th of March, with whatever a case changes. */
function tx(id: string, overrides: Partial<Transaction> = {}): Transaction {
  return {
    id,
    kind: 'expense',
    amount_cents: 1_000,
    date: '2026-03-10',
    account_id: WALLET,
    to_account_id: null,
    category_id: 'market',
    member_id: 'member-a',
    description: null,
    status: 'confirmed',
    created_at: '2026-03-10T10:00:00.000Z',
    ...overrides,
  };
}

/** The ids the March statement shows under some filters, in order. */
function idsWith(transactions: Transaction[], filters: Partial<StatementFilters> = {}) {
  return statementDays(transactions, '2026-03', { ...NO_FILTERS, ...filters }).flatMap((day) =>
    day.transactions.map((each) => each.id),
  );
}

describe('FIN-09: the month of a statement', () => {
  it('is the calendar month of the date', () => {
    expect(monthOf('2026-03-31')).toBe('2026-03');
  });

  it('FIN-10: the current month is the one in the household time zone, at the turn of the year', () => {
    const newYearsEve = new Date('2027-01-01T02:30:00.000Z');
    expect(monthOf(todayInTimeZone(newYearsEve, 'America/Sao_Paulo'))).toBe('2026-12');
  });

  it('includes the first and the last day and nothing from the months around it', () => {
    const rows = [
      tx('before', { date: '2026-02-28' }),
      tx('first', { date: '2026-03-01' }),
      tx('last', { date: '2026-03-31' }),
      tx('after', { date: '2026-04-01' }),
      tx('another-year', { date: '2025-03-10' }),
    ];
    expect(idsWith(rows)).toEqual(['last', 'first']);
  });

  it('FIN-12: a card purchase is in the month it was made, not the month of its invoice', () => {
    const purchase = tx('purchase', { card_id: 'card', invoice_month: '2026-04' });
    expect(idsWith([purchase])).toEqual(['purchase']);
    expect(statementDays([purchase], '2026-04', NO_FILTERS)).toEqual([]);
  });

  it('leaves out deleted transactions', () => {
    expect(idsWith([tx('gone', { deleted_at: '2026-03-11T00:00:00.000Z' })])).toEqual([]);
  });
});

describe('FIN-09: grouped by day', () => {
  it('puts the latest day first and, inside a day, the one made last first', () => {
    const rows = [
      tx('morning', { created_at: '2026-03-10T08:00:00.000Z' }),
      tx('other-day', { date: '2026-03-20' }),
      tx('evening', { created_at: '2026-03-10T20:00:00.000Z' }),
    ];
    expect(statementDays(rows, '2026-03', NO_FILTERS)).toEqual([
      { date: '2026-03-20', transactions: [rows[1]] },
      { date: '2026-03-10', transactions: [rows[2], rows[0]] },
    ]);
  });
});

describe('FIN-09: filters', () => {
  const transfer = tx('transfer', {
    kind: 'transfer',
    account_id: SAVINGS,
    to_account_id: WALLET,
    category_id: null,
  });
  const purchase = tx('purchase', { card_id: 'card', invoice_month: '2026-04' });
  const payment = tx('card_payment', {
    kind: 'card_payment',
    card_id: 'card',
    invoice_month: '2026-04',
    category_id: null,
  });
  const income = tx('income', { kind: 'income', account_id: SAVINGS, category_id: 'salary' });
  const adjustment = tx('adjustment', {
    kind: 'adjustment',
    amount_cents: 0,
    reported_balance_cents: 5_000,
    category_id: null,
  });

  it('by account finds what leaves it and what arrives in it by transfer', () => {
    expect(idsWith([transfer], { accountId: WALLET })).toEqual(['transfer']);
    expect(idsWith([transfer], { accountId: SAVINGS })).toEqual(['transfer']);
    expect(idsWith([transfer], { accountId: 'another' })).toEqual([]);
  });

  it('by account finds invoice payments and adjustments of the account', () => {
    expect(idsWith([payment], { accountId: WALLET })).toEqual(['card_payment']);
    expect(idsWith([adjustment], { accountId: WALLET })).toEqual(['adjustment']);
  });

  it('by account does not find a card purchase, which never touches the account', () => {
    expect(idsWith([purchase], { accountId: WALLET })).toEqual([]);
  });

  it('by card finds its purchases and the payments of its invoices', () => {
    const rows = [purchase, payment, tx('cash'), tx('other-card', { card_id: 'other' })];
    expect(idsWith(rows, { cardId: 'card' }).sort()).toEqual(['card_payment', 'purchase']);
  });

  it('by category', () => {
    expect(idsWith([tx('market'), income], { categoryId: 'salary' })).toEqual(['income']);
  });

  it('by tag, among the several a transaction can have', () => {
    const rows = [
      tx('trip', { tag_ids: JSON.stringify(['house', 'trip']) }),
      tx('house', { tag_ids: JSON.stringify(['house']) }),
      tx('none'),
    ];
    expect(idsWith(rows, { tagId: 'trip' })).toEqual(['trip']);
  });

  it('by person', () => {
    const rows = [tx('mine'), tx('theirs', { member_id: 'member-b' })];
    expect(idsWith(rows, { memberId: 'member-b' })).toEqual(['theirs']);
  });

  it.each(['expense', 'income', 'transfer', 'card_payment', 'adjustment'] as const)(
    'by kind: %s',
    (kind) => {
      const rows = [tx('expense'), income, transfer, payment, adjustment];
      expect(idsWith(rows, { kind })).toEqual([kind]);
    },
  );

  it('combine: a row has to pass all of them', () => {
    const rows = [tx('both'), tx('person-only', { category_id: 'home' }), income];
    expect(idsWith(rows, { memberId: 'member-a', categoryId: 'market' })).toEqual(['both']);
  });
});

describe('FIN-09: search by description', () => {
  const rows = [tx('bakery', { description: 'Pão de  queijo' }), tx('unnamed')];

  it.each(['pao', 'QUEIJO', 'de queijo', '  pão  '])('finds it typing %j', (search) => {
    expect(idsWith(rows, { search })).toEqual(['bakery']);
  });

  it('does not find a transaction without a description', () => {
    expect(idsWith(rows, { search: 'mercado' })).toEqual([]);
  });

  it.each(['', '   '])('%j searches nothing and shows everything', (search) => {
    expect(idsWith(rows, { search }).sort()).toEqual(['bakery', 'unnamed']);
  });
});

describe('FIN-09: how many filters are on', () => {
  it('is zero with none', () => {
    expect(activeFilterCount(NO_FILTERS)).toBe(0);
  });

  it('counts each chosen one and not the search, which has its own field', () => {
    expect(
      activeFilterCount({
        accountId: 'a',
        cardId: 'b',
        categoryId: 'c',
        tagId: 'd',
        memberId: 'e',
        kind: 'expense',
        search: 'pão',
      }),
    ).toBe(6);
  });
});

describe('FIN-09: filters that point at a record that is gone', () => {
  const alive = [{ id: 'kept' }, { id: 'gone', deleted_at: '2026-03-11T00:00:00.000Z' }];
  const records = { accounts: alive, cards: alive, categories: alive, tags: alive };
  const fields = ['accountId', 'cardId', 'categoryId', 'tagId'] as const;

  it.each(fields)('%s stays while its record exists', (field) => {
    const filters = { ...NO_FILTERS, [field]: 'kept' };
    expect(usableFilters(filters, records)).toEqual(filters);
  });

  it.each(fields)('%s is dropped when its record was deleted or is unknown', (field) => {
    expect(usableFilters({ ...NO_FILTERS, [field]: 'gone' }, records)).toEqual(NO_FILTERS);
    expect(usableFilters({ ...NO_FILTERS, [field]: 'unknown' }, records)).toEqual(NO_FILTERS);
  });

  it('leaves the person, the kind and the search alone', () => {
    const filters = { ...NO_FILTERS, memberId: 'u2', kind: 'income', search: 'pão' } as const;
    expect(usableFilters(filters, records)).toEqual(filters);
  });
});
