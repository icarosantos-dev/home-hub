import { describe, expect, it } from 'vitest';
import type { Account } from './accounts';
import {
  accountBalanceCents as balanceIn,
  adjustmentDifferenceCents as differenceIn,
  effectiveAdjustments,
  totalBalanceCents as totalIn,
} from './balances';
import { defaultAccountId, defaultPaymentSource, type Transaction } from './transactions';

const CHECKING: Account = {
  id: 'a1',
  name: 'Corrente',
  type: 'checking',
  opening_balance_cents: 100_000,
  opening_date: '2026-03-10',
  sort_order: 0,
  archived_at: null,
};
const SAVINGS: Account = { ...CHECKING, id: 'a2', name: 'Poupança', opening_balance_cents: 50_000 };

/** A confirmed transaction of the household, overridable per case. */
function transaction(overrides: Partial<Transaction>): Transaction {
  return {
    id: 't',
    kind: 'expense',
    amount_cents: 1_000,
    date: '2026-03-15',
    account_id: 'a1',
    to_account_id: null,
    category_id: 'c1',
    member_id: 'u1',
    description: null,
    status: 'confirmed',
    created_at: '2026-03-15T10:00:00.000Z',
    deleted_at: null,
    ...overrides,
  };
}

const TODAY = '2026-03-31';
const ZONE = 'America/Sao_Paulo';

/** The functions under test, in the household's time zone. */
const accountBalanceCents = (account: Account, records: readonly Transaction[], asOf: string) =>
  balanceIn(account, records, asOf, ZONE);
const totalBalanceCents = (accounts: Account[], records: readonly Transaction[], asOf: string) =>
  totalIn(accounts, records, asOf, ZONE);
const adjustmentDifferenceCents = (
  account: Account,
  records: readonly Transaction[],
  of: Transaction,
) => differenceIn(account, records, of, ZONE);

describe('account balance (FIN-01, FIN-02, FIN-03, FIN-04)', () => {
  it('FIN-01: with no movements it is the opening balance', () => {
    expect(accountBalanceCents(CHECKING, [], TODAY)).toBe(100_000);
  });

  it('FIN-02: an expense takes from the account it was paid from', () => {
    const expense = transaction({ kind: 'expense', amount_cents: 2_500 });

    expect(accountBalanceCents(CHECKING, [expense], TODAY)).toBe(97_500);
  });

  it('FIN-03: an income adds to the account that received it', () => {
    const income = transaction({ kind: 'income', amount_cents: 300_000 });

    expect(accountBalanceCents(CHECKING, [income], TODAY)).toBe(400_000);
  });

  it('FIN-04: a transfer takes from the origin and adds to the destination, once each', () => {
    const transfer = transaction({
      kind: 'transfer',
      amount_cents: 20_000,
      account_id: 'a1',
      to_account_id: 'a2',
      category_id: null,
    });

    expect(accountBalanceCents(CHECKING, [transfer], TODAY)).toBe(80_000);
    expect(accountBalanceCents(SAVINGS, [transfer], TODAY)).toBe(70_000);
  });

  it('FIN-03: an income into another account does not change this one', () => {
    const income = transaction({ kind: 'income', account_id: 'a2', amount_cents: 700 });

    expect(accountBalanceCents(CHECKING, [income], TODAY)).toBe(100_000);
    expect(accountBalanceCents(SAVINGS, [income], TODAY)).toBe(50_700);
  });

  it('FIN-04: a transfer between two other accounts does not change this one', () => {
    const transfer = transaction({
      kind: 'transfer',
      account_id: 'a2',
      to_account_id: 'a3',
      category_id: null,
    });

    expect(accountBalanceCents(CHECKING, [transfer], TODAY)).toBe(100_000);
  });

  it('FIN-04: a transfer into the account adds to it even when the transfer is the only movement', () => {
    const transfer = transaction({
      kind: 'transfer',
      account_id: 'a2',
      to_account_id: 'a1',
      amount_cents: 300,
      category_id: null,
    });

    expect(accountBalanceCents(CHECKING, [transfer], TODAY)).toBe(100_300);
  });

  it('FIN-01: ignores what belongs to other accounts', () => {
    const other = transaction({ kind: 'expense', account_id: 'a2' });

    expect(accountBalanceCents(CHECKING, [other], TODAY)).toBe(100_000);
  });

  it('FIN-01: the opening balance is the balance at the start of its date, so that day already counts', () => {
    const onTheDay = transaction({ date: '2026-03-10', amount_cents: 400 });

    expect(accountBalanceCents(CHECKING, [onTheDay], TODAY)).toBe(99_600);
  });

  it('FIN-01: a movement before the opening date is already inside the opening balance', () => {
    const before = transaction({ date: '2026-03-09', amount_cents: 400 });

    expect(accountBalanceCents(CHECKING, [before], TODAY)).toBe(100_000);
  });

  it('FIN-01: the balance is as of a date, so a later movement does not count yet', () => {
    const later = transaction({ date: '2026-04-01', amount_cents: 400 });
    const today = transaction({ id: 't2', date: TODAY, amount_cents: 100 });

    expect(accountBalanceCents(CHECKING, [later, today], TODAY)).toBe(99_900);
    expect(accountBalanceCents(CHECKING, [later, today], '2026-04-01')).toBe(99_500);
  });

  it('FIN-05: a deleted transaction no longer counts', () => {
    const deleted = transaction({ deleted_at: '2026-03-16T10:00:00.000Z' });

    expect(accountBalanceCents(CHECKING, [deleted], TODAY)).toBe(100_000);
  });

  it('FIN-01: only confirmed movements count', () => {
    const planned = transaction({ status: 'planned' });

    expect(accountBalanceCents(CHECKING, [planned], TODAY)).toBe(100_000);
  });

  it('FIN-01: a negative opening balance goes further down with an expense', () => {
    const overdrawn = { ...CHECKING, opening_balance_cents: -5_000 };

    expect(accountBalanceCents(overdrawn, [transaction({ amount_cents: 1_000 })], TODAY)).toBe(
      -6_000,
    );
  });
});

describe('total of the accounts (FIN-01)', () => {
  it('adds the balance of the active accounts, with their movements', () => {
    const expense = transaction({ amount_cents: 1_000 });

    expect(totalBalanceCents([CHECKING, SAVINGS], [expense], TODAY)).toBe(149_000);
    expect(totalBalanceCents([], [], TODAY)).toBe(0);
  });

  it('leaves out archived and deleted accounts', () => {
    const archived = { ...SAVINGS, archived_at: '2026-03-20T00:00:00.000Z' };
    const deleted = { ...SAVINGS, id: 'a3', deleted_at: '2026-03-20T00:00:00.000Z' };

    expect(totalBalanceCents([CHECKING, archived, deleted], [], TODAY)).toBe(100_000);
  });

  it('FIN-04: money moved to an archived account leaves the total, like the rest of that account', () => {
    const archived = { ...SAVINGS, archived_at: '2026-03-20T00:00:00.000Z' };
    const transfer = transaction({
      kind: 'transfer',
      account_id: 'a1',
      to_account_id: 'a2',
      amount_cents: 20_000,
      category_id: null,
    });

    expect(totalBalanceCents([CHECKING, archived], [transfer], TODAY)).toBe(80_000);
  });

  it('FIN-04: a transfer between two active accounts leaves the total unchanged', () => {
    const transfer = transaction({
      kind: 'transfer',
      account_id: 'a1',
      to_account_id: 'a2',
      category_id: null,
    });

    expect(totalBalanceCents([CHECKING, SAVINGS], [transfer], TODAY)).toBe(150_000);
  });
});

describe('card purchases and invoice payments in the balance (FIN-12, FIN-15)', () => {
  it('FIN-12: a card purchase does not change the balance of any account', () => {
    const purchase = transaction({ card_id: 'k1', invoice_month: '2026-04', amount_cents: 7_000 });

    expect(accountBalanceCents(CHECKING, [purchase], TODAY)).toBe(100_000);
    expect(totalBalanceCents([CHECKING, SAVINGS], [purchase], TODAY)).toBe(150_000);
  });

  it('FIN-15: an invoice payment leaves the account it was paid from', () => {
    const payment = transaction({
      kind: 'card_payment',
      card_id: 'k1',
      invoice_month: '2026-04',
      category_id: null,
      amount_cents: 7_000,
    });

    expect(accountBalanceCents(CHECKING, [payment], TODAY)).toBe(93_000);
    expect(accountBalanceCents(SAVINGS, [payment], TODAY)).toBe(50_000);
    expect(totalBalanceCents([CHECKING, SAVINGS], [payment], TODAY)).toBe(143_000);
  });

  it('FIN-15: a deleted invoice payment is not counted', () => {
    const payment = transaction({
      kind: 'card_payment',
      card_id: 'k1',
      invoice_month: '2026-04',
      category_id: null,
      deleted_at: '2026-03-20T00:00:00.000Z',
    });

    expect(accountBalanceCents(CHECKING, [payment], TODAY)).toBe(100_000);
  });
});

const NOON = '2026-03-15T12:00:00.000Z';
const BEFORE_NOON = '2026-03-15T09:00:00.000Z';
const AFTER_NOON = '2026-03-15T15:00:00.000Z';

/** An adjustment of the checking account, made at noon of the 15th unless overridden. */
function adjustment(overrides: Partial<Transaction> = {}): Transaction {
  return transaction({
    id: 'adj',
    kind: 'adjustment',
    amount_cents: 0,
    reported_balance_cents: 80_000,
    category_id: null,
    created_at: NOON,
    ...overrides,
  });
}

/** The balance of the checking account at the end of the month, with these records. */
const balanceWith = (...records: Transaction[]) => accountBalanceCents(CHECKING, records, TODAY);

describe('FIN-08: balance with adjustments', () => {
  it('starts again from the reported balance', () => {
    expect(balanceWith(adjustment())).toBe(80_000);
  });

  it('accepts zero and a negative reported balance', () => {
    expect(balanceWith(adjustment({ reported_balance_cents: 0 }))).toBe(0);
    expect(balanceWith(adjustment({ reported_balance_cents: -2_500 }))).toBe(-2_500);
  });

  it('counts an expense of the same day made after the adjustment', () => {
    expect(balanceWith(adjustment(), transaction({ created_at: AFTER_NOON }))).toBe(79_000);
  });

  it('does not count an expense of the same day made before the adjustment', () => {
    expect(balanceWith(adjustment(), transaction({ created_at: BEFORE_NOON }))).toBe(80_000);
  });

  it('does not count an expense of an earlier date that the other phone syncs afterwards', () => {
    const late = transaction({ date: '2026-03-14', created_at: AFTER_NOON });

    expect(balanceWith(adjustment(), late)).toBe(80_000);
  });

  it('counts an expense of a later date, even one made before the adjustment', () => {
    const next = transaction({ date: '2026-03-16', created_at: BEFORE_NOON });

    expect(balanceWith(adjustment(), next)).toBe(79_000);
  });

  it('settles a movement made at the very same moment by the id', () => {
    expect(balanceWith(adjustment(), transaction({ id: 'zzz', created_at: NOON }))).toBe(79_000);
    expect(balanceWith(adjustment(), transaction({ id: 'aaa', created_at: NOON }))).toBe(80_000);
  });

  it('counts a transfer into the account only when it was made after the adjustment', () => {
    const transfer = { kind: 'transfer', account_id: 'a2', to_account_id: 'a1' } as const;

    expect(balanceWith(adjustment(), transaction({ ...transfer, created_at: AFTER_NOON }))).toBe(
      81_000,
    );
    expect(balanceWith(adjustment(), transaction({ ...transfer, created_at: BEFORE_NOON }))).toBe(
      80_000,
    );
  });

  it('uses the one made last of two adjustments of the same day, whatever the input order', () => {
    const second = adjustment({
      id: 'adj2',
      reported_balance_cents: 70_000,
      created_at: AFTER_NOON,
    });

    expect(balanceWith(adjustment(), second)).toBe(70_000);
    expect(balanceWith(second, adjustment())).toBe(70_000);
  });

  it('uses the one of the later date, even if it was made first', () => {
    const later = adjustment({
      id: 'adj2',
      date: '2026-03-20',
      reported_balance_cents: 60_000,
      created_at: BEFORE_NOON,
    });

    expect(balanceWith(later, adjustment())).toBe(60_000);
  });

  it('goes back to the previous adjustment, or to the opening balance, when one is deleted', () => {
    const deleted = adjustment({
      id: 'adj2',
      reported_balance_cents: 70_000,
      created_at: AFTER_NOON,
      deleted_at: AFTER_NOON,
    });

    expect(balanceWith(adjustment(), deleted)).toBe(80_000);
    expect(balanceWith(deleted)).toBe(100_000);
  });

  it('ignores the adjustment of another account', () => {
    expect(balanceWith(adjustment({ account_id: 'a2' }))).toBe(100_000);
  });

  it('ignores an adjustment whose date has not arrived, and counts it on its day', () => {
    const future = adjustment({ date: '2026-04-01' });

    expect(balanceWith(future)).toBe(100_000);
    expect(accountBalanceCents(CHECKING, [future], '2026-04-01')).toBe(80_000);
  });

  it('ignores an adjustment dated before the opening of the account', () => {
    expect(balanceWith(adjustment({ date: '2026-03-09' }))).toBe(100_000);
  });

  it('ignores an adjustment that is not confirmed', () => {
    expect(balanceWith(adjustment({ status: 'planned' }))).toBe(100_000);
  });

  it('keeps the balance when an expense of the same day made before the adjustment is edited', () => {
    const edited = transaction({ amount_cents: 9_999, created_at: BEFORE_NOON });

    expect(balanceWith(adjustment(), edited)).toBe(80_000);
  });

  it('enters the total of the accounts', () => {
    expect(totalBalanceCents([CHECKING, SAVINGS], [adjustment()], TODAY)).toBe(130_000);
  });

  it('is never what the forms offer first as the account or the payment', () => {
    const records = [adjustment({ account_id: 'a2' })];

    expect(defaultAccountId(['a1', 'a2'], records)).toBe('a1');
    expect(defaultPaymentSource(['a1', 'a2'], [], records)).toEqual({ type: 'account', id: 'a1' });
  });
});

describe('FIN-08: difference of an adjustment', () => {
  it('is the reported balance minus what the app had', () => {
    expect(adjustmentDifferenceCents(CHECKING, [adjustment()], adjustment())).toBe(-20_000);
  });

  it('counts what the app had then: movements of the day made before it', () => {
    const before = transaction({ created_at: BEFORE_NOON });

    expect(adjustmentDifferenceCents(CHECKING, [before, adjustment()], adjustment())).toBe(-19_000);
  });

  it('does not change with what is spent afterwards', () => {
    const after = transaction({ created_at: AFTER_NOON });
    const nextDay = transaction({ id: 't2', date: '2026-03-16', created_at: BEFORE_NOON });

    expect(adjustmentDifferenceCents(CHECKING, [adjustment(), after, nextDay], adjustment())).toBe(
      -20_000,
    );
  });

  it('is measured from the previous adjustment when there is one', () => {
    const second = adjustment({
      id: 'adj2',
      reported_balance_cents: 85_000,
      created_at: AFTER_NOON,
    });

    expect(adjustmentDifferenceCents(CHECKING, [adjustment(), second], second)).toBe(5_000);
  });
});

describe('FIN-08: an adjustment of a day that was already over when it was made', () => {
  /** Made on the 16th, saying what the account held at the end of the 15th. */
  const ofYesterday = adjustment({ created_at: '2026-03-16T13:00:00.000Z' });

  it('already includes an expense of that day entered afterwards', () => {
    const forgotten = transaction({ created_at: '2026-03-16T14:00:00.000Z' });

    expect(balanceWith(ofYesterday, forgotten)).toBe(80_000);
  });

  it('does not include an expense of the next day', () => {
    const next = transaction({ date: '2026-03-16', created_at: '2026-03-16T14:00:00.000Z' });

    expect(balanceWith(ofYesterday, next)).toBe(79_000);
  });

  it('measures its difference against the whole of that day', () => {
    const forgotten = transaction({ created_at: '2026-03-16T14:00:00.000Z' });

    expect(adjustmentDifferenceCents(CHECKING, [ofYesterday, forgotten], ofYesterday)).toBe(
      -19_000,
    );
  });

  it('judges "already over" by the household clock, not by UTC', () => {
    // 23:30 of the 15th in São Paulo is already the 16th in UTC: the day was not over yet.
    const lateThatNight = adjustment({ created_at: '2026-03-16T02:30:00.000Z' });
    const after = transaction({ created_at: '2026-03-16T02:45:00.000Z' });

    expect(balanceWith(lateThatNight, after)).toBe(79_000);
  });
});

describe('FIN-08: the adjustment each account is counting from', () => {
  it('is the last one in play per account, up to the date asked', () => {
    const newer = adjustment({ id: 'adj2', created_at: AFTER_NOON });
    const future = adjustment({ id: 'adj3', date: '2026-04-02' });
    const deleted = adjustment({ id: 'adj4', created_at: AFTER_NOON, deleted_at: AFTER_NOON });
    const savings = adjustment({ id: 'adj5', account_id: 'a2' });

    const found = effectiveAdjustments(
      [CHECKING, SAVINGS],
      [adjustment(), newer, future, deleted, savings, transaction({})],
      TODAY,
    );

    expect(found.map((each) => each.id)).toEqual(['adj2', 'adj5']);
  });

  it('is none for an account without adjustments', () => {
    expect(effectiveAdjustments([CHECKING], [transaction({})], TODAY)).toEqual([]);
  });
});
