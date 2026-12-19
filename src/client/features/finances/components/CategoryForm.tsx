import { useState, type FormEvent, type ReactNode } from 'react';
import { CATEGORY_ICONS } from '../../../../shared/categories';
import { MEMBER_COLORS } from '../../../../shared/member-colors';
import { cleanName } from '../../../../shared/names';
import { MAX_ITEM_NAME_LENGTH, nameSchema } from '../../../../shared/schemas/sync';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { CategoryIcon } from '../../../theme/CategoryIcon';
import { ptBR } from '../../../i18n/pt-BR';
import { MEMBER_COLOR_CLASSES } from '../../settings/member-color-classes';
import type { CategoryDraft } from '../categories-data';

interface CategoryFormProps {
  /** Heading and accessible name of the form. */
  title: string;
  submitLabel: string;
  initial: CategoryDraft;
  onSubmit: (draft: CategoryDraft) => void;
  onCancel: () => void;
  /** Present in the edit form: saves what is typed and puts the category away (FIN-06). */
  onArchive?: (draft: CategoryDraft) => void;
}

const CHECKED_RING =
  'peer-checked:ring-4 peer-checked:ring-offset-2 peer-checked:ring-current peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4';

interface ChoiceProps {
  group: string;
  label: string;
  checked: boolean;
  onChoose: () => void;
  children: ReactNode;
}

/** One radio drawn as its content, read to screen readers by its label. */
function Choice({ group, label, checked, onChoose, children }: ChoiceProps) {
  return (
    <label className="relative">
      <input
        type="radio"
        name={group}
        checked={checked}
        onChange={onChoose}
        className="peer sr-only"
      />
      <span className="sr-only">{label}</span>
      {children}
    </label>
  );
}

/** Bottom sheet to create or edit a category: name, icon and color (FIN-06). */
export function CategoryForm({
  title,
  submitLabel,
  initial,
  onSubmit,
  onCancel,
  onArchive,
}: CategoryFormProps) {
  const copy = ptBR.categories;
  const [draft, setDraft] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);

  /** Keeps one chosen field. */
  function change(changed: Partial<CategoryDraft>) {
    setDraft((current) => ({ ...current, ...changed }));
  }

  /** Hands the draft over when the name is one the server accepts (SEG-02). */
  function withDraft(handle: (valid: CategoryDraft) => void) {
    const name = cleanName(draft.name);
    if (nameSchema.safeParse(name).success) handle({ ...draft, name });
    else setProblem(copy.invalidName);
  }

  /** Saves the form. */
  function submit(event: FormEvent) {
    event.preventDefault();
    withDraft(onSubmit);
  }

  return (
    <BottomSheet title={title} onSubmit={submit}>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {copy.name}
        <input
          className="bg-bg border-line min-h-12 w-full rounded-control border px-4"
          value={draft.name}
          maxLength={MAX_ITEM_NAME_LENGTH}
          autoFocus
          autoComplete="off"
          onChange={(event) => change({ name: event.target.value })}
        />
      </label>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">{copy.icon}</legend>
        <div className="flex flex-wrap gap-3">
          {CATEGORY_ICONS.map((icon) => (
            <Choice
              key={icon}
              group="category-icon"
              label={copy.icons[icon]}
              checked={draft.icon === icon}
              onChoose={() => change({ icon })}
            >
              <span
                className={`bg-icon-bg text-accent flex size-11 items-center justify-center rounded-pill ${CHECKED_RING}`}
              >
                <CategoryIcon name={icon} className="size-5" />
              </span>
            </Choice>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">{copy.color}</legend>
        <div className="flex flex-wrap gap-3">
          {MEMBER_COLORS.map((color) => (
            <Choice
              key={color}
              group="category-color"
              label={ptBR.memberColors[color]}
              checked={draft.color === color}
              onChoose={() => change({ color })}
            >
              <span
                aria-hidden="true"
                className={`${MEMBER_COLOR_CLASSES[color]} block size-11 rounded-pill ${CHECKED_RING}`}
              />
            </Choice>
          ))}
        </div>
      </fieldset>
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
