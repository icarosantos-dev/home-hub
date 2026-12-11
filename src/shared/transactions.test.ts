import { describe, expect, it } from 'vitest';
import {
  defaultAccountId,
  defaultPaymentSource,
  isCardPurchase,
  transactionsNewestFirst,
  type Transaction,
} from './transactions';

/** A transaction with only what the order depends on. */
function made(
  id: string,
  date: string,
  createdAt: string,
  deletedAt: string | null = null,
  accountId = 'a1',
  kind: Transaction['kind'] = 'expense',
) {
  return {
    id,
    date,
    created_at: createdAt,
    deleted_at: deletedAt,
    kind,
    amount_cents: 100,
    account_id: accountId,
    to_account_id: null,
    category_id: 'c1',
    member_id: 'u1',
    description: null,
    status: 'confirmed',
  } satisfies Transaction;
}

/** Every order of a list, so a result that depends on the order it was given cannot pass. */
function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  return items.flatMap((item, index) =>
    permutations([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [
      item,
      ...rest,
    ]),
  );
}

describe('transactionsNewestFirst (FIN-05)', () => {
  it('gives the same order whatever order it receives', () => {
    const list = [
      made('a', '2026-03-05', '2026-03-05T20:00:00.000Z'),
      made('b', '2026-03-05', '2026-03-05T08:00:00.000Z'),
      made('c', '2026-03-01', '2026-03-09T08:00:00.000Z'),
      made('d', '2026-03-05', '2026-03-05T08:00:00.000Z'),
    ];

    for (const order of permutations(list)) {
      expect(transactionsNewestFirst(order).map((each) => each.id)).toEqual(['a', 'b', 'd', 'c']);
    }
  });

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

describe('defaultAccountId (FIN-02)', () => {
  const ACTIVE = ['a1', 'a2', 'a3'];

  it('gives the same answer whatever order the transactions come in', () => {
    const list = [
      made('t1', '2026-03-09', '2026-03-01T08:00:00.000Z', null, 'a1'),
      made('t2', '2026-03-01', '2026-03-03T08:00:00.000Z', null, 'a3'),
      made('t3', '2026-03-05', '2026-03-02T08:00:00.000Z', null, 'a2'),
    ];

    for (const order of permutations(list)) expect(defaultAccountId(ACTIVE, order)).toBe('a3');
  });

  it('is the account of the transaction made last, whatever its date', () => {
    const list = [
      made('t1', '2026-03-09', '2026-03-01T08:00:00.000Z', null, 'a1'),
      made('t2', '2026-03-01', '2026-03-02T08:00:00.000Z', null, 'a2'),
    ];

    expect(defaultAccountId(ACTIVE, list)).toBe('a2');
  });

  it('breaks a tie of the moment it was made by the id, the same way every time', () => {
    const list = [
      made('t2', '2026-03-01', '2026-03-01T08:00:00.000Z', null, 'a2'),
      made('t1', '2026-03-01', '2026-03-01T08:00:00.000Z', null, 'a3'),
    ];

    for (const order of permutations(list)) expect(defaultAccountId(ACTIVE, order)).toBe('a3');
  });

  it('is the first account when nothing was made yet', () => {
    expect(defaultAccountId(ACTIVE, [])).toBe('a1');
  });

  it('skips deleted transactions, archived accounts and the origin of a transfer', () => {
    const list = [
      made('t1', '2026-03-01', '2026-03-01T08:00:00.000Z', null, 'a3'),
      made('t2', '2026-03-01', '2026-03-02T08:00:00.000Z', '2026-03-03T00:00:00.000Z', 'a2'),
      made('t3', '2026-03-01', '2026-03-04T08:00:00.000Z', null, 'gone'),
      made('t4', '2026-03-01', '2026-03-05T08:00:00.000Z', null, 'a1', 'transfer'),
    ];

    expect(defaultAccountId(ACTIVE, list)).toBe('a3');
  });

  it('is nothing when there is no account', () => {
    expect(defaultAccountId([], [made('t1', '2026-03-01', '2026-03-01T08:00:00.000Z')])).toBeNull();
  });
});

describe('card purchases and the default account (FIN-02, FIN-11)', () => {
  it('FIN-11: tells a card purchase from an account expense, an income and a payment', () => {
    expect(
      isCardPurchase({ ...made('t1', '2026-03-01', '2026-03-01T08:00:00.000Z'), card_id: 'k1' }),
    ).toBe(true);
    expect(isCardPurchase(made('t1', '2026-03-01', '2026-03-01T08:00:00.000Z'))).toBe(false);
    expect(
      isCardPurchase({
        ...made('t1', '2026-03-01', '2026-03-01T08:00:00.000Z', null, 'a1', 'card_payment'),
        card_id: 'k1',
      }),
    ).toBe(false);
  });

  it('FIN-02: the default account ignores a card purchase and an invoice payment', () => {
    const list: Transaction[] = [
      made('t1', '2026-03-01', '2026-03-01T08:00:00.000Z', null, 'a3'),
      { ...made('t2', '2026-03-01', '2026-03-02T08:00:00.000Z', null, 'a2'), card_id: 'k1' },
      made('t3', '2026-03-01', '2026-03-03T08:00:00.000Z', null, 'a1', 'card_payment'),
    ];

    expect(defaultAccountId(['a1', 'a2', 'a3'], list)).toBe('a3');
  });
});

describe('defaultPaymentSource (FIN-11)', () => {
  const ACCOUNTS = ['a1', 'a2'];
  const CARDS = ['k1', 'k2'];

  it('is the card of the expense made last', () => {
    const list: Transaction[] = [
      made('t1', '2026-03-01', '2026-03-01T08:00:00.000Z', null, 'a2'),
      { ...made('t2', '2026-03-01', '2026-03-02T08:00:00.000Z', null, 'a1'), card_id: 'k2' },
    ];

    for (const order of permutations(list)) {
      expect(defaultPaymentSource(ACCOUNTS, CARDS, order)).toEqual({ type: 'card', id: 'k2' });
    }
  });

  it('is the account of the expense made last', () => {
    const list: Transaction[] = [
      { ...made('t1', '2026-03-01', '2026-03-01T08:00:00.000Z', null, 'a1'), card_id: 'k1' },
      made('t2', '2026-03-01', '2026-03-02T08:00:00.000Z', null, 'a2'),
    ];

    expect(defaultPaymentSource(ACCOUNTS, CARDS, list)).toEqual({ type: 'account', id: 'a2' });
  });

  it('skips an archived card, a deleted expense, an income and a payment', () => {
    const list: Transaction[] = [
      made('t1', '2026-03-01', '2026-03-01T08:00:00.000Z', null, 'a2'),
      { ...made('t2', '2026-03-01', '2026-03-02T08:00:00.000Z', null, 'a1'), card_id: 'gone' },
      {
        ...made('t3', '2026-03-01', '2026-03-03T08:00:00.000Z', '2026-03-04T00:00:00.000Z', 'a1'),
        card_id: 'k1',
      },
      made('t4', '2026-03-01', '2026-03-05T08:00:00.000Z', null, 'a1', 'income'),
      made('t5', '2026-03-01', '2026-03-06T08:00:00.000Z', null, 'a1', 'card_payment'),
    ];

    expect(defaultPaymentSource(ACCOUNTS, CARDS, list)).toEqual({ type: 'account', id: 'a2' });
  });

  it('breaks a tie of the moment by the id, whatever the order', () => {
    const list: Transaction[] = [
      { ...made('t2', '2026-03-01', '2026-03-01T08:00:00.000Z', null, 'a1'), card_id: 'k2' },
      made('t1', '2026-03-01', '2026-03-01T08:00:00.000Z', null, 'a2'),
    ];

    for (const order of permutations(list)) {
      expect(defaultPaymentSource(ACCOUNTS, CARDS, order)).toEqual({ type: 'account', id: 'a2' });
    }
  });

  it('is the first account when nothing was made yet, and nothing without accounts', () => {
    expect(defaultPaymentSource(ACCOUNTS, CARDS, [])).toEqual({ type: 'account', id: 'a1' });
    expect(defaultPaymentSource([], CARDS, [])).toBeNull();
  });
});
