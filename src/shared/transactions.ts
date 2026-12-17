/** The kinds of transaction the entry form offers (docs/04 › transactions). */
export const TRANSACTION_KINDS = ['expense', 'income', 'transfer'] as const;
export type EntryKind = (typeof TRANSACTION_KINDS)[number];

/** Paying (part of) a card invoice from an account: it leaves the account and is not an expense (FIN-15). */
export const CARD_PAYMENT_KIND = 'card_payment';

/** A check against the bank: "at the end of this day the account held this much". It moves no money (FIN-08). */
export const ADJUSTMENT_KIND = 'adjustment';

/** Every kind a stored transaction can have. */
export const STORED_TRANSACTION_KINDS = [
  ...TRANSACTION_KINDS,
  CARD_PAYMENT_KIND,
  ADJUSTMENT_KIND,
] as const;
export type TransactionKind = (typeof STORED_TRANSACTION_KINDS)[number];

/** Whether a transaction already happened (`confirmed`) or is only expected (`planned`, from phase 6). */
export type TransactionStatus = 'confirmed' | 'planned';

/** The columns of a transaction the screens and the balance read (docs/04 › transactions). */
export interface Transaction {
  id: string;
  kind: TransactionKind;
  /** Above zero; an adjustment keeps 0 here, only because the column is required, and it is never read. */
  amount_cents: number;
  /** The balance a person read at the bank; only an adjustment has it (FIN-08). */
  reported_balance_cents?: number | null;
  /** Calendar date `YYYY-MM-DD` of the purchase or movement. */
  date: string;
  /**
   * Where the money leaves (expense, transfer, card payment) or arrives (income). On a card purchase it is the card's
   * payment account at the time, kept only because the column is required: the purchase does not touch it.
   */
  account_id: string;
  /** Where a transfer arrives; null for the other kinds. */
  to_account_id: string | null;
  /** Required for an expense and an income; null for a transfer. */
  category_id: string | null;
  /** Who paid or received. */
  member_id: string;
  /** The card of a card purchase or of an invoice payment; null otherwise. */
  card_id?: string | null;
  /** The invoice (`YYYY-MM`, the month it is due) a card purchase or a payment belongs to. */
  invoice_month?: string | null;
  /** 1 when a person picked the invoice by hand, so a later date edit keeps it (FIN-11). */
  invoice_corrected?: 0 | 1;
  /** Shared by the installments of one purchase; null or absent on anything else (FIN-14). */
  installment_group_id?: string | null;
  /** Which installment this is, from 1. */
  installment_number?: number | null;
  /** How many installments the purchase was split in. */
  installment_count?: number | null;
  /** The recurring rule a transaction was generated from; null or absent on one a person typed (FIN-17). */
  recurring_rule_id?: string | null;
  description: string | null;
  status: TransactionStatus;
  /** JSON array of tag ids, as stored (FIN-07); read it with `parseTagIds`. */
  tag_ids?: string;
  created_at: string;
  /** When a planned transaction was marked as paid or received; null or absent on anything else (FIN-18). */
  confirmed_at?: string | null;
  deleted_at?: string | null;
}

/**
 * When a transaction became a real movement: a planned one is generated weeks before it is paid, so for it this is the
 * moment it was confirmed. It is what orders movements of the same day, among themselves and against an adjustment.
 */
export function madeAt(transaction: Pick<Transaction, 'created_at' | 'confirmed_at'>): string {
  return transaction.confirmed_at ?? transaction.created_at;
}

/** Newest first: by date, then by when it was made, then by id so the order never flickers. */
function newestFirst(a: Transaction, b: Transaction): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  if (madeAt(a) !== madeAt(b)) return madeAt(a) < madeAt(b) ? 1 : -1;
  return a.id < b.id ? -1 : 1;
}

/** The transactions that exist, the latest first (FIN-05). */
export function transactionsNewestFirst(transactions: readonly Transaction[]): Transaction[] {
  return transactions.filter((each) => (each.deleted_at ?? null) === null).sort(newestFirst);
}

/** The one made last first; the same moment is settled by the id, so the answer never depends on the input order. */
function madeLastFirst(a: Transaction, b: Transaction): number {
  if (madeAt(a) !== madeAt(b)) return madeAt(a) < madeAt(b) ? 1 : -1;
  return a.id < b.id ? -1 : 1;
}

/** Whether a transaction was paid with a card. */
export function isCardPurchase(transaction: Transaction): boolean {
  return transaction.kind === 'expense' && (transaction.card_id ?? null) !== null;
}

/**
 * The account the form offers first (FIN-02): the one of the expense or income made last, if it is still in use;
 * else the first account in use. A transfer, a card purchase and an invoice payment do not count, since their account
 * says little about daily spending.
 */
export function defaultAccountId(
  activeAccountIds: readonly string[],
  transactions: readonly Transaction[],
): string | null {
  const lastMade = transactions
    .filter(
      (each) =>
        (each.deleted_at ?? null) === null &&
        (each.kind === 'expense' || each.kind === 'income') &&
        !isCardPurchase(each),
    )
    .filter((each) => activeAccountIds.includes(each.account_id))
    .sort(madeLastFirst)[0];
  return lastMade?.account_id ?? activeAccountIds[0] ?? null;
}

/** What an expense is paid with: an account or a card. */
export interface PaymentSource {
  type: 'account' | 'card';
  id: string;
}

/**
 * What the expense form offers first as "Pago com" (FIN-11): the account or card of the expense made last, if it is
 * still in use; else the first account in use.
 */
export function defaultPaymentSource(
  activeAccountIds: readonly string[],
  activeCardIds: readonly string[],
  transactions: readonly Transaction[],
): PaymentSource | null {
  const lastExpense = transactions
    .filter((each) => (each.deleted_at ?? null) === null && each.kind === 'expense')
    .sort(madeLastFirst)
    .map((each): PaymentSource => {
      const cardId = each.card_id ?? null;
      return cardId === null
        ? { type: 'account', id: each.account_id }
        : { type: 'card', id: cardId };
    })
    .find((source) =>
      (source.type === 'card' ? activeCardIds : activeAccountIds).includes(source.id),
    );
  if (lastExpense) return lastExpense;
  const firstAccount = activeAccountIds[0];
  return firstAccount === undefined ? null : { type: 'account', id: firstAccount };
}
