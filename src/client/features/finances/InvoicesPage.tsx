import { useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  cardInvoices,
  invoiceEntries,
  invoiceList,
  invoiceStatus,
  type CardInvoice,
} from '../../../shared/card-invoices';
import type { Card } from '../../../shared/cards';
import { todayInTimeZone } from '../../../shared/date';
import { invoiceMonthFor, shiftMonth } from '../../../shared/invoice';
import { formatCentsForInput } from '../../../shared/money';
import type { Transaction } from '../../../shared/transactions';
import type { MeResponse } from '../../../shared/types/me';
import { UndoToast } from '../../components/ui/UndoToast';
import { useFirstSyncDone } from '../../hooks/useFirstSyncDone';
import { useToday } from '../../hooks/useToday';
import { useUndo } from '../../hooks/useUndo';
import { ptBR } from '../../i18n/pt-BR';
import { useAuth } from '../auth/AuthProvider';
import { InvoiceEntries } from './components/InvoiceEntries';
import { InvoicePaymentForm } from './components/InvoicePaymentForm';
import { InvoiceSummary } from './components/InvoiceSummary';
import type { PaymentFields } from './components/read-payment-form';
import { useAccounts } from './hooks/useAccounts';
import { useCards } from './hooks/useCards';
import { useCategories } from './hooks/useCategories';
import { useTags } from './hooks/useTags';
import { useTransactionEditor, type EditorData } from './hooks/useTransactionEditor';
import { useTransactions } from './hooks/useTransactions';
import { createTransaction, type TransactionDraft } from './transactions-data';

/** The payment form opened from an invoice: that invoice, what is left on it, the card's account, today. */
function paymentFor(invoice: CardInvoice, card: Card, me: MeResponse): PaymentFields {
  return {
    invoiceMonth: invoice.month,
    accountId: card.payment_account_id,
    amount: formatCentsForInput(invoice.dueCents),
    date: todayInTimeZone(new Date(), me.household.timezone),
    memberId: me.user.id,
  };
}

/**
 * Which invoice is on the screen and how to move to another. Until one is chosen it is the open one, so it changes by
 * itself on the closing day.
 */
function useShownInvoice(card: Card, transactions: readonly Transaction[], timeZone: string) {
  const openMonth = invoiceMonthFor(useToday(timeZone), card.closing_day, card.due_day);
  // `seen` turns true once the chosen month is listed: a month just saved into takes a moment to appear.
  const [chosen, setChosen] = useState<{ month: string; seen: boolean } | null>(null);
  const invoices = invoiceList(card.id, transactions, openMonth);
  const month = chosen?.month ?? openMonth;
  const found = invoices.findIndex((each) => each.month === month);
  if (chosen !== null && found >= 0 && !chosen.seen) setChosen({ month, seen: true });
  // It was listed and lost its last entry: forget it, or whatever lands there later would take the screen back.
  if (chosen !== null && found < 0 && chosen.seen) setChosen(null);
  // A month that lost its last purchase is no longer listed; the open one always is.
  const index = found >= 0 ? found : invoices.findIndex((each) => each.month === openMonth);
  return {
    openMonth,
    invoice: invoices[index] as CardInvoice,
    newer: invoices[index - 1],
    older: invoices[index + 1],
    show: (target: string) =>
      setChosen(target === openMonth ? null : { month: target, seen: false }),
  };
}

/** The title of an invoice: the open one and the one after it are named. */
function titleOf(month: string, openMonth: string): string {
  const copy = ptBR.invoices;
  if (month === openMonth) return copy.current(month);
  return month === shiftMonth(openMonth, 1) ? copy.next(month) : copy.other(month);
}

interface CardInvoicesProps {
  card: Card;
  data: EditorData;
}

/** The invoices of one card, one at a time, with what is on each and the way to pay it (FIN-13, FIN-15). */
function CardInvoices({ card, data }: CardInvoicesProps) {
  const copy = ptBR.invoices;
  const { me, transactions } = data;
  const shown = useShownInvoice(card, transactions, me.household.timezone);
  const [paying, setPaying] = useState(false);
  const notice = useUndo();
  const editor = useTransactionEditor(data, (draft) => {
    if (draft.card_id === card.id && draft.invoice_month !== null) shown.show(draft.invoice_month);
    else notice.show({ message: copy.movedAway });
  });
  const { invoice, newer, older } = shown;
  const stepClass = 'text-accent min-h-12 px-3 font-bold disabled:opacity-30';

  /** Saves the payment of the invoice on the screen. */
  function pay(draft: TransactionDraft) {
    setPaying(false);
    shown.show(draft.invoice_month ?? invoice.month);
    void createTransaction(draft, me.household.id, new Date());
  }

  return (
    <>
      <h2 className="font-heading text-2xl font-semibold break-words">{card.name}</h2>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className={stepClass}
          disabled={older === undefined}
          onClick={() => older && shown.show(older.month)}
        >
          {copy.older}
        </button>
        <button
          type="button"
          className={stepClass}
          disabled={newer === undefined}
          onClick={() => newer && shown.show(newer.month)}
        >
          {copy.newer}
        </button>
      </div>
      <InvoiceSummary
        title={titleOf(invoice.month, shown.openMonth)}
        invoice={invoice}
        status={invoiceStatus(invoice, shown.openMonth)}
        onPay={invoice.dueCents > 0 ? () => setPaying(true) : undefined}
      />
      {invoice.month !== shown.openMonth && (
        <button
          type="button"
          className="text-accent min-h-12 self-start font-bold"
          onClick={() => shown.show(shown.openMonth)}
        >
          {copy.backToCurrent}
        </button>
      )}
      <InvoiceEntries
        entries={invoiceEntries(card.id, invoice.month, transactions)}
        data={data}
        onEdit={editor.open}
      />
      {paying && (
        <InvoicePaymentForm
          title={ptBR.cards.payment.title}
          card={card}
          invoices={cardInvoices(card.id, transactions)}
          accounts={data.accounts}
          members={me.members}
          initial={paymentFor(invoice, card, me)}
          onSubmit={pay}
          onCancel={() => setPaying(false)}
        />
      )}
      {editor.sheets}
      <UndoToast offer={notice.offer} onUndo={() => undefined} />
    </>
  );
}

/** The screen of a card's invoices, once the session is known and the local database has answered. */
function InvoicesScreen({ me }: { me: MeResponse }) {
  const { cardId } = useParams();
  const cards = useCards();
  const accounts = useAccounts();
  const categories = useCategories();
  const tags = useTags();
  const transactions = useTransactions();
  const firstSyncDone = useFirstSyncDone();
  if (!cards || !accounts || !categories || !tags || !transactions) return null;
  const card = cards.find((each) => each.id === cardId && (each.deleted_at ?? null) === null);
  return (
    <main className="flex flex-col gap-4">
      <Link to="/financas" className="text-accent flex min-h-12 items-center self-start font-bold">
        {ptBR.invoices.back}
      </Link>
      {card !== undefined && (
        <CardInvoices
          key={card.id}
          card={card}
          data={{ accounts, cards, categories, tags, transactions, me }}
        />
      )}
      {card === undefined && firstSyncDone && (
        <p className="text-muted">{ptBR.invoices.cardGone}</p>
      )}
    </main>
  );
}

/** The route of a card's invoices, shown only to a signed-in member (FIN-13). */
export function InvoicesPage() {
  const { state } = useAuth();
  if (state.status !== 'authenticated') return null;
  return <InvoicesScreen me={state.me} />;
}
