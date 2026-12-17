import { env } from 'cloudflare:test';
import { completionId } from '../../shared/chores';
import type { SYNC_TABLES } from '../../shared/schemas/sync';

type SyncTable = (typeof SYNC_TABLES)[number];

/** One fixed statement per table: the lint rule forbids building SQL from strings. */
const SELECT_BY_ID: Record<SyncTable, string> = {
  shopping_lists: 'SELECT * FROM shopping_lists WHERE id = ?',
  shopping_items: 'SELECT * FROM shopping_items WHERE id = ?',
  accounts: 'SELECT * FROM accounts WHERE id = ?',
  categories: 'SELECT * FROM categories WHERE id = ?',
  credit_cards: 'SELECT * FROM credit_cards WHERE id = ?',
  tags: 'SELECT * FROM tags WHERE id = ?',
  recurring_rules: 'SELECT * FROM recurring_rules WHERE id = ?',
  transactions: 'SELECT * FROM transactions WHERE id = ?',
  chores: 'SELECT * FROM chores WHERE id = ?',
  chore_completions: 'SELECT * FROM chore_completions WHERE id = ?',
};

export const NOW = new Date('2026-01-01T12:00:00.000Z');
export const EARLIER = '2026-01-01T10:00:00.000Z';
export const LATER = '2026-01-01T11:00:00.000Z';

/** A UUID-shaped id that is easy to read in a failing test: `id(7)` is `...-000000000007`. */
export function id(number: number): string {
  return `0192f0a0-0000-7000-8000-${String(number).padStart(12, '0')}`;
}

/** Makes the database refuse an item named "Explode", to test a write that passes validation but fails in D1. */
export async function installFailingItemTrigger(): Promise<void> {
  await env.DB.prepare(
    `CREATE TRIGGER IF NOT EXISTS fail_explode BEFORE INSERT ON shopping_items WHEN NEW.name = 'Explode'
     BEGIN SELECT RAISE(ABORT, 'boom'); END`,
  ).run();
}

/** Gives a household its sync counter row, as the owner's create-user script does. */
export async function seedSyncCounter(householdId: string, value = 0, epoch = 'epoca-1') {
  await env.DB.prepare(
    'INSERT OR REPLACE INTO sync_counter (household_id, value, epoch) VALUES (?, ?, ?)',
  )
    .bind(householdId, value, epoch)
    .run();
}

/** Reads the current counter value of a household. */
export async function counterValue(householdId: string): Promise<number> {
  const row = await env.DB.prepare('SELECT value FROM sync_counter WHERE household_id = ?')
    .bind(householdId)
    .first<{ value: number }>();
  return row?.value ?? -1;
}

export interface StoredList {
  id: string;
  householdId?: string;
  name?: string;
  kind?: 'fixed' | 'custom';
  fixedKey?: string | null;
  serverSeq?: number;
  clientUpdatedAt?: string;
  deletedAt?: string | null;
}

/** Inserts a shopping list straight into the database, created by user u1. */
export async function insertList(list: StoredList): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO shopping_lists (id, household_id, created_by, created_at, updated_at, server_seq,
       updated_by, client_updated_at, deleted_at, name, kind, fixed_key)
     VALUES (?, ?, 'u1', ?, ?, ?, 'u1', ?, ?, ?, ?, ?)`,
  )
    .bind(
      list.id,
      list.householdId ?? 'h1',
      EARLIER,
      EARLIER,
      list.serverSeq ?? 1,
      list.clientUpdatedAt ?? EARLIER,
      list.deletedAt ?? null,
      list.name ?? 'Lista',
      list.kind ?? 'custom',
      list.fixedKey ?? null,
    )
    .run();
}

export interface StoredItem {
  id: string;
  listId: string;
  householdId?: string;
  name?: string;
  serverSeq?: number;
  clientUpdatedAt?: string;
  deletedAt?: string | null;
}

/** Inserts a shopping item straight into the database, created by user u1. */
export async function insertItem(item: StoredItem): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO shopping_items (id, household_id, created_by, created_at, updated_at, server_seq,
       updated_by, client_updated_at, deleted_at, list_id, name, name_key)
     VALUES (?, ?, 'u1', ?, ?, ?, 'u1', ?, ?, ?, ?, ?)`,
  )
    .bind(
      item.id,
      item.householdId ?? 'h1',
      EARLIER,
      EARLIER,
      item.serverSeq ?? 1,
      item.clientUpdatedAt ?? EARLIER,
      item.deletedAt ?? null,
      item.listId,
      item.name ?? 'Arroz',
      (item.name ?? 'Arroz').toLowerCase(),
    )
    .run();
}

export interface StoredAccount {
  id: string;
  householdId?: string;
  name?: string;
  openingBalanceCents?: number;
  serverSeq?: number;
}

/** Inserts an account straight into the database, created by user u1. */
export async function insertAccount(account: StoredAccount): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO accounts (id, household_id, created_by, created_at, updated_at, server_seq,
       updated_by, client_updated_at, deleted_at, name, type, opening_balance_cents, opening_date,
       color, sort_order, archived_at)
     VALUES (?, ?, 'u1', ?, ?, ?, 'u1', ?, NULL, ?, 'checking', ?, '2026-01-01', NULL, 0, NULL)`,
  )
    .bind(
      account.id,
      account.householdId ?? 'h1',
      EARLIER,
      EARLIER,
      account.serverSeq ?? 1,
      EARLIER,
      account.name ?? 'Conta',
      account.openingBalanceCents ?? 0,
    )
    .run();
}

/** An upsert mutation for an account, as the client sends it. */
export function accountUpsert(
  mutationNumber: number,
  accountNumber: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: id(mutationNumber),
    table: 'accounts',
    op: 'upsert',
    record: {
      id: id(accountNumber),
      created_at: EARLIER,
      client_updated_at: LATER,
      name: 'Carteira',
      type: 'wallet',
      opening_balance_cents: 1000,
      opening_date: '2026-01-01',
      ...overrides,
    },
  };
}

/** An upsert mutation for a category, as the client sends it. */
export function categoryUpsert(
  mutationNumber: number,
  categoryNumber: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: id(mutationNumber),
    table: 'categories',
    op: 'upsert',
    record: {
      id: id(categoryNumber),
      created_at: EARLIER,
      client_updated_at: LATER,
      name: 'Mercado',
      kind: 'expense',
      icon: 'market',
      color: '#00796b',
      ...overrides,
    },
  };
}

/** An upsert mutation for the tag "viagem", as the client sends it. */
export function tagUpsert(
  mutationNumber: number,
  tagNumber: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: id(mutationNumber),
    table: 'tags',
    op: 'upsert',
    record: {
      id: id(tagNumber),
      created_at: EARLIER,
      client_updated_at: LATER,
      name: 'Viagem',
      name_key: 'viagem',
      color: '#00796b',
      ...overrides,
    },
  };
}

/** An upsert mutation for a credit card paid from the household's first account, as the client sends it. */
export function cardUpsert(
  mutationNumber: number,
  cardNumber: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: id(mutationNumber),
    table: 'credit_cards',
    op: 'upsert',
    record: {
      id: id(cardNumber),
      created_at: EARLIER,
      client_updated_at: LATER,
      name: 'Cartão A',
      closing_day: 10,
      due_day: 20,
      payment_account_id: id(20),
      ...overrides,
    },
  };
}

/** An upsert mutation for an expense of the household's first account and expense category, as the client sends it. */
export function transactionUpsert(
  mutationNumber: number,
  transactionNumber: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: id(mutationNumber),
    table: 'transactions',
    op: 'upsert',
    record: {
      id: id(transactionNumber),
      created_at: EARLIER,
      client_updated_at: LATER,
      kind: 'expense',
      amount_cents: 2590,
      date: '2026-03-15',
      account_id: id(20),
      category_id: id(30),
      member_id: 'u1',
      description: 'Feira',
      ...overrides,
    },
  };
}

/** An upsert mutation for a monthly expense rule of the household's first account and expense category. */
export function ruleUpsert(
  mutationNumber: number,
  ruleNumber: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: id(mutationNumber),
    table: 'recurring_rules',
    op: 'upsert',
    record: {
      id: id(ruleNumber),
      created_at: EARLIER,
      client_updated_at: LATER,
      kind: 'expense',
      description: 'Internet',
      amount_cents: 10000,
      category_id: id(30),
      account_id: id(20),
      member_id: 'u1',
      frequency: 'monthly',
      day_of_month: 10,
      start_date: '2026-03-01',
      ...overrides,
    },
  };
}

/** Reads one row of a synced table by id, whatever household it belongs to. */
export async function rowOf(
  table: SyncTable,
  rowId: string,
): Promise<Record<string, unknown> | null> {
  return env.DB.prepare(SELECT_BY_ID[table]).bind(rowId).first<Record<string, unknown>>();
}

/** An upsert mutation for a custom list, as the client sends it. */
export function listUpsert(
  mutationNumber: number,
  listNumber: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: id(mutationNumber),
    table: 'shopping_lists',
    op: 'upsert',
    record: {
      id: id(listNumber),
      created_at: EARLIER,
      client_updated_at: LATER,
      name: 'Feira',
      kind: 'custom',
      fixed_key: null,
      ...overrides,
    },
  };
}

/** An upsert mutation for an item in a list, as the client sends it. */
export function itemUpsert(
  mutationNumber: number,
  itemNumber: number,
  listNumber: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: id(mutationNumber),
    table: 'shopping_items',
    op: 'upsert',
    record: {
      id: id(itemNumber),
      created_at: EARLIER,
      client_updated_at: LATER,
      list_id: id(listNumber),
      name: 'Arroz',
      name_key: 'arroz',
      quantity: 2,
      unit: 'kg',
      ...overrides,
    },
  };
}

/** A delete mutation. */
export function deleteMutation(
  mutationNumber: number,
  table: SyncTable,
  recordNumber: number,
): Record<string, unknown> {
  return { id: id(mutationNumber), table, op: 'delete', recordId: id(recordNumber) };
}

interface CountedStatement {
  inner: D1PreparedStatement;
  bind: (...values: unknown[]) => CountedStatement;
  run: () => Promise<unknown>;
  all: () => Promise<unknown>;
  first: (column?: string) => Promise<unknown>;
}

/** Wraps the D1 binding to count queries the way the free plan does: each statement run and each batch is 1. */
export function countingDatabase(database: D1Database): { db: D1Database; count: () => number } {
  let queries = 0;
  /** Counts one query and returns the result of the real call. */
  const counted = <T>(call: () => Promise<T>): Promise<T> => {
    queries += 1;
    return call();
  };
  /** Wraps one prepared statement so running it counts a query. */
  const wrap = (inner: D1PreparedStatement): CountedStatement => ({
    inner,
    bind: (...values) => wrap(inner.bind(...values)),
    run: () => counted(() => inner.run()),
    all: () => counted(() => inner.all()),
    first: (column) => counted(() => inner.first(column as string)),
  });
  const db = {
    prepare: (sql: string) => wrap(database.prepare(sql)),
    batch: (statements: CountedStatement[]) =>
      counted(() => database.batch(statements.map((statement) => statement.inner))),
  } as unknown as D1Database;
  return { db, count: () => queries };
}

/** An upsert mutation for a chore, as the client sends it. */
export function choreUpsert(
  mutationNumber: number,
  choreNumber: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: id(mutationNumber),
    table: 'chores',
    op: 'upsert',
    record: {
      id: id(choreNumber),
      created_at: EARLIER,
      client_updated_at: LATER,
      title: 'Regar as plantas',
      due_date: null,
      recurrence: null,
      done_at: null,
      ...overrides,
    },
  };
}

/** An upsert mutation for the completion of one occurrence of a chore, done by u1, as the client sends it. */
export function completionUpsert(
  mutationNumber: number,
  choreNumber: number,
  dueDate: string | null,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: id(mutationNumber),
    table: 'chore_completions',
    op: 'upsert',
    record: {
      id: completionId(id(choreNumber), dueDate),
      created_at: EARLIER,
      client_updated_at: LATER,
      chore_id: id(choreNumber),
      completed_by: 'u1',
      completed_at: LATER,
      due_date: dueDate,
      undone_at: null,
      ...overrides,
    },
  };
}
