import {
  BACKUP_COLUMNS,
  buildBackup,
  parseBackup,
  type BackupFile,
  type BackupRow,
} from '../../../shared/backup-format';
import { CLIENT_SCHEMA_VERSION } from '../../../shared/schema-version';
import { SYNC_TABLES } from '../../../shared/schemas/sync';
import type { MeResponse } from '../../../shared/types/me';
import { pendingCount } from '../../lib/db/outbox';
import type { HomeHubDatabase, LocalRecord } from '../../lib/db/database';
import type { SyncStatus } from '../../lib/sync/sync-manager';

export type CollectOutcome =
  | { kind: 'ready'; file: BackupFile }
  /** Changes still wait to be sent, or the device is not connected: the file would be incomplete. */
  | { kind: 'not-synced' }
  /** Some record lacks the columns the server fills; the member should sync again. */
  | { kind: 'incomplete' };

interface CollectDeps {
  database: HomeHubDatabase;
  me: MeResponse;
  now: Date;
  /** Runs one sync and waits for it. */
  syncNow: () => Promise<void>;
  status: () => SyncStatus;
}

/** Keeps only the backed-up columns of a record; one that lacks some stays short and is caught by the check below. */
function onlyBackedUpColumns(table: (typeof SYNC_TABLES)[number], record: LocalRecord): BackupRow {
  const row: BackupRow = {};
  for (const column of BACKUP_COLUMNS[table]) {
    if (column in record) row[column] = record[column] as string | number | null;
  }
  return row;
}

/** Reads every record of every synced table from this device, deleted ones included. */
async function readTables(
  database: HomeHubDatabase,
): Promise<Record<(typeof SYNC_TABLES)[number], BackupRow[]>> {
  const entries = await Promise.all(
    SYNC_TABLES.map(async (table) => {
      const records = await database[table].toArray();
      return [table, records.map((record) => onlyBackedUpColumns(table, record))] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<(typeof SYNC_TABLES)[number], BackupRow[]>;
}

/**
 * Builds the backup from the local database, with zero reads on the server (docs/14-backup). It syncs first and
 * refuses while anything is pending or the device is not connected; the result is checked the way the restore
 * will check it, so a file that cannot be restored is never handed out.
 */
export async function collectBackup(deps: CollectDeps): Promise<CollectOutcome> {
  await deps.syncNow();
  const { queued } = await pendingCount(deps.database);
  if (deps.status() !== 'idle' || queued > 0) return { kind: 'not-synced' };
  const file = buildBackup({
    exportedAt: deps.now,
    appSchemaVersion: CLIENT_SCHEMA_VERSION,
    household: deps.me.household,
    members: deps.me.members.map(({ id, email, displayName, color, theme }) => ({
      id,
      email,
      displayName,
      color,
      theme,
    })),
    tables: await readTables(deps.database),
  });
  try {
    return { kind: 'ready', file: parseBackup(JSON.stringify(file)) };
  } catch {
    return { kind: 'incomplete' };
  }
}
