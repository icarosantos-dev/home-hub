import { useState, type FormEvent } from 'react';
import { MAX_DISPLAY_NAME_LENGTH } from '../../../shared/schemas/profile';
import { ptBR } from '../../i18n/pt-BR';

interface NameFieldProps {
  savedName: string;
  saving: boolean;
  onSave: (name: string) => void;
}

/** Field to change the display name; the button only wakes up when there is something new to save (AUTH-04). */
export function NameField({ savedName, saving, onSave }: NameFieldProps) {
  const [name, setName] = useState(savedName);
  const trimmed = name.trim();
  const changed = trimmed !== '' && trimmed !== savedName;

  /** Sends the trimmed name instead of reloading the page. */
  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (changed) onSave(trimmed);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {ptBR.settings.name}
        <input
          type="text"
          autoComplete="nickname"
          maxLength={MAX_DISPLAY_NAME_LENGTH}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="border-theme bg-bg min-h-11 rounded-control px-4 text-base font-normal"
        />
      </label>
      <button
        type="submit"
        disabled={!changed || saving}
        className="bg-accent text-on-accent min-h-12 rounded-control px-6 font-bold disabled:opacity-60"
      >
        {ptBR.settings.saveName}
      </button>
    </form>
  );
}
