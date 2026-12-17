import { describe, expect, it } from 'vitest';
import {
  BACKUP_COLUMNS,
  BACKUP_FORMAT_VERSION,
  BackupError,
  backupFileName,
  buildBackup,
  maxServerSeq,
  parseBackup,
  type BackupInput,
} from './backup-format';
import { SYNC_TABLES } from './schemas/sync';

const HOUSEHOLD = { id: 'lar-1', name: 'Casa', currency: 'BRL', timezone: 'America/Sao_Paulo' };
const MEMBER = {
  id: 'membro-1',
  email: 'membro-a@example.com',
  displayName: 'Membro A',
  color: '#c2185b',
  theme: { themeId: 'tema-a' },
};
const EXPORTED_AT = new Date('2026-03-01T12:00:00.000Z');

/** A full row of a table, with every backed-up column filled. */
function fullRow(table: (typeof SYNC_TABLES)[number], id: string, seq: number) {
  const row: Record<string, string | number | null> = {};
  for (const column of BACKUP_COLUMNS[table]) row[column] = null;
  const values = {
    id,
    household_id: HOUSEHOLD.id,
    created_by: MEMBER.id,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    client_updated_at: '2026-01-01T00:00:00.000Z',
    server_seq: seq,
    name: `Linha ${id}`,
    kind: 'custom',
    list_id: 'l1',
    name_key: `linha ${id}`,
  };
  for (const column of BACKUP_COLUMNS[table]) {
    if (column in values) row[column] = values[column as keyof typeof values];
  }
  return row;
}

/** A small valid export input with one deleted record. */
function input(): BackupInput {
  return {
    exportedAt: EXPORTED_AT,
    appSchemaVersion: 1,
    household: HOUSEHOLD,
    members: [MEMBER],
    tables: {
      shopping_lists: [fullRow('shopping_lists', 'l1', 1)],
      shopping_items: [
        fullRow('shopping_items', 'i1', 2),
        { ...fullRow('shopping_items', 'i2', 3), deleted_at: '2026-02-01T00:00:00.000Z' },
      ],
      accounts: [],
      categories: [],
      credit_cards: [],
      tags: [],
      recurring_rules: [],
      transactions: [],
      chores: [],
      chore_completions: [],
    },
  };
}

describe('backup format', () => {
  it('GER-05: every synced table has its columns listed, server columns included', () => {
    for (const table of SYNC_TABLES) {
      expect(BACKUP_COLUMNS[table]).toEqual(
        expect.arrayContaining(['id', 'household_id', 'created_by', 'server_seq', 'deleted_at']),
      );
    }
    expect(BACKUP_COLUMNS.shopping_items).toContain('list_id');
  });

  it('GER-05: the file carries the format version, the date, the counts and the deleted records', () => {
    const file = buildBackup(input());

    expect(file.formatVersion).toBe(BACKUP_FORMAT_VERSION);
    expect(file.exportedAt).toBe('2026-03-01T12:00:00.000Z');
    expect(file.counts).toEqual({
      shopping_lists: 1,
      shopping_items: 2,
      accounts: 0,
      categories: 0,
      credit_cards: 0,
      tags: 0,
      recurring_rules: 0,
      transactions: 0,
      chores: 0,
      chore_completions: 0,
    });
    expect(file.tables.shopping_items.some((row) => row.deleted_at !== null)).toBe(true);
  });

  it('GER-05: the file never carries passwords or sessions', () => {
    const text = JSON.stringify(buildBackup(input()));

    expect(text).not.toMatch(/password|salt|hash|session/i);
  });

  it('GER-05: a file parses back to exactly what was exported', () => {
    const file = buildBackup(input());

    expect(parseBackup(JSON.stringify(file))).toEqual(file);
  });

  it('GER-05: a transaction row from a file made before the invoice correction mark gets the default', () => {
    const file = buildBackup(input());
    const row = fullRow('transactions', 't1', 9);
    delete row.invoice_corrected;
    const old = JSON.parse(JSON.stringify(file));
    old.tables.transactions = [row];
    old.counts.transactions = 1;

    const parsed = parseBackup(JSON.stringify(old));

    expect(parsed.tables.transactions[0]?.invoice_corrected).toBe(0);
  });

  it('GER-05, FIN-14: a transaction of a file made before the installments existed is not one', () => {
    const file = buildBackup(input());
    const row: Record<string, unknown> = {
      ...Object.fromEntries(BACKUP_COLUMNS.transactions.map((column) => [column, null])),
      id: 'antigo',
      household_id: file.household.id,
      server_seq: 1,
    };
    delete row.installment_group_id;
    delete row.installment_number;
    delete row.installment_count;
    const old = JSON.parse(JSON.stringify(file));
    old.tables.transactions = [row];
    old.counts.transactions = 1;

    expect(parseBackup(JSON.stringify(old)).tables.transactions[0]).toMatchObject({
      installment_group_id: null,
      installment_number: null,
      installment_count: null,
    });
  });

  it('GER-05: a file made before the cards existed parses with no cards', () => {
    const old = JSON.parse(JSON.stringify(buildBackup(input())));
    delete old.tables.credit_cards;
    delete old.counts.credit_cards;

    expect(parseBackup(JSON.stringify(old)).tables.credit_cards).toEqual([]);
  });

  it('GER-05: a name for the file with the date and nothing personal', () => {
    expect(backupFileName(EXPORTED_AT)).toBe('backup-2026-03-01.json');
  });

  it('GER-05: the highest server_seq of the file, for the restored counter', () => {
    expect(maxServerSeq(buildBackup(input()))).toBe(3);
    expect(
      maxServerSeq(
        buildBackup({
          ...input(),
          tables: {
            shopping_lists: [],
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
        }),
      ),
    ).toBe(0);
  });

  it('GER-05: a file from a newer format is refused with a clear reason', () => {
    const file = { ...buildBackup(input()), formatVersion: BACKUP_FORMAT_VERSION + 1 };

    expect(() => parseBackup(JSON.stringify(file))).toThrow(BackupError);
    expect(() => parseBackup(JSON.stringify(file))).toThrow(/version/i);
  });

  it('GER-05: counts that do not match the rows are refused (a cut-off or edited file)', () => {
    const file = buildBackup(input());
    file.counts.shopping_items = 3;

    expect(() => parseBackup(JSON.stringify(file))).toThrow(/count/i);
  });

  it('GER-05: a row from another household is refused', () => {
    const data = input();
    data.tables.shopping_lists = [{ ...fullRow('shopping_lists', 'l1', 1), household_id: 'outro' }];

    expect(() => parseBackup(JSON.stringify(buildBackup(data)))).toThrow(/household/i);
  });

  it('GER-05: a row missing a column, with an unknown column or with a wrong type is refused', () => {
    const missing = buildBackup(input());
    delete (missing.tables.shopping_lists[0] as Record<string, unknown>).name;
    const extra = buildBackup(input());
    (extra.tables.shopping_lists[0] as Record<string, unknown>).evil = 'x';
    const wrongType = buildBackup(input());
    (wrongType.tables.shopping_lists[0] as Record<string, unknown>).server_seq = '1';

    for (const file of [missing, extra, wrongType]) {
      expect(() => parseBackup(JSON.stringify(file))).toThrow(BackupError);
    }
  });

  it('SEG-01: text with a NUL character is refused, so no value can break out of the restore SQL', () => {
    const data = input();
    data.tables.shopping_lists = [{ ...fullRow('shopping_lists', 'l1', 1), name: 'a\u0000b' }];

    expect(() => parseBackup(JSON.stringify(buildBackup(data)))).toThrow(BackupError);
  });

  it('GER-05: text that is not JSON, or JSON that is not a backup, is refused', () => {
    expect(() => parseBackup('not json')).toThrow(BackupError);
    expect(() => parseBackup('{}')).toThrow(BackupError);
    expect(() => parseBackup('null')).toThrow(BackupError);
  });

  it('GER-05: each refusal says why, in words that do not quote the file', () => {
    const file = buildBackup(input());

    expect(() => parseBackup('not json')).toThrow('The file is not JSON');
    expect(() => parseBackup('{}')).toThrow('The file is not a valid backup');
    expect(() => parseBackup(JSON.stringify({ ...file, formatVersion: 2 }))).toThrow(
      'Unsupported format version 2',
    );
  });

  it('GER-05: a file with a version that is not a number is refused as invalid', () => {
    const file = { ...buildBackup(input()), formatVersion: 'one' };

    expect(() => parseBackup(JSON.stringify(file))).toThrow('The file is not a valid backup');
  });

  it('GER-05: a file without members is refused', () => {
    const file = { ...buildBackup(input()), members: [] };

    expect(() => parseBackup(JSON.stringify(file))).toThrow(BackupError);
  });

  it('GER-05: two members are accepted', () => {
    const data = input();
    data.members = [MEMBER, { ...MEMBER, id: 'membro-2', email: 'membro-b@example.com' }];

    expect(parseBackup(JSON.stringify(buildBackup(data))).members).toHaveLength(2);
  });

  it('GER-05: a server_seq of 0, negative or fractional is refused', () => {
    for (const seq of [0, -1, 1.5]) {
      const data = input();
      data.tables.shopping_lists = [fullRow('shopping_lists', 'l1', seq)];
      expect(() => parseBackup(JSON.stringify(buildBackup(data)))).toThrow(BackupError);
    }
  });

  it('GER-05: one foreign row among good ones is enough to refuse the file', () => {
    const data = input();
    data.tables.shopping_items = [
      fullRow('shopping_items', 'i1', 2),
      { ...fullRow('shopping_items', 'i2', 3), household_id: 'outro' },
    ];

    expect(() => parseBackup(JSON.stringify(buildBackup(data)))).toThrow(/household/);
  });
});

describe('GER-05: files from before a table existed', () => {
  /** The text of an export, with the accounts removed from the parts named. */
  function without(...parts: ('tables' | 'counts')[]): string {
    const file = JSON.parse(JSON.stringify(buildBackup(input()))) as Record<
      'tables' | 'counts',
      Record<string, unknown>
    >;
    for (const part of parts) delete file[part].accounts;
    return JSON.stringify(file);
  }

  it('reads a missing newer table as empty', () => {
    const file = parseBackup(without('tables', 'counts'));
    expect(file.tables.accounts).toEqual([]);
    expect(file.counts.accounts).toBe(0);
  });

  it('still refuses a file that lost one of the first tables', () => {
    const file = JSON.parse(JSON.stringify(buildBackup(input()))) as Record<
      'tables' | 'counts',
      Record<string, unknown>
    >;
    delete file.tables.shopping_lists;
    delete file.counts.shopping_lists;
    expect(() => parseBackup(JSON.stringify(file))).toThrow(BackupError);
  });

  it('refuses a count without its table when the count is not zero', () => {
    const file = JSON.parse(without('tables')) as { counts: Record<string, number> };
    file.counts.accounts = 1;
    expect(() => parseBackup(JSON.stringify(file))).toThrow(BackupError);
  });
});
