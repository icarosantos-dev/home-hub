import { useState, type KeyboardEvent } from 'react';
import {
  addTagName,
  suggestTags,
  tagKey,
  type Tag,
  type TagRefusal,
} from '../../../../shared/tags';
import { ptBR } from '../../../i18n/pt-BR';
import { TagDot } from './TagChip';

interface TagsFieldProps {
  /** The names chosen so far, in order. */
  names: readonly string[];
  /** What is typed and not yet added. */
  typed: string;
  /** Every tag on the device, to suggest the existing ones. */
  tags: readonly Tag[];
  onChange: (change: { names?: string[]; typed?: string }) => void;
}

const FIELD_CLASS = 'bg-bg border-line min-h-12 w-full rounded-control border px-4';
const CHIP_BUTTON_CLASS =
  'bg-icon-bg text-accent flex min-h-11 max-w-full items-center gap-2 rounded-control px-3 text-sm font-bold';
const REFUSAL_TEXT: Record<TagRefusal, string> = {
  too_long: ptBR.transactions.tags.tooLong,
  too_many: ptBR.transactions.tags.tooMany,
  invalid: ptBR.transactions.tags.invalid,
};

/** The tags chosen as chips that can be removed, the field to type a new one and the existing ones to tap (FIN-07). */
export function TagsField({ names, typed, tags, onChange }: TagsFieldProps) {
  const copy = ptBR.transactions.tags;
  const [refusal, setRefusal] = useState<TagRefusal | null>(null);
  const chosenKeys = new Set(names.map(tagKey));
  const chosenIds = tags.filter((tag) => chosenKeys.has(tag.name_key)).map((tag) => tag.id);
  const suggestions = suggestTags(tags, typed, chosenIds);

  /** Adds what is typed (or the given name) to the chosen ones, or says why it cannot be. */
  function add(text: string) {
    const added = addTagName(names, text);
    if (added.ok) {
      setRefusal(null);
      onChange({ names: added.names, typed: '' });
    } else setRefusal(added.reason);
  }

  /** Enter and comma add the tag instead of sending the form. */
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' && event.key !== ',') return;
    event.preventDefault();
    add(typed);
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {copy.label}
        <div className="flex gap-2">
          <input
            className={FIELD_CLASS}
            autoComplete="off"
            enterKeyHint="done"
            placeholder={copy.placeholder}
            value={typed}
            onChange={(event) => onChange({ typed: event.target.value })}
            onKeyDown={onKeyDown}
          />
        </div>
      </label>
      <button
        type="button"
        className="text-accent min-h-11 self-start px-2 text-sm font-bold"
        onClick={() => add(typed)}
      >
        {copy.add}
      </button>
      {refusal !== null && (
        <p role="alert" className="text-attention text-sm font-semibold">
          {REFUSAL_TEXT[refusal]}
        </p>
      )}
      {names.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {names.map((name) => (
            <li key={tagKey(name)} className="flex max-w-full">
              <button
                type="button"
                aria-label={copy.remove(name)}
                className={CHIP_BUTTON_CLASS}
                onClick={() => onChange({ names: names.filter((each) => each !== name) })}
              >
                <span className="truncate">{name}</span>
                <span aria-hidden>×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {suggestions.length > 0 && (
        <div role="group" aria-label={copy.suggestions} className="flex flex-wrap gap-2">
          {suggestions.map((tag) => (
            <button
              key={tag.id}
              type="button"
              className={`${CHIP_BUTTON_CLASS} border-line border bg-transparent`}
              onClick={() => add(tag.name)}
            >
              <TagDot color={tag.color} />
              <span className="truncate">{tag.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
