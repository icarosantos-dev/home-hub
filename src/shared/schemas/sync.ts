import { z } from 'zod';
import { MAX_MUTATIONS_PER_BATCH } from '../sync-limits';

/** Synced tables that exist in the database so far; later phases add theirs with their own migration. */
export const SYNC_TABLES = ['shopping_lists', 'shopping_items'] as const;

/**
 * Columns a client sends when it upserts a record: the ones it owns. The server fills the rest (household, author,
 * sequence, audit times, deletion), so they never travel back (SEG-06).
 */
export const SYNC_UPSERT_FIELDS = {
  shopping_lists: ['id', 'created_at', 'client_updated_at', 'name', 'kind', 'fixed_key'],
  shopping_items: [
    'id',
    'created_at',
    'client_updated_at',
    'list_id',
    'name',
    'name_key',
    'quantity',
    'unit',
    'note',
    'checked_at',
    'checked_by',
    'cleared_at',
  ],
} as const satisfies Record<(typeof SYNC_TABLES)[number], readonly string[]>;

/** Longest shopping list or item name accepted (SEG-02). */
export const MAX_ITEM_NAME_LENGTH = 120;
/** Longest item note accepted (SEG-02). */
export const MAX_NOTE_LENGTH = 1000;
/** Longest unit accepted: the suggested ones are short and the field takes free text (COMP-02). */
export const MAX_UNIT_LENGTH = 20;
/** Largest item quantity accepted (SEG-02). */
export const MAX_QUANTITY = 1_000_000;

/** Longest member id accepted; membership of the household is checked by the server, not by the format. */
const MAX_USER_ID_LENGTH = 64;
const CONTROL_CHARACTERS = /\p{Cc}/u;
const FIXED_LIST_KEYS = ['market', 'pharmacy'] as const;

const idSchema = z.uuid();
const timestampSchema = z.iso.datetime();
const nameSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_ITEM_NAME_LENGTH)
  .refine((name) => !CONTROL_CHARACTERS.test(name));

/**
 * Columns only the server may set. The client stores them from GET, so it may echo them back;
 * they are accepted here and dropped by {@link withoutServerFields}, never written (SEG-06).
 */
const serverOwnedFields = {
  household_id: z.unknown().optional(),
  created_by: z.unknown().optional(),
  updated_at: z.unknown().optional(),
  server_seq: z.unknown().optional(),
  updated_by: z.unknown().optional(),
  deleted_at: z.unknown().optional(),
};

const commonFields = {
  id: idSchema,
  created_at: timestampSchema,
  client_updated_at: timestampSchema,
  ...serverOwnedFields,
};

const SERVER_OWNED_KEYS = new Set<string>(Object.keys(serverOwnedFields));

/** Removes the server-owned columns from a parsed record. */
function withoutServerFields<T extends object>(record: T): Omit<T, keyof typeof serverOwnedFields> {
  const kept = Object.entries(record).filter(([key]) => !SERVER_OWNED_KEYS.has(key));
  return Object.fromEntries(kept) as Omit<T, keyof typeof serverOwnedFields>;
}

const shoppingListRecordSchema = z
  .strictObject({
    ...commonFields,
    name: nameSchema,
    kind: z.enum(['fixed', 'custom']),
    fixed_key: z.enum(FIXED_LIST_KEYS).nullable().default(null),
  })
  .refine((list) => (list.kind === 'fixed') === (list.fixed_key !== null))
  .transform(withoutServerFields);

const shoppingItemRecordSchema = z
  .strictObject({
    ...commonFields,
    list_id: idSchema,
    name: nameSchema,
    name_key: z.string().min(1).max(MAX_ITEM_NAME_LENGTH),
    quantity: z.number().min(0).max(MAX_QUANTITY).nullable().default(null),
    unit: z.string().trim().max(MAX_UNIT_LENGTH).nullable().default(null),
    note: z.string().max(MAX_NOTE_LENGTH).nullable().default(null),
    checked_at: timestampSchema.nullable().default(null),
    checked_by: z.string().min(1).max(MAX_USER_ID_LENGTH).nullable().default(null),
    cleared_at: timestampSchema.nullable().default(null),
  })
  .transform(withoutServerFields);

const mutationId = idSchema;

/** One validated mutation of the outbox: an upsert of a whole record or a delete by id (SYNC-01). */
export const mutationSchema = z.union([
  z.strictObject({
    id: mutationId,
    table: z.literal('shopping_lists'),
    op: z.literal('upsert'),
    record: shoppingListRecordSchema,
  }),
  z.strictObject({
    id: mutationId,
    table: z.literal('shopping_items'),
    op: z.literal('upsert'),
    record: shoppingItemRecordSchema,
  }),
  z.strictObject({
    id: mutationId,
    table: z.enum(SYNC_TABLES),
    op: z.literal('delete'),
    recordId: idSchema,
  }),
]);

/** A mutation that passed validation. */
export type Mutation = z.infer<typeof mutationSchema>;

/**
 * Envelope of POST /api/sync. Only the shape of the batch is strict here: each mutation just needs an id,
 * so that a bad one can be answered as `rejected` without failing the 9 good ones (SYNC-01, SEG-02).
 */
export const postSyncBodySchema = z.strictObject({
  mutations: z
    .array(z.looseObject({ id: mutationId }))
    .min(1)
    .max(MAX_MUTATIONS_PER_BATCH),
});
