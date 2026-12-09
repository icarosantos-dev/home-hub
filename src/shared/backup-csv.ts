import { BACKUP_COLUMNS, type BackupFile } from './backup-format';
import { toCsv } from './csv';
import { SYNC_TABLES } from './schemas/sync';
import type { ZipFile } from './zip';

/** After this many days without an export on this device, Settings reminds the member (docs/14-backup). */
export const BACKUP_REMINDER_DAYS = 30;
const DAY_MS = 86_400_000;

/** One CSV per table, with every column of the backup; for opening in a spreadsheet, not for restoring (GER-05). */
export function backupCsvFiles(file: BackupFile): ZipFile[] {
  return SYNC_TABLES.map((table) => ({
    name: `${table}.csv`,
    content: toCsv(BACKUP_COLUMNS[table], file.tables[table]),
  }));
}

/** Generic name of the CSV archive, with the date only. */
export function backupCsvName(date: Date): string {
  return `backup-${date.toISOString().slice(0, 10)}.zip`;
}

/** True when the last export on this device is older than the reminder period, missing or unreadable. */
export function isBackupOverdue(lastExportAt: string | null, now: Date): boolean {
  if (lastExportAt === null) return true;
  const last = Date.parse(lastExportAt);
  return Number.isNaN(last) || now.getTime() - last > BACKUP_REMINDER_DAYS * DAY_MS;
}
