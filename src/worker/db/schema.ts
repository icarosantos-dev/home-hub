import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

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
