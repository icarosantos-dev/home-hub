import { z } from 'zod';
import { SYNC_TABLES, SYNC_UPSERT_FIELDS } from './schemas/sync';

/** Version of the file layout; the restore refuses a file from a newer one (docs/14-backup). */
export const BACKUP_FORMAT_VERSION = 1;

type SyncTable = (typeof SYNC_TABLES)[number];
export type BackupRow = Record<string, string | number | null>;

/** Columns the server owns; the client export carries them so a restore keeps authors, times and `server_seq`. */
const SERVER_COLUMNS = [
  'household_id',
  'created_by',
  'updated_at',
  'server_seq',
  'updated_by',
  'deleted_at',
] as const;

/** Every column of every synced table, built from the sync contract so a new table is backed up with no extra work. */
export const BACKUP_COLUMNS = Object.fromEntries(
  SYNC_TABLES.map((table) => [
    table,
    [...new Set([...SYNC_UPSERT_FIELDS[table], ...SERVER_COLUMNS])],
  ]),
) as Record<SyncTable, string[]>;

const NUL_CHARACTER = '\u0000';
const MAX_SMALL_TEXT = 200;

/** A cell: text without NUL (it could cut the restore SQL short, SEG-01), a finite number or null. */
const cellSchema = z.union([
  z.string().refine((text) => !text.includes(NUL_CHARACTER)),
  z.number().finite(),
  z.null(),
]);

/** A row must have exactly the columns of its table, nothing more, nothing less. */
function rowSchemaFor(table: SyncTable) {
  const columns = BACKUP_COLUMNS[table];
  return z
    .preprocess((row) => withLaterColumns(table, row), z.record(z.string(), cellSchema))
    .refine(
      (row) =>
        Object.keys(row).length === columns.length && columns.every((column) => column in row),
    )
    .refine((row) => Number.isInteger(row.server_seq) && (row.server_seq as number) > 0);
}

const memberSchema = z.strictObject({
  id: z.string().min(1).max(MAX_SMALL_TEXT),
  email: z.string().min(1).max(MAX_SMALL_TEXT),
  displayName: z.string().min(1).max(MAX_SMALL_TEXT),
  color: z.string().min(1).max(MAX_SMALL_TEXT),
  theme: z.strictObject({ themeId: z.string().max(MAX_SMALL_TEXT).optional() }),
});

const householdSchema = z.strictObject({
  id: z.string().min(1).max(MAX_SMALL_TEXT),
  name: z.string().min(1).max(MAX_SMALL_TEXT),
  currency: z.string().min(1).max(MAX_SMALL_TEXT),
  timezone: z.string().min(1).max(MAX_SMALL_TEXT),
});

/**
 * Tables created after the first backups were made: a file may lack them and still restores, as empty. Every new
 * synced table goes here. A table and its count that disagree are still refused.
 */
const TABLES_ADDED_LATER: ReadonlySet<SyncTable> = new Set<SyncTable>([
  'accounts',
  'categories',
  'credit_cards',
  'tags',
  'recurring_rules',
  'transactions',
  'chores',
  'chore_completions',
]);

/** Columns a table gained after files were already made, with the value an older file's rows get. */
const COLUMNS_ADDED_LATER: Partial<Record<SyncTable, Record<string, string | number | null>>> = {
  transactions: {
    invoice_corrected: 0,
    installment_group_id: null,
    installment_number: null,
    installment_count: null,
    recurring_rule_id: null,
    confirmed_at: null,
  },
};

/** Gives a row of an older file the columns its table gained since, so it reads like a current one. */
function withLaterColumns(table: SyncTable, row: unknown): unknown {
  const added = COLUMNS_ADDED_LATER[table];
  if (added === undefined || typeof row !== 'object' || row === null || Array.isArray(row)) {
    return row;
  }
  return { ...added, ...row };
}

/** The rows of one table in a file. */
function tableSchemaFor(table: SyncTable) {
  const rows = z.array(rowSchemaFor(table));
  return TABLES_ADDED_LATER.has(table) ? rows.default([]) : rows;
}

/** The row count of one table in a file. */
function countSchemaFor(table: SyncTable) {
  const count = z.number().int().nonnegative();
  return TABLES_ADDED_LATER.has(table) ? count.default(0) : count;
}

const tablesShape = Object.fromEntries(
  SYNC_TABLES.map((table) => [table, tableSchemaFor(table)]),
) as Record<SyncTable, ReturnType<typeof tableSchemaFor>>;
const countsShape = Object.fromEntries(
  SYNC_TABLES.map((table) => [table, countSchemaFor(table)]),
) as Record<SyncTable, ReturnType<typeof countSchemaFor>>;

const backupFileSchema = z.strictObject({
  formatVersion: z.number().int(),
  appSchemaVersion: z.number().int(),
  exportedAt: z.iso.datetime(),
  household: householdSchema,
  members: z.array(memberSchema).min(1),
  tables: z.strictObject(tablesShape),
  counts: z.strictObject(countsShape),
});

export type BackupFile = Omit<z.infer<typeof backupFileSchema>, 'tables'> & {
  tables: Record<SyncTable, BackupRow[]>;
};

export interface BackupInput {
  exportedAt: Date;
  appSchemaVersion: number;
  household: BackupFile['household'];
  members: BackupFile['members'];
  tables: Record<SyncTable, BackupRow[]>;
}

/** Why a backup file was refused; the message is safe to show (it never quotes the file). */
export class BackupError extends Error {}

/** Puts the export together: rows ordered by id so two exports of the same data are identical. */
export function buildBackup(input: BackupInput): BackupFile {
  const tables = Object.fromEntries(
    SYNC_TABLES.map((table) => [
      table,
      [...input.tables[table]].sort((a, b) => String(a.id).localeCompare(String(b.id))),
    ]),
  ) as Record<SyncTable, BackupRow[]>;
  const counts = Object.fromEntries(
    SYNC_TABLES.map((table) => [table, tables[table].length]),
  ) as Record<SyncTable, number>;
  return {
    formatVersion: BACKUP_FORMAT_VERSION,
    appSchemaVersion: input.appSchemaVersion,
    exportedAt: input.exportedAt.toISOString(),
    household: input.household,
    members: input.members,
    tables,
    counts,
  };
}

/** Reads the text of a file and returns it only when it is a whole, consistent backup of this format. */
export function parseBackup(text: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('The file is not JSON');
  }
  const version = (data as { formatVersion?: unknown } | null)?.formatVersion;
  if (typeof version === 'number' && version !== BACKUP_FORMAT_VERSION) {
    throw new BackupError(`Unsupported format version ${version}`);
  }
  const parsed = backupFileSchema.safeParse(data);
  if (!parsed.success) throw new BackupError('The file is not a valid backup');
  const file = parsed.data as BackupFile;
  for (const table of SYNC_TABLES) {
    if (file.counts[table] !== file.tables[table].length) {
      throw new BackupError(`Count mismatch in ${table}: the file may be cut off or edited`);
    }
    if (file.tables[table].some((row) => row.household_id !== file.household.id)) {
      throw new BackupError(`A row of ${table} belongs to another household`);
    }
  }
  return file;
}

/** The highest `server_seq` in the file; the restored counter starts there (docs/04 › Época do banco). */
export function maxServerSeq(file: BackupFile): number {
  const all = SYNC_TABLES.flatMap((table) =>
    file.tables[table].map((row) => row.server_seq as number),
  );
  return all.reduce((highest, value) => Math.max(highest, value), 0);
}

/** Generic file name with the date only (docs/14-backup). */
export function backupFileName(date: Date): string {
  return `backup-${date.toISOString().slice(0, 10)}.json`;
}
