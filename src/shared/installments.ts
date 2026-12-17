import { invoiceMonthFor, shiftMonth, type InvoiceDays } from './invoice';
import { addMonths } from './recurrence';
import type { Transaction } from './transactions';

/** The number of parts of a purchase that is not split. */
export const IN_ONE_PAYMENT = 1;
/** Fewest parts a purchase can be split in; one part is an ordinary purchase (FIN-14). */
export const MIN_INSTALLMENTS = 2;
/** Most parts a purchase can be split in: four years, more than card issuers usually offer (SEG-02). */
export const MAX_INSTALLMENTS = 48;

/** A card purchase about to be split: what was paid in total, when, and the invoice of its first part. */
export interface InstallmentPurchase {
  totalCents: number;
  count: number;
  /** Calendar date `YYYY-MM-DD` of the purchase. */
  date: string;
  /** Invoice (`YYYY-MM`) of the first part, calculated or picked by hand. */
  invoiceMonth: string;
}

/** What one installment has of its own; the rest of the transaction is the same in all of them. */
export interface InstallmentPart {
  amount_cents: number;
  date: string;
  invoice_month: string;
  invoice_corrected: 0 | 1;
  installment_number: number;
  installment_count: number;
}

/**
 * Splits a card purchase into its installments (FIN-14, docs/04 › invoice rule). The cents that do not divide go on the
 * first one. Months are counted from the first invoice and not recalculated from each date, so a date clamped to the
 * end of a short month cannot skip or repeat an invoice; such a part is marked as corrected, like a month picked by
 * hand, so editing it later does not move it.
 */
export function installmentPlan(
  purchase: InstallmentPurchase,
  card: InvoiceDays,
): InstallmentPart[] {
  const { totalCents, count } = purchase;
  const base = Math.floor(totalCents / count);
  const first = totalCents - base * (count - 1);
  return Array.from({ length: count }, (_, index) => {
    const date = addMonths(purchase.date, index);
    const month = shiftMonth(purchase.invoiceMonth, index);
    return {
      amount_cents: index === 0 ? first : base,
      date,
      invoice_month: month,
      invoice_corrected: month === invoiceMonthFor(date, card.closing_day, card.due_day) ? 0 : 1,
      installment_number: index + 1,
      installment_count: count,
    };
  });
}

/** The installments of the same purchase that come after this one and still exist, in order (FIN-14). */
export function installmentsAfter(
  transaction: Transaction,
  transactions: readonly Transaction[],
): Transaction[] {
  const group = transaction.installment_group_id ?? null;
  if (group === null) return [];
  const number = transaction.installment_number ?? 0;
  return transactions
    .filter(
      (each) =>
        each.installment_group_id === group &&
        (each.installment_number ?? 0) > number &&
        (each.deleted_at ?? null) === null,
    )
    .sort((a, b) => (a.installment_number ?? 0) - (b.installment_number ?? 0));
}
