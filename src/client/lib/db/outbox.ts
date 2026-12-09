import { SYNC_UPSERT_FIELDS } from '../../../shared/schemas/sync';
import { nextClientUpdatedAt } from '../../../shared/sync-clock';
import { UNDO_WINDOW_MS } from '../../../shared/sync-limits';
import { db, recordsOf, type LocalRecord, type SyncTableName } from './database';

/** Keeps only the columns a client owns, which are the ones that travel in an upsert (SEG-06). */
function ownedColumns(table: SyncTableName, record: LocalRecord): Record<string, unknown> {
  const picked = SYNC_UPSERT_FIELDS[table].filter((field) => record[field] !== undefined);
  return Object.fromEntries(picked.map((field) => [field, record[field]]));
}

/**
 * Saves an edit: the local record and its mutation are written in one local transaction, so the screen updates
 * at once and the change is never lost, online or not (SYNC-01, COMP-09).
 */
export async function saveRecord(
  table: SyncTableName,
  fields: { id: string } & Record<string, unknown>,
  now: Date,
): Promise<void> {
  await db.transaction('rw', [recordsOf(table), db.outbox], async () => {
    const existing = await recordsOf(table).get(fields.id);
    const record: LocalRecord = {
      created_at: now.toISOString(),
      ...existing,
      ...fields,
      client_updated_at: nextClientUpdatedAt(now, existing?.client_updated_at),
    };
    await recordsOf(table).put(record);
    await db.outbox.add({
      id: crypto.randomUUID(),
      table,
      op: 'upsert',
      recordId: record.id,
      record: ownedColumns(table, record),
      holdUntil: null,
    });
  });
}

/**
 * Deletes a record: it disappears from the screen now, and the delete waits in the queue for the undo window,
 * so undoing never depends on reverting something already on the server. Returns the mutation id, or null when
 * the device does not have the record.
 */
export async function deleteRecord(
  table: SyncTableName,
  recordId: string,
  now: Date,
): Promise<string | null> {
  return db.transaction('rw', [recordsOf(table), db.outbox], async () => {
    const existing = await recordsOf(table).get(recordId);
    if (existing === undefined) return null;
    const mutationId = crypto.randomUUID();
    await recordsOf(table).put({ ...existing, deleted_at: now.toISOString() });
    await db.outbox.add({
      id: mutationId,
      table,
      op: 'delete',
      recordId,
      holdUntil: now.getTime() + UNDO_WINDOW_MS,
    });
    return mutationId;
  });
}

/** Undoes a held delete: only possible while it is still in the queue and the window is open. */
export async function undoDelete(mutationId: string, now: Date): Promise<boolean> {
  return db.transaction('rw', [db.shopping_lists, db.shopping_items, db.outbox], async () => {
    const entry = await db.outbox.where('id').equals(mutationId).first();
    const open = entry?.op === 'delete' && (entry.holdUntil ?? 0) > now.getTime();
    if (entry === undefined || !open) return false;
    await db.outbox.delete(entry.seq as number);
    const record = await recordsOf(entry.table).get(entry.recordId);
    if (record !== undefined) await recordsOf(entry.table).put({ ...record, deleted_at: null });
    return true;
  });
}

/** How many changes still wait to be sent or dismissed; logout and another user's login depend on it (AUTH-03). */
export async function pendingCount(): Promise<{ queued: number; unsent: number; total: number }> {
  const [queued, unsent] = await Promise.all([db.outbox.count(), db.unsent.count()]);
  return { queued, unsent, total: queued + unsent };
}
