import type { Account } from '../../../../shared/accounts';
import type { Category } from '../../../../shared/categories';
import { formatCalendarDate } from '../../../../shared/date';
import { formatCents } from '../../../../shared/money';
import type { Transaction } from '../../../../shared/transactions';
import { ptBR } from '../../../i18n/pt-BR';

interface TransactionListProps {
  transactions: readonly Transaction[];
  accounts: readonly Account[];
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
  if (transaction.kind === 'expense') return `−${amount}`;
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
          className={`shrink-0 font-bold tabular-nums ${transaction.kind === 'expense' ? 'text-attention' : ''}`}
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
  categories,
  onEdit,
}: TransactionListProps) {
  /** The name of an account, empty when the id is not one of this device's accounts. */
  function nameOf(accountId: string | null): string {
    return accounts.find((account) => account.id === accountId)?.name ?? '';
  }
  return (
    <ul aria-label={ptBR.transactions.title} className="flex flex-col gap-3">
      {transactions.map((transaction) => (
        <TransactionRow
          key={transaction.id}
          transaction={transaction}
          label={transactionLabel(transaction, categories)}
          where={
            transaction.kind === 'transfer'
              ? `${nameOf(transaction.account_id)} → ${nameOf(transaction.to_account_id)}`
              : nameOf(transaction.account_id)
          }
          onEdit={() => onEdit(transaction)}
        />
      ))}
    </ul>
  );
}
