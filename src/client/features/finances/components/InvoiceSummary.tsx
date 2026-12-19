import type { CardInvoice, InvoiceStatus } from '../../../../shared/card-invoices';
import { formatCents } from '../../../../shared/money';
import { ptBR } from '../../../i18n/pt-BR';

interface InvoiceSummaryProps {
  /** Which invoice it is, as heading and accessible name. */
  title: string;
  invoice: CardInvoice;
  status: InvoiceStatus;
  /** Present while there is something left to pay. */
  onPay?: (() => void) | undefined;
}

/** One invoice in short: its status, what was bought, what was paid and what is left (FIN-13, FIN-15). */
export function InvoiceSummary({ title, invoice, status, onPay }: InvoiceSummaryProps) {
  const copy = ptBR.invoices;
  const amounts = [
    [copy.total, invoice.totalCents],
    [copy.paid, invoice.paidCents],
    [copy.left, Math.max(invoice.dueCents, 0)],
  ] as const;
  return (
    <section
      aria-label={title}
      className="bg-surface shadow-card rounded-card flex flex-col gap-3 p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-heading text-lg font-semibold">{title}</h3>
        <span
          data-testid="invoice-status"
          className="bg-icon-bg text-accent rounded-full px-3 py-1 text-sm font-bold"
        >
          {copy.statuses[status]}
        </span>
      </div>
      <dl className="flex flex-col gap-1">
        {amounts.map(([label, cents]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-muted">{label}</dt>
            <dd className="font-bold tabular-nums">{formatCents(cents)}</dd>
          </div>
        ))}
      </dl>
      {onPay !== undefined && (
        <button
          type="button"
          className="bg-accent text-on-accent min-h-12 rounded-control px-6 font-bold"
          onClick={onPay}
        >
          {ptBR.cards.payInvoice}
        </button>
      )}
    </section>
  );
}
