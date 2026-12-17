import { activeAccounts, type Account } from './accounts';
import { totalBalanceCents } from './balances';
import { cardInvoices } from './card-invoices';
import { payables, type Payable } from './payables';
import type { RecurringRule } from './recurring';
import { monthOf } from './statement';
import { isCardPurchase, type Transaction } from './transactions';

/** How much the accounts should hold when the month ends, and what that is made of (FIN-20). */
export interface MonthForecast {
  /** What the active accounts hold today. */
  balanceCents: number;
  /** What confirmed transactions dated after today, up to the end of the month, will do to that balance. */
  scheduledCents: number;
  /** Planned incomes of the month not received yet. */
  incomeCents: number;
  /** Planned expenses paid from an account and not paid yet: the month's and the overdue ones. */
  billsCents: number;
  /** What is left to pay on the card invoices due in the month, subscriptions not confirmed yet included. */
  invoicesCents: number;
  totalCents: number;
}

/** What a forecast is calculated from. `transactions` includes the planned ones. */
export interface ForecastInput {
  accounts: readonly Account[];
  transactions: readonly Transaction[];
  rules: readonly RecurringRule[];
  /** `YYYY-MM-DD` on the household's clock. */
  today: string;
  timeZone: string;
}

/** A date string no day of the month is after, to compare `YYYY-MM-DD` dates against. */
function endOf(month: string): string {
  return `${month}-31`;
}

/** The sum of the amounts of some transactions. */
function sumOf(transactions: readonly Transaction[]): number {
  return transactions.reduce((sum, transaction) => sum + transaction.amount_cents, 0);
}

/** The planned incomes dated in the month. One that is late from an earlier month is not counted on. */
function incomeToCome(waiting: readonly Payable[], month: string): number {
  return sumOf(
    waiting
      .map((each) => each.transaction)
      .filter((each) => each.kind === 'income' && monthOf(each.date) === month),
  );
}

/** The planned expenses paid from an account up to the end of the month, the overdue ones included. */
function billsToPay(waiting: readonly Payable[], month: string): number {
  return sumOf(
    waiting
      .map((each) => each.transaction)
      .filter((each) => each.kind === 'expense' && !isCardPurchase(each))
      .filter((each) => each.date <= endOf(month)),
  );
}

/**
 * What is left to pay on the invoices due in a month, card by card, so an invoice paid beyond its total takes nothing
 * off another. A planned purchase counts on its invoice here, although the card screen only shows confirmed ones.
 */
function invoicesToPay(
  transactions: readonly Transaction[],
  waiting: readonly Payable[],
  month: string,
): number {
  const planned = waiting
    .map((each) => each.transaction)
    .filter((each) => isCardPurchase(each) && each.invoice_month === month);
  // A payment dated after the month has not left the account by its end, so the invoice is still owed here.
  const byTheEndOfTheMonth = transactions.filter(
    (each) => each.kind !== 'card_payment' || each.date <= endOf(month),
  );
  const withPlanned = [
    ...byTheEndOfTheMonth,
    ...planned.map((each) => ({ ...each, status: 'confirmed' as const })),
  ];
  const cardIds = new Set(withPlanned.flatMap((each) => each.card_id ?? []));
  let total = 0;
  for (const cardId of cardIds) {
    const invoice = cardInvoices(cardId, withPlanned).find((each) => each.month === month);
    total += Math.max(invoice?.dueCents ?? 0, 0);
  }
  return total;
}

/**
 * The forecast for the end of the current month (FIN-20): the balance of today, plus what is already dated for the rest
 * of the month and what is expected to come in, minus the bills and invoices still to pay.
 */
export function monthForecast(input: ForecastInput): MonthForecast {
  const { accounts, transactions, rules, today, timeZone } = input;
  const month = monthOf(today);
  const waiting = payables(transactions, rules, today);
  // What comes into or leaves an account put away never shows in the balance this starts from.
  const inUse = new Set(activeAccounts(accounts).map((account) => account.id));
  const onAccountsInUse = waiting.filter((each) => inUse.has(each.transaction.account_id));
  const balanceCents = totalBalanceCents(accounts, transactions, today, timeZone);
  const scheduledCents =
    totalBalanceCents(accounts, transactions, endOf(month), timeZone) - balanceCents;
  const incomeCents = incomeToCome(onAccountsInUse, month);
  const billsCents = billsToPay(onAccountsInUse, month);
  const invoicesCents = invoicesToPay(transactions, waiting, month);
  return {
    balanceCents,
    scheduledCents,
    incomeCents,
    billsCents,
    invoicesCents,
    totalCents: balanceCents + scheduledCents + incomeCents - billsCents - invoicesCents,
  };
}
