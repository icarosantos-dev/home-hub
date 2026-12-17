import { index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Households: one per home; currency and timezone are fixed when the owner's script creates it. */
export const households = sqliteTable('households', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  currency: text('currency').notNull().default('BRL'),
  timezone: text('timezone').notNull(),
  createdAt: text('created_at').notNull(),
});

/** Members of a household. Accounts are created only by the owner's script (AUTH-05). */
export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id')
      .notNull()
      .references(() => households.id),
    email: text('email').notNull().unique(),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    passwordSalt: text('password_salt').notNull(),
    passwordIterations: integer('password_iterations').notNull(),
    color: text('color').notNull(),
    theme: text('theme').notNull(),
    mustChangePassword: integer('must_change_password').notNull().default(1),
    disabledAt: text('disabled_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('users_household_idx').on(table.householdId)],
);

/** Sessions keyed by the SHA-256 of the cookie token; the token itself is never stored. */
export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: text('expires_at').notNull(),
    createdAt: text('created_at').notNull(),
    lastSeenAt: text('last_seen_at'),
    userAgent: text('user_agent'),
  },
  (table) => [index('sessions_user_idx').on(table.userId)],
);

/** Failed-login counter per hashed e-mail of an existing account (SEG-05). */
export const loginAttempts = sqliteTable('login_attempts', {
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  windowStart: text('window_start').notNull(),
});

/** Sync cursor source and database epoch, one row per household (SYNC-01). */
export const syncCounter = sqliteTable('sync_counter', {
  householdId: text('household_id')
    .primaryKey()
    .references(() => households.id),
  value: integer('value').notNull().default(0),
  epoch: text('epoch').notNull(),
});

/** Columns every synced table shares (docs/04 › Regras comuns); the server fills the audit ones. */
const syncColumns = {
  id: text('id').primaryKey(),
  householdId: text('household_id')
    .notNull()
    .references(() => households.id),
  createdBy: text('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  serverSeq: integer('server_seq').notNull(),
  updatedBy: text('updated_by').references(() => users.id),
  clientUpdatedAt: text('client_updated_at').notNull(),
  deletedAt: text('deleted_at'),
};

/** Shopping lists: two fixed ones per household (created by the client) plus custom ones (COMP-01). */
export const shoppingLists = sqliteTable(
  'shopping_lists',
  {
    ...syncColumns,
    name: text('name').notNull(),
    kind: text('kind').notNull(),
    fixedKey: text('fixed_key'),
  },
  (table) => [index('shopping_lists_sync_idx').on(table.householdId, table.serverSeq)],
);

/** Shopping items; `name_key` is the normalized name used for suggestions and duplicates (COMP-02, COMP-06). */
export const shoppingItems = sqliteTable(
  'shopping_items',
  {
    ...syncColumns,
    listId: text('list_id')
      .notNull()
      .references(() => shoppingLists.id),
    name: text('name').notNull(),
    nameKey: text('name_key').notNull(),
    quantity: real('quantity'),
    unit: text('unit'),
    note: text('note'),
    checkedAt: text('checked_at'),
    checkedBy: text('checked_by').references(() => users.id),
    clearedAt: text('cleared_at'),
  },
  (table) => [
    index('shopping_items_sync_idx').on(table.householdId, table.serverSeq),
    index('shopping_items_list_idx').on(table.listId),
  ],
);

/** Bank accounts and wallets with their opening balance; archived, never deleted (FIN-01). */
export const accounts = sqliteTable(
  'accounts',
  {
    ...syncColumns,
    name: text('name').notNull(),
    type: text('type').notNull(),
    openingBalanceCents: integer('opening_balance_cents').notNull(),
    openingDate: text('opening_date').notNull(),
    color: text('color'),
    sortOrder: integer('sort_order').notNull().default(0),
    archivedAt: text('archived_at'),
  },
  (table) => [index('accounts_sync_idx').on(table.householdId, table.serverSeq)],
);

/**
 * Free labels on transactions (FIN-07). The id comes from the household and the name key, so two phones that create the
 * same tag offline make one record; there is no unique name here on purpose, a refused second write would take the
 * transactions that cite the tag with it. Archived, never deleted.
 */
export const tags = sqliteTable(
  'tags',
  {
    ...syncColumns,
    name: text('name').notNull(),
    nameKey: text('name_key').notNull(),
    color: text('color').notNull(),
    archivedAt: text('archived_at'),
  },
  (table) => [index('tags_sync_idx').on(table.householdId, table.serverSeq)],
);

/** Expense and income categories; the kind never changes and they are archived, never deleted (FIN-06). */
export const categories = sqliteTable(
  'categories',
  {
    ...syncColumns,
    name: text('name').notNull(),
    kind: text('kind').notNull(),
    icon: text('icon').notNull(),
    color: text('color').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    archivedAt: text('archived_at'),
  },
  (table) => [index('categories_sync_idx').on(table.householdId, table.serverSeq)],
);

/** Credit cards with the days their invoice closes and falls due; archived, never deleted (FIN-11). */
export const creditCards = sqliteTable(
  'credit_cards',
  {
    ...syncColumns,
    name: text('name').notNull(),
    closingDay: integer('closing_day').notNull(),
    dueDay: integer('due_day').notNull(),
    paymentAccountId: text('payment_account_id')
      .notNull()
      .references(() => accounts.id),
    limitCents: integer('limit_cents'),
    color: text('color'),
    sortOrder: integer('sort_order').notNull().default(0),
    archivedAt: text('archived_at'),
  },
  (table) => [index('credit_cards_sync_idx').on(table.householdId, table.serverSeq)],
);

/**
 * Expenses, incomes, transfers and invoice payments (FIN-02..05, FIN-11, FIN-15). A card purchase keeps the card's
 * payment account in `account_id`, because the column cannot become optional without rebuilding the table.
 */
export const transactions = sqliteTable(
  'transactions',
  {
    ...syncColumns,
    kind: text('kind').notNull(),
    amountCents: integer('amount_cents').notNull(),
    reportedBalanceCents: integer('reported_balance_cents'),
    date: text('date').notNull(),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id),
    toAccountId: text('to_account_id').references(() => accounts.id),
    cardId: text('card_id'),
    invoiceMonth: text('invoice_month'),
    invoiceCorrected: integer('invoice_corrected').notNull().default(0),
    installmentGroupId: text('installment_group_id'),
    installmentNumber: integer('installment_number'),
    installmentCount: integer('installment_count'),
    categoryId: text('category_id').references(() => categories.id),
    tagIds: text('tag_ids').notNull().default('[]'),
    memberId: text('member_id')
      .notNull()
      .references(() => users.id),
    description: text('description'),
    notes: text('notes'),
    status: text('status').notNull().default('confirmed'),
    recurringRuleId: text('recurring_rule_id'),
    confirmedAt: text('confirmed_at'),
  },
  (table) => [
    index('transactions_sync_idx').on(table.householdId, table.serverSeq),
    index('transactions_date_idx').on(table.householdId, table.date),
    index('transactions_card_idx').on(table.householdId, table.cardId, table.invoiceMonth),
  ],
);

/** Fixed expenses and incomes that come back every month or year; their occurrences are planned transactions (FIN-16, FIN-17). */
export const recurringRules = sqliteTable(
  'recurring_rules',
  {
    ...syncColumns,
    kind: text('kind').notNull(),
    description: text('description').notNull(),
    amountCents: integer('amount_cents').notNull(),
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id),
    cardId: text('card_id'),
    memberId: text('member_id')
      .notNull()
      .references(() => users.id),
    tagIds: text('tag_ids').notNull().default('[]'),
    frequency: text('frequency').notNull(),
    dayOfMonth: integer('day_of_month').notNull(),
    monthOfYear: integer('month_of_year'),
    startDate: text('start_date').notNull(),
    endDate: text('end_date'),
    active: integer('active').notNull().default(1),
  },
  (table) => [index('recurring_rules_sync_idx').on(table.householdId, table.serverSeq)],
);

/** Household chores, with an optional date and repetition (AF-01, AF-02). Only one that does not repeat gets `done_at`. */
export const chores = sqliteTable(
  'chores',
  {
    ...syncColumns,
    title: text('title').notNull(),
    dueDate: text('due_date'),
    recurrence: text('recurrence'),
    doneAt: text('done_at'),
  },
  (table) => [index('chores_sync_idx').on(table.householdId, table.serverSeq)],
);

/**
 * Who did which occurrence of a chore, and when (AF-04). The id comes from the chore and the occurrence; undoing sets
 * `undone_at`, and a completion is never deleted or the same id could not be marked again.
 */
export const choreCompletions = sqliteTable(
  'chore_completions',
  {
    ...syncColumns,
    choreId: text('chore_id')
      .notNull()
      .references(() => chores.id),
    completedBy: text('completed_by')
      .notNull()
      .references(() => users.id),
    completedAt: text('completed_at').notNull(),
    dueDate: text('due_date'),
    undoneAt: text('undone_at'),
  },
  (table) => [index('chore_completions_sync_idx').on(table.householdId, table.serverSeq)],
);
