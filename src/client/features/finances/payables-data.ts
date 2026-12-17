import type { Transaction } from '../../../shared/transactions';
import { db, type HomeHubDatabase } from '../../lib/db/database';
import { saveRecord } from '../../lib/db/outbox';
import { columnsOf, removeTransaction, withTags, type TransactionDraft } from './transactions-data';

/** The transaction if it is still planned on this device, or null when it was confirmed or skipped. */
async function stillPlanned(id: string, database: HomeHubDatabase): Promise<Transaction | null> {
  const stored = (await database.transactions.get(id)) as unknown as Transaction | undefined;
  if (stored?.status !== 'planned' || (stored.deleted_at ?? null) !== null) return null;
  return stored;
}

/**
 * Turns a planned expense or income into a real transaction, with what was actually paid or received (FIN-18, FIN-19).
 * It is the same record, so two phones confirming the same month end up with one. False when it is no longer planned
 * here (already confirmed or skipped), and nothing is written, tags included.
 */
export async function confirmPlanned(
  id: string,
  draft: TransactionDraft,
  householdId: string,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<boolean> {
  return database.transaction(
    'rw',
    [database.tags, database.transactions, database.outbox],
    async () => {
      if ((await stillPlanned(id, database)) === null) return false;
      await withTags(draft, householdId, now, database, async (tagIds) => {
        const confirmation = { status: 'confirmed', confirmed_at: now.toISOString() };
        await saveRecord(
          'transactions',
          { id, ...columnsOf(draft), tag_ids: tagIds, ...confirmation },
          now,
          database,
        );
      });
      return true;
    },
  );
}

/**
 * Skips a planned month, deleting it; returns the ids of the deletes to undo. Nothing is deleted when it is no longer
 * planned: what the other phone paid while this one had the month open must stay (FIN-18).
 */
export async function skipPlanned(
  id: string,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<string[]> {
  return database.transaction('rw', [database.transactions, database.outbox], async () => {
    const planned = await stillPlanned(id, database);
    return planned === null ? [] : removeTransaction(planned, 'this', now, database);
  });
}
