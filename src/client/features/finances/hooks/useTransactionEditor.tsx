import { useState, type ReactNode } from 'react';
import { activeAccounts, type Account } from '../../../../shared/accounts';
import { adjustmentDifferenceCents } from '../../../../shared/balances';
import { cardInvoices } from '../../../../shared/card-invoices';
import { activeCards, type Card } from '../../../../shared/cards';
import type { Category } from '../../../../shared/categories';
import { todayInTimeZone } from '../../../../shared/date';
import { IN_ONE_PAYMENT, installmentsAfter } from '../../../../shared/installments';
import { invoiceMonthFor } from '../../../../shared/invoice';
import { formatCentsForInput } from '../../../../shared/money';
import { parseTagIds, visibleTags, type Tag } from '../../../../shared/tags';
import {
  ADJUSTMENT_KIND,
  defaultAccountId,
  defaultPaymentSource,
  type EntryKind,
  type Transaction,
} from '../../../../shared/transactions';
import type { MeResponse } from '../../../../shared/types/me';
import { UndoToast } from '../../../components/ui/UndoToast';
import { useUndo } from '../../../hooks/useUndo';
import { ptBR } from '../../../i18n/pt-BR';
import { AdjustmentDetails } from '../components/AdjustmentDetails';
import { InvoicePaymentForm } from '../components/InvoicePaymentForm';
import type { PaymentFields } from '../components/read-payment-form';
import type { TransactionFields } from '../components/read-transaction-form';
import { TransactionForm } from '../components/TransactionForm';
import {
  createTransaction,
  editTransaction,
  removeTransaction,
  restoreTransactions,
  type InstallmentScope,
  type TransactionDraft,
} from '../transactions-data';

type Editing = { kind: 'new' } | { kind: 'edit'; transaction: Transaction } | null;

/** What the forms of a transaction need to know about the household. */
export interface EditorData {
  accounts: readonly Account[];
  cards: readonly Card[];
  categories: readonly Category[];
  tags: readonly Tag[];
  transactions: readonly Transaction[];
  me: MeResponse;
}

/** An empty form: today, what the last expense was paid with, the signed-in member (FIN-02, FIN-11). */
function newFields(props: EditorData): TransactionFields {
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
    installments: IN_ONE_PAYMENT,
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
export function fieldsOf(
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
    installments: IN_ONE_PAYMENT,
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

/** How a screen opens a transaction for editing, and what it must render for that to show. */
export interface TransactionEditor {
  openNew: () => void;
  open: (transaction: Transaction) => void;
  /** How far an adjustment moved the balance of its account, or null when the account is not on this device. */
  differenceOf: (adjustment: Transaction) => number | null;
  /** The open form, if any, and the undo of a delete. */
  sheets: ReactNode;
}

/**
 * The forms to register, edit and delete a transaction, shared by the screens that list them (FIN-02..05, FIN-13).
 * `onSaved` runs before the write, with the draft and the transaction it edits (null for a new one), so the screen can
 * move to where the result will show.
 */
export function useTransactionEditor(
  data: EditorData,
  onSaved: (draft: TransactionDraft, edited: Transaction | null) => void,
): TransactionEditor {
  const copy = ptBR.transactions;
  const { accounts, cards, categories, tags, transactions, me } = data;
  const [editing, setEditing] = useState<Editing>(null);
  const undo = useUndo();

  /** Closes whichever form is open. */
  function close() {
    setEditing(null);
  }

  /** Deletes the transaction and offers to bring it back while the delete is still held. */
  async function remove(transaction: Transaction, scope: InstallmentScope = 'this') {
    close();
    const mutationIds = await removeTransaction(transaction, scope, new Date());
    if (mutationIds.length === 0) return;
    const message =
      mutationIds.length === 1 ? copy.deleted : ptBR.installments.deleted(mutationIds.length);
    undo.show({ message, undo: () => void bringBack(mutationIds) });
  }

  /** Brings the transaction back, or says the window has already ended. */
  async function bringBack(mutationIds: readonly string[]) {
    if (await restoreTransactions(mutationIds, new Date())) undo.close();
    else undo.show({ message: copy.undoTooLate });
  }

  /** Saves a draft as a new transaction or as the edit of the open one. */
  function save(draft: TransactionDraft, scope: InstallmentScope = 'this') {
    const edited = editing?.kind === 'edit' ? editing.transaction : null;
    onSaved(draft, edited);
    close();
    if (edited === null) void createTransaction(draft, me.household.id, new Date());
    else void editTransaction(edited, draft, scope, me.household.id, new Date());
  }

  /** How far an adjustment moved the balance of its account, or null when the account is not on this device. */
  function differenceOf(adjustment: Transaction): number | null {
    const account = accounts.find((each) => each.id === adjustment.account_id);
    return account === undefined
      ? null
      : adjustmentDifferenceCents(account, transactions, adjustment, me.household.timezone);
  }

  /** The form that fits what is open: a payment, an adjustment, or an ordinary transaction. */
  function form(): ReactNode {
    if (editing === null) return null;
    if (editing.kind === 'new') {
      return (
        <TransactionForm
          title={copy.newTransaction}
          initial={newFields(data)}
          {...{ accounts, cards, categories, tags }}
          members={me.members}
          onSubmit={save}
          onCancel={close}
        />
      );
    }
    const { transaction } = editing;
    if (transaction.kind === 'card_payment') {
      const payment = paymentOf(transaction, cards);
      if (payment === null) return null;
      return (
        <InvoicePaymentForm
          title={ptBR.cards.payment.editTitle}
          card={payment.card}
          invoices={cardInvoices(payment.card.id, transactions)}
          accounts={accounts}
          members={me.members}
          initial={payment.fields}
          editing={{
            invoiceMonth: payment.fields.invoiceMonth,
            amountCents: transaction.amount_cents,
          }}
          onSubmit={(draft) => save(draft)}
          onCancel={close}
          onDelete={() => void remove(transaction)}
        />
      );
    }
    if (transaction.kind === ADJUSTMENT_KIND) {
      return (
        <AdjustmentDetails
          adjustment={transaction}
          accountName={accounts.find((each) => each.id === transaction.account_id)?.name ?? ''}
          differenceCents={differenceOf(transaction)}
          onDelete={() => void remove(transaction)}
          onClose={close}
        />
      );
    }
    return (
      <TransactionForm
        title={copy.editTitle}
        initial={fieldsOf(transaction as Transaction & { kind: EntryKind }, tags)}
        {...{ accounts, cards, categories, tags }}
        members={me.members}
        installment={
          (transaction.installment_group_id ?? null) === null
            ? undefined
            : { hasFollowing: installmentsAfter(transaction, transactions).length > 0 }
        }
        onSubmit={save}
        onCancel={close}
        onDelete={(scope) => void remove(transaction, scope)}
      />
    );
  }

  return {
    openNew: () => setEditing({ kind: 'new' }),
    open: (transaction) => setEditing({ kind: 'edit', transaction }),
    differenceOf,
    sheets: (
      <>
        {form()}
        <UndoToast offer={undo.offer} onUndo={() => undo.offer?.undo?.()} />
      </>
    ),
  };
}
