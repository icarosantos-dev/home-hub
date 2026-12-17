import { invoiceMonthFor, shiftMonth, type InvoiceDays } from './invoice';
import { addMonths } from './recurrence';
import { monthOf } from './statement';
import type { Transaction } from './transactions';
import { uuidV5 } from './uuid';

/** How often a fixed expense or income comes back (FIN-16). */
export const FREQUENCIES = ['monthly', 'yearly'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

/** How far ahead occurrences are generated (FIN-17). */
const MONTHS_AHEAD = 2;
const MONTHS_IN_A_YEAR = 12;

/** The columns of a recurring rule the app reads (docs/04 › Previstos). */
export interface RecurringRule {
  id: string;
  kind: 'expense' | 'income';
  description: string;
  /** The estimate; the real amount is set when the occurrence is confirmed. */
  amount_cents: number;
  category_id: string;
  /** Where the money leaves or arrives; on a card rule, the card's payment account (as on a card purchase). */
  account_id: string;
  card_id: string | null;
  member_id: string;
  /** JSON array of tag ids, as on a transaction. */
  tag_ids: string;
  frequency: Frequency;
  /** 1 to 31; a shorter month uses its last day. */
  day_of_month: number;
  /** 1 to 12 on a yearly rule; null on a monthly one. */
  month_of_year: number | null;
  start_date: string;
  /** Last day an occurrence may fall on; null for a rule with no end. */
  end_date: string | null;
  /** 0 while the rule is paused. */
  active: 0 | 1;
  deleted_at?: string | null;
}

/** The columns of a transaction that come from its rule. */
export interface PlannedOccurrence {
  id: string;
  recurring_rule_id: string;
  status: 'planned';
  kind: 'expense' | 'income';
  amount_cents: number;
  date: string;
  account_id: string;
  card_id: string | null;
  invoice_month: string | null;
  invoice_corrected: 0;
  category_id: string;
  member_id: string;
  tag_ids: string;
  description: string;
}

/** Fixed namespace of the occurrence ids; changing it would duplicate every bill already generated. */
const OCCURRENCE_NAMESPACE = '9b1f4c62-3a7e-4d15-8c2b-6e0a5f3d7b91';

/** The id of the occurrence of a rule in a month: the same on every device, so it is generated once (FIN-17). */
export function occurrenceId(ruleId: string, month: string): string {
  return uuidV5(OCCURRENCE_NAMESPACE, `${ruleId}:${month}`);
}

/** The day a rule falls on in a month (`YYYY-MM`), or null when it does not fall in that month at all. */
function dateInMonth(rule: RecurringRule, month: string): string | null {
  const monthNumber = Number(month.slice(-2));
  if (rule.frequency === 'yearly' && monthNumber !== rule.month_of_year) return null;
  // January has 31 days, so it can hold any day of a rule; moving from it clamps to the length of the target month.
  const inJanuary = `${month.slice(0, 4)}-01-${String(rule.day_of_month).padStart(2, '0')}`;
  return addMonths(inJanuary, monthNumber - 1);
}

/** Whether a rule makes occurrences at all: it exists and is not paused. */
function isRunning(rule: RecurringRule): boolean {
  return rule.active === 1 && (rule.deleted_at ?? null) === null;
}

/** The dates a rule falls on from its start up to `until`, both included, in order. */
function datesUntil(rule: RecurringRule, until: string): string[] {
  if (!isRunning(rule)) return [];
  const last = rule.end_date !== null && rule.end_date < until ? rule.end_date : until;
  const dates: string[] = [];
  for (let month = monthOf(rule.start_date); month <= monthOf(last); month = shiftMonth(month, 1)) {
    const date = dateInMonth(rule, month);
    if (date !== null && date >= rule.start_date && date <= last) dates.push(date);
  }
  return dates;
}

/**
 * The dates of the occurrences a rule should have by now (FIN-17): from its start to two months after today. A phone
 * that was away for months gets the ones it missed, since those bills are still to be paid.
 */
export function occurrenceDates(rule: RecurringRule, today: string): string[] {
  return datesUntil(rule, addMonths(today, MONTHS_AHEAD));
}

/** The first date from today on that a rule falls on, however far; null if it is paused or has ended (FIN-16). */
export function nextOccurrenceDate(rule: RecurringRule, today: string): string | null {
  const from = rule.start_date > today ? rule.start_date : today;
  // A yearly rule whose day has just passed comes back twelve months later, the longest wait there is.
  const dates = datesUntil(rule, addMonths(from, MONTHS_IN_A_YEAR));
  return dates.find((date) => date >= today) ?? null;
}

/** The invoice of a date on the card of a rule; null for a rule paid from an account. */
function invoiceFor(rule: RecurringRule, date: string, card: InvoiceDays | null): string | null {
  if (rule.card_id === null || card === null) return null;
  return invoiceMonthFor(date, card.closing_day, card.due_day);
}

/** The planned transaction of a rule on one of its dates. */
function occurrenceOn(
  rule: RecurringRule,
  date: string,
  card: InvoiceDays | null,
): PlannedOccurrence {
  return {
    id: occurrenceId(rule.id, monthOf(date)),
    recurring_rule_id: rule.id,
    status: 'planned',
    kind: rule.kind,
    amount_cents: rule.amount_cents,
    date,
    account_id: rule.account_id,
    card_id: rule.card_id,
    invoice_month: invoiceFor(rule, date, card),
    invoice_corrected: 0,
    category_id: rule.category_id,
    member_id: rule.member_id,
    tag_ids: rule.tag_ids,
    description: rule.description,
  };
}

/**
 * The planned transactions a rule should have by now (FIN-17). `card` is the rule's card as this device knows it; a card
 * rule whose card is not here yet makes none, because the invoice could not be told.
 */
export function plannedOccurrences(
  rule: RecurringRule,
  today: string,
  card: InvoiceDays | null,
): PlannedOccurrence[] {
  if (rule.card_id !== null && card === null) return [];
  return occurrenceDates(rule, today).map((date) => occurrenceOn(rule, date, card));
}

/** Whether a stored occurrence already says what its rule says. */
function saysTheSame(stored: Transaction, expected: PlannedOccurrence): boolean {
  return (
    stored.amount_cents === expected.amount_cents &&
    stored.date === expected.date &&
    stored.account_id === expected.account_id &&
    (stored.card_id ?? null) === expected.card_id &&
    stored.category_id === expected.category_id &&
    stored.member_id === expected.member_id &&
    (stored.tag_ids ?? '[]') === expected.tag_ids &&
    stored.description === expected.description
  );
}

/**
 * What an occurrence must become after its rule was edited (FIN-17), or null if it stays as it is. Only one that is
 * still planned and not yet past follows its rule. The invoice is recalculated only when the date or the card changed,
 * so changing a card's closing day moves nothing (FIN-13). A new day that has already passed this month does not move
 * the occurrence: the bill would be born overdue.
 */
export function occurrenceUpdate(
  stored: Transaction,
  rule: RecurringRule,
  today: string,
  card: InvoiceDays | null,
): PlannedOccurrence | null {
  if (stored.status !== 'planned' || (stored.deleted_at ?? null) !== null) return null;
  if (stored.date < today || (rule.card_id !== null && card === null)) return null;
  const scheduled = dateInMonth(rule, monthOf(stored.date));
  if (scheduled === null) return null;
  const date = scheduled < today ? stored.date : scheduled;
  const expected = occurrenceOn(rule, date, card);
  if (saysTheSame(stored, expected)) return null;
  const sameInvoice = stored.date === date && (stored.card_id ?? null) === rule.card_id;
  return sameInvoice ? { ...expected, invoice_month: stored.invoice_month ?? null } : expected;
}
