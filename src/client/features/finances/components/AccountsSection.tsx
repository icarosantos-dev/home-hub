import { useState } from 'react';
import { activeAccounts, archivedAccounts, type Account } from '../../../../shared/accounts';
import { accountBalanceCents, totalBalanceCents } from '../../../../shared/balances';
import { todayInTimeZone } from '../../../../shared/date';
import { formatCents, formatCentsForInput } from '../../../../shared/money';
import type { Transaction } from '../../../../shared/transactions';
import { ArchivedList } from '../../../components/ui/ArchivedList';
import { ptBR } from '../../../i18n/pt-BR';
import { archiveAccount, createAccount, editAccount, unarchiveAccount } from '../accounts-data';
import { AccountForm } from './AccountForm';
import { AccountList } from './AccountList';
import type { AccountFields } from './read-account-form';

type Editing = { kind: 'new' } | { kind: 'edit'; account: Account } | null;

interface AccountsSectionProps {
  /** Undefined while the first read of the local database is running. */
  accounts: Account[] | undefined;
  transactions: readonly Transaction[];
  timeZone: string;
}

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

/** The accounts with their balances and total, the archived ones, and the forms to create and edit (FIN-01). */
export function AccountsSection({ accounts, transactions, timeZone }: AccountsSectionProps) {
  const copy = ptBR.finances;
  const [editing, setEditing] = useState<Editing>(null);
  const active = activeAccounts(accounts ?? []);
  const today = todayInTimeZone(new Date(), timeZone);

  /** Closes the form and runs the local write it asked for. */
  function closeAnd(write: (now: Date) => Promise<unknown>) {
    setEditing(null);
    void write(new Date());
  }

  return (
    <section className="flex flex-col gap-4">
      {accounts?.length === 0 && <p className="text-muted">{copy.empty}</p>}
      {active.length > 0 && (
        <>
          <p data-testid="accounts-total" className="flex items-baseline justify-between gap-3">
            <span className="text-muted font-semibold">{copy.total}</span>
            <span className="font-heading text-2xl font-semibold tabular-nums">
              {formatCents(totalBalanceCents(active, transactions, today))}
            </span>
          </p>
          <AccountList
            accounts={active}
            balanceOf={(account) => accountBalanceCents(account, transactions, today)}
            onEdit={(account) => setEditing({ kind: 'edit', account })}
          />
        </>
      )}
      <button
        type="button"
        className="bg-icon-bg text-accent min-h-12 rounded-full px-6 font-bold"
        onClick={() => setEditing({ kind: 'new' })}
      >
        {copy.newAccount}
      </button>
      <ArchivedList
        heading={copy.archived}
        items={archivedAccounts(accounts ?? [])}
        buttonText={copy.reactivate}
        buttonLabel={copy.unarchive}
        onRestore={(account) => void unarchiveAccount(account.id, new Date())}
      />
      {editing?.kind === 'new' && (
        <AccountForm
          title={copy.newAccount}
          submitLabel={copy.create}
          initial={newFields(timeZone)}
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
    </section>
  );
}
