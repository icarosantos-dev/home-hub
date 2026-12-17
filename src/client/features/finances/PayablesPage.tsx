import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../../lib/db/database';
import { hasDownloaded } from '../../lib/sync/sync-engine';
import { formatCalendarDate, todayInTimeZone } from '../../../shared/date';
import { formatCents } from '../../../shared/money';
import type { Card } from '../../../shared/cards';
import { invoiceAfterChange } from '../../../shared/invoice';
import { payables, PAYABLE_STATUSES, type Payable } from '../../../shared/payables';
import type { EntryKind, Transaction } from '../../../shared/transactions';
import type { MeResponse } from '../../../shared/types/me';
import { UndoToast } from '../../components/ui/UndoToast';
import { useUndo } from '../../hooks/useUndo';
import { ptBR } from '../../i18n/pt-BR';
import { useAuth } from '../auth/AuthProvider';
import { TransactionForm } from './components/TransactionForm';
import { useAccounts } from './hooks/useAccounts';
import { useCards } from './hooks/useCards';
import { useCategories } from './hooks/useCategories';
import { usePlanned } from './hooks/usePlanned';
import { useRules } from './hooks/useRules';
import { useTags } from './hooks/useTags';
import { fieldsOf } from './hooks/useTransactionEditor';
import { confirmPlanned, skipPlanned } from './payables-data';
import { restoreTransactions, type TransactionDraft } from './transactions-data';

/** The two things a rule can plan, in the order the screen shows them. */
const PLANNED_KINDS = ['expense', 'income'] as const;

/** The planned transaction as if it happened on a date: a card purchase goes to the invoice of that date (FIN-13). */
function confirmedOn(transaction: Transaction, date: string, card: Card | undefined): Transaction {
  if (card === undefined || date === transaction.date) return { ...transaction, date };
  const choice = invoiceAfterChange(
    card,
    date,
    { month: transaction.invoice_month ?? null, corrected: transaction.invoice_corrected === 1 },
    false,
  );
  return { ...transaction, date, invoice_month: choice.month };
}

/** One planned transaction of the list; a tap opens its confirmation. */
function PayableRow({ transaction, onOpen }: { transaction: Transaction; onOpen: () => void }) {
  const date = formatCalendarDate(transaction.date);
  const description = transaction.description ?? '';
  return (
    <li className="bg-surface shadow-card rounded-card">
      <button
        type="button"
        aria-label={ptBR.payables.confirmItem(description, date)}
        className="flex min-h-16 w-full flex-col justify-center gap-1 px-4 py-3 text-left"
        onClick={onOpen}
      >
        <span className="flex w-full items-baseline justify-between gap-3">
          <span className="font-heading min-w-0 text-lg font-semibold break-words">
            {description}
          </span>
          <span className="shrink-0 font-bold tabular-nums">
            {formatCents(transaction.amount_cents)}
          </span>
        </span>
        <span className="text-sm tabular-nums">{date}</span>
      </button>
    </li>
  );
}

/** The planned expenses, then the planned incomes, each split by how close its date is. Empty groups are not shown. */
function PayableGroups({
  items,
  onOpen,
}: {
  items: readonly Payable[];
  onOpen: (transaction: Transaction) => void;
}) {
  const copy = ptBR.payables;
  const groups = PLANNED_KINDS.flatMap((kind) =>
    PAYABLE_STATUSES.map((status) => ({
      title: copy.groups[kind][status],
      late: status === 'overdue',
      items: items.filter((item) => item.transaction.kind === kind && item.status === status),
    })),
  );
  return groups
    .filter((group) => group.items.length > 0)
    .map((group) => (
      <section key={group.title} className="flex flex-col gap-2">
        <h3 className={`font-heading text-lg font-semibold ${group.late ? 'text-attention' : ''}`}>
          {group.title}
        </h3>
        <ul aria-label={group.title} className="flex flex-col gap-3">
          {group.items.map(({ transaction }) => (
            <PayableRow
              key={transaction.id}
              transaction={transaction}
              onOpen={() => onOpen(transaction)}
            />
          ))}
        </ul>
      </section>
    ));
}

/** Whether this device has downloaded the rules and the transactions, so an empty list really means nothing is planned. */
function useBillsDownloaded(): boolean {
  return (
    useLiveQuery(
      async () =>
        (await hasDownloaded('recurring_rules', db)) && (await hasDownloaded('transactions', db)),
      [],
    ) ?? false
  );
}

/** Contas a pagar, once the session is known: what is planned, and confirming or skipping each one (FIN-18, FIN-19). */
function PayablesScreen({ me }: { me: MeResponse }) {
  const copy = ptBR.payables;
  const planned = usePlanned();
  const rules = useRules();
  const accounts = useAccounts();
  const cards = useCards();
  const categories = useCategories();
  const tags = useTags();
  const downloaded = useBillsDownloaded();
  const undo = useUndo();
  const [open, setOpen] = useState<Transaction | null>(null);
  const today = todayInTimeZone(new Date(), me.household.timezone);
  const items = planned && rules ? payables(planned, rules, today) : undefined;

  /** Skips the month: deletes the planned transaction and offers to bring it back while the delete is still held. */
  async function skip(transaction: Transaction) {
    setOpen(null);
    const mutationIds = await skipPlanned(transaction.id, new Date());
    if (mutationIds.length === 0) {
      undo.show({ message: copy.notSaved });
      return;
    }
    undo.show({ message: copy.skipped, undo: () => void bringBack(mutationIds) });
  }

  /** Brings the skipped month back, or says the window has already ended. */
  async function bringBack(mutationIds: readonly string[]) {
    if (await restoreTransactions(mutationIds, new Date())) undo.close();
    else undo.show({ message: ptBR.transactions.undoTooLate });
  }

  /** Saves the payment or receipt, and says so when there was nothing left to confirm or the write failed. */
  async function confirm(transaction: Transaction, draft: TransactionDraft) {
    setOpen(null);
    try {
      if (await confirmPlanned(transaction.id, draft, me.household.id, new Date())) return;
      undo.show({ message: copy.notSaved });
    } catch {
      undo.show({ message: copy.saveFailed });
    }
  }

  /**
   * The confirmation of the open transaction: the estimated amount, and the date of today, which is when the money
   * usually moves. Starting on a past due date would hide the payment behind any balance adjustment made since.
   */
  function form() {
    if (open === null || !accounts || !cards || !categories || !tags) return null;
    const kind = open.kind as EntryKind;
    const card = cards.find((each) => each.id === open.card_id);
    return (
      <TransactionForm
        key={open.id}
        title={copy.confirmTitle[kind === 'income' ? 'income' : 'expense']}
        labels={{ submit: kind === 'income' ? copy.receive : copy.pay, delete: copy.skip }}
        initial={fieldsOf({ ...confirmedOn(open, today, card), kind }, tags)}
        {...{ accounts, cards, categories, tags }}
        members={me.members}
        onSubmit={(draft) => void confirm(open, draft)}
        onCancel={() => setOpen(null)}
        onDelete={() => void skip(open)}
      />
    );
  }

  return (
    <main className="flex flex-col gap-5">
      <h2 className="font-heading text-2xl font-semibold">{copy.title}</h2>
      {downloaded && items?.length === 0 && <p>{copy.empty}</p>}
      <PayableGroups items={items ?? []} onOpen={setOpen} />
      {form()}
      <UndoToast offer={undo.offer} onUndo={() => undo.offer?.undo?.()} />
    </main>
  );
}

/** The Contas a pagar route, shown only to a signed-in member. */
export function PayablesPage() {
  const { state } = useAuth();
  if (state.status !== 'authenticated') return null;
  return <PayablesScreen me={state.me} />;
}
