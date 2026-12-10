import { useState } from 'react';
import { Link } from 'react-router';
import {
  activeAccounts,
  archivedAccounts,
  totalBalanceCents,
  type Account,
} from '../../../shared/accounts';
import { todayInTimeZone } from '../../../shared/date';
import { formatCents, formatCentsForInput } from '../../../shared/money';
import { ArchivedList } from '../../components/ui/ArchivedList';
import { Fab } from '../../components/ui/Fab';
import { ptBR } from '../../i18n/pt-BR';
import { useAuth } from '../auth/AuthProvider';
import { archiveAccount, createAccount, editAccount, unarchiveAccount } from './accounts-data';
import { AccountForm } from './components/AccountForm';
import { AccountList } from './components/AccountList';
import type { AccountFields } from './components/read-account-form';
import { useAccounts } from './hooks/useAccounts';

type Editing = { kind: 'new' } | { kind: 'edit'; account: Account } | null;

/** An empty form, dated today in the household's time zone. */
function newFields(timeZone: string): AccountFields {
  return {
    name: '',
    type: 'checking',
    balance: '',
    negative: false,
    date: todayInTimeZone(new Date(), timeZone),
  };
}

/** The form filled with what the account has. */
function fieldsOf(account: Account): AccountFields {
  return {
    name: account.name,
    type: account.type,
    balance: formatCentsForInput(account.opening_balance_cents),
    negative: account.opening_balance_cents < 0,
    date: account.opening_date,
  };
}

/** Finanças: for now the accounts, their total and the archived ones (FIN-01). */
export function FinancesPage() {
  const copy = ptBR.finances;
  const { state } = useAuth();
  const accounts = useAccounts();
  const [editing, setEditing] = useState<Editing>(null);
  const active = activeAccounts(accounts ?? []);

  /** Closes the form and runs the local write it asked for. */
  function closeAnd(write: (now: Date) => Promise<unknown>) {
    setEditing(null);
    void write(new Date());
  }

  return (
    // The extra bottom space lets the last row scroll clear of the floating button.
    <main className="flex flex-col gap-4 pb-20">
      <h2 className="font-heading text-2xl font-semibold">{ptBR.nav.finances}</h2>
      {accounts?.length === 0 && <p className="text-muted">{copy.empty}</p>}
      {active.length > 0 && (
        <>
          <p data-testid="accounts-total" className="flex items-baseline justify-between gap-3">
            <span className="text-muted font-semibold">{copy.total}</span>
            <span className="font-heading text-2xl font-semibold tabular-nums">
              {formatCents(totalBalanceCents(active))}
            </span>
          </p>
          <AccountList
            accounts={active}
            onEdit={(account) => setEditing({ kind: 'edit', account })}
          />
        </>
      )}
      <ArchivedList
        heading={copy.archived}
        items={archivedAccounts(accounts ?? [])}
        buttonText={copy.reactivate}
        buttonLabel={copy.unarchive}
        onRestore={(account) => void unarchiveAccount(account.id, new Date())}
      />
      <Link
        to="/configuracoes/categorias"
        className="text-accent flex min-h-12 items-center font-bold"
      >
        {ptBR.categories.title}
      </Link>
      {editing?.kind === 'new' && state.status === 'authenticated' && (
        <AccountForm
          title={copy.newAccount}
          submitLabel={copy.create}
          initial={newFields(state.me.household.timezone)}
          onSubmit={(draft) => closeAnd((now) => createAccount(draft, now))}
          onCancel={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'edit' && (
        <AccountForm
          title={copy.editTitle}
          submitLabel={copy.save}
          initial={fieldsOf(editing.account)}
          onSubmit={(draft) => closeAnd((now) => editAccount(editing.account.id, draft, now))}
          onCancel={() => setEditing(null)}
          onArchive={(draft) =>
            closeAnd(async (now) => {
              await editAccount(editing.account.id, draft, now);
              await archiveAccount(editing.account.id, now);
            })
          }
        />
      )}
      <Fab label={copy.newAccount} onClick={() => setEditing({ kind: 'new' })} />
    </main>
  );
}
