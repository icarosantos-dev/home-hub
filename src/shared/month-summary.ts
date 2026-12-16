import { monthOf } from './statement';
import type { Transaction } from './transactions';

/** What came in, what was spent and what was left in a calendar month, in cents. */
export interface MonthSummary {
  incomeCents: number;
  expenseCents: number;
  /** Income minus expenses; negative when more was spent than received. */
  resultCents: number;
}

/**
 * The summary of a month (FIN-10): the confirmed incomes and expenses dated in it. A card purchase is an expense of
 * the month it was made (FIN-12), so paying its invoice is not one; a transfer and an adjustment are neither.
 */
export function monthSummary(transactions: readonly Transaction[], month: string): MonthSummary {
  let incomeCents = 0;
  let expenseCents = 0;
  for (const each of transactions) {
    const counts =
      each.status === 'confirmed' &&
      (each.deleted_at ?? null) === null &&
      monthOf(each.date) === month;
    if (!counts) continue;
    if (each.kind === 'income') incomeCents += each.amount_cents;
    if (each.kind === 'expense') expenseCents += each.amount_cents;
  }
  return { incomeCents, expenseCents, resultCents: incomeCents - expenseCents };
}
