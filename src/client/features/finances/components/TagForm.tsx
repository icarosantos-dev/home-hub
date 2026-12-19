import { useState, type FormEvent } from 'react';
import { MEMBER_COLORS } from '../../../../shared/member-colors';
import { cleanName } from '../../../../shared/names';
import { addTagName, MAX_TAG_NAME_LENGTH, tagKey, type Tag } from '../../../../shared/tags';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { ptBR } from '../../../i18n/pt-BR';
import { MEMBER_COLOR_CLASSES } from '../../settings/member-color-classes';
import type { TagDraft } from '../tags-data';

interface TagFormProps {
  tag: Tag;
  /** The other tags of the household, to tell when a new name is one of theirs. */
  others: readonly Tag[];
  /** Resolves when the change is saved on this phone; the form stays open if it rejects. */
  onSubmit: (draft: TagDraft) => Promise<void>;
  onArchive: () => Promise<void>;
  onCancel: () => void;
}

/** Why a typed name cannot be a tag's name, or null if it can (SEG-02). */
function problemWith(name: string): string | null {
  const copy = ptBR.tags.problems;
  if (name === '') return copy.blank;
  const added = addTagName([], name);
  if (added.ok) return null;
  return added.reason === 'too_long' ? copy.too_long : copy.invalid;
}

/** The eight colors a tag can have, as radios. */
function ColorChoices({
  current,
  onChoose,
}: {
  current: Tag['color'];
  onChoose: (color: Tag['color']) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">{ptBR.tags.color}</legend>
      <div className="flex flex-wrap gap-3">
        {MEMBER_COLORS.map((color) => (
          <label key={color} className="relative">
            <input
              type="radio"
              name="tag-color"
              checked={color === current}
              onChange={() => onChoose(color)}
              className="peer sr-only"
            />
            <span className="sr-only">{ptBR.memberColors[color]}</span>
            <span
              aria-hidden="true"
              className={`${MEMBER_COLOR_CLASSES[color]} block size-11 rounded-pill peer-checked:ring-4 peer-checked:ring-current peer-checked:ring-offset-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4`}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Bottom sheet to rename, recolor or archive a tag (FIN-07). A name that is already another tag's joins the two, which
 * cannot be undone, so it takes a second tap.
 */
export function TagForm({ tag, others, onSubmit, onArchive, onCancel }: TagFormProps) {
  const copy = ptBR.tags;
  const [typed, setTyped] = useState(tag.name);
  const [color, setColor] = useState(tag.color);
  const [problem, setProblem] = useState<string | null>(null);
  const [joining, setJoining] = useState<Tag | null>(null);

  /** Runs a save, and says so if it fails instead of closing as if it had worked. */
  async function attempt(save: () => Promise<void>) {
    try {
      await save();
    } catch {
      setProblem(copy.saveFailed);
    }
  }

  /** Saves, unless the name is refused or joining has not been agreed to yet. */
  function submit(event: FormEvent) {
    event.preventDefault();
    const name = cleanName(typed);
    const refused = problemWith(name);
    setProblem(refused);
    if (refused !== null) return;
    const namesake = others.find((other) => other.name_key === tagKey(name));
    if (namesake !== undefined && joining === null) return setJoining(namesake);
    void attempt(() => onSubmit({ name, color }));
  }

  return (
    <BottomSheet title={copy.editTitle} onSubmit={submit}>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {copy.name}
        <input
          className="bg-bg border-line min-h-12 w-full rounded-control border px-4"
          value={typed}
          maxLength={MAX_TAG_NAME_LENGTH}
          autoComplete="off"
          onChange={(event) => {
            setTyped(event.target.value);
            setJoining(null);
          }}
        />
      </label>
      {joining === null && <ColorChoices current={color} onChoose={setColor} />}
      {joining !== null && <p className="text-sm font-semibold">{copy.willJoin(joining.name)}</p>}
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
          {joining === null ? copy.save : copy.join}
        </button>
        <button type="button" className="text-accent min-h-12 px-4 font-bold" onClick={onCancel}>
          {copy.cancel}
        </button>
        <button
          type="button"
          className="text-attention ml-auto min-h-12 px-4 font-bold"
          onClick={() => void attempt(onArchive)}
        >
          {copy.archive}
        </button>
      </div>
      <p className="text-muted text-sm">{copy.archiveHint}</p>
    </BottomSheet>
  );
}
