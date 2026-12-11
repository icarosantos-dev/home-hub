import type { TransactionKind } from '../../../shared/transactions';
import { db } from '../../lib/db/database';
import { newId } from '../../lib/db/new-id';
import { deleteRecord, saveRecord } from '../../lib/db/outbox';

/** What the transaction form saves (FIN-02..04, FIN-11, FIN-15). */
export interface TransactionDraft {
  kind: TransactionKind;
  amount_cents: number;
  date: string;
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  member_id: string;
  description: string | null;
  /** The card of a card purchase or of an invoice payment; null otherwise. */
  card_id: string | null;
  /** The invoice the purchase or payment belongs to; null without a card. */
  invoice_month: string | null;
  /** 1 when a person picked the invoice by hand, so a later date edit keeps it. */
  invoice_corrected: 0 | 1;
}

/** Creates a transaction; it works offline and the balance follows at once (FIN-02, FIN-03, FIN-04). */
export async function createTransaction(draft: TransactionDraft, now: Date): Promise<void> {
  await saveRecord(
    'transactions',
    {
      id: newId(now),
      ...draft,
      reported_balance_cents: null,
      tag_ids: '[]',
      notes: null,
      status: 'confirmed',
    },
    now,
  );
}

/** Changes a transaction; its kind stays the same (FIN-05). */
export async function editTransaction(
  transactionId: string,
  draft: TransactionDraft,
  now: Date,
): Promise<void> {
  await saveRecord('transactions', { id: transactionId, ...draft }, now);
}

/** Deletes a transaction, held for the undo window; returns the id of the delete to undo (FIN-05). */
export async function removeTransaction(transactionId: string, now: Date): Promise<string | null> {
  return deleteRecord('transactions', transactionId, now, db);
}
