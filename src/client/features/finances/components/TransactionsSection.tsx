import { useState } from 'react';
import { activeAccounts, type Account } from '../../../../shared/accounts';
import type { Category } from '../../../../shared/categories';
import { todayInTimeZone } from '../../../../shared/date';
import { formatCentsForInput } from '../../../../shared/money';
import {
  defaultAccountId,
  transactionsNewestFirst,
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
import type { TransactionFields } from './read-transaction-form';
import { TransactionForm } from './TransactionForm';
import { TransactionList } from './TransactionList';

/** How many of the latest transactions the screen lists; the full statement is FIN-09. */
const RECENT_LIMIT = 30;

type Editing = { kind: 'new' } | { kind: 'edit'; transaction: Transaction } | null;

interface TransactionsSectionProps {
  accounts: readonly Account[];
  categories: readonly Category[];
  transactions: readonly Transaction[];
  me: MeResponse;
}

/** An empty form: today, the account last used, the signed-in member (FIN-02). */
function newFields(props: TransactionsSectionProps): TransactionFields {
  const { accounts, transactions, me } = props;
  const accountId = defaultAccountId(
    activeAccounts(accounts).map((account) => account.id),
    transactions,
  );
  return {
    kind: 'expense',
    amount: '',
    date: todayInTimeZone(new Date(), me.household.timezone),
    accountId: accountId ?? '',
    toAccountId: accountId ?? '',
    categoryId: '',
    memberId: me.user.id,
    description: '',
  };
}

/** The form filled with what the transaction has. */
function fieldsOf(transaction: Transaction): TransactionFields {
  return {
    kind: transaction.kind,
    amount: formatCentsForInput(transaction.amount_cents),
    date: transaction.date,
    accountId: transaction.account_id,
    toAccountId: transaction.to_account_id ?? transaction.account_id,
    categoryId: transaction.category_id ?? '',
    memberId: transaction.member_id,
    description: transaction.description ?? '',
  };
}

/** The latest transactions and the form to register, edit and delete them, with the button to add one (FIN-02..05). */
export function TransactionsSection(props: TransactionsSectionProps) {
  const copy = ptBR.transactions;
  const { accounts, categories, transactions, me } = props;
  const [editing, setEditing] = useState<Editing>(null);
  const undo = useUndo();
  const recent = transactionsNewestFirst(transactions).slice(0, RECENT_LIMIT);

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
      closeAnd((now) => editTransaction(id, draft, now));
    } else closeAnd((now) => createTransaction(draft, now));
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
          categories={categories}
          onEdit={(transaction) => setEditing({ kind: 'edit', transaction })}
        />
      )}
      {editing !== null && (
        <TransactionForm
          title={editing.kind === 'new' ? copy.newTransaction : copy.editTitle}
          initial={editing.kind === 'new' ? newFields(props) : fieldsOf(editing.transaction)}
          accounts={accounts}
          categories={categories}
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
