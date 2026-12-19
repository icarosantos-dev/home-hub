import { useState, type FormEvent } from 'react';
import { MAX_ITEM_NAME_LENGTH } from '../../../../shared/schemas/sync';
import { normalizeName } from '../../../../shared/names';
import { ptBR } from '../../../i18n/pt-BR';

interface ListNameFormProps {
  initialName: string;
  submitLabel: string;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}

/** The small form that names a new list or renames an own one (COMP-01). */
export function ListNameForm({ initialName, submitLabel, onSubmit, onCancel }: ListNameFormProps) {
  const copy = ptBR.shopping;
  const [name, setName] = useState(initialName);

  /** Saves the name unless it is blank. */
  function submit(event: FormEvent) {
    event.preventDefault();
    if (normalizeName(name) !== '') onSubmit(name);
  }

  return (
    <form onSubmit={submit} className="bg-surface shadow-card rounded-card flex flex-col gap-3 p-4">
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {copy.listName}
        <input
          className="bg-bg border-line min-h-12 w-full rounded-control border px-4"
          value={name}
          maxLength={MAX_ITEM_NAME_LENGTH}
          autoFocus
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <div className="flex gap-3">
        <button
          type="submit"
          className="bg-accent text-on-accent min-h-12 rounded-control px-6 font-bold"
        >
          {submitLabel}
        </button>
        <button type="button" className="text-link min-h-12 px-4 font-bold" onClick={onCancel}>
          {copy.cancel}
        </button>
      </div>
    </form>
  );
}
