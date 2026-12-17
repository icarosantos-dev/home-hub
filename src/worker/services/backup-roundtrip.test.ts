import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildNewEpochSql } from '../../../scripts/new-epoch';
import { planRestore } from '../../../scripts/restore-from-json';
import {
  BACKUP_COLUMNS,
  buildBackup,
  parseBackup,
  type BackupRow,
} from '../../shared/backup-format';
import { SYNC_TABLES } from '../../shared/schemas/sync';
import { applyAllMigrations } from '../db/test-helpers';
import { insertAccount, insertItem, insertList } from '../db/sync-test-helpers';
import { login } from './login';

type SyncTable = (typeof SYNC_TABLES)[number];
const ALL_TABLES = [
  'sessions',
  'login_attempts',
  'chore_completions',
  'chores',
  'transactions',
  'recurring_rules',
  'credit_cards',
  'tags',
  'shopping_items',
  'shopping_lists',
  'accounts',
  'categories',
  'users',
  'sync_counter',
  'households',
];
/** One fixed statement per table: the lint rule forbids building SQL from strings. */
const SELECT_ALL: Record<SyncTable, string> = {
  shopping_lists: 'SELECT * FROM shopping_lists ORDER BY id',
  shopping_items: 'SELECT * FROM shopping_items ORDER BY id',
  accounts: 'SELECT * FROM accounts ORDER BY id',
  categories: 'SELECT * FROM categories ORDER BY id',
  credit_cards: 'SELECT * FROM credit_cards ORDER BY id',
  tags: 'SELECT * FROM tags ORDER BY id',
  recurring_rules: 'SELECT * FROM recurring_rules ORDER BY id',
  transactions: 'SELECT * FROM transactions ORDER BY id',
  chores: 'SELECT * FROM chores ORDER BY id',
  chore_completions: 'SELECT * FROM chore_completions ORDER BY id',
};
const NOW = new Date('2026-03-01T12:00:00Z');
const AWKWARD_NAME = 'Pão d\'água "extra"\nlinha 2 — 🍞; DROP TABLE users; --';

/** Runs generated SQL the way `wrangler d1 execute` would: statement by statement. */
async function run(sql: string): Promise<void> {
  for (const statement of sql.split('\n').filter((line) => line.trim() !== '')) {
    await env.DB.prepare(statement).run();
  }
}

/** Fills the database with a household, two members, lists, items (one deleted, one awkward) and a counter. */
async function seed(): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO households (id, name, currency, timezone, created_at) VALUES ('h1', 'Casa', 'BRL', 'America/Sao_Paulo', '2026-01-01T00:00:00.000Z')",
  ).run();
  for (const [id, email, name, color] of [
    ['u1', 'membro-a@example.com', 'Membro A', '#c2185b'],
    ['u2', 'membro-b@example.com', "Membro B d'Exemplo", '#00796b'],
  ]) {
    await env.DB.prepare(
      `INSERT INTO users (id, household_id, email, display_name, password_hash, password_salt, password_iterations, color, theme, must_change_password, created_at, updated_at)
       VALUES (?, 'h1', ?, ?, 'segredo-hash', 'segredo-sal', 100000, ?, '{"themeId":"tema-b"}', 0, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    )
      .bind(id, email, name, color)
      .run();
  }
  await insertList({ id: 'l1', name: 'Mercado', kind: 'fixed', fixedKey: 'market', serverSeq: 1 });
  await insertList({
    id: 'l2',
    name: 'Feira',
    serverSeq: 4,
    deletedAt: '2026-02-01T00:00:00.000Z',
  });
  await insertItem({ id: 'i1', listId: 'l1', name: 'Arroz', serverSeq: 2 });
  await insertItem({ id: 'i2', listId: 'l1', name: AWKWARD_NAME, serverSeq: 3 });
  await env.DB.prepare(
    `UPDATE shopping_items SET quantity = 1.5, unit = 'kg', note = ?, checked_at = '2026-02-02T00:00:00.000Z', checked_by = 'u2' WHERE id = 'i2'`,
  )
    .bind('com "aspas", vírgula e\ttab')
    .run();
  await insertItem({
    id: 'i3',
    listId: 'l2',
    name: 'Maçã',
    serverSeq: 5,
    deletedAt: '2026-02-03T00:00:00.000Z',
  });
  await insertAccount({
    id: 'a1',
    name: AWKWARD_NAME,
    openingBalanceCents: -12345,
    serverSeq: 6,
  });
  await env.DB.prepare(
    `INSERT INTO categories (id, household_id, created_by, created_at, updated_at, server_seq,
       updated_by, client_updated_at, deleted_at, name, kind, icon, color, sort_order, archived_at)
     VALUES ('c1', 'h1', 'u1', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 7, 'u1',
       '2026-01-01T00:00:00.000Z', NULL, ?, 'expense', 'other', '#455a64', 10000,
       '2026-02-01T00:00:00.000Z')`,
  )
    .bind(AWKWARD_NAME)
    .run();
  await env.DB.prepare(
    `INSERT INTO transactions (id, household_id, created_by, created_at, updated_at, server_seq,
       updated_by, client_updated_at, deleted_at, kind, amount_cents, reported_balance_cents, date,
       account_id, to_account_id, card_id, invoice_month, category_id, tag_ids, member_id,
       description, notes, status)
     VALUES ('t1', 'h1', 'u1', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 8, 'u1',
       '2026-01-01T00:00:00.000Z', NULL, 'expense', 2590, NULL, '2026-03-15', 'a1', NULL, NULL,
       NULL, 'c1', '[]', 'u2', ?, NULL, 'confirmed')`,
  )
    .bind(AWKWARD_NAME)
    .run();
  await env.DB.prepare(
    `INSERT INTO credit_cards (id, household_id, created_by, created_at, updated_at, server_seq,
       updated_by, client_updated_at, deleted_at, name, closing_day, due_day, payment_account_id,
       limit_cents, color, sort_order, archived_at)
     VALUES ('k1', 'h1', 'u1', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 9, 'u1',
       '2026-01-01T00:00:00.000Z', NULL, ?, 10, 20, 'a1', 500000, NULL, 0, NULL)`,
  )
    .bind(AWKWARD_NAME)
    .run();
  await env.DB.prepare(
    `INSERT INTO tags (id, household_id, created_by, created_at, updated_at, server_seq,
       updated_by, client_updated_at, deleted_at, name, name_key, color, archived_at)
     VALUES ('g1', 'h1', 'u1', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 11, 'u1',
       '2026-01-01T00:00:00.000Z', NULL, ?, 'viagem', '#00796b', NULL)`,
  )
    .bind(AWKWARD_NAME)
    .run();
  await env.DB.prepare(
    `INSERT INTO transactions (id, household_id, created_by, created_at, updated_at, server_seq,
       updated_by, client_updated_at, deleted_at, kind, amount_cents, reported_balance_cents, date,
       account_id, to_account_id, card_id, invoice_month, invoice_corrected, category_id, tag_ids,
       member_id, description, notes, status)
     VALUES ('t2', 'h1', 'u1', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 10, 'u1',
       '2026-01-01T00:00:00.000Z', NULL, 'expense', 4500, NULL, '2026-03-15', 'a1', NULL, 'k1',
       '2026-05', 1, 'c1', '["g1"]', 'u2', NULL, NULL, 'confirmed')`,
  ).run();
  await env.DB.prepare(
    `INSERT INTO chores (id, household_id, created_by, created_at, updated_at, server_seq,
       updated_by, client_updated_at, deleted_at, title, due_date, recurrence, done_at)
     VALUES ('ch1', 'h1', 'u1', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 12, 'u1',
       '2026-01-01T00:00:00.000Z', NULL, ?, '2026-03-17', 'weekly', NULL)`,
  )
    .bind(AWKWARD_NAME)
    .run();
  await env.DB.prepare(
    `INSERT INTO chore_completions (id, household_id, created_by, created_at, updated_at, server_seq,
       updated_by, client_updated_at, deleted_at, chore_id, completed_by, completed_at, due_date, undone_at)
     VALUES ('cc1', 'h1', 'u2', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 13, 'u2',
       '2026-01-01T00:00:00.000Z', NULL, 'ch1', 'u2', '2026-03-10T15:00:00.000Z', '2026-03-10', NULL)`,
  ).run();
  await env.DB.prepare(
    "UPDATE transactions SET recurring_rule_id = 'r1', confirmed_at = '2026-02-20T09:30:00.000Z' WHERE id = 't1'",
  ).run();
  await env.DB.prepare(
    `INSERT INTO recurring_rules (id, household_id, created_by, created_at, updated_at, server_seq,
       updated_by, client_updated_at, deleted_at, kind, description, amount_cents, category_id,
       account_id, card_id, member_id, tag_ids, frequency, day_of_month, month_of_year, start_date,
       end_date, active)
     VALUES ('r1', 'h1', 'u1', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 12, 'u1',
       '2026-01-01T00:00:00.000Z', NULL, 'expense', ?, 10000, 'c1', 'a1', NULL, 'u2', '[]',
       'yearly', 29, 2, '2026-01-01', '2030-12-31', 0)`,
  )
    .bind(AWKWARD_NAME)
    .run();
  await env.DB.prepare(
    "INSERT INTO sync_counter (household_id, value, epoch) VALUES ('h1', 13, 'epoca-original')",
  ).run();
}

/** Every synced table as stored, keyed by table. */
async function readTables(): Promise<Record<SyncTable, BackupRow[]>> {
  const entries = await Promise.all(
    SYNC_TABLES.map(async (table) => {
      const { results } = await env.DB.prepare(SELECT_ALL[table]).all<BackupRow>();
      return [table, results] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<SyncTable, BackupRow[]>;
}

/** What the client would export: the household, the members without password data, and every table. */
async function exportFile(): Promise<string> {
  const household = await env.DB.prepare(
    'SELECT id, name, currency, timezone FROM households',
  ).first<{ id: string; name: string; currency: string; timezone: string }>();
  const { results } = await env.DB.prepare(
    'SELECT id, email, display_name, color, theme FROM users ORDER BY id',
  ).all<{ id: string; email: string; display_name: string; color: string; theme: string }>();
  const file = buildBackup({
    exportedAt: NOW,
    appSchemaVersion: 1,
    household: household as NonNullable<typeof household>,
    members: results.map((row) => ({
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      color: row.color,
      theme: JSON.parse(row.theme) as { themeId?: string },
    })),
    tables: await readTables(),
  });
  return JSON.stringify(file);
}

/** Empties the whole database, as the new, empty D1 the runbook restores into. */
async function wipe(): Promise<void> {
  for (const table of ALL_TABLES) {
    await env.DB.prepare(`DELETE FROM ${table}`).run();
  }
}

describe('backup round trip (GER-05)', () => {
  beforeAll(applyAllMigrations);
  beforeEach(wipe);

  it('GER-05: export, restore into an empty database and get the same data back, deleted records included', async () => {
    await seed();
    const before = await readTables();
    const exported = await exportFile();
    await wipe();

    const plan = await planRestore(parseBackup(exported), NOW);
    await run(plan.sql);

    expect(await readTables()).toEqual(before);
    for (const table of SYNC_TABLES) {
      expect(before[table].length).toBeGreaterThan(0);
      expect(Object.keys(before[table][0] as BackupRow).sort()).toEqual(
        [...BACKUP_COLUMNS[table]].sort(),
      );
    }
    expect(before.shopping_items.some((row) => row.deleted_at !== null)).toBe(true);
  });

  it('GER-05: the household and the members come back with the same ids, without the old passwords', async () => {
    await seed();
    const exported = await exportFile();
    await wipe();

    const plan = await planRestore(parseBackup(exported), NOW);
    await run(plan.sql);

    const { results } = await env.DB.prepare(
      'SELECT id, email, display_name, color, theme, must_change_password, password_hash FROM users ORDER BY id',
    ).all<Record<string, unknown>>();
    expect(results.map((row) => row.id)).toEqual(['u1', 'u2']);
    expect(results[1]).toMatchObject({
      email: 'membro-b@example.com',
      display_name: "Membro B d'Exemplo",
      color: '#00796b',
      theme: '{"themeId":"tema-b"}',
      must_change_password: 1,
    });
    expect(results.every((row) => row.password_hash !== 'segredo-hash')).toBe(true);
    expect(exported).not.toContain('segredo');
  });

  it('GER-05: each member signs in with the printed temporary password and must change it', async () => {
    await seed();
    const exported = await exportFile();
    await wipe();

    const plan = await planRestore(parseBackup(exported), NOW);
    await run(plan.sql);

    expect(plan.temporaryPasswords.map((entry) => entry.email)).toEqual([
      'membro-a@example.com',
      'membro-b@example.com',
    ]);
    for (const entry of plan.temporaryPasswords) {
      const result = await login(env.DB, {
        email: entry.email,
        password: entry.password,
        userAgent: '',
        now: NOW,
        defer: () => undefined,
      });
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.mustChangePassword).toBe(true);
    }
  });

  it('SYNC-01: the counter is the highest server_seq of the file and the epoch is a new one', async () => {
    await seed();
    const exported = await exportFile();
    await wipe();

    const plan = await planRestore(parseBackup(exported), NOW);
    await run(plan.sql);

    const counter = await env.DB.prepare(
      "SELECT value, epoch FROM sync_counter WHERE household_id = 'h1'",
    ).first<{ value: number; epoch: string }>();
    expect(counter?.value).toBe(13);
    expect(counter?.epoch).toMatch(/^[0-9a-f-]{36}$/);
    expect(counter?.epoch).not.toBe('epoca-original');
  });

  it('SEG-01: text that looks like SQL is stored as text, never run', async () => {
    await seed();
    const exported = await exportFile();
    await wipe();

    await run((await planRestore(parseBackup(exported), NOW)).sql);

    const awkward = await env.DB.prepare(
      "SELECT name, note FROM shopping_items WHERE id = 'i2'",
    ).first<{
      name: string;
      note: string;
    }>();
    expect(awkward?.name).toBe(AWKWARD_NAME);
    expect(await env.DB.prepare('SELECT COUNT(*) AS total FROM users').first('total')).toBe(2);
  });

  it('GER-05: restoring into a database that already has data is refused, never merged', async () => {
    await seed();
    const exported = await exportFile();

    await expect(run((await planRestore(parseBackup(exported), NOW)).sql)).rejects.toThrow();
    expect(await env.DB.prepare('SELECT COUNT(*) AS total FROM users').first('total')).toBe(2);
  });

  it('SYNC-01: new-epoch changes only the epoch, so the devices start over', async () => {
    await seed();

    await run(buildNewEpochSql('11111111-2222-3333-4444-555555555555'));

    const counter = await env.DB.prepare(
      "SELECT value, epoch FROM sync_counter WHERE household_id = 'h1'",
    ).first<{ value: number; epoch: string }>();
    expect(counter).toEqual({ value: 13, epoch: '11111111-2222-3333-4444-555555555555' });
  });

  it('GER-05: a file exported before the accounts existed still restores', async () => {
    await seed();
    const old = JSON.parse(await exportFile()) as {
      tables: Record<string, unknown>;
      counts: Record<string, unknown>;
    };
    delete old.tables.accounts;
    delete old.tables.transactions; // a file from before the accounts cannot hold them
    delete old.tables.credit_cards;
    delete old.tables.recurring_rules;
    delete old.counts.recurring_rules;
    delete old.counts.accounts;
    delete old.counts.transactions;
    delete old.counts.credit_cards;
    await wipe();

    await run((await planRestore(parseBackup(JSON.stringify(old)), NOW)).sql);

    const after = await readTables();
    expect(after.accounts).toEqual([]);
    expect(after.shopping_items).toHaveLength(3);
  });

  it('GER-05: a file exported with accounts but before the categories still restores', async () => {
    await seed();
    const old = JSON.parse(await exportFile()) as {
      tables: Record<string, unknown>;
      counts: Record<string, unknown>;
    };
    delete old.tables.categories;
    delete old.tables.transactions; // nor can a file from before the categories
    delete old.tables.credit_cards;
    delete old.tables.recurring_rules;
    delete old.counts.recurring_rules;
    delete old.counts.categories;
    delete old.counts.transactions;
    delete old.counts.credit_cards;
    await wipe();

    await run((await planRestore(parseBackup(JSON.stringify(old)), NOW)).sql);

    const after = await readTables();
    expect(after.categories).toEqual([]);
    expect(after.accounts).toHaveLength(1);
  });

  it('GER-05: a file exported before the transactions still restores', async () => {
    await seed();
    const old = JSON.parse(await exportFile()) as {
      tables: Record<string, unknown>;
      counts: Record<string, unknown>;
    };
    delete old.tables.transactions;
    delete old.tables.credit_cards; // the cards came after the transactions' first version
    delete old.counts.transactions;
    delete old.counts.credit_cards;
    await wipe();

    await run((await planRestore(parseBackup(JSON.stringify(old)), NOW)).sql);

    const after = await readTables();
    expect(after.transactions).toEqual([]);
    expect(after.categories).toHaveLength(1);
  });

  it('GER-05: a file exported before the cards, with transactions that lack the correction mark, still restores', async () => {
    await seed();
    const old = JSON.parse(await exportFile()) as {
      tables: Record<string, Record<string, unknown>[]>;
      counts: Record<string, number>;
    };
    delete old.tables.credit_cards;
    delete old.counts.credit_cards;
    old.tables.transactions = (old.tables.transactions ?? [])
      .filter((row) => row.card_id === null)
      .map((row) =>
        Object.fromEntries(
          Object.entries(row).filter(([column]) => column !== 'invoice_corrected'),
        ),
      );
    old.counts.transactions = old.tables.transactions.length;
    await wipe();

    await run((await planRestore(parseBackup(JSON.stringify(old)), NOW)).sql);

    const after = await readTables();
    expect(after.credit_cards).toEqual([]);
    expect(after.transactions).toHaveLength(1);
    expect(after.transactions[0]).toMatchObject({ id: 't1', invoice_corrected: 0 });
  });

  it('GER-05: a file exported before the tags still restores, with no tags', async () => {
    await seed();
    const old = JSON.parse(await exportFile()) as {
      tables: Record<string, unknown[]>;
      counts: Record<string, number>;
    };
    delete old.tables.tags;
    delete old.counts.tags;
    await wipe();

    await run((await planRestore(parseBackup(JSON.stringify(old)), NOW)).sql);

    const after = await readTables();
    expect(after.tags).toEqual([]);
    expect(after.transactions).toHaveLength(2);
  });

  it('GER-05: a file exported before the chores still restores, with no chores', async () => {
    await seed();
    const old = JSON.parse(await exportFile()) as {
      tables: Record<string, unknown[]>;
      counts: Record<string, number>;
    };
    for (const table of ['chores', 'chore_completions']) {
      delete old.tables[table];
      delete old.counts[table];
    }
    await wipe();

    await run((await planRestore(parseBackup(JSON.stringify(old)), NOW)).sql);

    const after = await readTables();
    expect(after.chores).toEqual([]);
    expect(after.chore_completions).toEqual([]);
    expect(after.transactions).toHaveLength(2);
  });

  it('SEG-01: new-epoch refuses an epoch that is not a UUID', () => {
    expect(() => buildNewEpochSql("x'; DROP TABLE users; --")).toThrow();
  });
});
