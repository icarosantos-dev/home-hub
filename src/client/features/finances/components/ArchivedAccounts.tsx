import type { Account } from '../../../../shared/accounts';
import { ptBR } from '../../../i18n/pt-BR';

interface ArchivedAccountsProps {
  accounts: Account[];
  onUnarchive: (account: Account) => void;
}

/** The accounts put away, with the way back; hidden when there are none (FIN-01). */
export function ArchivedAccounts({ accounts, onUnarchive }: ArchivedAccountsProps) {
  const copy = ptBR.finances;
  if (accounts.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-heading text-lg font-semibold">{copy.archived}</h3>
      <ul aria-label={copy.archived} className="flex flex-col gap-2">
        {accounts.map((account) => (
          <li key={account.id} className="text-muted flex items-center justify-between gap-3">
            <span className="min-w-0 break-words">{account.name}</span>
            <button
              type="button"
              aria-label={copy.unarchive(account.name)}
              className="text-accent min-h-11 shrink-0 px-3 font-bold"
              onClick={() => onUnarchive(account)}
            >
              {copy.reactivate}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
