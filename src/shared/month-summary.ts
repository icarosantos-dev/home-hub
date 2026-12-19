import { monthOf } from './statement';
import type { Transaction } from './transactions';

/** What came in, what was spent and what was left in a calendar month, in cents. */
export interface MonthSummary {
  incomeCents: number;
  expenseCents: number;
  /** Income minus expenses; negative when more was spent than received. */
  resultCents: number;
}

/** Whether a transaction is part of what happened in a month: confirmed, not deleted and dated in it. */
export function countsInMonth(transaction: Transaction, month: string): boolean {
  return (
    transaction.status === 'confirmed' &&
    (transaction.deleted_at ?? null) === null &&
    monthOf(transaction.date) === month
  );
}

/**
 * The summary of a month (FIN-10): the confirmed incomes and expenses dated in it. A card purchase is an expense of
 * the month it was made (FIN-12), so paying its invoice is not one; a transfer and an adjustment are neither.
 */
export function monthSummary(transactions: readonly Transaction[], month: string): MonthSummary {
  let incomeCents = 0;
  let expenseCents = 0;
  for (const each of transactions) {
    if (!countsInMonth(each, month)) continue;
    if (each.kind === 'income') incomeCents += each.amount_cents;
    if (each.kind === 'expense') expenseCents += each.amount_cents;
  }
  return { incomeCents, expenseCents, resultCents: incomeCents - expenseCents };
}

const WHOLE_BAR = 100;
const HALF_BAR = 50;

/** How much of a bar split between income and expenses belongs to income, from 0 to 100; half when nothing moved. */
export function incomeShare(incomeCents: number, expenseCents: number): number {
  const moved = incomeCents + expenseCents;
  if (moved === 0) return HALF_BAR;
  return (incomeCents / moved) * WHOLE_BAR;
}
