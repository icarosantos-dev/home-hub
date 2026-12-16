import { useState } from 'react';
import { activeAccounts, archivedAccounts, type Account } from '../../../../shared/accounts';
import { accountBalanceCents, totalBalanceCents } from '../../../../shared/balances';
import { todayInTimeZone } from '../../../../shared/date';
import { formatCents, formatCentsForInput } from '../../../../shared/money';
import { ADJUSTMENT_KIND, type Transaction } from '../../../../shared/transactions';
import type { MeResponse } from '../../../../shared/types/me';
import { ArchivedList } from '../../../components/ui/ArchivedList';
import { ptBR } from '../../../i18n/pt-BR';
import { archiveAccount, createAccount, editAccount, unarchiveAccount } from '../accounts-data';
import { createTransaction, type TransactionDraft } from '../transactions-data';
import { AccountForm } from './AccountForm';
import { AdjustmentForm } from './AdjustmentForm';
import { AccountList } from './AccountList';
import type { AccountFields } from './read-account-form';

type Editing =
  | { kind: 'new' }
  | { kind: 'edit'; account: Account }
  | { kind: 'adjust'; account: Account }
  | null;

interface AccountsSectionProps {
  /** Undefined while the first read of the local database is running. */
  accounts: Account[] | undefined;
  transactions: readonly Transaction[];
  me: MeResponse;
}

/** The record of "the bank shows this much for this account on this day", made by the signed-in member (FIN-08). */
function adjustmentDraft(
  accountId: string,
  memberId: string,
  reportedCents: number,
  date: string,
): TransactionDraft {
  return {
    kind: ADJUSTMENT_KIND,
    amount_cents: 0,
    reported_balance_cents: reportedCents,
    date,
    account_id: accountId,
    to_account_id: null,
    category_id: null,
    member_id: memberId,
    description: null,
    card_id: null,
    invoice_month: null,
    invoice_corrected: 0,
    tag_names: [],
    kept_tag_ids: [],
  };
}

/** The day of the earliest adjustment of an account, which its opening date may not pass; undefined without one. */
function firstAdjustmentDate(
  accountId: string,
  transactions: readonly Transaction[],
): string | undefined {
  return transactions
    .filter(
      (each) =>
        each.kind === ADJUSTMENT_KIND &&
        each.account_id === accountId &&
        (each.deleted_at ?? null) === null,
    )
    .map((each) => each.date)
    .sort()[0];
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

/** The accounts with their balances and total, the archived ones, and the forms to create, edit and adjust them (FIN-01, FIN-08). */
export function AccountsSection({ accounts, transactions, me }: AccountsSectionProps) {
  const timeZone = me.household.timezone;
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
              {formatCents(totalBalanceCents(active, transactions, today, timeZone))}
            </span>
          </p>
          <AccountList
            accounts={active}
            balanceOf={(account) => accountBalanceCents(account, transactions, today, timeZone)}
            onEdit={(account) => setEditing({ kind: 'edit', account })}
            onAdjust={(account) => setEditing({ kind: 'adjust', account })}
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
      {editing?.kind === 'adjust' && (
        <AdjustmentForm
          account={editing.account}
          transactions={transactions}
          today={today}
          timeZone={timeZone}
          onSubmit={(reportedCents, date) =>
            closeAnd((now) =>
              createTransaction(
                adjustmentDraft(editing.account.id, me.user.id, reportedCents, date),
                me.household.id,
                now,
              ),
            )
          }
          onCancel={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'edit' && (
        <AccountForm
          title={copy.editTitle}
          submitLabel={copy.save}
          initial={fieldsOf(editing.account)}
          firstAdjustmentDate={firstAdjustmentDate(editing.account.id, transactions)}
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
