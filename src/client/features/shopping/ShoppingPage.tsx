import { useState } from 'react';
import { Link } from 'react-router';
import { pendingCount, type ShoppingList } from '../../../shared/shopping';
import { Fab } from '../../components/ui/Fab';
import { ptBR } from '../../i18n/pt-BR';
import { undoDelete } from '../../lib/db/outbox';
import { Icon } from '../../theme/Icon';
import { ListNameForm } from './components/ListNameForm';
import { UndoToast } from '../../components/ui/UndoToast';
import { useAllItems, useLists } from './hooks/useShopping';
import { useUndo } from '../../hooks/useUndo';
import { createList, removeList, renameList } from './shopping-data';

type Editing =
  | { kind: 'new' }
  | { kind: 'rename'; list: ShoppingList }
  | { kind: 'delete'; list: ShoppingList }
  | null;

/** Compras: the lists, Mercado and Farmácia first, with create, rename and delete for the own ones (COMP-01). */
export function ShoppingPage() {
  const copy = ptBR.shopping;
  const lists = useLists();
  const items = useAllItems();
  const [editing, setEditing] = useState<Editing>(null);
  const undo = useUndo();
  const buttonClass = 'text-accent flex size-12 items-center justify-center rounded-full';

  /** Creates the list typed in the form. */
  async function create(name: string) {
    setEditing(null);
    await createList(name, new Date());
  }

  /** Renames the list being edited. */
  async function rename(list: ShoppingList, name: string) {
    setEditing(null);
    await renameList(list.id, name, new Date());
  }

  /** Deletes the list after the confirmation, with an undo for 5 seconds. */
  async function remove(list: ShoppingList) {
    setEditing(null);
    const mutationId = await removeList(list.id, new Date());
    if (mutationId === null) return;
    undo.show({
      message: copy.listDeleted,
      undo: () => void undoRemoval(mutationId),
    });
  }

  /** Undoes a delete; when it was already sent, says so instead of failing silently. */
  async function undoRemoval(mutationId: string) {
    undo.close();
    if (!(await undoDelete(mutationId, new Date()))) undo.show({ message: copy.undoTooLate });
  }

  return (
    <main className="flex flex-col gap-4">
      <h2 className="font-heading text-2xl font-semibold">{ptBR.nav.shopping}</h2>
      {editing?.kind === 'new' && (
        <ListNameForm
          initialName=""
          submitLabel={copy.createList}
          onSubmit={(name) => void create(name)}
          onCancel={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'rename' && (
        <ListNameForm
          initialName={editing.list.name}
          submitLabel={copy.save}
          onSubmit={(name) => void rename(editing.list, name)}
          onCancel={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'delete' && (
        <div
          role="alertdialog"
          aria-label={copy.deleteListQuestion(
            editing.list.name,
            pendingCount(items ?? [], [editing.list.id]),
          )}
          className="bg-surface shadow-card rounded-card flex flex-col gap-3 p-4"
        >
          <p className="font-semibold">
            {copy.deleteListQuestion(
              editing.list.name,
              pendingCount(items ?? [], [editing.list.id]),
            )}
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              className="bg-accent text-on-accent min-h-12 rounded-control px-6 font-bold"
              onClick={() => void remove(editing.list)}
            >
              {copy.confirmDelete}
            </button>
            <button
              type="button"
              className="text-link min-h-12 px-4 font-bold"
              onClick={() => setEditing(null)}
            >
              {copy.cancel}
            </button>
          </div>
        </div>
      )}
      <ul
        aria-label={copy.lists}
        className="bg-surface shadow-card rounded-card flex flex-col overflow-hidden"
      >
        {(lists ?? []).map((list) => (
          <li
            key={list.id}
            className="border-line flex items-center gap-1 border-b pr-2 last:border-b-0"
          >
            <Link
              to={`/compras/${list.id}`}
              aria-label={list.name}
              className="flex min-h-16 flex-1 items-center gap-3 px-4"
            >
              <span className="bg-icon-bg text-accent flex size-10 shrink-0 items-center justify-center rounded-full">
                <Icon name="shopping" className="size-5" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="font-heading text-lg font-semibold">{list.name}</span>
                <span className="text-muted text-sm">
                  {copy.itemsCount(pendingCount(items ?? [], [list.id]))}
                </span>
              </span>
            </Link>
            {list.kind === 'custom' && (
              <>
                <button
                  type="button"
                  aria-label={copy.renameList(list.name)}
                  className={buttonClass}
                  onClick={() => setEditing({ kind: 'rename', list })}
                >
                  <Icon name="edit" className="size-5" />
                </button>
                <button
                  type="button"
                  aria-label={copy.deleteList(list.name)}
                  className={buttonClass}
                  onClick={() => setEditing({ kind: 'delete', list })}
                >
                  <Icon name="delete" className="size-5" />
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      <UndoToast offer={undo.offer} onUndo={() => undo.offer?.undo?.()} />
      <Fab label={copy.newList} onClick={() => setEditing({ kind: 'new' })} />
    </main>
  );
}
