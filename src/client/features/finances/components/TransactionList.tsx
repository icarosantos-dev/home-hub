import type { Account } from '../../../../shared/accounts';
import type { Card } from '../../../../shared/cards';
import type { Category } from '../../../../shared/categories';
import { formatCalendarDate } from '../../../../shared/date';
import { formatCents } from '../../../../shared/money';
import { formatInvoiceMonth } from '../../../../shared/invoice';
import type { Transaction } from '../../../../shared/transactions';
import { ptBR } from '../../../i18n/pt-BR';

interface TransactionListProps {
  transactions: readonly Transaction[];
  accounts: readonly Account[];
  cards: readonly Card[];
  categories: readonly Category[];
  onEdit: (transaction: Transaction) => void;
}

/** What names a transaction on screen: its description, else its category, else its kind. */
export function transactionLabel(
  transaction: Transaction,
  categories: readonly Category[],
): string {
  const category = categories.find((each) => each.id === transaction.category_id);
  return transaction.description ?? category?.name ?? ptBR.transactions.kinds[transaction.kind];
}

/** The amount with its direction: out of the accounts for an expense, into them for an income. */
function signedAmount(transaction: Transaction): string {
  const amount = formatCents(transaction.amount_cents);
  if (transaction.kind === 'expense' || transaction.kind === 'card_payment') return `−${amount}`;
  return transaction.kind === 'income' ? `+${amount}` : amount;
}

interface TransactionRowProps {
  transaction: Transaction;
  label: string;
  /** The account, or "origin → destination" for a transfer. */
  where: string;
  onEdit: () => void;
}

/** One transaction: what it is, when and where, and its amount; a tap opens the edit form. */
function TransactionRow({ transaction, label, where, onEdit }: TransactionRowProps) {
  return (
    <li className="bg-surface shadow-card rounded-card">
      <button
        type="button"
        aria-label={ptBR.transactions.editTransaction(label)}
        className="flex min-h-16 w-full items-center justify-between gap-3 px-5 py-3 text-left"
        onClick={onEdit}
      >
        <span className="flex min-w-0 flex-col">
          <span className="font-heading text-lg font-semibold break-words">{label}</span>
          <span className="text-muted text-sm">
            {formatCalendarDate(transaction.date)} · {where}
          </span>
        </span>
        <span
          className={`shrink-0 font-bold tabular-nums ${transaction.kind === 'expense' || transaction.kind === 'card_payment' ? 'text-attention' : ''}`}
        >
          {signedAmount(transaction)}
        </span>
      </button>
    </li>
  );
}

/** The recent transactions, each one a button that opens its edit form (FIN-05). */
export function TransactionList({
  transactions,
  accounts,
  cards,
  categories,
  onEdit,
}: TransactionListProps) {
  /** The name of an account, empty when the id is not one of this device's accounts. */
  function nameOf(accountId: string | null): string {
    return accounts.find((account) => account.id === accountId)?.name ?? '';
  }

  /** Where a transaction happened: the account, the card and its invoice, or "origin → destination". */
  function whereOf(transaction: Transaction): string {
    const cardName = cards.find((card) => card.id === transaction.card_id)?.name ?? '';
    const month = formatInvoiceMonth(transaction.invoice_month ?? '');
    if (transaction.kind === 'transfer') {
      return `${nameOf(transaction.account_id)} → ${nameOf(transaction.to_account_id)}`;
    }
    if (transaction.kind === 'card_payment') {
      return `${ptBR.transactions.paymentWhere(nameOf(transaction.account_id), cardName)} · ${ptBR.transactions.onInvoice(month)}`;
    }
    if (transaction.card_id !== null && transaction.card_id !== undefined) {
      return `${cardName} · ${ptBR.transactions.onInvoice(month)}`;
    }
    return nameOf(transaction.account_id);
  }
  return (
    <ul aria-label={ptBR.transactions.title} className="flex flex-col gap-3">
      {transactions.map((transaction) => (
        <TransactionRow
          key={transaction.id}
          transaction={transaction}
          label={transactionLabel(transaction, categories)}
          where={whereOf(transaction)}
          onEdit={() => onEdit(transaction)}
        />
      ))}
    </ul>
  );
}
