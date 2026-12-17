import { installmentsAfter, type InstallmentPart } from '../../../shared/installments';
import { cleanName } from '../../../shared/names';
import {
  MAX_TAGS_PER_TRANSACTION,
  parseTagIds,
  tagColor,
  tagId,
  tagKey,
} from '../../../shared/tags';
import type { Transaction, TransactionKind } from '../../../shared/transactions';
import { db, syncedTables, type HomeHubDatabase } from '../../lib/db/database';
import { newId } from '../../lib/db/new-id';
import { deleteRecord, saveRecord, undoDelete } from '../../lib/db/outbox';

/** What the transaction form saves (FIN-02..04, FIN-07, FIN-11, FIN-15). */
export interface TransactionDraft {
  kind: TransactionKind;
  amount_cents: number;
  /** Only an adjustment has it: the balance read at the bank (FIN-08). */
  reported_balance_cents?: number;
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
  /** The names of the tags, as typed; the ones that do not exist yet are created with the transaction. */
  tag_names: string[];
  /** Ids the transaction already cites that the form does not show (archived or unknown tags); an edit keeps them. */
  kept_tag_ids: string[];
  /** Only on a new card purchase split in parts: what each installment has of its own (FIN-14). */
  installments?: InstallmentPart[];
}

/** How far an edit or a delete of an installment reaches (FIN-14). */
export type InstallmentScope = 'this' | 'following';

/**
 * Makes sure each named tag exists and is in use, and returns their ids in order (FIN-07). A new tag is saved with the
 * id of its key; one that is archived is brought back; one in use is left alone. They go to the outbox before the
 * transaction that cites them, which the server needs to accept it.
 */
async function ensureTags(
  householdId: string,
  names: readonly string[],
  now: Date,
  database: HomeHubDatabase,
): Promise<string[]> {
  const ids: string[] = [];
  for (const typed of names) {
    const name = cleanName(typed);
    const key = tagKey(name);
    const id = tagId(householdId, key);
    const existing = await database.tags.get(id);
    if (existing === undefined) {
      await saveRecord(
        'tags',
        { id, name, name_key: key, color: tagColor(key), archived_at: null },
        now,
        database,
      );
    } else if (existing.archived_at !== null && existing.archived_at !== undefined) {
      await saveRecord('tags', { id, archived_at: null }, now, database);
    }
    ids.push(id);
  }
  return ids;
}

/** Runs `write` with the ids of the draft's tags, all in one local transaction, so a half-saved one never reaches the outbox. */
export async function withTags(
  draft: TransactionDraft,
  householdId: string,
  now: Date,
  database: HomeHubDatabase,
  write: (tagIds: string) => Promise<void>,
): Promise<void> {
  await database.transaction(
    'rw',
    [database.tags, database.transactions, database.outbox],
    async () => {
      const shown = await ensureTags(householdId, draft.tag_names, now, database);
      const kept = draft.kept_tag_ids.filter((kept) => !shown.includes(kept));
      await write(JSON.stringify([...shown, ...kept].slice(0, MAX_TAGS_PER_TRANSACTION)));
    },
  );
}

/** The columns of the transaction table a draft fills, without what only guides the save. */
export function columnsOf(draft: TransactionDraft) {
  return {
    kind: draft.kind,
    amount_cents: draft.amount_cents,
    ...(draft.reported_balance_cents !== undefined && {
      reported_balance_cents: draft.reported_balance_cents,
    }),
    date: draft.date,
    account_id: draft.account_id,
    to_account_id: draft.to_account_id,
    category_id: draft.category_id,
    member_id: draft.member_id,
    description: draft.description,
    card_id: draft.card_id,
    invoice_month: draft.invoice_month,
    invoice_corrected: draft.invoice_corrected,
  };
}

/**
 * Creates a transaction, or one per installment of a purchase split in parts; it works offline and the balance follows
 * at once (FIN-02, FIN-03, FIN-04, FIN-14).
 */
export async function createTransaction(
  draft: TransactionDraft,
  householdId: string,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<void> {
  const groupId = newId(now);
  const parts = draft.installments?.map((part) => ({ ...part, installment_group_id: groupId }));
  await withTags(draft, householdId, now, database, async (tagIds) => {
    for (const part of parts ?? [{}]) {
      await saveRecord(
        'transactions',
        {
          id: newId(now),
          reported_balance_cents: null,
          notes: null,
          status: 'confirmed',
          ...columnsOf(draft),
          ...part,
          tag_ids: tagIds,
        },
        now,
        database,
      );
    }
  });
}

/** What an edit of "this and the following ones" may carry over: date, card and invoice belong to each installment. */
const SHARED_BY_INSTALLMENTS = ['amount_cents', 'category_id', 'member_id', 'description'] as const;

/** Whether two stored `tag_ids` cite the same tags: the form lists the ones it shows first, so the order says nothing. */
function sameTags(stored: string, edited: string): boolean {
  const before = new Set(parseTagIds(stored));
  const after = parseTagIds(edited);
  return before.size === after.length && after.every((id) => before.has(id));
}

/** The columns an edit changed, among the ones installments can share; what was left alone is not carried over. */
function changedSharedColumns(
  original: Transaction,
  draft: TransactionDraft,
  tagIds: string,
): Record<string, unknown> {
  const changed: Record<string, unknown> = Object.fromEntries(
    SHARED_BY_INSTALLMENTS.filter((column) => draft[column] !== original[column]).map((column) => [
      column,
      draft[column],
    ]),
  );
  if (!sameTags(original.tag_ids ?? '[]', tagIds)) changed.tag_ids = tagIds;
  return changed;
}

/**
 * Changes a transaction; its kind stays the same (FIN-05). With the scope `following`, what was changed is also written
 * on the later installments of the same purchase, which keep whatever else they have (FIN-14).
 */
export async function editTransaction(
  original: Transaction,
  draft: TransactionDraft,
  scope: InstallmentScope,
  householdId: string,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<void> {
  await withTags(draft, householdId, now, database, async (tagIds) => {
    await saveRecord(
      'transactions',
      { id: original.id, ...columnsOf(draft), tag_ids: tagIds },
      now,
      database,
    );
    if (scope !== 'following') return;
    const changed = changedSharedColumns(original, draft, tagIds);
    if (Object.keys(changed).length === 0) return;
    const stored = (await database.transactions.toArray()) as unknown as Transaction[];
    for (const later of installmentsAfter(original, stored)) {
      await saveRecord('transactions', { id: later.id, ...changed }, now, database);
    }
  });
}

/**
 * Deletes a transaction and, with the scope `following`, the later installments of its purchase, all held for the same
 * undo window; returns the ids of the deletes to undo (FIN-05, FIN-14).
 */
export async function removeTransaction(
  transaction: Transaction,
  scope: InstallmentScope,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<string[]> {
  return database.transaction('rw', [database.transactions, database.outbox], async () => {
    const stored = (await database.transactions.toArray()) as unknown as Transaction[];
    const later = scope === 'following' ? installmentsAfter(transaction, stored) : [];
    const mutationIds: string[] = [];
    for (const each of [transaction, ...later]) {
      const mutationId = await deleteRecord('transactions', each.id, now, database);
      if (mutationId !== null) mutationIds.push(mutationId);
    }
    return mutationIds;
  });
}

/** Undoes the deletes of one removal, all or none; false when the undo window has already ended. */
export async function restoreTransactions(
  mutationIds: readonly string[],
  now: Date,
  database: HomeHubDatabase = db,
): Promise<boolean> {
  return database.transaction('rw', [...syncedTables(database), database.outbox], async () => {
    let restored = false;
    for (const mutationId of mutationIds) {
      restored = (await undoDelete(mutationId, now, database)) || restored;
    }
    return restored;
  });
}
