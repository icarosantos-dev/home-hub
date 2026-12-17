import { describe, expect, it } from 'vitest';
import { backupCsvFiles, backupCsvName, isBackupOverdue, BACKUP_REMINDER_DAYS } from './backup-csv';
import { BACKUP_COLUMNS, buildBackup } from './backup-format';

const NOW = new Date('2026-03-31T12:00:00.000Z');
const DAY_MS = 86_400_000;

/** A backup with one list whose name tries to run as a formula. */
function sampleFile() {
  const row: Record<string, string | number | null> = {};
  for (const column of BACKUP_COLUMNS.shopping_lists) row[column] = null;
  return buildBackup({
    exportedAt: NOW,
    appSchemaVersion: 1,
    household: { id: 'h1', name: 'Casa', currency: 'BRL', timezone: 'America/Sao_Paulo' },
    members: [
      { id: 'u1', email: 'membro-a@example.com', displayName: 'A', color: '#c2185b', theme: {} },
    ],
    tables: {
      shopping_lists: [{ ...row, id: 'l1', household_id: 'h1', server_seq: 1, name: '=cmd' }],
      shopping_items: [],
      accounts: [],
      categories: [],
      credit_cards: [],
      tags: [],
      recurring_rules: [],
      transactions: [],
      chores: [],
      chore_completions: [],
    },
  });
}

describe('backup CSV', () => {
  it('GER-05: one CSV per table, named after the table, with the header of every column', () => {
    const files = backupCsvFiles(sampleFile());

    expect(files.map((file) => file.name)).toEqual([
      'shopping_lists.csv',
      'shopping_items.csv',
      'accounts.csv',
      'categories.csv',
      'credit_cards.csv',
      'tags.csv',
      'recurring_rules.csv',
      'transactions.csv',
      'chores.csv',
      'chore_completions.csv',
    ]);
    expect(files[0]?.content.split('\r\n')[0]).toBe(BACKUP_COLUMNS.shopping_lists.join(','));
    expect(files[1]?.content).toBe(`${BACKUP_COLUMNS.shopping_items.join(',')}\r\n`);
  });

  it('SEG-03: a name that looks like a formula is neutralised in the CSV', () => {
    const files = backupCsvFiles(sampleFile());

    expect(files[0]?.content).toContain("'=cmd");
  });

  it('GER-05: the zip has a generic name with the date', () => {
    expect(backupCsvName(NOW)).toBe('backup-2026-03-31.zip');
  });

  it('GER-05: the reminder shows when the last export is more than 30 days old or never happened', () => {
    expect(BACKUP_REMINDER_DAYS).toBe(30);
    expect(isBackupOverdue(null, NOW)).toBe(true);
    expect(isBackupOverdue(new Date(NOW.getTime() - 30 * DAY_MS).toISOString(), NOW)).toBe(false);
    expect(isBackupOverdue(new Date(NOW.getTime() - 30 * DAY_MS - 1).toISOString(), NOW)).toBe(
      true,
    );
    expect(isBackupOverdue(new Date(NOW.getTime() - DAY_MS).toISOString(), NOW)).toBe(false);
  });

  it('GER-05: a damaged saved date counts as never exported', () => {
    expect(isBackupOverdue('not a date', NOW)).toBe(true);
  });
});
