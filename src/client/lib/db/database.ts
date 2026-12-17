import Dexie, { type Table } from 'dexie';
import { SYNC_TABLES } from '../../../shared/schemas/sync';

/** Name of a synced table, the same on the server and here. */
export type SyncTableName = (typeof SYNC_TABLES)[number];

/** A synced record as this device knows it: the server's columns, plus the ones only this device has filled in yet. */
export interface LocalRecord {
  id: string;
  created_at: string;
  client_updated_at: string;
  deleted_at?: string | null;
  [column: string]: unknown;
}

/** One change waiting to be sent, kept in the order it was made. */
export interface OutboxEntry {
  seq?: number;
  /** Id of the mutation, sent to the server so the answer can be matched. */
  id: string;
  table: SyncTableName;
  op: 'upsert' | 'delete';
  recordId: string;
  /** Present for an upsert: only the columns the client owns. */
  record?: Record<string, unknown>;
  /** A delete is held until this time (ms since epoch) so it can still be undone; null means ready to send. */
  holdUntil: number | null;
}

/** A change the server refused: kept until the member dismisses it, and it blocks logout meanwhile (AUTH-03). */
export interface UnsentEntry {
  id: string;
  table: SyncTableName;
  op: 'upsert' | 'delete';
  recordId: string;
  code: string;
  recordedAt: string;
  /** What an upsert tried to write, so a refused record is never lost (CLAUDE.md rule 8). */
  record?: Record<string, unknown>;
}

/** Small values that belong to this device: cursor, epoch, owner of the queue. */
export interface MetaEntry {
  key: string;
  value: unknown;
}

/**
 * The IndexedDB of this device (docs/06). Versions only ever add tables or optional columns: an older app must
 * keep working on data a newer one wrote, and an update must never lose the outbox (CLAUDE.md rule 8).
 */
export class HomeHubDatabase extends Dexie {
  shopping_lists!: Table<LocalRecord, string>;
  shopping_items!: Table<LocalRecord, string>;
  accounts!: Table<LocalRecord, string>;
  categories!: Table<LocalRecord, string>;
  credit_cards!: Table<LocalRecord, string>;
  tags!: Table<LocalRecord, string>;
  recurring_rules!: Table<LocalRecord, string>;
  transactions!: Table<LocalRecord, string>;
  chores!: Table<LocalRecord, string>;
  chore_completions!: Table<LocalRecord, string>;
  outbox!: Table<OutboxEntry, number>;
  unsent!: Table<UnsentEntry, string>;
  meta!: Table<MetaEntry, string>;

  /** Declares the stores of each version (a new one only lists what it adds); `name` is only ever different in tests that simulate a second device. */
  constructor(name = 'home-hub') {
    super(name);
    this.version(1).stores({
      shopping_lists: 'id',
      shopping_items: 'id, list_id',
      outbox: '++seq, id, recordId',
      unsent: 'id',
      meta: 'key',
    });
    this.version(2).stores({ accounts: 'id' });
    this.version(3).stores({ categories: 'id' });
    this.version(4).stores({ transactions: 'id' });
    this.version(5).stores({ credit_cards: 'id' });
    this.version(6).stores({ tags: 'id' });
    this.version(7).stores({ chores: 'id', chore_completions: 'id, chore_id' });
    this.version(8).stores({ recurring_rules: 'id' });
  }
}

/** The one local database of the app. */
export const db = new HomeHubDatabase();

/** The local table of a synced table, by name. */
export function recordsOf(
  table: SyncTableName,
  database: HomeHubDatabase = db,
): Table<LocalRecord, string> {
  return database[table];
}

/** Every local synced table, for transactions that may touch any of them. */
export function syncedTables(database: HomeHubDatabase = db): Table<LocalRecord, string>[] {
  return SYNC_TABLES.map((table) => recordsOf(table, database));
}

/** Meta keys of what the download keeps; signing out removes them all with the synced copy. */
export const CURSOR_KEY = 'cursor';
/** The server history the copy belongs to. It exists as soon as the first page is saved. */
export const EPOCH_KEY = 'epoch';
/** It exists once a download reached its last page: only then does an empty table mean the household has nothing. */
export const DOWNLOAD_COMPLETE_KEY = 'downloadComplete';
/** The tables the cursor covers: the ones the server was sending when it was saved. */
export const CURSOR_TABLES_KEY = 'cursorTables';

/** Reads a small device value. */
export async function readMeta<Value>(
  key: string,
  database: HomeHubDatabase = db,
): Promise<Value | undefined> {
  return (await database.meta.get(key))?.value as Value | undefined;
}

/** Writes a small device value. */
export async function writeMeta(
  key: string,
  value: unknown,
  database: HomeHubDatabase = db,
): Promise<void> {
  await database.meta.put({ key, value });
}
