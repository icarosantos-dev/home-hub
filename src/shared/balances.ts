import { activeAccounts, type Account } from './accounts';
import type { Transaction } from './transactions';

/** What a transaction does to one account: negative when money leaves it, positive when it arrives. */
function effectOnAccount(transaction: Transaction, accountId: string): number {
  const amount = transaction.amount_cents;
  if (transaction.kind === 'income') return transaction.account_id === accountId ? amount : 0;
  if (transaction.kind === 'expense') return transaction.account_id === accountId ? -amount : 0;
  if (transaction.account_id === accountId) return -amount;
  return transaction.to_account_id === accountId ? amount : 0;
}

/** Whether a transaction counts toward a balance as of a date: confirmed, not deleted, and already happened. */
function countsAsOf(transaction: Transaction, openingDate: string, asOf: string): boolean {
  return (
    transaction.status === 'confirmed' &&
    (transaction.deleted_at ?? null) === null &&
    transaction.date >= openingDate &&
    transaction.date <= asOf
  );
}

/**
 * The balance of an account on a date (FIN-01): the opening balance, which is the balance at the start of the
 * opening date, plus every confirmed movement from that date up to `asOf`. Adjustments (FIN-08) enter here later.
 */
export function accountBalanceCents(
  account: Pick<Account, 'id' | 'opening_balance_cents' | 'opening_date'>,
  transactions: readonly Transaction[],
  asOf: string,
): number {
  return transactions
    .filter((transaction) => countsAsOf(transaction, account.opening_date, asOf))
    .reduce(
      (balance, transaction) => balance + effectOnAccount(transaction, account.id),
      account.opening_balance_cents,
    );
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
