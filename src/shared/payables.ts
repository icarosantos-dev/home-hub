import { addDays } from './recurrence';
import type { RecurringRule } from './recurring';
import type { Transaction } from './transactions';

/** How many days ahead of its date a planned transaction counts as due soon (FIN-18). */
const DUE_SOON_DAYS = 3;

export const PAYABLE_STATUSES = ['overdue', 'due_soon', 'upcoming'] as const;

export type PayableStatus = (typeof PAYABLE_STATUSES)[number];

/** A planned expense or income still waiting for someone to confirm it. */
export interface Payable {
  transaction: Transaction;
  status: PayableStatus;
}

/** Where a date stands today, both as `YYYY-MM-DD` in the household's time zone. */
function statusOf(date: string, today: string): PayableStatus {
  if (date < today) return 'overdue';
  return date <= addDays(today, DUE_SOON_DAYS) ? 'due_soon' : 'upcoming';
}

/**
 * Whether a rule still stands behind an occurrence on a date: it exists, is not paused and has not ended before the
 * date. The start of the period is not checked, because resuming a rule moves it, and a bill from before the pause is
 * still owed.
 */
function stillExpected(rule: RecurringRule | undefined, date: string): boolean {
  if (rule === undefined || (rule.deleted_at ?? null) !== null || rule.active === 0) return false;
  return rule.end_date === null || date <= rule.end_date;
}

/**
 * The planned expenses and incomes waiting to be confirmed, oldest first, each with its status (FIN-18, FIN-19). Months
 * of a rule that was paused, deleted or shortened stay stored but are not expected any more, so they are left out.
 */
export function payables(
  transactions: readonly Transaction[],
  rules: readonly RecurringRule[],
  today: string,
): Payable[] {
  const ruleById = new Map(rules.map((rule) => [rule.id, rule]));
  return transactions
    .filter(
      (transaction) =>
        transaction.status === 'planned' &&
        (transaction.deleted_at ?? null) === null &&
        stillExpected(ruleById.get(transaction.recurring_rule_id ?? ''), transaction.date),
    )
    .sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date)))
    .map((transaction) => ({ transaction, status: statusOf(transaction.date, today) }));
}

/** How many bills ask for attention (FIN-21). */
export interface BillAttention {
  overdue: number;
  dueSoon: number;
}

/** Counts the expenses that are overdue or due soon; an income that is late is not a bill to pay (FIN-21). */
export function countAttention(items: readonly Payable[]): BillAttention {
  const bills = items.filter((item) => item.transaction.kind === 'expense');
  return {
    overdue: bills.filter((item) => item.status === 'overdue').length,
    dueSoon: bills.filter((item) => item.status === 'due_soon').length,
  };
}
