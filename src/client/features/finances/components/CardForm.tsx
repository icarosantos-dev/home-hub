import { useState, type FormEvent } from 'react';
import type { Account } from '../../../../shared/accounts';
import { activeAccounts } from '../../../../shared/accounts';
import { MAX_ITEM_NAME_LENGTH } from '../../../../shared/schemas/sync';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { ptBR } from '../../../i18n/pt-BR';
import type { CardDraft } from '../cards-data';
import { readCardForm, type CardFields } from './read-card-form';

interface CardFormProps {
  /** Heading and accessible name of the form. */
  title: string;
  submitLabel: string;
  initial: CardFields;
  /** Every account, so the one the card pays from still shows when it was put away. */
  accounts: readonly Account[];
  onSubmit: (draft: CardDraft) => void;
  onCancel: () => void;
  /** Present in the edit form: saves what is typed and puts the card away (FIN-11). */
  onArchive?: (draft: CardDraft) => void;
}

const FIELD_CLASS = 'bg-bg border-line min-h-12 w-full rounded-control border px-4';
const LABEL_CLASS = 'flex flex-col gap-1 text-sm font-semibold';

/** Bottom sheet to create or edit a card: name, closing and due days, payment account and an optional limit (FIN-11). */
export function CardForm({
  title,
  submitLabel,
  initial,
  accounts,
  onSubmit,
  onCancel,
  onArchive,
}: CardFormProps) {
  const copy = ptBR.cards;
  const [fields, setFields] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const chosen = accounts.filter((account) => account.id === fields.paymentAccountId);
  const options = [...new Set([...activeAccounts(accounts), ...chosen])];

  /** Keeps one typed field. */
  function change(changed: Partial<CardFields>) {
    setFields((current) => ({ ...current, ...changed }));
  }

  /** Hands the draft over when every field is valid, else says what is wrong. */
  function withDraft(handle: (draft: CardDraft) => void) {
    const reading = readCardForm(fields);
    if (reading.ok) handle(reading.draft);
    else setProblem(reading.message);
  }

  /** Saves the form. */
  function submit(event: FormEvent) {
    event.preventDefault();
    withDraft(onSubmit);
  }

  return (
    <BottomSheet title={title} onSubmit={submit}>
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
      <div className="flex gap-3">
        <label className={`${LABEL_CLASS} flex-1`}>
          {copy.closingDay}
          <input
            className={`${FIELD_CLASS} tabular-nums`}
            value={fields.closingDay}
            inputMode="numeric"
            maxLength={2}
            autoComplete="off"
            onChange={(event) => change({ closingDay: event.target.value })}
          />
        </label>
        <label className={`${LABEL_CLASS} flex-1`}>
          {copy.dueDay}
          <input
            className={`${FIELD_CLASS} tabular-nums`}
            value={fields.dueDay}
            inputMode="numeric"
            maxLength={2}
            autoComplete="off"
            onChange={(event) => change({ dueDay: event.target.value })}
          />
        </label>
      </div>
      <label className={LABEL_CLASS}>
        {copy.paymentAccount}
        <select
          className={FIELD_CLASS}
          value={fields.paymentAccountId}
          onChange={(event) => change({ paymentAccountId: event.target.value })}
        >
          {options.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        {copy.limit}
        <input
          className={`${FIELD_CLASS} tabular-nums`}
          value={fields.limit}
          inputMode="decimal"
          placeholder="0,00"
          autoComplete="off"
          onChange={(event) => change({ limit: event.target.value })}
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
          className="bg-accent text-on-accent min-h-12 rounded-control px-6 font-bold"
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
    </BottomSheet>
  );
}
