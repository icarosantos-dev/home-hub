import { todayInTimeZone } from '../../../shared/date';
import type { InvoiceDays } from '../../../shared/invoice';
import {
  occurrenceUpdate,
  plannedOccurrences,
  type PlannedOccurrence,
  type RecurringRule,
} from '../../../shared/recurring';
import { GENERATED_CLIENT_UPDATED_AT } from '../../../shared/sync-clock';
import type { Transaction } from '../../../shared/transactions';
import { db, syncedTables, type HomeHubDatabase, type LocalRecord } from '../../lib/db/database';
import { newId } from '../../lib/db/new-id';
import { deleteRecord, saveGeneratedRecord, saveRecord } from '../../lib/db/outbox';
import { hasDownloaded } from '../../lib/sync/sync-engine';

/** What the form of a recurring rule saves (FIN-16). */
export type RuleDraft = Omit<RecurringRule, 'id' | 'tag_ids' | 'active' | 'deleted_at'>;

/** Creates a recurring rule; it works offline (FIN-16). */
export async function createRule(
  draft: RuleDraft,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<void> {
  await saveRecord(
    'recurring_rules',
    { id: newId(now), ...draft, tag_ids: '[]', active: 1 },
    now,
    database,
  );
}

/** Changes a recurring rule; its kind stays the same (FIN-16). */
export async function editRule(
  ruleId: string,
  draft: RuleDraft,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<void> {
  // The form of an existing rule cannot change its kind, so the draft carries the one the rule already has.
  await saveRecord('recurring_rules', { id: ruleId, ...draft }, now, database);
}

/**
 * The planned months a person has edited, among the ones of the given rules. Changing a rule makes it newer than
 * these edits, which would let generation undo them; saving them again afterwards ({@link changeRuleKeepingEdits})
 * keeps them newer.
 */
export async function editedMonthsOf(
  rules: readonly LocalRecord[],
  database: HomeHubDatabase,
): Promise<string[]> {
  const byId = new Map(rules.map((rule) => [rule.id, rule]));
  const records = await database.transactions.toArray();
  return records
    .filter((record) => {
      const rule = byId.get(String(record.recurring_rule_id));
      const live = record.status === 'planned' && (record.deleted_at ?? null) === null;
      return rule !== undefined && live && editedSinceTheRule(record, rule);
    })
    .map((record) => record.id);
}

/** Saves again, unchanged, the months a person had edited, so they stay newer than the rule that just changed. */
export async function keepEditedMonths(
  months: readonly string[],
  now: Date,
  database: HomeHubDatabase,
): Promise<void> {
  for (const id of months) await saveRecord('transactions', { id }, now, database);
}

/**
 * Saves a change of a rule that says nothing new about its months (pausing, resuming), without letting generation
 * undo the corrections a person made to them (FIN-17). `fieldsFor` reads the rule inside the same transaction and
 * returns what to save, or null to save nothing; a rule this device does not have is left alone.
 */
async function changeRuleKeepingEdits(
  ruleId: string,
  fieldsFor: (rule: RecurringRule) => Record<string, unknown> | null,
  now: Date,
  database: HomeHubDatabase,
): Promise<void> {
  await database.transaction(
    'rw',
    [database.recurring_rules, database.transactions, database.outbox],
    async () => {
      const rule = await database.recurring_rules.get(ruleId);
      if (rule === undefined) return;
      const fields = fieldsFor(rule as unknown as RecurringRule);
      if (fields === null) return;
      const edited = await editedMonthsOf([rule], database);
      await saveRecord('recurring_rules', { id: ruleId, ...fields }, now, database);
      await keepEditedMonths(edited, now, database);
    },
  );
}

/** Stops a rule from making new occurrences until it is resumed (FIN-16). */
export async function pauseRule(
  ruleId: string,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<void> {
  await changeRuleKeepingEdits(ruleId, () => ({ active: 0 }), now, database);
}

/**
 * Puts a paused rule back to work from today on: its start moves to today, so the months it was paused for do not all
 * appear at once as overdue (FIN-16). A rule whose end has passed stays paused until a person gives it a new end.
 */
export async function resumeRule(
  ruleId: string,
  timeZone: string,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<void> {
  const today = todayInTimeZone(now, timeZone);
  await changeRuleKeepingEdits(
    ruleId,
    (stored) => {
      const startDate = stored.start_date > today ? stored.start_date : today;
      const ended = stored.end_date !== null && stored.end_date < startDate;
      return ended ? null : { active: 1, start_date: startDate };
    },
    now,
    database,
  );
}

/** Deletes a recurring rule. What it already generated stays (FIN-16). */
export async function removeRule(
  ruleId: string,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<void> {
  await deleteRecord('recurring_rules', ruleId, now, database);
}

/** The columns a generated transaction has besides the ones that come from its rule. */
function recordOf(occurrence: PlannedOccurrence) {
  return { ...occurrence, to_account_id: null, reported_balance_cents: null, notes: null };
}

/**
 * Whether a person changed this occurrence after the rule was last changed. Such a change is newer than anything the
 * rule says, so generation leaves it alone.
 */
export function editedSinceTheRule(stored: LocalRecord, rule: LocalRecord): boolean {
  return (
    stored.client_updated_at !== GENERATED_CLIENT_UPDATED_AT &&
    stored.client_updated_at >= rule.client_updated_at
  );
}

/** Creates the occurrences of one rule that are missing and brings the ones ahead up to date with it. */
async function ensureRule(
  record: LocalRecord,
  today: string,
  now: Date,
  database: HomeHubDatabase,
): Promise<void> {
  const rule = record as unknown as RecurringRule;
  const card =
    rule.card_id === null
      ? null
      : (((await database.credit_cards.get(rule.card_id)) as unknown as InvoiceDays | undefined) ??
        null);
  for (const occurrence of plannedOccurrences(rule, today, card)) {
    const stored = await database.transactions.get(occurrence.id);
    if (stored === undefined) {
      await saveGeneratedRecord(
        'transactions',
        recordOf(occurrence),
        now,
        GENERATED_CLIENT_UPDATED_AT,
        database,
      );
      continue;
    }
    if (editedSinceTheRule(stored, record)) continue;
    const update = occurrenceUpdate(stored as unknown as Transaction, rule, today, card);
    if (update !== null) await saveRecord('transactions', recordOf(update), now, database);
  }
}

/**
 * Creates the planned transactions the rules of the household should have by now, and applies rule edits to the ones
 * still ahead (FIN-17). It does nothing until a download that included rules and transactions finished, so what the
 * other phone paid or deleted is already here; it runs in one transaction with that check, so a sign-out at the same
 * moment leaves nothing behind.
 */
export async function ensureOccurrences(
  timeZone: string,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<void> {
  await database.transaction(
    'rw',
    [...syncedTables(database), database.outbox, database.unsent, database.meta],
    async () => {
      const ready =
        (await hasDownloaded('recurring_rules', database)) &&
        (await hasDownloaded('transactions', database));
      if (!ready) return;
      const today = todayInTimeZone(now, timeZone);
      const rules = await database.recurring_rules.toArray();
      for (const rule of rules) await ensureRule(rule, today, now, database);
    },
  );
}
