import { useState, type FormEvent } from 'react';
import type { Account } from '../../../../shared/accounts';
import { activeAccounts } from '../../../../shared/accounts';
import { activeCategories, type Category, type CategoryKind } from '../../../../shared/categories';
import { MAX_DESCRIPTION_LENGTH } from '../../../../shared/schemas/sync';
import { TRANSACTION_KINDS, type TransactionKind } from '../../../../shared/transactions';
import type { MemberView } from '../../../../shared/types/me';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { ptBR } from '../../../i18n/pt-BR';
import type { TransactionDraft } from '../transactions-data';
import { readTransactionForm, type TransactionFields } from './read-transaction-form';

interface TransactionFormProps {
  /** Heading and accessible name of the form. */
  title: string;
  initial: TransactionFields;
  /** Every account and category, so one put away that the transaction still uses can be shown. */
  accounts: readonly Account[];
  categories: readonly Category[];
  members: readonly MemberView[];
  onSubmit: (draft: TransactionDraft) => void;
  onCancel: () => void;
  /** Present when editing: the kind then stays as it was and the transaction can be deleted (FIN-05). */
  onDelete?: () => void;
}

const FIELD_CLASS = 'bg-bg border-line min-h-12 w-full rounded-2xl border px-4';
const LABEL_CLASS = 'flex flex-col gap-1 text-sm font-semibold';

/** The accounts in use plus the ones already chosen, so editing an old transaction still shows its account. */
function accountOptions(accounts: readonly Account[], chosen: readonly string[]): Account[] {
  const wanted = accounts.filter(
    (account) => chosen.includes(account.id) && (account.deleted_at ?? null) === null,
  );
  return [...new Set([...activeAccounts(accounts), ...wanted])];
}

/** The categories of a kind in use plus the one already chosen. */
function categoryOptions(
  categories: readonly Category[],
  kind: CategoryKind,
  chosen: string,
): Category[] {
  const wanted = categories.filter((category) => category.id === chosen && category.kind === kind);
  return [...new Set([...activeCategories(categories, kind), ...wanted])];
}

interface SelectProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; text: string }[];
}

/** A labelled drop-down. */
function SelectField({ label, value, onChange, options }: SelectProps) {
  return (
    <label className={LABEL_CLASS}>
      {label}
      <select
        className={FIELD_CLASS}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Buttons to pick the kind of a new transaction. */
function KindButtons({
  current,
  onPick,
}: {
  current: TransactionKind;
  onPick: (kind: TransactionKind) => void;
}) {
  return (
    <div className="flex gap-2">
      {TRANSACTION_KINDS.map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={kind === current}
          className={`min-h-11 flex-1 rounded-full px-2 text-sm font-bold ${
            kind === current ? 'bg-accent text-on-accent' : 'bg-icon-bg text-accent'
          }`}
          onClick={() => onPick(kind)}
        >
          {ptBR.transactions.kinds[kind]}
        </button>
      ))}
    </div>
  );
}

/** Bottom sheet to create or edit a transaction: amount first, then the few things that vary (FIN-02..05). */
export function TransactionForm({
  title,
  initial,
  accounts,
  categories,
  members,
  onSubmit,
  onCancel,
  onDelete,
}: TransactionFormProps) {
  const copy = ptBR.transactions;
  const [fields, setFields] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const isTransfer = fields.kind === 'transfer';
  const openingDates = Object.fromEntries(
    accounts.map((account) => [account.id, account.opening_date]),
  );
  const accountList = accountOptions(accounts, [fields.accountId, fields.toAccountId]).map(
    (account) => ({ value: account.id, text: account.name }),
  );

  /** Keeps changed fields. */
  function change(changed: Partial<TransactionFields>) {
    setFields((current) => ({ ...current, ...changed }));
  }

  /** Switches the kind; the category belongs to the kind, so it is chosen again, and a transfer gets a destination. */
  function pickKind(kind: TransactionKind) {
    const other = accountList.find((account) => account.value !== fields.accountId);
    change({ kind, categoryId: '', toAccountId: other?.value ?? fields.accountId });
  }

  /** Saves the form when every field is valid, else says what is wrong. */
  function submit(event: FormEvent) {
    event.preventDefault();
    const reading = readTransactionForm(fields, openingDates);
    if (reading.ok) onSubmit(reading.draft);
    else setProblem(reading.message);
  }

  return (
    <BottomSheet title={title} onSubmit={submit}>
      {onDelete === undefined && <KindButtons current={fields.kind} onPick={pickKind} />}
      <label className={LABEL_CLASS}>
        {copy.amount}
        <input
          className={`${FIELD_CLASS} text-xl font-bold tabular-nums`}
          inputMode="decimal"
          autoComplete="off"
          autoFocus
          placeholder="0,00"
          value={fields.amount}
          onChange={(event) => change({ amount: event.target.value })}
        />
      </label>
      <SelectField
        label={isTransfer ? copy.fromAccount : copy.account}
        value={fields.accountId}
        options={accountList}
        onChange={(accountId) => change({ accountId })}
      />
      {isTransfer ? (
        <SelectField
          label={copy.toAccount}
          value={fields.toAccountId}
          options={accountList}
          onChange={(toAccountId) => change({ toAccountId })}
        />
      ) : (
        <SelectField
          label={copy.category}
          value={fields.categoryId}
          options={[
            { value: '', text: copy.chooseCategory },
            ...categoryOptions(categories, fields.kind as CategoryKind, fields.categoryId).map(
              (category) => ({ value: category.id, text: category.name }),
            ),
          ]}
          onChange={(categoryId) => change({ categoryId })}
        />
      )}
      <label className={LABEL_CLASS}>
        {copy.date}
        <input
          type="date"
          className={FIELD_CLASS}
          value={fields.date}
          onChange={(event) => change({ date: event.target.value })}
        />
      </label>
      <SelectField
        label={copy.member[fields.kind]}
        value={fields.memberId}
        options={members.map((member) => ({ value: member.id, text: member.displayName }))}
        onChange={(memberId) => change({ memberId })}
      />
      <label className={LABEL_CLASS}>
        {copy.description}
        <input
          className={FIELD_CLASS}
          autoComplete="off"
          maxLength={MAX_DESCRIPTION_LENGTH}
          value={fields.description}
          onChange={(event) => change({ description: event.target.value })}
        />
      </label>
      {problem !== null && (
        <p role="alert" className="text-attention text-sm font-semibold">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          className="bg-accent text-on-accent min-h-12 rounded-full px-6 font-bold"
        >
          {copy.save}
        </button>
        <button type="button" className="text-accent min-h-12 px-4 font-bold" onClick={onCancel}>
          {copy.cancel}
        </button>
        {onDelete !== undefined && (
          <button
            type="button"
            className="text-attention ml-auto min-h-12 px-4 font-bold"
            onClick={onDelete}
          >
            {copy.delete}
          </button>
        )}
      </div>
    </BottomSheet>
  );
}
