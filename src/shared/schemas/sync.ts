import { z } from 'zod';
import { CATEGORY_ICONS, CATEGORY_KINDS } from '../categories';
import { ADJUSTMENT_KIND, CARD_PAYMENT_KIND, STORED_TRANSACTION_KINDS } from '../transactions';
import { MEMBER_COLORS } from '../member-colors';
import { completionId, MAX_CHORE_DATE, MIN_CHORE_DATE } from '../chores';
import { MAX_INSTALLMENTS, MIN_INSTALLMENTS } from '../installments';
import { MAX_AMOUNT_CENTS } from '../money';
import { FREQUENCIES } from '../recurring';
import { RECURRENCES } from '../recurrence';
import { MAX_TAG_NAME_LENGTH, MAX_TAGS_PER_TRANSACTION, tagKey } from '../tags';
import { MAX_MUTATIONS_PER_BATCH, MAX_SORT_ORDER } from '../sync-limits';

/** Synced tables that exist in the database so far; later phases add theirs with their own migration. */
export const SYNC_TABLES = [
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
] as const;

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
  accounts: [
    'id',
    'created_at',
    'client_updated_at',
    'name',
    'type',
    'opening_balance_cents',
    'opening_date',
    'color',
    'sort_order',
    'archived_at',
  ],
  categories: [
    'id',
    'created_at',
    'client_updated_at',
    'name',
    'kind',
    'icon',
    'color',
    'sort_order',
    'archived_at',
  ],
  credit_cards: [
    'id',
    'created_at',
    'client_updated_at',
    'name',
    'closing_day',
    'due_day',
    'payment_account_id',
    'limit_cents',
    'color',
    'sort_order',
    'archived_at',
  ],
  tags: ['id', 'created_at', 'client_updated_at', 'name', 'name_key', 'color', 'archived_at'],
  recurring_rules: [
    'id',
    'created_at',
    'client_updated_at',
    'kind',
    'description',
    'amount_cents',
    'category_id',
    'account_id',
    'card_id',
    'member_id',
    'tag_ids',
    'frequency',
    'day_of_month',
    'month_of_year',
    'start_date',
    'end_date',
    'active',
  ],
  transactions: [
    'id',
    'created_at',
    'client_updated_at',
    'kind',
    'amount_cents',
    'reported_balance_cents',
    'date',
    'account_id',
    'to_account_id',
    'card_id',
    'invoice_month',
    'invoice_corrected',
    'installment_group_id',
    'installment_number',
    'installment_count',
    'category_id',
    'tag_ids',
    'member_id',
    'description',
    'notes',
    'status',
    'recurring_rule_id',
    'confirmed_at',
  ],
  chores: ['id', 'created_at', 'client_updated_at', 'title', 'due_date', 'recurrence', 'done_at'],
  chore_completions: [
    'id',
    'created_at',
    'client_updated_at',
    'chore_id',
    'completed_by',
    'completed_at',
    'due_date',
    'undone_at',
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

/** The kinds of account a household registers (FIN-01). */
export const ACCOUNT_TYPES = ['checking', 'savings', 'wallet', 'other'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];
export { MAX_SORT_ORDER };

/** Longest transaction description accepted (SEG-02). */
export const MAX_DESCRIPTION_LENGTH = 200;
/** The first and last calendar dates a transaction may have (SEG-02). */
export const MIN_TRANSACTION_DATE = '2000-01-01';
export const MAX_TRANSACTION_DATE = '2100-12-31';
/** The first and last invoice months a transaction may point to (SEG-02). */
export const MIN_INVOICE_MONTH = '2000-01';
export const MAX_INVOICE_MONTH = '2100-12';

/** Longest member id accepted; membership of the household is checked by the server, not by the format. */
const MAX_USER_ID_LENGTH = 64;
const CONTROL_CHARACTERS = /\p{Cc}/u;
const FIXED_LIST_KEYS = ['market', 'pharmacy'] as const;

const idSchema = z.uuid();
const timestampSchema = z.iso.datetime();
/** A name a person types: not blank, bounded and without control characters (SEG-02). */
export const nameSchema = z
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

const accountRecordSchema = z
  .strictObject({
    ...commonFields,
    name: nameSchema,
    type: z.enum(ACCOUNT_TYPES),
    opening_balance_cents: z.number().int().min(-MAX_AMOUNT_CENTS).max(MAX_AMOUNT_CENTS),
    opening_date: z.iso.date(),
    color: z.enum(MEMBER_COLORS).nullable().default(null),
    sort_order: z.number().int().min(0).max(MAX_SORT_ORDER).default(0),
    archived_at: timestampSchema.nullable().default(null),
  })
  .transform(withoutServerFields);

const categoryRecordSchema = z
  .strictObject({
    ...commonFields,
    name: nameSchema,
    kind: z.enum(CATEGORY_KINDS),
    icon: z.enum(CATEGORY_ICONS),
    color: z.enum(MEMBER_COLORS),
    sort_order: z.number().int().min(0).max(MAX_SORT_ORDER).default(0),
    archived_at: timestampSchema.nullable().default(null),
  })
  .transform(withoutServerFields);

const creditCardRecordSchema = z
  .strictObject({
    ...commonFields,
    name: nameSchema,
    closing_day: z.number().int().min(1).max(31),
    due_day: z.number().int().min(1).max(31),
    payment_account_id: idSchema,
    limit_cents: z.number().int().min(1).max(MAX_AMOUNT_CENTS).nullable().default(null),
    color: z.enum(MEMBER_COLORS).nullable().default(null),
    sort_order: z.number().int().min(0).max(MAX_SORT_ORDER).default(0),
    archived_at: timestampSchema.nullable().default(null),
  })
  .transform(withoutServerFields);

/** Characters one id takes inside `tag_ids`: the 36 of a UUID, two quotes and a comma. */
const STORED_TAG_ID_LENGTH = 36 + 3;
/** The two brackets of the array, minus the comma the last id does not have. */
const BRACKETS_LESS_LAST_COMMA = 2 - 1;

/** A tag name a person types: not blank, short and without control characters (FIN-07, SEG-02). */
const tagNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_TAG_NAME_LENGTH)
  .refine((name) => !CONTROL_CHARACTERS.test(name));

const tagRecordSchema = z
  .strictObject({
    ...commonFields,
    name: tagNameSchema,
    name_key: z.string().min(1).max(MAX_TAG_NAME_LENGTH),
    color: z.enum(MEMBER_COLORS),
    archived_at: timestampSchema.nullable().default(null),
  })
  .refine((tag) => tag.name_key === tagKey(tag.name))
  .transform(withoutServerFields);

/**
 * The `tag_ids` text of a transaction: a JSON array, written the way the app writes it (no spaces), of distinct ids,
 * at most {@link MAX_TAGS_PER_TRANSACTION}. That the tags belong to the household is checked by the SQL (SEG-06).
 */
const tagIdsSchema = z
  .string()
  .max(MAX_TAGS_PER_TRANSACTION * STORED_TAG_ID_LENGTH + BRACKETS_LESS_LAST_COMMA)
  .refine((stored) => {
    try {
      const parsed = z.array(idSchema).max(MAX_TAGS_PER_TRANSACTION).safeParse(JSON.parse(stored));
      return (
        parsed.success &&
        new Set(parsed.data).size === parsed.data.length &&
        JSON.stringify(parsed.data) === stored
      );
    } catch {
      return false;
    }
  });

/** A description a person types: not blank, bounded and without control characters (SEG-02). */
export const descriptionSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_DESCRIPTION_LENGTH)
  .refine((text) => !CONTROL_CHARACTERS.test(text));

/** The columns {@link checkTransactionShape} reads. */
interface TransactionShape {
  kind: (typeof STORED_TRANSACTION_KINDS)[number];
  amount_cents: number;
  reported_balance_cents: number | null;
  tag_ids: string;
  to_account_id: string | null;
  account_id: string;
  card_id: string | null;
  invoice_month: string | null;
  invoice_corrected: 0 | 1;
  installment_group_id: string | null;
  installment_number: number | null;
  installment_count: number | null;
  category_id: string | null;
  status: 'confirmed' | 'planned';
  recurring_rule_id: string | null;
  confirmed_at: string | null;
}

/**
 * Whether a transaction may have its status: only an expense or an income generated by a rule can be planned (FIN-17),
 * and only one that was planned and no longer is can say when it was confirmed (FIN-18).
 */
function statusFits(record: TransactionShape): boolean {
  const fromRule = record.recurring_rule_id !== null;
  if (record.status === 'confirmed') return fromRule || record.confirmed_at === null;
  return (
    fromRule &&
    record.confirmed_at === null &&
    (record.kind === 'expense' || record.kind === 'income')
  );
}

/**
 * Whether the three installment columns fit together: all empty, or all filled on a card purchase with a number inside
 * the count (FIN-14, SEG-02).
 */
function installmentFits(record: TransactionShape): boolean {
  const { installment_group_id: group, installment_number: number } = record;
  const count = record.installment_count;
  if (group === null && number === null && count === null) return true;
  if (group === null || number === null || count === null) return false;
  return record.kind === 'expense' && record.card_id !== null && number <= count;
}

/**
 * Whether the two money columns fit the kind: an adjustment carries the reported balance and a 0 amount (the column is
 * required, docs/04), every other kind an amount above zero and no reported balance.
 */
function moneyFitsKind(record: TransactionShape): boolean {
  return record.kind === ADJUSTMENT_KIND
    ? record.amount_cents === 0 && record.reported_balance_cents !== null
    : record.amount_cents > 0 && record.reported_balance_cents === null;
}

/** Whether the destination account, category, card and tag columns fit the kind of the transaction. */
function fitsKind(record: TransactionShape): boolean {
  const hasCard = record.card_id !== null;
  const hasInvoice = record.invoice_month !== null;
  const noCardColumns = !hasCard && !hasInvoice && record.invoice_corrected === 0;
  switch (record.kind) {
    case ADJUSTMENT_KIND:
      return (
        record.to_account_id === null &&
        record.category_id === null &&
        record.tag_ids === '[]' &&
        noCardColumns
      );
    case 'transfer':
      return (
        record.to_account_id !== null &&
        record.to_account_id !== record.account_id &&
        record.category_id === null &&
        noCardColumns
      );
    case CARD_PAYMENT_KIND:
      return (
        record.to_account_id === null &&
        record.category_id === null &&
        hasCard &&
        hasInvoice &&
        record.invoice_corrected === 0
      );
    case 'income':
      return record.to_account_id === null && record.category_id !== null && noCardColumns;
    default:
      return (
        record.to_account_id === null &&
        record.category_id !== null &&
        hasCard === hasInvoice &&
        (hasCard || record.invoice_corrected === 0)
      );
  }
}

/** Adds an issue when a transaction's accounts, category and card do not fit its kind (docs/04 › integrity rules). */
function checkTransactionShape(record: TransactionShape, context: z.RefinementCtx): void {
  const fits = [moneyFitsKind, fitsKind, installmentFits, statusFits].every((rule) => rule(record));
  if (!fits) context.addIssue({ code: 'custom', message: 'Fields do not fit the kind' });
}

/** An invoice month: `YYYY-MM` within the supported years (SEG-02). */
const invoiceMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
  .refine((month) => month >= MIN_INVOICE_MONTH && month <= MAX_INVOICE_MONTH);

const transactionRecordSchema = z
  .strictObject({
    ...commonFields,
    kind: z.enum(STORED_TRANSACTION_KINDS),
    amount_cents: z.number().int().min(0).max(MAX_AMOUNT_CENTS),
    reported_balance_cents: z
      .number()
      .int()
      .min(-MAX_AMOUNT_CENTS)
      .max(MAX_AMOUNT_CENTS)
      .nullable()
      .default(null),
    date: z.iso
      .date()
      .refine((date) => date >= MIN_TRANSACTION_DATE && date <= MAX_TRANSACTION_DATE),
    account_id: idSchema,
    to_account_id: idSchema.nullable().default(null),
    card_id: idSchema.nullable().default(null),
    invoice_month: invoiceMonthSchema.nullable().default(null),
    invoice_corrected: z.union([z.literal(0), z.literal(1)]).default(0),
    installment_group_id: idSchema.nullable().default(null),
    installment_number: z.number().int().min(1).max(MAX_INSTALLMENTS).nullable().default(null),
    installment_count: z
      .number()
      .int()
      .min(MIN_INSTALLMENTS)
      .max(MAX_INSTALLMENTS)
      .nullable()
      .default(null),
    category_id: idSchema.nullable().default(null),
    tag_ids: tagIdsSchema.default('[]'),
    member_id: z.string().min(1).max(MAX_USER_ID_LENGTH),
    description: descriptionSchema.nullable().default(null),
    notes: z.string().max(MAX_NOTE_LENGTH).nullable().default(null),
    status: z.enum(['confirmed', 'planned']).default('confirmed'),
    recurring_rule_id: idSchema.nullable().default(null),
    confirmed_at: timestampSchema.nullable().default(null),
  })
  .superRefine(checkTransactionShape)
  .transform(withoutServerFields);

/** A day a recurring rule starts or ends on: within the years a transaction may have (SEG-02). */
const ruleDateSchema = z.iso
  .date()
  .refine((date) => date >= MIN_TRANSACTION_DATE && date <= MAX_TRANSACTION_DATE);

const recurringRuleRecordSchema = z
  .strictObject({
    ...commonFields,
    kind: z.enum(['expense', 'income']),
    description: descriptionSchema,
    amount_cents: z.number().int().min(1).max(MAX_AMOUNT_CENTS),
    category_id: idSchema,
    account_id: idSchema,
    card_id: idSchema.nullable().default(null),
    member_id: z.string().min(1).max(MAX_USER_ID_LENGTH),
    tag_ids: tagIdsSchema.default('[]'),
    frequency: z.enum(FREQUENCIES),
    day_of_month: z.number().int().min(1).max(31),
    month_of_year: z.number().int().min(1).max(12).nullable().default(null),
    start_date: ruleDateSchema,
    end_date: ruleDateSchema.nullable().default(null),
    active: z.union([z.literal(0), z.literal(1)]).default(1),
  })
  .refine((rule) => (rule.frequency === 'yearly') === (rule.month_of_year !== null))
  .refine((rule) => rule.end_date === null || rule.end_date >= rule.start_date)
  .refine((rule) => rule.kind === 'expense' || rule.card_id === null)
  .transform(withoutServerFields);

/** The date an occurrence of a chore is due, within the supported years (SEG-02). */
const choreDateSchema = z.iso
  .date()
  .refine((date) => date >= MIN_CHORE_DATE && date <= MAX_CHORE_DATE);

const choreRecordSchema = z
  .strictObject({
    ...commonFields,
    title: nameSchema,
    due_date: choreDateSchema.nullable().default(null),
    recurrence: z.enum(RECURRENCES).nullable().default(null),
    done_at: timestampSchema.nullable().default(null),
  })
  .refine((chore) => chore.recurrence === null || chore.due_date !== null)
  .refine((chore) => chore.recurrence === null || chore.done_at === null)
  .transform(withoutServerFields);

const choreCompletionRecordSchema = z
  .strictObject({
    ...commonFields,
    chore_id: idSchema,
    completed_by: z.string().min(1).max(MAX_USER_ID_LENGTH),
    completed_at: timestampSchema,
    due_date: choreDateSchema.nullable().default(null),
    undone_at: timestampSchema.nullable().default(null),
  })
  .refine((completion) => completion.id === completionId(completion.chore_id, completion.due_date))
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
    table: z.literal('accounts'),
    op: z.literal('upsert'),
    record: accountRecordSchema,
  }),
  z.strictObject({
    id: mutationId,
    table: z.literal('categories'),
    op: z.literal('upsert'),
    record: categoryRecordSchema,
  }),
  z.strictObject({
    id: mutationId,
    table: z.literal('credit_cards'),
    op: z.literal('upsert'),
    record: creditCardRecordSchema,
  }),
  z.strictObject({
    id: mutationId,
    table: z.literal('tags'),
    op: z.literal('upsert'),
    record: tagRecordSchema,
  }),
  z.strictObject({
    id: mutationId,
    table: z.literal('transactions'),
    op: z.literal('upsert'),
    record: transactionRecordSchema,
  }),
  z.strictObject({
    id: mutationId,
    table: z.literal('recurring_rules'),
    op: z.literal('upsert'),
    record: recurringRuleRecordSchema,
  }),
  z.strictObject({
    id: mutationId,
    table: z.literal('chores'),
    op: z.literal('upsert'),
    record: choreRecordSchema,
  }),
  z.strictObject({
    id: mutationId,
    table: z.literal('chore_completions'),
    op: z.literal('upsert'),
    record: choreCompletionRecordSchema,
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
