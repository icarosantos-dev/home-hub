import { cleanName } from '../../../shared/names';
import { MAX_TAGS_PER_TRANSACTION, tagColor, tagId, tagKey } from '../../../shared/tags';
import type { TransactionKind } from '../../../shared/transactions';
import { db, type HomeHubDatabase } from '../../lib/db/database';
import { newId } from '../../lib/db/new-id';
import { deleteRecord, saveRecord } from '../../lib/db/outbox';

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
}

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

/** Saves a transaction and its tags in one local transaction, so a half-saved one never reaches the outbox. */
async function saveWithTags(
  id: string,
  extra: Record<string, unknown>,
  draft: TransactionDraft,
  householdId: string,
  now: Date,
  database: HomeHubDatabase,
): Promise<void> {
  const { tag_names: tagNames, kept_tag_ids: keptTagIds, ...columns } = draft;
  await database.transaction(
    'rw',
    [database.tags, database.transactions, database.outbox],
    async () => {
      const shown = await ensureTags(householdId, tagNames, now, database);
      const kept = keptTagIds.filter((kept) => !shown.includes(kept));
      const tagIds = [...shown, ...kept].slice(0, MAX_TAGS_PER_TRANSACTION);
      await saveRecord(
        'transactions',
        { id, ...extra, ...columns, tag_ids: JSON.stringify(tagIds) },
        now,
        database,
      );
    },
  );
}

/** Creates a transaction; it works offline and the balance follows at once (FIN-02, FIN-03, FIN-04). */
export async function createTransaction(
  draft: TransactionDraft,
  householdId: string,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<void> {
  const extra = { reported_balance_cents: null, notes: null, status: 'confirmed' };
  await saveWithTags(newId(now), extra, draft, householdId, now, database);
}

/** Changes a transaction; its kind stays the same (FIN-05). */
export async function editTransaction(
  transactionId: string,
  draft: TransactionDraft,
  householdId: string,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<void> {
  await saveWithTags(transactionId, {}, draft, householdId, now, database);
}

/** Deletes a transaction, held for the undo window; returns the id of the delete to undo (FIN-05). */
export async function removeTransaction(transactionId: string, now: Date): Promise<string | null> {
  return deleteRecord('transactions', transactionId, now, db);
}
