import { activeAccounts, type Account } from './accounts';
import { isCardPurchase, type Transaction } from './transactions';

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
