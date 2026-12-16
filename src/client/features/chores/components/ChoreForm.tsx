import { useState, type FormEvent } from 'react';
import { RECURRENCES, type Recurrence } from '../../../../shared/recurrence';
import {
  MAX_CHORE_DATE,
  MAX_ITEM_NAME_LENGTH,
  MIN_CHORE_DATE,
  nameSchema,
} from '../../../../shared/schemas/sync';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { ptBR } from '../../../i18n/pt-BR';
import type { ChoreDraft } from '../chores-data';

interface ChoreFormProps {
  /** Heading and accessible name of the form. */
  heading: string;
  submitLabel: string;
  initial: ChoreDraft;
  onSubmit: (draft: ChoreDraft) => void;
  onCancel: () => void;
  /** Present in the edit form. */
  onDelete?: () => void;
}

const FIELD_CLASS = 'bg-bg border-line min-h-12 w-full min-w-0 rounded-2xl border px-4';
const LABEL_CLASS = 'flex flex-col gap-1 text-sm font-semibold';

type Reading = { ok: true; draft: ChoreDraft } | { ok: false; message: string };

/** Reads the typed fields into a chore the server accepts, or says what is wrong (AF-01, AF-02). */
function readFields(title: string, date: string, recurrence: Recurrence | null): Reading {
  const copy = ptBR.chores;
  const name = nameSchema.safeParse(title);
  if (!name.success) return { ok: false, message: copy.titleRequired };
  if (date === '')
    return { ok: true, draft: { title: name.data, due_date: null, recurrence: null } };
  if (date < MIN_CHORE_DATE || date > MAX_CHORE_DATE)
    return { ok: false, message: copy.invalidDate };
  return { ok: true, draft: { title: name.data, due_date: date, recurrence } };
}

/** Bottom sheet to create or edit a chore: what to do and, if wanted, when and how often (AF-01, AF-02). */
export function ChoreForm({
  heading,
  submitLabel,
  initial,
  onSubmit,
  onCancel,
  onDelete,
}: ChoreFormProps) {
  const copy = ptBR.chores;
  const [title, setTitle] = useState(initial.title);
  const [date, setDate] = useState(initial.due_date ?? '');
  const [recurrence, setRecurrence] = useState(initial.recurrence);
  const [problem, setProblem] = useState<string | null>(null);

  /** Keeps the typed date; without one there is nothing to repeat from. */
  function changeDate(value: string) {
    setDate(value);
    if (value === '') setRecurrence(null);
  }

  /** Hands the chore over when the fields are valid, else says what is wrong. */
  function submit(event: FormEvent) {
    event.preventDefault();
    const reading = readFields(title, date, recurrence);
    if (reading.ok) onSubmit(reading.draft);
    else setProblem(reading.message);
  }

  return (
    <BottomSheet title={heading} onSubmit={submit}>
      <label className={LABEL_CLASS}>
        {copy.title}
        <input
          className={FIELD_CLASS}
          value={title}
          maxLength={MAX_ITEM_NAME_LENGTH}
          autoFocus
          autoComplete="off"
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <label className={LABEL_CLASS}>
        {copy.date}
        <input
          type="date"
          className={FIELD_CLASS}
          value={date}
          min={MIN_CHORE_DATE}
          max={MAX_CHORE_DATE}
          onChange={(event) => changeDate(event.target.value)}
        />
      </label>
      {date !== '' && (
        <label className={LABEL_CLASS}>
          {copy.recurrence}
          <select
            className={FIELD_CLASS}
            value={recurrence ?? ''}
            onChange={(event) =>
              setRecurrence(RECURRENCES.find((each) => each === event.target.value) ?? null)
            }
          >
            <option value="">{copy.noRecurrence}</option>
            {RECURRENCES.map((each) => (
              <option key={each} value={each}>
                {copy.recurrences[each]}
              </option>
            ))}
          </select>
        </label>
      )}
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
