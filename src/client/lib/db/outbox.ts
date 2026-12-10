import { SYNC_UPSERT_FIELDS } from '../../../shared/schemas/sync';
import { nextClientUpdatedAt } from '../../../shared/sync-clock';
import { UNDO_WINDOW_MS } from '../../../shared/sync-limits';
import {
  db,
  recordsOf,
  syncedTables,
  type HomeHubDatabase,
  type LocalRecord,
  type SyncTableName,
} from './database';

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
  database: HomeHubDatabase = db,
): Promise<void> {
  const records = recordsOf(table, database);
  await database.transaction('rw', [records, database.outbox], async () => {
    const existing = await records.get(fields.id);
    const record: LocalRecord = {
      created_at: now.toISOString(),
      ...existing,
      ...fields,
      client_updated_at: nextClientUpdatedAt(now, existing?.client_updated_at),
    };
    await records.put(record);
    await database.outbox.add({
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
 * Creates a record the app makes on its own (like the fixed shopping lists) unless the device already has it.
 * It carries a fixed old `client_updated_at`, so an edit made by a person, here or on another phone, always wins.
 * One the server refused is not made again while it waits in the not-sent list, or it would be resent forever.
 * Returns whether it was created.
 */
export async function saveGeneratedRecord(
  table: SyncTableName,
  fields: { id: string } & Record<string, unknown>,
  now: Date,
  clientUpdatedAt: string,
  database: HomeHubDatabase = db,
): Promise<boolean> {
  const records = recordsOf(table, database);
  const { outbox, unsent } = database;
  return database.transaction('rw', [records, outbox, unsent], async () => {
    if ((await records.get(fields.id)) !== undefined) return false;
    if ((await unsent.filter((entry) => entry.recordId === fields.id).count()) > 0) return false;
    const record: LocalRecord = {
      created_at: now.toISOString(),
      ...fields,
      client_updated_at: clientUpdatedAt,
    };
    await records.put(record);
    await database.outbox.add({
      id: crypto.randomUUID(),
      table,
      op: 'upsert',
      recordId: record.id,
      record: ownedColumns(table, record),
      holdUntil: null,
    });
    return true;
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
  database: HomeHubDatabase = db,
): Promise<string | null> {
  const records = recordsOf(table, database);
  return database.transaction('rw', [records, database.outbox], async () => {
    const existing = await records.get(recordId);
    if (existing === undefined) return null;
    const mutationId = crypto.randomUUID();
    await records.put({ ...existing, deleted_at: now.toISOString() });
    await database.outbox.add({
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
export async function undoDelete(
  mutationId: string,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<boolean> {
  const { outbox } = database;
  return database.transaction('rw', [...syncedTables(database), outbox], async () => {
    const entry = await outbox.where('id').equals(mutationId).first();
    const open = entry?.op === 'delete' && (entry.holdUntil ?? 0) > now.getTime();
    if (entry === undefined || !open) return false;
    await outbox.delete(entry.seq as number);
    const records = recordsOf(entry.table, database);
    const record = await records.get(entry.recordId);
    if (record !== undefined) await records.put({ ...record, deleted_at: null });
    return true;
  });
}

/** How many changes still wait to be sent or dismissed; logout and another user's login depend on it (AUTH-03). */
export async function pendingCount(
  database: HomeHubDatabase = db,
): Promise<{ queued: number; unsent: number; total: number }> {
  const [queued, unsent] = await Promise.all([database.outbox.count(), database.unsent.count()]);
  return { queued, unsent, total: queued + unsent };
}
