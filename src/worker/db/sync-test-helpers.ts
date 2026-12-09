import { env } from 'cloudflare:test';

export const NOW = new Date('2026-12-09T12:00:00.000Z');
export const EARLIER = '2026-12-09T10:00:00.000Z';
export const LATER = '2026-12-09T11:00:00.000Z';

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

/** Reads one row of a synced table by id, whatever household it belongs to. */
export async function rowOf(
  table: 'shopping_lists' | 'shopping_items',
  rowId: string,
): Promise<Record<string, unknown> | null> {
  const sql =
    table === 'shopping_lists'
      ? 'SELECT * FROM shopping_lists WHERE id = ?'
      : 'SELECT * FROM shopping_items WHERE id = ?';
  return env.DB.prepare(sql).bind(rowId).first<Record<string, unknown>>();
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
  table: 'shopping_lists' | 'shopping_items',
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
