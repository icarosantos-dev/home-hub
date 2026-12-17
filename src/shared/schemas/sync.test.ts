import { completionId } from '../chores';
import { describe, expect, it } from 'vitest';
import { MAX_MUTATIONS_PER_BATCH } from '../sync-limits';
import {
  mutationSchema,
  postSyncBodySchema,
  SYNC_TABLES,
  SYNC_UPSERT_FIELDS,
  MAX_NOTE_LENGTH,
  MAX_ITEM_NAME_LENGTH,
  MAX_QUANTITY,
} from './sync';

const LIST_ID = '0192f0a0-0000-7000-8000-000000000001';
const ITEM_ID = '0192f0a0-0000-7000-8000-000000000002';
const MUTATION_ID = '0192f0a0-0000-7000-8000-000000000003';
const NOW = '2026-12-09T12:00:00.000Z';

/** A valid shopping item upsert; tests override one field at a time. */
function itemUpsert(record: Record<string, unknown> = {}): unknown {
  return {
    id: MUTATION_ID,
    table: 'shopping_items',
    op: 'upsert',
    record: {
      id: ITEM_ID,
      client_updated_at: NOW,
      created_at: NOW,
      list_id: LIST_ID,
      name: 'Arroz',
      name_key: 'arroz',
      quantity: 2,
      unit: 'kg',
      note: null,
      checked_at: null,
      checked_by: null,
      cleared_at: null,
      ...record,
    },
  };
}

describe('SYNC_TABLES', () => {
  it('SYNC-01: lists the synced tables that exist in this phase', () => {
    expect(SYNC_TABLES).toEqual([
      'shopping_lists',
      'shopping_items',
      'accounts',
      'categories',
      'credit_cards',
      'tags',
      'recurring_rules',
      'transactions',
      'chores',
      'chore_completions',
    ]);
  });
});

describe('postSyncBodySchema', () => {
  it('SEG-02: accepts one to ten mutations and refuses zero or eleven', () => {
    const mutation = { id: MUTATION_ID, table: 'x', op: 'y' };
    const body = (count: number) => ({ mutations: Array.from({ length: count }, () => mutation) });

    expect(postSyncBodySchema.safeParse(body(1)).success).toBe(true);
    expect(postSyncBodySchema.safeParse(body(MAX_MUTATIONS_PER_BATCH)).success).toBe(true);
    expect(postSyncBodySchema.safeParse(body(0)).success).toBe(false);
    expect(postSyncBodySchema.safeParse(body(MAX_MUTATIONS_PER_BATCH + 1)).success).toBe(false);
  });

  it('SEG-02: refuses unknown top-level keys and a mutation without a usable id', () => {
    expect(postSyncBodySchema.safeParse({ mutations: [], extra: 1 }).success).toBe(false);
    expect(postSyncBodySchema.safeParse({ mutations: [{ table: 'x' }] }).success).toBe(false);
    expect(postSyncBodySchema.safeParse({ mutations: [{ id: 'not-a-uuid' }] }).success).toBe(false);
  });

  it('SYNC-01: keeps an invalid mutation body so it can be rejected one by one, not as a 400', () => {
    const parsed = postSyncBodySchema.parse({
      mutations: [{ id: MUTATION_ID, table: 'unknown', op: 'upsert', record: 'oops' }],
    });
    expect(parsed.mutations[0]?.id).toBe(MUTATION_ID);
  });
});

describe('mutationSchema', () => {
  it('SYNC-01: accepts an item upsert and a delete', () => {
    expect(mutationSchema.safeParse(itemUpsert()).success).toBe(true);
    expect(
      mutationSchema.safeParse({
        id: MUTATION_ID,
        table: 'shopping_items',
        op: 'delete',
        recordId: ITEM_ID,
      }).success,
    ).toBe(true);
  });

  it('SYNC-01: accepts server-owned fields that the client stored, so they can be ignored', () => {
    const parsed = mutationSchema.safeParse(
      itemUpsert({ household_id: 'outro-lar', server_seq: 9, updated_by: 'x', updated_at: NOW }),
    );
    expect(parsed.success).toBe(true);
  });

  it('SEG-06: never carries a household or sequence value through to the service', () => {
    const parsed = mutationSchema.parse(itemUpsert({ household_id: 'outro-lar', server_seq: 9 }));
    expect(JSON.stringify(parsed)).not.toContain('outro-lar');
  });

  it.each([
    ['an unknown column', { surprise: 1 }],
    ['a name with only spaces', { name: '   ' }],
    ['a name longer than the limit', { name: 'a'.repeat(MAX_ITEM_NAME_LENGTH + 1) }],
    ['a name with a control character', { name: 'Ar\u0000roz' }],
    ['a note longer than the limit', { note: 'n'.repeat(MAX_NOTE_LENGTH + 1) }],
    ['a negative quantity', { quantity: -1 }],
    ['a quantity above the limit', { quantity: MAX_QUANTITY + 1 }],
    ['a quantity that is not finite', { quantity: Number.POSITIVE_INFINITY }],
    ['a quantity given as text', { quantity: '2' }],
    ['a date that is not ISO', { client_updated_at: 'ontem' }],
    ['a list id that is not a UUID', { list_id: "x'; DROP TABLE users;--" }],
    ['a missing list id', { list_id: undefined }],
  ])('SEG-02: refuses an item with %s', (_label, override) => {
    expect(mutationSchema.safeParse(itemUpsert(override)).success).toBe(false);
  });

  it('SEG-02: accepts the quantity and name limits exactly', () => {
    expect(
      mutationSchema.safeParse(
        itemUpsert({ quantity: MAX_QUANTITY, name: 'a'.repeat(MAX_ITEM_NAME_LENGTH) }),
      ).success,
    ).toBe(true);
    expect(mutationSchema.safeParse(itemUpsert({ quantity: 0 })).success).toBe(true);
  });

  it('COMP-01: a list is fixed with a known key or custom without one', () => {
    const list = (record: Record<string, unknown>) => ({
      id: MUTATION_ID,
      table: 'shopping_lists',
      op: 'upsert',
      record: { id: LIST_ID, client_updated_at: NOW, created_at: NOW, name: 'Mercado', ...record },
    });

    expect(mutationSchema.safeParse(list({ kind: 'fixed', fixed_key: 'market' })).success).toBe(
      true,
    );
    expect(mutationSchema.safeParse(list({ kind: 'custom', fixed_key: null })).success).toBe(true);
    expect(mutationSchema.safeParse(list({ kind: 'fixed', fixed_key: null })).success).toBe(false);
    expect(mutationSchema.safeParse(list({ kind: 'custom', fixed_key: 'market' })).success).toBe(
      false,
    );
    expect(mutationSchema.safeParse(list({ kind: 'fixed', fixed_key: 'bank' })).success).toBe(
      false,
    );
    expect(mutationSchema.safeParse(list({ kind: 'other', fixed_key: null })).success).toBe(false);
  });

  it('SEG-02: refuses an unknown table, an unknown operation and a delete without a record id', () => {
    expect(mutationSchema.safeParse({ ...(itemUpsert() as object), table: 'users' }).success).toBe(
      false,
    );
    expect(mutationSchema.safeParse({ ...(itemUpsert() as object), op: 'merge' }).success).toBe(
      false,
    );
    expect(
      mutationSchema.safeParse({ id: MUTATION_ID, table: 'shopping_items', op: 'delete' }).success,
    ).toBe(false);
  });
});

/** Values a table needs that the generic sample does not fit. */
const OWN_VALUES: Record<string, Record<string, unknown>> = {
  categories: { kind: 'expense', color: '#455a64' },
  credit_cards: {
    name: 'Cartão A',
    closing_day: 10,
    due_day: 20,
    payment_account_id: ITEM_ID,
    limit_cents: null,
  },
  tags: { name_key: 'arroz', color: '#455a64' },
  transactions: {
    kind: 'expense',
    amount_cents: 100,
    date: '2026-03-15',
    account_id: ITEM_ID,
    to_account_id: null,
    card_id: null,
    invoice_month: null,
    invoice_corrected: 0,
    reported_balance_cents: null,
    category_id: LIST_ID,
    tag_ids: '[]',
    member_id: 'u1',
    description: null,
    status: 'confirmed',
  },
  recurring_rules: {
    kind: 'expense',
    description: 'Internet',
    amount_cents: 100,
    category_id: LIST_ID,
    account_id: ITEM_ID,
    card_id: null,
    member_id: 'u1',
    tag_ids: '[]',
    frequency: 'monthly',
    day_of_month: 10,
    month_of_year: null,
    start_date: '2026-03-01',
    end_date: null,
    active: 1,
  },
  chores: { title: 'Regar as plantas' },
  chore_completions: {
    id: completionId(LIST_ID, null),
    chore_id: LIST_ID,
    completed_by: 'u1',
    completed_at: NOW,
  },
};

describe('SYNC_UPSERT_FIELDS', () => {
  it('SYNC-01: a record made of exactly these fields is accepted for each table', () => {
    const values: Record<string, unknown> = {
      id: ITEM_ID,
      created_at: NOW,
      client_updated_at: NOW,
      name: 'Arroz',
      kind: 'custom',
      fixed_key: null,
      list_id: LIST_ID,
      name_key: 'arroz',
      quantity: null,
      unit: null,
      note: null,
      checked_at: null,
      checked_by: null,
      cleared_at: null,
      type: 'wallet',
      opening_balance_cents: 0,
      opening_date: '2026-01-01',
      color: null,
      sort_order: 0,
      archived_at: null,
      icon: 'other',
    };

    for (const table of SYNC_TABLES) {
      // Categories and transactions have kinds and ids of their own, unlike a shopping list.
      const own: Record<string, unknown> = OWN_VALUES[table] ?? {};
      const record = Object.fromEntries(
        SYNC_UPSERT_FIELDS[table].map((field) => [field, own[field] ?? values[field]]),
      );
      const parsed = mutationSchema.safeParse({ id: MUTATION_ID, table, op: 'upsert', record });
      expect(parsed.success, table).toBe(true);
    }
  });

  it('SYNC-01: never lists a column that only the server writes', () => {
    for (const table of SYNC_TABLES) {
      for (const field of [
        'household_id',
        'server_seq',
        'updated_at',
        'updated_by',
        'created_by',
        'deleted_at',
      ]) {
        expect(SYNC_UPSERT_FIELDS[table]).not.toContain(field);
      }
    }
  });
});

describe('item record details', () => {
  /** The record that comes out of a successful parse. */
  function parsed(record: Record<string, unknown>): Record<string, unknown> | null {
    const result = mutationSchema.safeParse(itemUpsert(record));
    return result.success && result.data.op === 'upsert'
      ? (result.data.record as Record<string, unknown>)
      : null;
  }

  it('SEG-06: server-owned columns the client echoes back are dropped, the rest is kept', () => {
    const record = parsed({
      household_id: 'h-outro',
      server_seq: 9,
      created_by: 'u9',
      updated_at: NOW,
    });

    expect(record).not.toBeNull();
    expect(record).not.toHaveProperty('household_id');
    expect(record).not.toHaveProperty('server_seq');
    expect(record).not.toHaveProperty('created_by');
    expect(record).not.toHaveProperty('updated_at');
    expect(record).toMatchObject({ name: 'Arroz', quantity: 2 });
  });

  it('SEG-02: the unit is trimmed', () => {
    expect(parsed({ unit: '  kg  ' })?.unit).toBe('kg');
  });

  it('SEG-02: checked_by must be 1 to 64 characters', () => {
    expect(parsed({ checked_by: 'u1' })).not.toBeNull();
    expect(parsed({ checked_by: 'u'.repeat(64) })).not.toBeNull();
    expect(parsed({ checked_by: '' })).toBeNull();
    expect(parsed({ checked_by: 'u'.repeat(65) })).toBeNull();
  });
});
