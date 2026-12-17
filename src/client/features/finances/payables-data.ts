import { db, type HomeHubDatabase } from '../../lib/db/database';
import { saveRecord } from '../../lib/db/outbox';
import { columnsOf, withTags, type TransactionDraft } from './transactions-data';

/**
 * Turns a planned expense or income into a real transaction, with what was actually paid or received (FIN-18, FIN-19).
 * It is the same record, so two phones confirming the same month end up with one. False when it is no longer planned
 * here (already confirmed or skipped), and nothing is written.
 */
export async function confirmPlanned(
  id: string,
  draft: TransactionDraft,
  householdId: string,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<boolean> {
  let confirmed = false;
  await withTags(draft, householdId, now, database, async (tagIds) => {
    const stored = await database.transactions.get(id);
    if (stored?.status !== 'planned' || (stored.deleted_at ?? null) !== null) return;
    await saveRecord(
      'transactions',
      {
        id,
        ...columnsOf(draft),
        tag_ids: tagIds,
        status: 'confirmed',
        confirmed_at: now.toISOString(),
      },
      now,
      database,
    );
    confirmed = true;
  });
  return confirmed;
}
