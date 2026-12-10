import { SYNC_TABLES } from '../../../shared/schemas/sync';
import { MAX_MUTATIONS_PER_BATCH } from '../../../shared/sync-limits';
import type {
  ChangesPage,
  Failure,
  MutationResult,
  PullOutcome,
  PushMutation,
  PushOutcome,
} from '../api/sync';
import {
  readMeta,
  recordsOf,
  syncedTables,
  writeMeta,
  type HomeHubDatabase,
  type OutboxEntry,
  type SyncTableName,
} from '../db/database';

const CURSOR_KEY = 'cursor';
/** Meta key of the tables the cursor covers: the ones the server was sending when it was saved. */
export const CURSOR_TABLES_KEY = 'cursorTables';
/** Meta key of the epoch last pulled from; it exists once a pull finished and is removed when the device is cleared. */
export const EPOCH_KEY = 'epoch';
/** Times one run may start the download over (a restore seen twice in a row is a server problem, not ours). */
const MAX_RESTARTS = 2;

/** What a sync run needs: the local database, the two API calls and the clock, so tests can replace each. */
export interface SyncDeps {
  database: HomeHubDatabase;
  api: {
    getSync: (since: number) => Promise<PullOutcome>;
    postSync: (mutations: PushMutation[]) => Promise<PushOutcome>;
  };
  now: () => Date;
}

export interface SyncOptions {
  /** Mutations per request; 1 sends them one by one after repeated server errors (docs/06). */
  batchSize?: number;
}

/** How a run ended. Only `done` means the device and the server agree. */
export type SyncResult =
  | { kind: 'done' }
  | { kind: 'offline'; failedOn: 'push' | 'pull'; status?: number }
  | { kind: 'unauthorized' }
  | { kind: 'outdated' };

/** Turns a failed call into the result of the run. */
function failedResult(failure: Failure, failedOn: 'push' | 'pull'): SyncResult {
  if (failure.kind !== 'offline') return failure;
  return failure.status === undefined
    ? { kind: 'offline', failedOn }
    : { kind: 'offline', failedOn, status: failure.status };
}

/** The mutation as it travels. */
function toMutation(entry: OutboxEntry): PushMutation {
  return entry.op === 'delete'
    ? { id: entry.id, table: entry.table, op: 'delete', recordId: entry.recordId }
    : {
        id: entry.id,
        table: entry.table,
        op: 'upsert',
        record: entry.record as Record<string, unknown>,
      };
}

/** The next mutations ready to send, oldest first; a delete still inside its undo window is not ready. */
function nextBatch(deps: SyncDeps, size: number): Promise<OutboxEntry[]> {
  const nowMs = deps.now().getTime();
  return deps.database.outbox
    .orderBy('seq')
    .filter((entry) => entry.holdUntil === null || entry.holdUntil <= nowMs)
    .limit(size)
    .toArray();
}

/** Whether a record still has a change waiting in the queue: its local version then wins over the server's. */
async function hasPendingChange(
  database: HomeHubDatabase,
  table: string,
  recordId: string,
): Promise<boolean> {
  const waiting = await database.outbox.where('recordId').equals(recordId).toArray();
  return waiting.some((entry) => entry.table === table);
}

/** Takes the server's version of a record that was not applied (or removes it when the server has none). */
async function takeServerVersion(
  database: HomeHubDatabase,
  entry: OutboxEntry,
  current: MutationResult['current'],
): Promise<void> {
  if (await hasPendingChange(database, entry.table, entry.recordId)) return;
  const records = recordsOf(entry.table, database);
  if (current === null || current === undefined) await records.delete(entry.recordId);
  else await records.put(current);
}

/**
 * Takes the answers of a batch in: answered mutations leave the queue; for the ones not applied the device takes
 * the server's version; refused ones are kept in the not-sent list so nothing is lost silently (docs/05).
 * Returns how many mutations were answered.
 */
async function settleBatch(
  deps: SyncDeps,
  batch: OutboxEntry[],
  results: MutationResult[],
): Promise<number> {
  const { database } = deps;
  const byId = new Map(batch.map((entry) => [entry.id, entry]));
  const stores = [database.outbox, database.unsent, ...syncedTables(database)];
  return database.transaction('rw', stores, async () => {
    let answered = 0;
    for (const result of results) {
      const entry = byId.get(result.id);
      if (entry === undefined) continue;
      byId.delete(result.id);
      answered += 1;
      await database.outbox.delete(entry.seq as number);
      if (result.status === 'applied') continue;
      await takeServerVersion(database, entry, result.current);
      if (result.status === 'rejected') {
        await database.unsent.put({
          id: entry.id,
          table: entry.table,
          op: entry.op,
          recordId: entry.recordId,
          code: result.error?.code ?? 'UNKNOWN',
          recordedAt: deps.now().toISOString(),
          ...(entry.record !== undefined && { record: entry.record }),
        });
      }
    }
    return answered;
  });
}

/** Sends everything that is ready, one batch after another, stopping at the first failure. */
async function pushOutbox(deps: SyncDeps, size: number): Promise<SyncResult> {
  for (;;) {
    const batch = await nextBatch(deps, size);
    if (batch.length === 0) return { kind: 'done' };
    const outcome = await deps.api.postSync(batch.map(toMutation));
    if (outcome.kind !== 'ok') return failedResult(outcome, 'push');
    const answered = await settleBatch(deps, batch, outcome.results);
    if (answered === 0) return { kind: 'offline', failedOn: 'push' };
  }
}

/** Ids of the records that have a change waiting in the queue, per table. */
async function pendingIds(database: HomeHubDatabase): Promise<Map<string, Set<string>>> {
  const pending = new Map<string, Set<string>>(
    SYNC_TABLES.map((table) => [table, new Set<string>()]),
  );
  for (const entry of await database.outbox.toArray())
    pending.get(entry.table)?.add(entry.recordId);
  return pending;
}

/** Saves one page of changes, the cursor and the epoch together; records with a waiting change are left alone. */
async function applyPage(database: HomeHubDatabase, page: ChangesPage): Promise<void> {
  const stores = [database.outbox, database.meta, ...syncedTables(database)];
  await database.transaction('rw', stores, async () => {
    const pending = await pendingIds(database);
    for (const table of SYNC_TABLES) {
      const waiting = pending.get(table) as Set<string>;
      const rows = (page.changes[table] ?? []).filter((row) => !waiting.has(row.id));
      await recordsOf(table, database).bulkPut(rows);
    }
    await writeMeta(CURSOR_KEY, page.cursor, database);
    const sent = SYNC_TABLES.filter((table) => page.changes[table] !== undefined);
    await writeMeta(CURSOR_TABLES_KEY, sent, database);
    await writeMeta(EPOCH_KEY, page.epoch, database);
  });
}

/**
 * Forgets what was synced so it can be downloaded again (a restored server): the queue, the not-sent list and any
 * record with a waiting change stay exactly as they are (CLAUDE.md rule 8). A known new epoch is stored right away.
 */
async function resetSyncedData(
  database: HomeHubDatabase,
  newEpoch: string | undefined,
): Promise<void> {
  const stores = [database.outbox, database.meta, ...syncedTables(database)];
  await database.transaction('rw', stores, async () => {
    const pending = await pendingIds(database);
    for (const table of SYNC_TABLES) {
      const waiting = pending.get(table) as Set<string>;
      const records = recordsOf(table, database);
      const stale = (await records.toCollection().primaryKeys()).filter((id) => !waiting.has(id));
      await records.bulkDelete(stale);
    }
    await writeMeta(CURSOR_KEY, 0, database);
    if (newEpoch === undefined) await database.meta.delete(EPOCH_KEY);
    else await writeMeta(EPOCH_KEY, newEpoch, database);
  });
}

/** Whether an answer means the server's data was restored, and the epoch to start over with (if it is known). */
async function restartRequest(
  database: HomeHubDatabase,
  outcome: PullOutcome,
): Promise<{ epoch: string | undefined } | null> {
  if (outcome.kind === 'resync') return { epoch: undefined };
  if (outcome.kind !== 'ok') return null;
  const knownEpoch = await readMeta<string>(EPOCH_KEY, database);
  const changed = knownEpoch !== undefined && knownEpoch !== outcome.page.epoch;
  return changed ? { epoch: outcome.page.epoch } : null;
}

/** Whether a download from a server that has this table already happened on this device. */
export async function hasDownloaded(
  table: SyncTableName,
  database: HomeHubDatabase,
): Promise<boolean> {
  const covered = await readMeta<string[]>(CURSOR_TABLES_KEY, database);
  return covered?.includes(table) ?? false;
}

/**
 * Where the download continues from. The app before an update ignored the tables it did not know but still moved
 * the cursor past their rows, so a cursor that does not cover every table of this app starts over from zero.
 */
async function resumeCursor(database: HomeHubDatabase): Promise<number> {
  const covered = (await readMeta<string[]>(CURSOR_TABLES_KEY, database)) ?? [];
  if (SYNC_TABLES.some((table) => !covered.includes(table))) return 0;
  return (await readMeta<number>(CURSOR_KEY, database)) ?? 0;
}

/** Downloads every page after the cursor, starting over when the server says its data was restored. */
async function pullChanges(deps: SyncDeps): Promise<SyncResult> {
  const { database, api } = deps;
  let cursor = await resumeCursor(database);
  let restarts = 0;
  for (;;) {
    const outcome = await api.getSync(cursor);
    const restart = await restartRequest(database, outcome);
    if (restart !== null) {
      if (restarts >= MAX_RESTARTS) return { kind: 'offline', failedOn: 'pull' };
      restarts += 1;
      await resetSyncedData(database, restart.epoch);
      cursor = 0;
      continue;
    }
    if (outcome.kind === 'resync') return { kind: 'offline', failedOn: 'pull' };
    if (outcome.kind !== 'ok') return failedResult(outcome, 'pull');
    await applyPage(database, outcome.page);
    if (!outcome.page.hasMore) return { kind: 'done' };
    if (outcome.page.cursor <= cursor) return { kind: 'offline', failedOn: 'pull' };
    cursor = outcome.page.cursor;
  }
}

/**
 * One sync run (SYNC-01): sends the queue, then downloads what changed. The queue goes first so the member's own
 * edits reach the server before a restore wipes the synced copy. A failure stops the run and loses nothing.
 */
export async function syncOnce(deps: SyncDeps, options: SyncOptions = {}): Promise<SyncResult> {
  const pushed = await pushOutbox(deps, options.batchSize ?? MAX_MUTATIONS_PER_BATCH);
  return pushed.kind === 'done' ? pullChanges(deps) : pushed;
}
