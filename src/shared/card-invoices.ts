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
