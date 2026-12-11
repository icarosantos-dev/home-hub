import type { Account } from '../../../../shared/accounts';
import { formatCalendarDate } from '../../../../shared/date';
import { formatCents } from '../../../../shared/money';
import { ptBR } from '../../../i18n/pt-BR';

interface AccountListProps {
  accounts: Account[];
  /** What each account holds now, with its movements. */
  balanceOf: (account: Account) => number;
  onEdit: (account: Account) => void;
}

/** The accounts in use, each with its balance; a tap opens the edit form (FIN-01). */
export function AccountList({ accounts, balanceOf, onEdit }: AccountListProps) {
  const copy = ptBR.finances;
  return (
    <ul aria-label={copy.accounts} className="flex flex-col gap-3">
      {accounts.map((account) => (
        <li key={account.id} className="bg-surface shadow-card rounded-card">
          <button
            type="button"
            aria-label={copy.editAccount(account.name)}
            aria-describedby={`${account.id}-details ${account.id}-balance`}
            className="flex min-h-16 w-full items-center justify-between gap-3 px-5 py-3 text-left"
            onClick={() => onEdit(account)}
          >
            <span className="flex min-w-0 flex-col">
              <span className="font-heading text-lg font-semibold break-words">{account.name}</span>
              <span id={`${account.id}-details`} className="text-muted text-sm">
                {copy.types[account.type]} · {copy.since(formatCalendarDate(account.opening_date))}
              </span>
            </span>
            <span
              id={`${account.id}-balance`}
              className={`shrink-0 font-bold tabular-nums ${balanceOf(account) < 0 ? 'text-attention' : ''}`}
            >
              {formatCents(balanceOf(account))}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
