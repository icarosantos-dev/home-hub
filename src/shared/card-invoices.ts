import { shiftMonth } from './invoice';
import type { Transaction } from './transactions';

/** What one invoice of a card holds: what was bought on it, what was paid, and what is left (FIN-13, FIN-15). */
export interface CardInvoice {
  /** The month the invoice is due, `YYYY-MM`. */
  month: string;
  totalCents: number;
  paidCents: number;
  /** Total minus paid; negative when more was paid than bought. */
  dueCents: number;
}

/** Whether a transaction counts on an invoice of the card: confirmed, not deleted, with an invoice month. */
function countsOnInvoice(transaction: Transaction, cardId: string): boolean {
  return (
    transaction.card_id === cardId &&
    (transaction.invoice_month ?? null) !== null &&
    transaction.status === 'confirmed' &&
    (transaction.deleted_at ?? null) === null
  );
}

/** Adds an amount to a map of sums. */
function addTo(sums: Map<string, number>, month: string, cents: number): void {
  sums.set(month, (sums.get(month) ?? 0) + cents);
}

/**
 * The invoices of a card, oldest month first (FIN-13, FIN-15): the purchases (expenses) of each invoice month against
 * the payments made to it. A month with only a payment still appears, so no money disappears from view.
 */
export function cardInvoices(cardId: string, transactions: readonly Transaction[]): CardInvoice[] {
  const bought = new Map<string, number>();
  const paid = new Map<string, number>();
  for (const transaction of transactions) {
    if (!countsOnInvoice(transaction, cardId)) continue;
    const month = transaction.invoice_month ?? '';
    if (transaction.kind === 'expense') addTo(bought, month, transaction.amount_cents);
    if (transaction.kind === 'card_payment') addTo(paid, month, transaction.amount_cents);
  }
  return [...new Set([...bought.keys(), ...paid.keys()])].sort().map((month) => {
    const totalCents = bought.get(month) ?? 0;
    const paidCents = paid.get(month) ?? 0;
    return { month, totalCents, paidCents, dueCents: totalCents - paidCents };
  });
}

/** Whether some invoice of the card still has money to pay: an archived card stays visible while this is true. */
export function hasInvoiceDue(cardId: string, transactions: readonly Transaction[]): boolean {
  return cardInvoices(cardId, transactions).some((invoice) => invoice.dueCents > 0);
}

/** What is left to pay on a card: up to the open invoice, and on the invoices after it. */
export interface OwedSplit {
  nowCents: number;
  laterCents: number;
}

/**
 * Splits what is left to pay on the invoices of a card (FIN-14, FIN-15): "now" is the open invoice and any earlier one
 * still unpaid, "later" is what installments already put on the invoices after it. An invoice paid beyond its total
 * takes nothing off the others.
 */
export function owedSplit(invoices: readonly CardInvoice[], openMonth: string): OwedSplit {
  const split = { nowCents: 0, laterCents: 0 };
  for (const { month, dueCents } of invoices) {
    split[month > openMonth ? 'laterCents' : 'nowCents'] += Math.max(dueCents, 0);
  }
  return split;
}

/** Where an invoice stands, as the card screen shows it (FIN-15, docs/04). */
export type InvoiceStatus = 'open' | 'closed' | 'partly_paid' | 'paid';

/**
 * The status of an invoice, given the month of the invoice a purchase made today would fall in. That one and the later
 * ones are open, whatever was already paid on them, because they still take purchases; only after closing do the
 * payments decide.
 */
export function invoiceStatus(invoice: CardInvoice, openMonth: string): InvoiceStatus {
  if (invoice.month >= openMonth) return 'open';
  if (invoice.dueCents <= 0) return 'paid';
  return invoice.paidCents > 0 ? 'partly_paid' : 'closed';
}

/**
 * The invoices the card screen shows, newest first (FIN-13): the open one and the next one, even while empty, and every
 * month that has a purchase or a payment, however far ahead, so no money disappears from view.
 */
export function invoiceList(
  cardId: string,
  transactions: readonly Transaction[],
  openMonth: string,
): CardInvoice[] {
  const invoices = new Map(cardInvoices(cardId, transactions).map((each) => [each.month, each]));
  for (const month of [openMonth, shiftMonth(openMonth, 1)]) {
    if (!invoices.has(month))
      invoices.set(month, { month, totalCents: 0, paidCents: 0, dueCents: 0 });
  }
  return [...invoices.values()].sort((a, b) => (a.month < b.month ? 1 : -1));
}

/** The purchases and payments of one invoice of a card, most recent first (FIN-13). */
export function invoiceEntries(
  cardId: string,
  month: string,
  transactions: readonly Transaction[],
): Transaction[] {
  return transactions
    .filter((each) => countsOnInvoice(each, cardId) && each.invoice_month === month)
    .sort((a, b) => (`${a.date} ${a.id}` < `${b.date} ${b.id}` ? 1 : -1));
}
