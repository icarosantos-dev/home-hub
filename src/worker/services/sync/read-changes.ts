import { SYNC_TABLES } from '../../../shared/schemas/sync';
import { SYNC_PAGE_SIZE } from '../../../shared/sync-limits';
import { ApiError } from '../../errors';
import { READ_CHANGES_SQL, READ_COUNTER_SQL } from './tables';

/** A stored row of a synced table, as sent to the client. */
export interface SyncRow {
  id: string;
  server_seq: number;
  [column: string]: unknown;
}

type SyncTable = (typeof SYNC_TABLES)[number];

/** Response of GET /api/sync (docs/05). */
export interface ChangesPage {
  cursor: number;
  epoch: string;
  changes: Record<SyncTable, SyncRow[]>;
  hasMore: boolean;
}

interface CounterRow {
  value: number;
  epoch: string;
}

/** Last sequence number of a page of rows. */
function lastSeq(rows: SyncRow[]): number {
  return (rows.at(-1) as SyncRow).server_seq;
}

/**
 * Cuts the pages of all tables at the same sequence number: the smallest "last number" among the tables that came
 * back full. Rows after it are dropped (they come in the next page), so no row is skipped (docs/05).
 */
function cutAtFullTables(
  rowsByTable: Record<SyncTable, SyncRow[]>,
  pageSize: number,
  current: number,
): { cursor: number; changes: Record<SyncTable, SyncRow[]>; hasMore: boolean } {
  const fullTables = SYNC_TABLES.filter((table) => rowsByTable[table].length === pageSize);
  if (fullTables.length === 0) return { cursor: current, changes: rowsByTable, hasMore: false };
  const until = Math.min(...fullTables.map((table) => lastSeq(rowsByTable[table])));
  const changes = Object.fromEntries(
    SYNC_TABLES.map((table) => [
      table,
      rowsByTable[table].filter((row) => row.server_seq <= until),
    ]),
  ) as Record<SyncTable, SyncRow[]>;
  return { cursor: until, changes, hasMore: true };
}

/**
 * Reads one page of the household's changes after `since`, in a single batch (consistent read, 1 query).
 * A cursor ahead of the counter means the database was restored: the client must start over (409).
 */
export async function readChanges(
  db: D1Database,
  householdId: string,
  since: number,
  pageSize: number = SYNC_PAGE_SIZE,
): Promise<ChangesPage> {
  const [counterResult, ...tableResults] = await db.batch([
    db.prepare(READ_COUNTER_SQL).bind(householdId),
    ...SYNC_TABLES.map((table) =>
      db.prepare(READ_CHANGES_SQL[table]).bind(householdId, since, pageSize),
    ),
  ]);
  const counter = counterResult?.results[0] as CounterRow | undefined;
  if (counter === undefined) throw new Error('The household has no sync counter row.');
  if (since > counter.value) {
    throw new ApiError(
      409,
      'RESYNC_REQUIRED',
      'Os dados foram restaurados; sincronizando de novo.',
    );
  }
  const rowsByTable = Object.fromEntries(
    SYNC_TABLES.map((table, index) => [table, tableResults[index]?.results as SyncRow[]]),
  ) as Record<SyncTable, SyncRow[]>;
  return { epoch: counter.epoch, ...cutAtFullTables(rowsByTable, pageSize, counter.value) };
}
