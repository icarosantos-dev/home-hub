/**
 * Static SQL of every synced table. Statements are fixed text with `?` parameters, never built from input,
 * because the table and column names of a write must not depend on what the client sends (SEG-01).
 * The household filter lives in each statement, so a write can never touch another household's row (SEG-06).
 */

/** Adds one to the household counter; the next statement reads it as its `server_seq`. */
export const BUMP_COUNTER_SQL = 'UPDATE sync_counter SET value = value + 1 WHERE household_id = ?';

/** The household's current counter value, used as the `server_seq` of the row written right after a bump. */
const NEXT_SEQ = '(SELECT value FROM sync_counter WHERE household_id = ?)';

/** Upserts a list. A fixed list never changes after creation and the kind of a list never changes. */
export const UPSERT_LIST_SQL = `
INSERT INTO shopping_lists (id, household_id, created_by, created_at, updated_at, server_seq,
  updated_by, client_updated_at, deleted_at, name, kind, fixed_key)
VALUES (?, ?, ?, ?, ?, ${NEXT_SEQ}, ?, ?, NULL, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, server_seq = excluded.server_seq,
  updated_by = excluded.updated_by, client_updated_at = excluded.client_updated_at, name = excluded.name
WHERE shopping_lists.household_id = ? AND shopping_lists.deleted_at IS NULL
  AND shopping_lists.kind = 'custom'
  AND excluded.client_updated_at > shopping_lists.client_updated_at`;

/**
 * Upserts an item. The row is only written when its list and, if set, the member who checked it belong to the
 * household and the list is not deleted; the list of an existing item never changes.
 */
export const UPSERT_ITEM_SQL = `
INSERT INTO shopping_items (id, household_id, created_by, created_at, updated_at, server_seq,
  updated_by, client_updated_at, deleted_at, list_id, name, name_key, quantity, unit, note,
  checked_at, checked_by, cleared_at)
SELECT ?, ?, ?, ?, ?, ${NEXT_SEQ}, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?
WHERE EXISTS (SELECT 1 FROM shopping_lists WHERE id = ? AND household_id = ? AND deleted_at IS NULL)
  AND (? IS NULL OR EXISTS (SELECT 1 FROM users WHERE id = ? AND household_id = ?))
ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, server_seq = excluded.server_seq,
  updated_by = excluded.updated_by, client_updated_at = excluded.client_updated_at,
  name = excluded.name, name_key = excluded.name_key, quantity = excluded.quantity,
  unit = excluded.unit, note = excluded.note, checked_at = excluded.checked_at,
  checked_by = excluded.checked_by, cleared_at = excluded.cleared_at
WHERE shopping_items.household_id = ? AND shopping_items.deleted_at IS NULL
  AND excluded.client_updated_at > shopping_items.client_updated_at`;

/** Upserts an account. Accounts are archived through this write and never deleted (FIN-01). */
export const UPSERT_ACCOUNT_SQL = `
INSERT INTO accounts (id, household_id, created_by, created_at, updated_at, server_seq,
  updated_by, client_updated_at, deleted_at, name, type, opening_balance_cents, opening_date,
  color, sort_order, archived_at)
VALUES (?, ?, ?, ?, ?, ${NEXT_SEQ}, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, server_seq = excluded.server_seq,
  updated_by = excluded.updated_by, client_updated_at = excluded.client_updated_at,
  name = excluded.name, type = excluded.type,
  opening_balance_cents = excluded.opening_balance_cents, opening_date = excluded.opening_date,
  color = excluded.color, sort_order = excluded.sort_order, archived_at = excluded.archived_at
WHERE accounts.household_id = ? AND accounts.deleted_at IS NULL
  AND excluded.client_updated_at > accounts.client_updated_at`;

/** Upserts a category. Its kind is fixed at creation, so it is not among the updated columns (FIN-06). */
export const UPSERT_CATEGORY_SQL = `
INSERT INTO categories (id, household_id, created_by, created_at, updated_at, server_seq,
  updated_by, client_updated_at, deleted_at, name, kind, icon, color, sort_order, archived_at)
VALUES (?, ?, ?, ?, ?, ${NEXT_SEQ}, ?, ?, NULL, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, server_seq = excluded.server_seq,
  updated_by = excluded.updated_by, client_updated_at = excluded.client_updated_at,
  name = excluded.name, icon = excluded.icon, color = excluded.color,
  sort_order = excluded.sort_order, archived_at = excluded.archived_at
WHERE categories.household_id = ? AND categories.deleted_at IS NULL
  AND excluded.client_updated_at > categories.client_updated_at`;

/**
 * Upserts a card. The payment account is checked here, in the same statement, to belong to the household; an archived
 * one is still accepted. Cards are archived through this write and never deleted (FIN-11).
 */
export const UPSERT_CARD_SQL = `
INSERT INTO credit_cards (id, household_id, created_by, created_at, updated_at, server_seq,
  updated_by, client_updated_at, deleted_at, name, closing_day, due_day, payment_account_id,
  limit_cents, color, sort_order, archived_at)
SELECT ?, ?, ?, ?, ?, ${NEXT_SEQ}, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?
WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ? AND household_id = ?)
ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, server_seq = excluded.server_seq,
  updated_by = excluded.updated_by, client_updated_at = excluded.client_updated_at,
  name = excluded.name, closing_day = excluded.closing_day, due_day = excluded.due_day,
  payment_account_id = excluded.payment_account_id, limit_cents = excluded.limit_cents,
  color = excluded.color, sort_order = excluded.sort_order, archived_at = excluded.archived_at
WHERE credit_cards.household_id = ? AND credit_cards.deleted_at IS NULL
  AND excluded.client_updated_at > credit_cards.client_updated_at`;

/**
 * Upserts a tag. The key is fixed at creation (the id comes from it), so the name only changes to another spelling of
 * the same key (case or accents); the color and the archive date change freely, and typing an archived tag again
 * clears the date (FIN-07).
 */
export const UPSERT_TAG_SQL = `
INSERT INTO tags (id, household_id, created_by, created_at, updated_at, server_seq,
  updated_by, client_updated_at, deleted_at, name, name_key, color, archived_at)
VALUES (?, ?, ?, ?, ?, ${NEXT_SEQ}, ?, ?, NULL, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, server_seq = excluded.server_seq,
  updated_by = excluded.updated_by, client_updated_at = excluded.client_updated_at,
  color = excluded.color, archived_at = excluded.archived_at,
  name = CASE WHEN excluded.name_key = tags.name_key THEN excluded.name ELSE tags.name END
WHERE tags.household_id = ? AND tags.deleted_at IS NULL
  AND excluded.client_updated_at > tags.client_updated_at`;

/**
 * Upserts a transaction. The accounts, the card, the category (of the same kind as the transaction) and the member are
 * checked here, in the same statement, to belong to the household: a reference to anything else writes nothing
 * (SEG-06), and so is every tag of `tag_ids`. Archived accounts, cards, categories and tags are still accepted, because another phone may have archived them
 * meanwhile. The three installment columns are written only when the row is created: they never change, and an app from
 * before they existed edits an installment without sending them, which must not clear them. For the same reason an
 * installment never leaves its card: an edit that would move it to an account writes nothing (FIN-14). The recurring
 * rule is written only on creation too, and a confirmed transaction never goes back to planned: a phone that rewrites
 * an occurrence after its rule changed must not undo a payment the other phone confirmed (FIN-17). When it was
 * confirmed is kept if an edit does not say it, since an app from before the column edits without it. A confirmation
 * is written over the month still planned whatever the clocks say: the planned row may have been rewritten after the
 * payment by a phone that had not seen it, and a payment must not lose to an estimate (FIN-18).
 */
export const UPSERT_TRANSACTION_SQL = `
INSERT INTO transactions (id, household_id, created_by, created_at, updated_at, server_seq,
  updated_by, client_updated_at, deleted_at, kind, amount_cents, reported_balance_cents, date,
  account_id, to_account_id, card_id, invoice_month, invoice_corrected, installment_group_id,
  installment_number, installment_count, category_id, tag_ids, member_id, description, notes, status,
  recurring_rule_id, confirmed_at)
SELECT ?, ?, ?, ?, ?, ${NEXT_SEQ}, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ? AND household_id = ?)
  AND (? IS NULL OR EXISTS (SELECT 1 FROM accounts WHERE id = ? AND household_id = ?))
  AND (? IS NULL OR EXISTS (SELECT 1 FROM credit_cards WHERE id = ? AND household_id = ?))
  AND (? IS NULL OR EXISTS (SELECT 1 FROM categories WHERE id = ? AND household_id = ? AND kind = ?))
  AND EXISTS (SELECT 1 FROM users WHERE id = ? AND household_id = ?)
  AND NOT EXISTS (
    SELECT 1 FROM json_each(?) AS cited
    WHERE NOT EXISTS (SELECT 1 FROM tags WHERE id = cited.value AND household_id = ?)
  )
  AND (? IS NULL OR EXISTS (SELECT 1 FROM recurring_rules WHERE id = ? AND household_id = ?))
ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, server_seq = excluded.server_seq,
  updated_by = excluded.updated_by, client_updated_at = excluded.client_updated_at,
  kind = excluded.kind, amount_cents = excluded.amount_cents,
  reported_balance_cents = excluded.reported_balance_cents, date = excluded.date,
  account_id = excluded.account_id, to_account_id = excluded.to_account_id,
  card_id = excluded.card_id, invoice_month = excluded.invoice_month,
  invoice_corrected = excluded.invoice_corrected,
  category_id = excluded.category_id, tag_ids = excluded.tag_ids, member_id = excluded.member_id,
  description = excluded.description, notes = excluded.notes, status = excluded.status,
  confirmed_at = COALESCE(excluded.confirmed_at, transactions.confirmed_at)
WHERE transactions.household_id = ? AND transactions.deleted_at IS NULL
  AND transactions.kind != 'adjustment' AND excluded.kind != 'adjustment'
  AND (transactions.installment_group_id IS NULL OR excluded.card_id IS NOT NULL)
  AND (transactions.status = 'planned' OR excluded.status = 'confirmed')
  AND (excluded.client_updated_at > transactions.client_updated_at
    OR (transactions.status = 'planned' AND excluded.confirmed_at IS NOT NULL))`;

/**
 * Upserts a recurring rule. Its references are checked like a transaction's (SEG-06), and its kind is fixed at
 * creation (FIN-16).
 */
export const UPSERT_RULE_SQL = `
INSERT INTO recurring_rules (id, household_id, created_by, created_at, updated_at, server_seq,
  updated_by, client_updated_at, deleted_at, kind, description, amount_cents, category_id, account_id,
  card_id, member_id, tag_ids, frequency, day_of_month, month_of_year, start_date, end_date, active)
SELECT ?, ?, ?, ?, ?, ${NEXT_SEQ}, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ? AND household_id = ?)
  AND (? IS NULL OR EXISTS (SELECT 1 FROM credit_cards WHERE id = ? AND household_id = ?))
  AND EXISTS (SELECT 1 FROM categories WHERE id = ? AND household_id = ? AND kind = ?)
  AND EXISTS (SELECT 1 FROM users WHERE id = ? AND household_id = ?)
  AND NOT EXISTS (
    SELECT 1 FROM json_each(?) AS cited
    WHERE NOT EXISTS (SELECT 1 FROM tags WHERE id = cited.value AND household_id = ?)
  )
ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, server_seq = excluded.server_seq,
  updated_by = excluded.updated_by, client_updated_at = excluded.client_updated_at,
  description = excluded.description, amount_cents = excluded.amount_cents,
  category_id = excluded.category_id, account_id = excluded.account_id, card_id = excluded.card_id,
  member_id = excluded.member_id, tag_ids = excluded.tag_ids, frequency = excluded.frequency,
  day_of_month = excluded.day_of_month, month_of_year = excluded.month_of_year,
  start_date = excluded.start_date, end_date = excluded.end_date, active = excluded.active
WHERE recurring_rules.household_id = ? AND recurring_rules.deleted_at IS NULL
  AND recurring_rules.kind = excluded.kind
  AND excluded.client_updated_at > recurring_rules.client_updated_at`;

/** Soft-deletes a recurring rule. The transactions it generated stay. */
export const DELETE_RULE_SQL = `
UPDATE recurring_rules SET deleted_at = ?, updated_at = ?, updated_by = ?, server_seq = ${NEXT_SEQ}
WHERE id = ? AND household_id = ? AND deleted_at IS NULL`;

/** Upserts a chore, including the date or the `done_at` that marking it as done leaves (AF-01, AF-04). */
export const UPSERT_CHORE_SQL = `
INSERT INTO chores (id, household_id, created_by, created_at, updated_at, server_seq,
  updated_by, client_updated_at, deleted_at, title, due_date, recurrence, done_at)
VALUES (?, ?, ?, ?, ?, ${NEXT_SEQ}, ?, ?, NULL, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, server_seq = excluded.server_seq,
  updated_by = excluded.updated_by, client_updated_at = excluded.client_updated_at,
  title = excluded.title, due_date = excluded.due_date, recurrence = excluded.recurrence,
  done_at = excluded.done_at
WHERE chores.household_id = ? AND chores.deleted_at IS NULL
  AND excluded.client_updated_at > chores.client_updated_at`;

/**
 * Upserts the completion of one occurrence. The row is only written when its chore is the household's and not deleted,
 * and the member who did it belongs to the household (SEG-06). The chore and the occurrence never change: the id is
 * made of them.
 */
export const UPSERT_COMPLETION_SQL = `
INSERT INTO chore_completions (id, household_id, created_by, created_at, updated_at, server_seq,
  updated_by, client_updated_at, deleted_at, chore_id, completed_by, completed_at, due_date, undone_at)
SELECT ?, ?, ?, ?, ?, ${NEXT_SEQ}, ?, ?, NULL, ?, ?, ?, ?, ?
WHERE EXISTS (SELECT 1 FROM chores WHERE id = ? AND household_id = ? AND deleted_at IS NULL)
  AND EXISTS (SELECT 1 FROM users WHERE id = ? AND household_id = ?)
ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, server_seq = excluded.server_seq,
  updated_by = excluded.updated_by, client_updated_at = excluded.client_updated_at,
  completed_by = excluded.completed_by, completed_at = excluded.completed_at,
  undone_at = excluded.undone_at
WHERE chore_completions.household_id = ? AND chore_completions.deleted_at IS NULL
  AND excluded.client_updated_at > chore_completions.client_updated_at`;

/** Soft-deletes a chore. Its completions stay: they are the history (AF-05). */
export const DELETE_CHORE_SQL = `
UPDATE chores SET deleted_at = ?, updated_at = ?, updated_by = ?, server_seq = ${NEXT_SEQ}
WHERE id = ? AND household_id = ? AND deleted_at IS NULL`;

/** Soft-deletes a transaction of the household. This is also the only change an adjustment accepts (FIN-08). */
export const DELETE_TRANSACTION_SQL = `
UPDATE transactions SET deleted_at = ?, updated_at = ?, updated_by = ?, server_seq = ${NEXT_SEQ}
WHERE id = ? AND household_id = ? AND deleted_at IS NULL`;

/** Soft-deletes a custom list. */
export const DELETE_LIST_SQL = `
UPDATE shopping_lists SET deleted_at = ?, updated_at = ?, updated_by = ?, server_seq = ${NEXT_SEQ}
WHERE id = ? AND household_id = ? AND deleted_at IS NULL AND kind = 'custom'`;

/** Soft-deletes an item. */
export const DELETE_ITEM_SQL = `
UPDATE shopping_items SET deleted_at = ?, updated_at = ?, updated_by = ?, server_seq = ${NEXT_SEQ}
WHERE id = ? AND household_id = ? AND deleted_at IS NULL`;

/**
 * Soft-deletes the items of a list that was deleted with this very timestamp, giving each one its own number
 * after the counter (rows must never share a `server_seq`, or a page could cut between them).
 */
export const DELETE_LIST_ITEMS_SQL = `
UPDATE shopping_items SET deleted_at = ?, updated_at = ?, updated_by = ?, server_seq = ranked.seq
FROM (
  SELECT id, (SELECT value FROM sync_counter WHERE household_id = ?) + ROW_NUMBER() OVER (ORDER BY id) AS seq
  FROM shopping_items WHERE list_id = ? AND household_id = ? AND deleted_at IS NULL
) AS ranked
WHERE shopping_items.id = ranked.id
  AND EXISTS (SELECT 1 FROM shopping_lists WHERE id = ? AND household_id = ? AND deleted_at = ?)`;

/** Moves the counter past the numbers {@link DELETE_LIST_ITEMS_SQL} just handed out. */
export const BUMP_COUNTER_BY_DELETED_ITEMS_SQL = `
UPDATE sync_counter SET value = value + (
  SELECT COUNT(*) FROM shopping_items
  WHERE list_id = ? AND household_id = ? AND deleted_at = ?
    AND server_seq > (SELECT value FROM sync_counter WHERE household_id = ?)
) WHERE household_id = ?`;

/** Reads, for a JSON array of list ids, who owns each one and whether it is deleted (no household filter on purpose). */
export const READ_LIST_OWNERS_SQL =
  'SELECT id, household_id, kind, deleted_at FROM shopping_lists WHERE id IN (SELECT value FROM json_each(?))';

/** Reads, for a JSON array of chore ids, who owns each one and whether it is deleted (no household filter on purpose). */
export const READ_CHORE_OWNERS_SQL =
  'SELECT id, household_id, deleted_at FROM chores WHERE id IN (SELECT value FROM json_each(?))';

/** Reads which of a JSON array of user ids are members of the household. */
export const READ_MEMBERS_SQL =
  'SELECT id FROM users WHERE household_id = ? AND id IN (SELECT value FROM json_each(?))';

/** Reads the epoch of the household. */
export const READ_EPOCH_SQL = 'SELECT epoch FROM sync_counter WHERE household_id = ?';

/** The server's current rows for a JSON array of ids, of one household. */
export const READ_CURRENT_SQL = {
  shopping_lists:
    'SELECT * FROM shopping_lists WHERE household_id = ? AND id IN (SELECT value FROM json_each(?))',
  shopping_items:
    'SELECT * FROM shopping_items WHERE household_id = ? AND id IN (SELECT value FROM json_each(?))',
  accounts:
    'SELECT * FROM accounts WHERE household_id = ? AND id IN (SELECT value FROM json_each(?))',
  categories:
    'SELECT * FROM categories WHERE household_id = ? AND id IN (SELECT value FROM json_each(?))',
  credit_cards:
    'SELECT * FROM credit_cards WHERE household_id = ? AND id IN (SELECT value FROM json_each(?))',
  tags: 'SELECT * FROM tags WHERE household_id = ? AND id IN (SELECT value FROM json_each(?))',
  recurring_rules:
    'SELECT * FROM recurring_rules WHERE household_id = ? AND id IN (SELECT value FROM json_each(?))',
  transactions:
    'SELECT * FROM transactions WHERE household_id = ? AND id IN (SELECT value FROM json_each(?))',
  chores: 'SELECT * FROM chores WHERE household_id = ? AND id IN (SELECT value FROM json_each(?))',
  chore_completions:
    'SELECT * FROM chore_completions WHERE household_id = ? AND id IN (SELECT value FROM json_each(?))',
} as const;

/** One page of a table's changes, in sequence order. */
export const READ_CHANGES_SQL = {
  shopping_lists:
    'SELECT * FROM shopping_lists WHERE household_id = ? AND server_seq > ? ORDER BY server_seq LIMIT ?',
  shopping_items:
    'SELECT * FROM shopping_items WHERE household_id = ? AND server_seq > ? ORDER BY server_seq LIMIT ?',
  accounts:
    'SELECT * FROM accounts WHERE household_id = ? AND server_seq > ? ORDER BY server_seq LIMIT ?',
  categories:
    'SELECT * FROM categories WHERE household_id = ? AND server_seq > ? ORDER BY server_seq LIMIT ?',
  credit_cards:
    'SELECT * FROM credit_cards WHERE household_id = ? AND server_seq > ? ORDER BY server_seq LIMIT ?',
  tags: 'SELECT * FROM tags WHERE household_id = ? AND server_seq > ? ORDER BY server_seq LIMIT ?',
  recurring_rules:
    'SELECT * FROM recurring_rules WHERE household_id = ? AND server_seq > ? ORDER BY server_seq LIMIT ?',
  transactions:
    'SELECT * FROM transactions WHERE household_id = ? AND server_seq > ? ORDER BY server_seq LIMIT ?',
  chores:
    'SELECT * FROM chores WHERE household_id = ? AND server_seq > ? ORDER BY server_seq LIMIT ?',
  chore_completions:
    'SELECT * FROM chore_completions WHERE household_id = ? AND server_seq > ? ORDER BY server_seq LIMIT ?',
} as const;

/** The household counter and epoch. */
export const READ_COUNTER_SQL = 'SELECT value, epoch FROM sync_counter WHERE household_id = ?';
