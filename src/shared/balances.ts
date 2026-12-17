import { activeAccounts, type Account } from './accounts';
import { todayInTimeZone } from './date';
import { ADJUSTMENT_KIND, isCardPurchase, madeAt, type Transaction } from './transactions';

/**
 * What a transaction does to one account: negative when money leaves it, positive when it arrives. A card purchase
 * does nothing: the money leaves the account only when the invoice is paid (FIN-12, FIN-15).
 */
function effectOnAccount(transaction: Transaction, accountId: string): number {
  const { kind, amount_cents: amount } = transaction;
  if (isCardPurchase(transaction)) return 0;
  const leaves = kind !== 'income' && transaction.account_id === accountId;
  const arrives =
    (kind === 'income' && transaction.account_id === accountId) ||
    (kind === 'transfer' && transaction.to_account_id === accountId);
  return (arrives ? amount : 0) - (leaves ? amount : 0);
}

/** The part of an account a balance needs. */
type BalanceAccount = Pick<Account, 'id' | 'opening_balance_cents' | 'opening_date'>;

/** Where a record stands in time: its day, then when it was made, then its id so a tie never depends on input order. */
type Position = Pick<Transaction, 'date' | 'created_at' | 'confirmed_at' | 'id'>;

/** Whether `a` comes before `b`. A record does not come before itself. */
function comesBefore(a: Position, b: Position): boolean {
  if (a.date !== b.date) return a.date < b.date;
  if (madeAt(a) !== madeAt(b)) return madeAt(a) < madeAt(b);
  return a.id < b.id;
}

/** Whether a record exists for the balance of an account: confirmed, not deleted, and not from before the opening. */
function isInPlay(transaction: Transaction, openingDate: string): boolean {
  return (
    transaction.status === 'confirmed' &&
    (transaction.deleted_at ?? null) === null &&
    transaction.date >= openingDate
  );
}

/** The adjustment of the account that comes last among the records, if any. */
function lastAdjustment(accountId: string, records: readonly Transaction[]): Transaction | null {
  let last: Transaction | null = null;
  for (const record of records) {
    if (record.kind !== ADJUSTMENT_KIND || record.account_id !== accountId) continue;
    if (last === null || comesBefore(last, record)) last = record;
  }
  return last;
}

/**
 * Whether an adjustment was made after its day had ended, on the household's clock. The balance reported for a day
 * that is over already holds everything of that day, including what is only typed in later.
 */
function closesItsDay(adjustment: Transaction, timeZone: string): boolean {
  return adjustment.date < todayInTimeZone(new Date(adjustment.created_at), timeZone);
}

/**
 * The test for "is this movement already inside the balance the adjustment reported?". Built once per adjustment,
 * because reading the household's clock is the costly part.
 */
function insideOf(adjustment: Transaction, timeZone: string): (movement: Transaction) => boolean {
  return closesItsDay(adjustment, timeZone)
    ? (movement) => movement.date <= adjustment.date
    : (movement) => comesBefore(movement, adjustment);
}

/**
 * The balance of an account counting only the records given: the last adjustment among them (or the opening balance)
 * plus the movements that are not already inside it.
 */
function balanceFrom(
  account: BalanceAccount,
  records: readonly Transaction[],
  timeZone: string,
): number {
  const base = lastAdjustment(account.id, records);
  const start = base?.reported_balance_cents ?? account.opening_balance_cents;
  const isInside = base === null ? () => false : insideOf(base, timeZone);
  return records
    .filter((record) => record.kind !== ADJUSTMENT_KIND)
    .filter((record) => !isInside(record))
    .reduce((balance, record) => balance + effectOnAccount(record, account.id), start);
}

/** The records that exist for the balance of an account on a date. */
function recordsAsOf(
  account: BalanceAccount,
  transactions: readonly Transaction[],
  asOf: string,
): Transaction[] {
  return transactions.filter(
    (record) => isInPlay(record, account.opening_date) && record.date <= asOf,
  );
}

/**
 * The balance of an account on a date (FIN-01, FIN-08): the opening balance, which is the balance at the start of the
 * opening date, or the balance reported by the last adjustment, plus the confirmed movements after it up to `asOf`.
 */
export function accountBalanceCents(
  account: BalanceAccount,
  transactions: readonly Transaction[],
  asOf: string,
  timeZone: string,
): number {
  return balanceFrom(account, recordsAsOf(account, transactions, asOf), timeZone);
}

/** The adjustment each account is counting from on a date; accounts without one add nothing (FIN-08). */
export function effectiveAdjustments(
  accounts: readonly BalanceAccount[],
  transactions: readonly Transaction[],
  asOf: string,
): Transaction[] {
  return accounts.flatMap(
    (account) => lastAdjustment(account.id, recordsAsOf(account, transactions, asOf)) ?? [],
  );
}

/**
 * How far an adjustment moved the balance (FIN-08): what was reported minus what the app has for that point without
 * it. Spending after the adjustment does not change it; what it already holds does.
 */
export function adjustmentDifferenceCents(
  account: BalanceAccount,
  transactions: readonly Transaction[],
  adjustment: Transaction,
  timeZone: string,
): number {
  const isInside = insideOf(adjustment, timeZone);
  const held = transactions.filter(
    (record) =>
      isInPlay(record, account.opening_date) &&
      (record.kind === ADJUSTMENT_KIND ? comesBefore(record, adjustment) : isInside(record)),
  );
  return (adjustment.reported_balance_cents ?? 0) - balanceFrom(account, held, timeZone);
}

/** What the active accounts hold together on a date (FIN-01). */
export function totalBalanceCents(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
  asOf: string,
  timeZone: string,
): number {
  return activeAccounts(accounts).reduce(
    (total, account) => total + accountBalanceCents(account, transactions, asOf, timeZone),
    0,
  );
}
