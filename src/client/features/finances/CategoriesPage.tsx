import { useState } from 'react';
import {
  CATEGORY_KINDS,
  activeCategories,
  archivedCategories,
  type Category,
  type CategoryKind,
} from '../../../shared/categories';
import { ArchivedList } from '../../components/ui/ArchivedList';
import { Fab } from '../../components/ui/Fab';
import { CategoryIcon } from '../../theme/CategoryIcon';
import { ptBR } from '../../i18n/pt-BR';
import { MEMBER_COLOR_CLASSES } from '../settings/member-color-classes';
import {
  archiveCategory,
  createCategory,
  editCategory,
  unarchiveCategory,
  type CategoryDraft,
} from './categories-data';
import { CategoryForm } from './components/CategoryForm';
import { useCategories } from './hooks/useCategories';

type Editing = { kind: 'new' } | { kind: 'edit'; category: Category } | null;

const NEW_CATEGORY: CategoryDraft = { name: '', icon: 'other', color: '#455a64' };

/** The two sides, expenses and incomes, as buttons. */
function KindTabs({
  current,
  onPick,
}: {
  current: CategoryKind;
  onPick: (kind: CategoryKind) => void;
}) {
  return (
    <div className="flex gap-2">
      {CATEGORY_KINDS.map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={kind === current}
          className={`min-h-11 flex-1 rounded-control px-4 font-bold ${
            kind === current ? 'bg-accent text-on-accent' : 'bg-icon-bg text-accent'
          }`}
          onClick={() => onPick(kind)}
        >
          {ptBR.categories.kinds[kind]}
        </button>
      ))}
    </div>
  );
}

/** One category of the list; a tap opens the edit form. */
function CategoryRow({ category, onEdit }: { category: Category; onEdit: () => void }) {
  return (
    <li className="bg-surface shadow-card rounded-card">
      <button
        type="button"
        aria-label={ptBR.categories.editCategory(category.name)}
        className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left"
        onClick={onEdit}
      >
        <span
          className={`${MEMBER_COLOR_CLASSES[category.color] ?? MEMBER_COLOR_CLASSES[NEW_CATEGORY.color]} flex size-11 shrink-0 items-center justify-center rounded-pill text-white`}
        >
          <CategoryIcon name={category.icon} className="size-5" />
        </span>
        <span className="font-heading min-w-0 text-lg font-semibold break-words">
          {category.name}
        </span>
      </button>
    </li>
  );
}

/** Categorias: the expense or income ones, with create, edit, archive and reactivate (FIN-06). */
export function CategoriesPage() {
  const copy = ptBR.categories;
  const categories = useCategories() ?? [];
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [editing, setEditing] = useState<Editing>(null);

  /** Closes the form and runs the local write it asked for. */
  function closeAnd(write: (now: Date) => Promise<unknown>) {
    setEditing(null);
    void write(new Date());
  }

  return (
    // The extra bottom space lets the last row scroll clear of the floating button.
    <main className="flex flex-col gap-4 pb-20">
      <h2 className="font-heading text-2xl font-semibold">{copy.title}</h2>
      <KindTabs current={kind} onPick={setKind} />
      <ul aria-label={copy.title} className="flex flex-col gap-3">
        {activeCategories(categories, kind).map((category) => (
          <CategoryRow
            key={category.id}
            category={category}
            onEdit={() => setEditing({ kind: 'edit', category })}
          />
        ))}
      </ul>
      <ArchivedList
        heading={copy.archived}
        items={archivedCategories(categories, kind)}
        buttonText={copy.reactivate}
        buttonLabel={copy.unarchive}
        onRestore={(category) => void unarchiveCategory(category.id, new Date())}
      />
      {editing?.kind === 'new' && (
        <CategoryForm
          title={copy.newCategory}
          submitLabel={copy.create}
          initial={NEW_CATEGORY}
          onSubmit={(draft) => closeAnd((now) => createCategory(kind, draft, now))}
          onCancel={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'edit' && (
        <CategoryForm
          title={copy.editTitle}
          submitLabel={copy.save}
          initial={{
            name: editing.category.name,
            icon: editing.category.icon,
            color: editing.category.color,
          }}
          onSubmit={(draft) => closeAnd((now) => editCategory(editing.category.id, draft, now))}
          onCancel={() => setEditing(null)}
          onArchive={(draft) =>
            closeAnd(async (now) => {
              await editCategory(editing.category.id, draft, now);
              await archiveCategory(editing.category.id, now);
            })
          }
        />
      )}
      <Fab label={copy.newCategory} onClick={() => setEditing({ kind: 'new' })} />
    </main>
  );
}
