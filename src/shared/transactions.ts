/** The kinds of transaction this version of the app creates (docs/04 › transactions). */
export const TRANSACTION_KINDS = ['expense', 'income', 'transfer'] as const;
export type TransactionKind = (typeof TRANSACTION_KINDS)[number];

/** Whether a transaction already happened (`confirmed`) or is only expected (`planned`, from phase 6). */
export type TransactionStatus = 'confirmed' | 'planned';

/** The columns of a transaction the screens and the balance read (docs/04 › transactions). */
export interface Transaction {
  id: string;
  kind: TransactionKind;
  amount_cents: number;
  /** Calendar date `YYYY-MM-DD` of the purchase or movement. */
  date: string;
  /** Where the money leaves (expense, transfer) or arrives (income). */
  account_id: string;
  /** Where a transfer arrives; null for the other kinds. */
  to_account_id: string | null;
  /** Required for an expense and an income; null for a transfer. */
  category_id: string | null;
  /** Who paid or received. */
  member_id: string;
  description: string | null;
  status: TransactionStatus;
  created_at: string;
  deleted_at?: string | null;
}

/** Newest first: by date, then by when it was made, then by id so the order never flickers. */
function newestFirst(a: Transaction, b: Transaction): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1;
  return a.id < b.id ? -1 : 1;
}

/** The transactions that exist, the latest first (FIN-05). */
export function transactionsNewestFirst(transactions: readonly Transaction[]): Transaction[] {
  return transactions.filter((each) => (each.deleted_at ?? null) === null).sort(newestFirst);
}

/** The one made last first; the same moment is settled by the id, so the answer never depends on the input order. */
function madeLastFirst(a: Transaction, b: Transaction): number {
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1;
  return a.id < b.id ? -1 : 1;
}

/**
 * The account the form offers first (FIN-02): the one of the expense or income made last, if it is still in use;
 * else the first account in use. A transfer does not count, since its origin says little about daily spending.
 */
export function defaultAccountId(
  activeAccountIds: readonly string[],
  transactions: readonly Transaction[],
): string | null {
  const lastMade = transactions
    .filter((each) => (each.deleted_at ?? null) === null && each.kind !== 'transfer')
    .filter((each) => activeAccountIds.includes(each.account_id))
    .sort(madeLastFirst)[0];
  return lastMade?.account_id ?? activeAccountIds[0] ?? null;
}
