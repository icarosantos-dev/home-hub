import type { Account } from '../../../../shared/accounts';
import type { Card } from '../../../../shared/cards';
import type { Category, CategoryIconName } from '../../../../shared/categories';
import { parseTagIds, visibleTags, type Tag } from '../../../../shared/tags';
import { formatCents } from '../../../../shared/money';
import { formatInvoiceMonth } from '../../../../shared/invoice';
import { ADJUSTMENT_KIND, type Transaction } from '../../../../shared/transactions';
import { ptBR } from '../../../i18n/pt-BR';
import { CategoryIcon } from '../../../theme/CategoryIcon';
import { TagChip } from './TagChip';

interface TransactionListProps {
  /** Accessible name of the list. */
  label: string;
  transactions: readonly Transaction[];
  accounts: readonly Account[];
  cards: readonly Card[];
  categories: readonly Category[];
  tags: readonly Tag[];
  /** How far an adjustment moved the balance; null when its account is not on this device (FIN-08). */
  differenceOf: (adjustment: Transaction) => number | null;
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

/** Red for what leaves the accounts, green for what comes in, plain for everything else. */
function amountColor(transaction: Transaction): string {
  if (transaction.kind === 'expense' || transaction.kind === 'card_payment')
    return 'text-attention';
  return transaction.kind === 'income' ? 'text-success' : '';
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
  /** The drawing of the category, at the start of the row. */
  icon: CategoryIconName;
  /** The account, or "origin → destination" for a transfer. */
  where: string;
  /** How far the adjustment moved the balance; null for anything else. */
  differenceCents: number | null;
  /** The tags to show, already without the archived and unknown ones. */
  tags: readonly Tag[];
  onEdit: () => void;
}

/** One transaction: what it is, where, and its amount (the day is the heading above); a tap opens the edit form. */
function TransactionRow({
  transaction,
  label,
  icon,
  where,
  differenceCents,
  tags,
  onEdit,
}: TransactionRowProps) {
  return (
    <li className="border-line border-b last:border-b-0">
      <button
        type="button"
        aria-label={ptBR.transactions.editTransaction(label)}
        className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2.5 text-left"
        onClick={onEdit}
      >
        <span className="bg-icon-bg text-accent flex size-9 shrink-0 items-center justify-center rounded-full">
          <CategoryIcon name={icon} className="size-4" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-heading font-semibold break-words">{label}</span>
          <span className="text-muted text-sm">{where}</span>
          {tags.length > 0 && (
            <span className="mt-1 flex flex-wrap gap-1.5">
              {tags.map((tag) => (
                <TagChip key={tag.id} tag={tag} />
              ))}
            </span>
          )}
        </span>
        {transaction.kind === ADJUSTMENT_KIND ? (
          <span className="flex shrink-0 flex-col items-end tabular-nums">
            <span className="font-bold">
              {formatCents(transaction.reported_balance_cents ?? 0)}
            </span>
            {differenceCents !== null && (
              <span className="text-muted text-sm">{formatCents(differenceCents)}</span>
            )}
          </span>
        ) : (
          <span
            className={['shrink-0 font-bold tabular-nums', amountColor(transaction)]
              .join(' ')
              .trim()}
          >
            {signedAmount(transaction)}
          </span>
        )}
      </button>
    </li>
  );
}

/** The transactions of a day, each one a button that opens its edit form (FIN-05, FIN-09). */
export function TransactionList({
  label,
  transactions,
  accounts,
  cards,
  categories,
  tags,
  differenceOf,
  onEdit,
}: TransactionListProps) {
  /** The name of an account, empty when the id is not one of this device's accounts. */
  function nameOf(accountId: string | null): string {
    return accounts.find((account) => account.id === accountId)?.name ?? '';
  }

  /** " · 3/10" for an installment, empty for anything else (FIN-14). */
  function installmentOf(transaction: Transaction): string {
    const number = transaction.installment_number ?? null;
    return number === null ? '' : ` · ${number}/${transaction.installment_count ?? ''}`;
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
      return `${cardName} · ${ptBR.transactions.onInvoice(month)}${installmentOf(transaction)}`;
    }
    return nameOf(transaction.account_id);
  }
  return (
    <ul
      aria-label={label}
      className="bg-surface shadow-card rounded-card flex flex-col overflow-hidden"
    >
      {transactions.map((transaction) => (
        <TransactionRow
          key={transaction.id}
          transaction={transaction}
          label={transactionLabel(transaction, categories)}
          icon={categories.find((each) => each.id === transaction.category_id)?.icon ?? 'other'}
          where={whereOf(transaction)}
          differenceCents={transaction.kind === ADJUSTMENT_KIND ? differenceOf(transaction) : null}
          tags={visibleTags(parseTagIds(transaction.tag_ids ?? '[]'), tags)}
          onEdit={() => onEdit(transaction)}
        />
      ))}
    </ul>
  );
}
