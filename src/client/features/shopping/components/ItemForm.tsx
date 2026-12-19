import { useId, useState, type FormEvent } from 'react';
import {
  MAX_ITEM_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_UNIT_LENGTH,
} from '../../../../shared/schemas/sync';
import {
  SUGGESTED_UNITS,
  formatAmount,
  parseQuantity,
  type ItemTemplate,
} from '../../../../shared/shopping';
import { normalizeName } from '../../../../shared/names';
import { ptBR } from '../../../i18n/pt-BR';
import { Icon } from '../../../theme/Icon';
import type { ItemDraft } from '../shopping-data';

interface ItemFormProps {
  /** Heading and accessible name of the form. */
  title: string;
  submitLabel: string;
  initial: ItemDraft;
  /** Suggestions for the typed text; only the add form has them (COMP-06). */
  suggest?: (typed: string) => ItemTemplate[];
  onSubmit: (draft: ItemDraft) => void;
  onCancel: () => void;
  /** Present in the edit form: deletes the item (COMP-11). */
  onDelete?: () => void;
}

const FIELD_CLASS = 'bg-bg border-line min-h-12 w-full rounded-control border px-4';

/** The quantity as typed: the number with a decimal comma, or empty. */
function quantityText(quantity: number | null): string {
  return quantity === null ? '' : formatAmount(quantity, null);
}

/** Bottom sheet with the four item fields, used to add (with suggestions) and to edit (COMP-02, COMP-06, COMP-11). */
export function ItemForm({
  title,
  submitLabel,
  initial,
  suggest,
  onSubmit,
  onCancel,
  onDelete,
}: ItemFormProps) {
  const copy = ptBR.shopping;
  const unitsId = useId();
  const [name, setName] = useState(initial.name);
  const [quantity, setQuantity] = useState(quantityText(initial.quantity));
  const [unit, setUnit] = useState(initial.unit ?? '');
  const [note, setNote] = useState(initial.note ?? '');
  const reading = parseQuantity(quantity);
  const suggestions = suggest === undefined ? [] : suggest(name);

  /** Fills every field with what the chosen suggestion remembers (COMP-06). */
  function choose(template: ItemTemplate) {
    setName(template.name);
    setQuantity(quantityText(template.quantity));
    setUnit(template.unit ?? '');
    setNote(template.note ?? '');
  }

  /** Sends the draft when the name is filled and the quantity is a valid number. */
  function submit(event: FormEvent) {
    event.preventDefault();
    if (normalizeName(name) === '' || !reading.ok) return;
    onSubmit({ name, quantity: reading.value, unit, note });
  }

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/40">
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={submit}
        className="bg-surface rounded-card flex max-h-dvh w-full max-w-md flex-col gap-3 overflow-y-auto p-5"
      >
        <h3 className="font-heading text-lg font-semibold">{title}</h3>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {copy.itemName}
          <input
            className={FIELD_CLASS}
            value={name}
            maxLength={MAX_ITEM_NAME_LENGTH}
            required
            autoFocus
            autoComplete="off"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {suggestions.length > 0 && (
          <ul aria-label={copy.suggestions} className="flex flex-wrap gap-2">
            {suggestions.map((template) => (
              <li key={template.name_key}>
                <button
                  type="button"
                  className="bg-icon-bg text-accent min-h-11 rounded-control px-4 font-bold"
                  onClick={() => choose(template)}
                >
                  {template.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {copy.quantity}
            <input
              className={FIELD_CLASS}
              value={quantity}
              inputMode="decimal"
              aria-invalid={!reading.ok}
              onChange={(event) => setQuantity(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {copy.unit}
            <input
              className={FIELD_CLASS}
              value={unit}
              list={unitsId}
              maxLength={MAX_UNIT_LENGTH}
              autoComplete="off"
              onChange={(event) => setUnit(event.target.value)}
            />
            <datalist id={unitsId}>
              {SUGGESTED_UNITS.map((suggested) => (
                <option key={suggested} value={suggested} />
              ))}
            </datalist>
          </label>
        </div>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {copy.note}
          <input
            className={FIELD_CLASS}
            value={note}
            maxLength={MAX_NOTE_LENGTH}
            autoComplete="off"
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className="bg-accent text-on-accent min-h-12 rounded-control px-6 font-bold"
          >
            {submitLabel}
          </button>
          <button type="button" className="text-link min-h-12 px-4 font-bold" onClick={onCancel}>
            {copy.cancel}
          </button>
          {onDelete !== undefined && (
            <button
              type="button"
              className="text-attention ml-auto flex min-h-12 items-center gap-2 px-4 font-bold"
              onClick={onDelete}
            >
              <Icon name="delete" className="size-5" />
              {copy.deleteItem}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
