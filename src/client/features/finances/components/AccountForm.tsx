import { useState, type FormEvent } from 'react';
import {
  ACCOUNT_TYPES,
  MAX_ITEM_NAME_LENGTH,
  type AccountType,
} from '../../../../shared/schemas/sync';
import { ptBR } from '../../../i18n/pt-BR';
import type { AccountDraft } from '../accounts-data';
import { readAccountForm, type AccountFields } from './read-account-form';

interface AccountFormProps {
  /** Heading and accessible name of the form. */
  title: string;
  submitLabel: string;
  initial: AccountFields;
  onSubmit: (draft: AccountDraft) => void;
  onCancel: () => void;
  /** Present in the edit form: saves what is typed and puts the account away (FIN-01). */
  onArchive?: (draft: AccountDraft) => void;
}

const FIELD_CLASS = 'bg-bg border-line min-h-12 w-full rounded-2xl border px-4';
const LABEL_CLASS = 'flex flex-col gap-1 text-sm font-semibold';

/** Bottom sheet to create or edit an account: name, type, opening balance and its date (FIN-01). */
export function AccountForm({
  title,
  submitLabel,
  initial,
  onSubmit,
  onCancel,
  onArchive,
}: AccountFormProps) {
  const copy = ptBR.finances;
  const [fields, setFields] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);

  /** Keeps one typed field. */
  function change(changed: Partial<AccountFields>) {
    setFields((current) => ({ ...current, ...changed }));
  }

  /** Hands the draft over when every field is valid, else says what is wrong. */
  function withDraft(handle: (draft: AccountDraft) => void) {
    const reading = readAccountForm(fields);
    if (reading.ok) handle(reading.draft);
    else setProblem(reading.message);
  }

  /** Saves the form. */
  function submit(event: FormEvent) {
    event.preventDefault();
    withDraft(onSubmit);
  }

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/40">
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        noValidate
        onSubmit={submit}
        className="bg-surface rounded-card flex max-h-dvh w-full max-w-md flex-col gap-3 overflow-y-auto p-5"
      >
        <h3 className="font-heading text-lg font-semibold">{title}</h3>
        <label className={LABEL_CLASS}>
          {copy.name}
          <input
            className={FIELD_CLASS}
            value={fields.name}
            maxLength={MAX_ITEM_NAME_LENGTH}
            autoFocus
            autoComplete="off"
            onChange={(event) => change({ name: event.target.value })}
          />
        </label>
        <label className={LABEL_CLASS}>
          {copy.type}
          <select
            className={FIELD_CLASS}
            value={fields.type}
            onChange={(event) => change({ type: event.target.value as AccountType })}
          >
            {ACCOUNT_TYPES.map((type) => (
              <option key={type} value={type}>
                {copy.types[type]}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL_CLASS}>
          {copy.openingBalance}
          <input
            className={`${FIELD_CLASS} tabular-nums`}
            value={fields.balance}
            inputMode="decimal"
            placeholder="0,00"
            autoComplete="off"
            onChange={(event) => change({ balance: event.target.value })}
          />
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
          <input
            type="checkbox"
            className="size-6"
            checked={fields.negative}
            onChange={(event) => change({ negative: event.target.checked })}
          />
          {copy.negative}
        </label>
        <label className={LABEL_CLASS}>
          {copy.openingDate}
          <input
            type="date"
            className={FIELD_CLASS}
            value={fields.date}
            onChange={(event) => change({ date: event.target.value })}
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
            {submitLabel}
          </button>
          <button type="button" className="text-accent min-h-12 px-4 font-bold" onClick={onCancel}>
            {copy.cancel}
          </button>
          {onArchive !== undefined && (
            <button
              type="button"
              className="text-attention ml-auto min-h-12 px-4 font-bold"
              onClick={() => withDraft(onArchive)}
            >
              {copy.archive}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
