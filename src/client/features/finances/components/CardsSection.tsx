import { useState } from 'react';
import { Link } from 'react-router';
import { activeAccounts, type Account } from '../../../../shared/accounts';
import {
  cardInvoices,
  owedSplit,
  type CardInvoice,
  type OwedSplit,
} from '../../../../shared/card-invoices';
import { invoiceMonthFor } from '../../../../shared/invoice';
import { useToday } from '../../../hooks/useToday';
import { cardsInUse, cardsPutAway, type Card } from '../../../../shared/cards';
import { todayInTimeZone } from '../../../../shared/date';
import { formatCents, formatCentsForInput } from '../../../../shared/money';
import type { Transaction } from '../../../../shared/transactions';
import type { MeResponse } from '../../../../shared/types/me';
import { ArchivedList } from '../../../components/ui/ArchivedList';
import { ptBR } from '../../../i18n/pt-BR';
import { archiveCard, createCard, editCard, unarchiveCard } from '../cards-data';
import { createTransaction, type TransactionDraft } from '../transactions-data';
import { CardForm } from './CardForm';
import { InvoicePaymentForm } from './InvoicePaymentForm';
import type { CardFields } from './read-card-form';
import type { PaymentFields } from './read-payment-form';

type Editing = { kind: 'new' } | { kind: 'edit'; card: Card } | { kind: 'pay'; card: Card } | null;

interface CardsSectionProps {
  /** Told the date of a payment that was just registered, so the statement can show it (FIN-09). */
  onCreated: (date: string) => void;
  /** Undefined while the first read of the local database is running. */
  cards: Card[] | undefined;
  accounts: readonly Account[];
  transactions: readonly Transaction[];
  me: MeResponse;
}

/** An empty form, paid from the first account in use. */
function newFields(accounts: readonly Account[]): CardFields {
  return {
    name: '',
    closingDay: '',
    dueDay: '',
    paymentAccountId: activeAccounts(accounts)[0]?.id ?? '',
    limit: '',
  };
}

/** The form filled with what the card has. */
function fieldsOf(card: Card): CardFields {
  return {
    name: card.name,
    closingDay: String(card.closing_day),
    dueDay: String(card.due_day),
    paymentAccountId: card.payment_account_id,
    limit: card.limit_cents === null ? '' : formatCentsForInput(card.limit_cents),
  };
}

/** The invoices of a card that still have money to pay, oldest first. */
function owedInvoices(card: Card, transactions: readonly Transaction[]): CardInvoice[] {
  return cardInvoices(card.id, transactions).filter((invoice) => invoice.dueCents > 0);
}

/** The payment form opened empty: the oldest invoice owed, the card's account, what is left on it, today. */
function newPayment(card: Card, owed: readonly CardInvoice[], me: MeResponse): PaymentFields {
  const first = owed[0];
  return {
    invoiceMonth: first?.month ?? '',
    accountId: card.payment_account_id,
    amount: formatCentsForInput(first?.dueCents ?? 0),
    date: todayInTimeZone(new Date(), me.household.timezone),
    memberId: me.user.id,
  };
}

interface CardRowProps {
  card: Card;
  owed: OwedSplit;
  onEdit: () => void;
  onPay: () => void;
}

/** The way into the invoices of a card, in use or put away (FIN-13). */
function InvoicesLink({ card }: { card: Card }) {
  const copy = ptBR.cards;
  return (
    <Link
      to={`/financas/cartoes/${card.id}`}
      aria-label={copy.seeInvoicesOf(card.name)}
      className="text-accent flex min-h-11 items-center font-bold"
    >
      {copy.seeInvoices}
    </Link>
  );
}

/** One card: its days and what is owed on it; a tap edits it, "Ver faturas" opens its invoices and "Pagar fatura" the payment (FIN-11, FIN-15). */
function CardRow({ card, owed, onEdit, onPay }: CardRowProps) {
  const copy = ptBR.cards;
  const { nowCents, laterCents } = owed;
  return (
    <li className="bg-surface shadow-card rounded-card flex flex-col">
      <button
        type="button"
        aria-label={copy.editCard(card.name)}
        className="flex min-h-16 w-full items-center justify-between gap-3 px-5 py-3 text-left"
        onClick={onEdit}
      >
        <span className="flex min-w-0 flex-col">
          <span className="font-heading text-lg font-semibold break-words">{card.name}</span>
          <span className="text-muted text-sm">
            {copy.schedule(card.closing_day, card.due_day)}
          </span>
          {laterCents > 0 && (
            <span className="text-muted text-sm tabular-nums">
              {copy.laterInstallments(formatCents(laterCents))}
            </span>
          )}
        </span>
        {nowCents > 0 && (
          <span className="text-attention shrink-0 font-bold tabular-nums">
            {copy.toPay(formatCents(nowCents))}
          </span>
        )}
      </button>
      <div className="flex flex-wrap items-center justify-between gap-x-3 px-5 pb-2">
        <InvoicesLink card={card} />
        {nowCents + laterCents > 0 && (
          <button
            type="button"
            aria-label={copy.payInvoiceOf(card.name)}
            className="text-accent min-h-11 font-bold"
            onClick={onPay}
          >
            {copy.payInvoice}
          </button>
        )}
      </div>
    </li>
  );
}

/** The cards with what is owed on each, the archived ones, and the forms to create, edit and pay them (FIN-11, FIN-15). */
export function CardsSection({ cards, accounts, transactions, me, onCreated }: CardsSectionProps) {
  const copy = ptBR.cards;
  const [editing, setEditing] = useState<Editing>(null);
  const inUse = cardsInUse(cards ?? [], transactions);
  const hasAccount = activeAccounts(accounts).length > 0;
  const today = useToday(me.household.timezone);

  /** Closes the form and runs the local write it asked for. */
  function closeAnd(write: (now: Date) => Promise<unknown>) {
    setEditing(null);
    void write(new Date());
  }

  /** Saves the payment of an invoice as a transaction. */
  function pay(draft: TransactionDraft) {
    onCreated(draft.date);
    closeAnd((now) => createTransaction(draft, me.household.id, now));
  }

  return (
    <section className="flex flex-col gap-4">
      <h3 className="font-heading text-xl font-semibold">{copy.title}</h3>
      {!hasAccount && <p className="text-muted">{copy.needAccount}</p>}
      {hasAccount && cards?.length === 0 && <p className="text-muted">{copy.empty}</p>}
      {inUse.length > 0 && (
        <ul aria-label={copy.title} className="flex flex-col gap-3">
          {inUse.map((card) => {
            const openMonth = invoiceMonthFor(today, card.closing_day, card.due_day);
            return (
              <CardRow
                key={card.id}
                card={card}
                owed={owedSplit(cardInvoices(card.id, transactions), openMonth)}
                onEdit={() => setEditing({ kind: 'edit', card })}
                onPay={() => setEditing({ kind: 'pay', card })}
              />
            );
          })}
        </ul>
      )}
      {hasAccount && (
        <button
          type="button"
          className="bg-icon-bg text-accent min-h-12 rounded-full px-6 font-bold"
          onClick={() => setEditing({ kind: 'new' })}
        >
          {copy.newCard}
        </button>
      )}
      <ArchivedList
        heading={copy.archived}
        items={cardsPutAway(cards ?? [], transactions)}
        buttonText={copy.reactivate}
        buttonLabel={copy.unarchive}
        extra={(card) => <InvoicesLink card={card} />}
        onRestore={(card) => void unarchiveCard(card.id, new Date())}
      />
      {editing?.kind === 'new' && (
        <CardForm
          title={copy.newCard}
          submitLabel={copy.create}
          initial={newFields(accounts)}
          accounts={accounts}
          onSubmit={(draft) => closeAnd((now) => createCard(draft, now))}
          onCancel={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'edit' && (
        <CardForm
          title={copy.editTitle}
          submitLabel={copy.save}
          initial={fieldsOf(editing.card)}
          accounts={accounts}
          onSubmit={(draft) => closeAnd((now) => editCard(editing.card.id, draft, now))}
          onCancel={() => setEditing(null)}
          onArchive={(draft) =>
            closeAnd(async (now) => {
              await editCard(editing.card.id, draft, now);
              await archiveCard(editing.card.id, now);
            })
          }
        />
      )}
      {editing?.kind === 'pay' && (
        <InvoicePaymentForm
          title={copy.payment.title}
          card={editing.card}
          invoices={cardInvoices(editing.card.id, transactions)}
          accounts={accounts}
          members={me.members}
          initial={newPayment(editing.card, owedInvoices(editing.card, transactions), me)}
          onSubmit={pay}
          onCancel={() => setEditing(null)}
        />
      )}
    </section>
  );
}
