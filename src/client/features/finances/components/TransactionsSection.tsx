import { useState } from 'react';
import { activeAccounts, type Account } from '../../../../shared/accounts';
import { adjustmentDifferenceCents, effectiveAdjustments } from '../../../../shared/balances';
import { cardInvoices } from '../../../../shared/card-invoices';
import { activeCards, type Card } from '../../../../shared/cards';
import type { Category } from '../../../../shared/categories';
import { parseTagIds, visibleTags, type Tag } from '../../../../shared/tags';
import { todayInTimeZone } from '../../../../shared/date';
import { invoiceMonthFor } from '../../../../shared/invoice';
import { formatCentsForInput } from '../../../../shared/money';
import {
  ADJUSTMENT_KIND,
  defaultAccountId,
  defaultPaymentSource,
  transactionsNewestFirst,
  type EntryKind,
  type Transaction,
} from '../../../../shared/transactions';
import type { MeResponse } from '../../../../shared/types/me';
import { Fab } from '../../../components/ui/Fab';
import { UndoToast } from '../../../components/ui/UndoToast';
import { useUndo } from '../../../hooks/useUndo';
import { ptBR } from '../../../i18n/pt-BR';
import { undoDelete } from '../../../lib/db/outbox';
import {
  createTransaction,
  editTransaction,
  removeTransaction,
  type TransactionDraft,
} from '../transactions-data';
import { AdjustmentDetails } from './AdjustmentDetails';
import { InvoicePaymentForm } from './InvoicePaymentForm';
import type { PaymentFields } from './read-payment-form';
import type { TransactionFields } from './read-transaction-form';
import { TransactionForm } from './TransactionForm';
import { TransactionList } from './TransactionList';

/** How many of the latest transactions the screen lists; the full statement is FIN-09. */
const RECENT_LIMIT = 30;

type Editing = { kind: 'new' } | { kind: 'edit'; transaction: Transaction } | null;

interface TransactionsSectionProps {
  accounts: readonly Account[];
  cards: readonly Card[];
  categories: readonly Category[];
  tags: readonly Tag[];
  transactions: readonly Transaction[];
  me: MeResponse;
}

/** An empty form: today, what the last expense was paid with, the signed-in member (FIN-02, FIN-11). */
function newFields(props: TransactionsSectionProps): TransactionFields {
  const { accounts, cards, transactions, me } = props;
  const accountIds = activeAccounts(accounts).map((account) => account.id);
  const accountId = defaultAccountId(accountIds, transactions);
  const source = defaultPaymentSource(
    accountIds,
    activeCards(cards).map((card) => card.id),
    transactions,
  );
  const date = todayInTimeZone(new Date(), me.household.timezone);
  const card = source?.type === 'card' ? cards.find((each) => each.id === source.id) : undefined;
  return {
    kind: 'expense',
    amount: '',
    date,
    accountId: (source?.type === 'account' ? source.id : accountId) ?? '',
    cardId: card?.id ?? '',
    invoiceMonth: card ? invoiceMonthFor(date, card.closing_day, card.due_day) : '',
    invoiceCorrected: false,
    toAccountId: accountId ?? '',
    categoryId: '',
    memberId: me.user.id,
    description: '',
    tagNames: [],
    tagTyped: '',
    hiddenTagIds: [],
  };
}

/** The form filled with what the transaction has. */
function fieldsOf(
  transaction: Transaction & { kind: EntryKind },
  tags: readonly Tag[],
): TransactionFields {
  const cited = parseTagIds(transaction.tag_ids ?? '[]');
  const shown = visibleTags(cited, tags);
  return {
    kind: transaction.kind,
    amount: formatCentsForInput(transaction.amount_cents),
    date: transaction.date,
    accountId: transaction.account_id,
    cardId: transaction.card_id ?? '',
    invoiceMonth: transaction.invoice_month ?? '',
    invoiceCorrected: transaction.invoice_corrected === 1,
    toAccountId: transaction.to_account_id ?? transaction.account_id,
    categoryId: transaction.category_id ?? '',
    memberId: transaction.member_id,
    description: transaction.description ?? '',
    tagNames: shown.map((tag) => tag.name),
    tagTyped: '',
    hiddenTagIds: cited.filter((id) => !shown.some((tag) => tag.id === id)),
  };
}

/** The card and the form fields of an invoice payment, or null when its card is not on this device. */
function paymentOf(
  transaction: Transaction,
  cards: readonly Card[],
): { card: Card; fields: PaymentFields } | null {
  const card = cards.find((each) => each.id === transaction.card_id);
  if (card === undefined || transaction.kind !== 'card_payment') return null;
  return {
    card,
    fields: {
      invoiceMonth: transaction.invoice_month ?? '',
      accountId: transaction.account_id,
      amount: formatCentsForInput(transaction.amount_cents),
      date: transaction.date,
      memberId: transaction.member_id,
    },
  };
}

/**
 * The rows the screen lists: the latest transactions, plus the adjustment each account is counting from even when it
 * is older than those, because the list is the only place to delete it (FIN-08).
 */
function recentRows({ accounts, transactions, me }: TransactionsSectionProps): Transaction[] {
  const all = transactionsNewestFirst(transactions);
  const today = todayInTimeZone(new Date(), me.household.timezone);
  const counting = new Set(effectiveAdjustments(accounts, all, today).map((each) => each.id));
  return all.filter((each, index) => index < RECENT_LIMIT || counting.has(each.id));
}

/** The latest transactions and the form to register, edit and delete them, with the button to add one (FIN-02..05). */
export function TransactionsSection(props: TransactionsSectionProps) {
  const copy = ptBR.transactions;
  const { accounts, cards, categories, tags, transactions, me } = props;
  const [editing, setEditing] = useState<Editing>(null);
  const undo = useUndo();
  const recent = recentRows(props);

  /** Closes the form and runs the local write it asked for. */
  function closeAnd(write: (now: Date) => Promise<unknown>) {
    setEditing(null);
    void write(new Date());
  }

  /** Deletes the transaction and offers to bring it back while the delete is still held. */
  async function remove(transaction: Transaction) {
    setEditing(null);
    const mutationId = await removeTransaction(transaction.id, new Date());
    if (mutationId === null) return;
    undo.show({
      message: copy.deleted,
      undo: () => void bringBack(mutationId),
    });
  }

  /** Brings the transaction back, or says the window has already ended. */
  async function bringBack(mutationId: string) {
    if (await undoDelete(mutationId, new Date())) undo.close();
    else undo.show({ message: copy.undoTooLate });
  }

  /** Saves a draft as a new transaction or as the edit of the open one. */
  function save(draft: TransactionDraft) {
    if (editing?.kind === 'edit') {
      const { id } = editing.transaction;
      closeAnd((now) => editTransaction(id, draft, me.household.id, now));
    } else closeAnd((now) => createTransaction(draft, me.household.id, now));
  }

  const payment = editing?.kind === 'edit' ? paymentOf(editing.transaction, cards) : null;
  const isPaymentEdit = editing?.kind === 'edit' && editing.transaction.kind === 'card_payment';
  const openAdjustment =
    editing?.kind === 'edit' && editing.transaction.kind === ADJUSTMENT_KIND
      ? editing.transaction
      : null;

  /** How far an adjustment moved the balance of its account, or null when the account is not on this device. */
  function differenceOf(adjustment: Transaction): number | null {
    const account = accounts.find((each) => each.id === adjustment.account_id);
    return account === undefined
      ? null
      : adjustmentDifferenceCents(account, transactions, adjustment, me.household.timezone);
  }
  const hasAccount = activeAccounts(accounts).length > 0;
  return (
    <section className="flex flex-col gap-4">
      {!hasAccount && <p className="text-muted">{copy.needAccount}</p>}
      {hasAccount && recent.length === 0 && <p className="text-muted">{copy.empty}</p>}
      {recent.length > 0 && <h3 className="font-heading text-xl font-semibold">{copy.title}</h3>}
      {recent.length > 0 && (
        <TransactionList
          transactions={recent}
          accounts={accounts}
          cards={cards}
          categories={categories}
          tags={tags}
          differenceOf={differenceOf}
          onEdit={(transaction) => setEditing({ kind: 'edit', transaction })}
        />
      )}
      {editing?.kind === 'edit' &&
        editing.transaction.kind === 'card_payment' &&
        payment !== null && (
          <InvoicePaymentForm
            title={ptBR.cards.payment.editTitle}
            card={payment.card}
            invoices={cardInvoices(payment.card.id, transactions)}
            accounts={accounts}
            members={me.members}
            initial={payment.fields}
            editing={{
              invoiceMonth: payment.fields.invoiceMonth,
              amountCents: editing.transaction.amount_cents,
            }}
            onSubmit={save}
            onCancel={() => setEditing(null)}
            onDelete={() => void remove(editing.transaction)}
          />
        )}
      {openAdjustment !== null && (
        <AdjustmentDetails
          adjustment={openAdjustment}
          accountName={accounts.find((each) => each.id === openAdjustment.account_id)?.name ?? ''}
          differenceCents={differenceOf(openAdjustment)}
          onDelete={() => void remove(openAdjustment)}
          onClose={() => setEditing(null)}
        />
      )}
      {editing !== null && !isPaymentEdit && openAdjustment === null && (
        <TransactionForm
          title={editing.kind === 'new' ? copy.newTransaction : copy.editTitle}
          initial={
            editing.kind === 'new'
              ? newFields(props)
              : fieldsOf(editing.transaction as Transaction & { kind: EntryKind }, tags)
          }
          accounts={accounts}
          cards={cards}
          categories={categories}
          tags={tags}
          members={me.members}
          onSubmit={save}
          onCancel={() => setEditing(null)}
          onDelete={editing.kind === 'edit' ? () => void remove(editing.transaction) : undefined}
        />
      )}
      {hasAccount && (
        <Fab label={copy.newTransaction} onClick={() => setEditing({ kind: 'new' })} />
      )}
      <UndoToast offer={undo.offer} onUndo={() => undo.offer?.undo?.()} />
    </section>
  );
}
