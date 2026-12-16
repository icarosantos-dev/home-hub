import { activeAccounts, type Account } from './accounts';
import { ADJUSTMENT_KIND, isCardPurchase, type Transaction } from './transactions';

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
type Position = Pick<Transaction, 'date' | 'created_at' | 'id'>;

/** Whether `a` comes before `b`. A record does not come before itself. */
function comesBefore(a: Position, b: Position): boolean {
  if (a.date !== b.date) return a.date < b.date;
  if (a.created_at !== b.created_at) return a.created_at < b.created_at;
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
 * The balance of an account counting only the records given: the last adjustment among them (or the opening balance)
 * plus the movements that come after it. What came before an adjustment is already inside the reported balance.
 */
function balanceFrom(account: BalanceAccount, records: readonly Transaction[]): number {
  const base = lastAdjustment(account.id, records);
  const start = base?.reported_balance_cents ?? account.opening_balance_cents;
  return records
    .filter((record) => record.kind !== ADJUSTMENT_KIND)
    .filter((record) => base === null || comesBefore(base, record))
    .reduce((balance, record) => balance + effectOnAccount(record, account.id), start);
}

/**
 * The balance of an account on a date (FIN-01, FIN-08): the opening balance, which is the balance at the start of the
 * opening date, or the balance reported by the last adjustment, plus the confirmed movements after it up to `asOf`.
 */
export function accountBalanceCents(
  account: BalanceAccount,
  transactions: readonly Transaction[],
  asOf: string,
): number {
  const records = transactions.filter(
    (record) => isInPlay(record, account.opening_date) && record.date <= asOf,
  );
  return balanceFrom(account, records);
}

/**
 * How far an adjustment moved the balance (FIN-08): what was reported minus what the app had at that point. It is
 * measured up to the adjustment itself, so spending afterwards does not change it.
 */
export function adjustmentDifferenceCents(
  account: BalanceAccount,
  transactions: readonly Transaction[],
  adjustment: Transaction,
): number {
  const earlier = transactions.filter(
    (record) => isInPlay(record, account.opening_date) && comesBefore(record, adjustment),
  );
  return (adjustment.reported_balance_cents ?? 0) - balanceFrom(account, earlier);
}

/** What the active accounts hold together on a date (FIN-01). */
export function totalBalanceCents(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
  asOf: string,
): number {
  return activeAccounts(accounts).reduce(
    (total, account) => total + accountBalanceCents(account, transactions, asOf),
    0,
  );
}
