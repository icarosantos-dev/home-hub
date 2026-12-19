import { useState, type FormEvent } from 'react';
import { activeAccounts, type Account } from '../../../../shared/accounts';
import type { CardInvoice } from '../../../../shared/card-invoices';
import type { Card } from '../../../../shared/cards';
import { formatInvoiceMonth } from '../../../../shared/invoice';
import { formatCents, formatCentsForInput } from '../../../../shared/money';
import type { MemberView } from '../../../../shared/types/me';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { ptBR } from '../../../i18n/pt-BR';
import type { TransactionDraft } from '../transactions-data';
import { readPaymentAmount, readPaymentForm, type PaymentFields } from './read-payment-form';

interface InvoicePaymentFormProps {
  /** Heading and accessible name of the form. */
  title: string;
  card: Card;
  /** The invoices of the card, so the payment can be pointed at one and the amount left can be shown. */
  invoices: readonly CardInvoice[];
  accounts: readonly Account[];
  members: readonly MemberView[];
  initial: PaymentFields;
  /** Present when editing: this payment's own amount is not counted as paid while it is edited. */
  editing?: { invoiceMonth: string; amountCents: number };
  onSubmit: (draft: TransactionDraft) => void;
  onCancel: () => void;
  onDelete?: () => void;
}

const FIELD_CLASS = 'bg-bg border-line min-h-12 w-full rounded-control border px-4';
const LABEL_CLASS = 'flex flex-col gap-1 text-sm font-semibold';

/** What is left to pay on an invoice, not counting the payment being edited. */
function leftOn(
  invoices: readonly CardInvoice[],
  month: string,
  editing: InvoicePaymentFormProps['editing'],
): number {
  const due = invoices.find((invoice) => invoice.month === month)?.dueCents ?? 0;
  return due + (editing?.invoiceMonth === month ? editing.amountCents : 0);
}

/** Bottom sheet to pay (part of) an invoice of a card from an account (FIN-15). */
export function InvoicePaymentForm({
  title,
  card,
  invoices,
  accounts,
  members,
  initial,
  editing,
  onSubmit,
  onCancel,
  onDelete,
}: InvoicePaymentFormProps) {
  const copy = ptBR.cards.payment;
  const [fields, setFields] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const shown = invoices.filter(
    (invoice) =>
      invoice.dueCents > 0 ||
      invoice.month === editing?.invoiceMonth ||
      invoice.month === fields.invoiceMonth,
  );
  const accountList = [
    ...new Set([
      ...activeAccounts(accounts),
      ...accounts.filter((account) => account.id === fields.accountId),
    ]),
  ];
  const left = leftOn(invoices, fields.invoiceMonth, editing);
  const typed = readPaymentAmount(fields.amount);

  /** Keeps changed fields. */
  function change(changed: Partial<PaymentFields>) {
    setFields((current) => ({ ...current, ...changed }));
  }

  /** Points the payment at another invoice and offers what is left on it. */
  function pickInvoice(invoiceMonth: string) {
    change({
      invoiceMonth,
      amount: formatCentsForInput(Math.max(leftOn(invoices, invoiceMonth, editing), 0)),
    });
  }

  /** Saves the payment when every field is valid, else says what is wrong. */
  function submit(event: FormEvent) {
    event.preventDefault();
    const opening = accounts.find((account) => account.id === fields.accountId)?.opening_date;
    const reading = readPaymentForm(fields, card.id, opening);
    if (reading.ok) onSubmit(reading.draft);
    else setProblem(reading.message);
  }

  return (
    <BottomSheet title={title} onSubmit={submit}>
      <label className={LABEL_CLASS}>
        {copy.invoice}
        <select
          className={FIELD_CLASS}
          value={fields.invoiceMonth}
          onChange={(event) => pickInvoice(event.target.value)}
        >
          {shown.map((invoice) => (
            <option key={invoice.month} value={invoice.month}>
              {invoice.dueCents > 0
                ? copy.invoiceOption(
                    formatInvoiceMonth(invoice.month),
                    formatCents(invoice.dueCents),
                  )
                : copy.invoicePaid(formatInvoiceMonth(invoice.month))}
            </option>
          ))}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        {copy.amount}
        <input
          className={`${FIELD_CLASS} text-xl font-bold tabular-nums`}
          inputMode="decimal"
          autoComplete="off"
          value={fields.amount}
          onChange={(event) => change({ amount: event.target.value })}
        />
      </label>
      {typed !== null && typed > left && (
        <p role="status" className="text-attention text-sm font-semibold">
          {copy.moreThanDue(formatCents(Math.max(left, 0)))}
        </p>
      )}
      <label className={LABEL_CLASS}>
        {copy.account}
        <select
          className={FIELD_CLASS}
          value={fields.accountId}
          onChange={(event) => change({ accountId: event.target.value })}
        >
          {accountList.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        {copy.date}
        <input
          type="date"
          className={FIELD_CLASS}
          value={fields.date}
          onChange={(event) => change({ date: event.target.value })}
        />
      </label>
      <label className={LABEL_CLASS}>
        {copy.member}
        <select
          className={FIELD_CLASS}
          value={fields.memberId}
          onChange={(event) => change({ memberId: event.target.value })}
        >
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.displayName}
            </option>
          ))}
        </select>
      </label>
      {problem !== null && (
        <p role="alert" className="text-attention text-sm font-semibold">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          className="bg-accent text-on-accent min-h-12 rounded-control px-6 font-bold"
        >
          {copy.save}
        </button>
        <button type="button" className="text-accent min-h-12 px-4 font-bold" onClick={onCancel}>
          {ptBR.cards.cancel}
        </button>
        {onDelete !== undefined && (
          <button
            type="button"
            className="text-attention ml-auto min-h-12 px-4 font-bold"
            onClick={onDelete}
          >
            {ptBR.transactions.delete}
          </button>
        )}
      </div>
    </BottomSheet>
  );
}
