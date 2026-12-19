import { useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  findDuplicate,
  frequentItems,
  sortItems,
  suggestItems,
  type DuplicateMatch,
  type ItemTemplate,
  type ShoppingItem,
} from '../../../shared/shopping';
import { normalizeName } from '../../../shared/names';
import { Fab } from '../../components/ui/Fab';
import { ptBR } from '../../i18n/pt-BR';
import { undoDelete } from '../../lib/db/outbox';
import { appSync } from '../../lib/sync/app-sync';
import { Icon } from '../../theme/Icon';
import { useAuth } from '../auth/AuthProvider';
import { DuplicateNotice } from './components/DuplicateNotice';
import { FrequentItems } from './components/FrequentItems';
import { ItemForm } from './components/ItemForm';
import { ItemRow } from './components/ItemRow';
import { UndoToast } from '../../components/ui/UndoToast';
import { usePullToRefresh } from './hooks/usePullToRefresh';
import { useList, useListItems } from './hooks/useShopping';
import { useUndo } from '../../hooks/useUndo';
import {
  addItem,
  clearChecked,
  editItem,
  removeItem,
  setChecked,
  sumIntoItem,
  undoClear,
  type ItemDraft,
} from './shopping-data';

const EMPTY_DRAFT: ItemDraft = { name: '', quantity: null, unit: null, note: null };

type FormState = { kind: 'closed' } | { kind: 'add' } | { kind: 'edit'; item: ShoppingItem };
type PendingDuplicate = { draft: ItemDraft; match: DuplicateMatch };

/** The draft an item form starts with when editing. */
function draftOf(item: ShoppingItem): ItemDraft {
  return { name: item.name, quantity: item.quantity, unit: item.unit, note: item.note };
}

/** One shopping list: items, add form with suggestions, frequent items, clear bought, edit and delete (COMP-02..11). */
export function ShoppingListPage() {
  const copy = ptBR.shopping;
  const { listId = '' } = useParams();
  const { state } = useAuth();
  const memberId = state.status === 'authenticated' ? state.me.user.id : '';
  const list = useList(listId);
  const allItems = useListItems(listId);
  const [form, setForm] = useState<FormState>({ kind: 'closed' });
  const [duplicate, setDuplicate] = useState<PendingDuplicate | null>(null);
  const undo = useUndo();
  const pull = usePullToRefresh(refresh);
  const items = allItems ?? [];
  const visible = sortItems(items);
  const boughtCount = visible.filter((item) => item.checked_at !== null).length;

  /** Asks the server for the other member's changes now (COMP-10). */
  function refresh() {
    void appSync.syncNow();
  }

  /** Adds the draft, first asking when the same item is already pending (COMP-08). */
  async function submitNew(draft: ItemDraft) {
    const match = findDuplicate(items, {
      name_key: normalizeName(draft.name),
      quantity: draft.quantity,
      unit: draft.unit?.trim() ? draft.unit.trim() : null,
    });
    setForm({ kind: 'closed' });
    if (match !== null) {
      setDuplicate({ draft, match });
      return;
    }
    await addItem(listId, draft, new Date());
  }

  /** Adds an item from a frequent-items chip: same fields as last time (COMP-07). */
  async function addFrequent(template: ItemTemplate) {
    await addItem(listId, template, new Date());
  }

  /** Saves the edited item (COMP-11). */
  async function saveEdit(item: ShoppingItem, draft: ItemDraft) {
    setForm({ kind: 'closed' });
    await editItem(item.id, draft, new Date());
  }

  /** Deletes an item and offers the undo for 5 seconds (COMP-11). */
  async function remove(item: ShoppingItem) {
    setForm({ kind: 'closed' });
    const mutationId = await removeItem(item.id, new Date());
    if (mutationId === null) return;
    undo.show({
      message: copy.itemDeleted,
      undo: () => void undoRemoval(mutationId),
    });
  }

  /** Removes the bought items from the list and offers the undo (COMP-05). */
  async function clearBought() {
    const ids = await clearChecked(listId, new Date());
    if (ids.length === 0) return;
    undo.show({
      message: copy.cleared(ids.length),
      undo: () => {
        undo.close();
        void undoClear(ids, new Date());
      },
    });
  }

  /** Resolves the repeated-item question: sum, add anyway or cancel (COMP-08). */
  async function resolveDuplicate(choice: 'sum' | 'add' | 'cancel') {
    const pending = duplicate;
    setDuplicate(null);
    if (pending === null || choice === 'cancel') return;
    if (choice === 'sum' && pending.draft.quantity !== null) {
      await sumIntoItem(pending.match.item.id, pending.draft.quantity, new Date());
    } else {
      await addItem(listId, pending.draft, new Date());
    }
  }

  /** Undoes a delete; when it was already sent, says so instead of failing silently. */
  async function undoRemoval(mutationId: string) {
    undo.close();
    if (!(await undoDelete(mutationId, new Date()))) undo.show({ message: copy.undoTooLate });
  }

  if (list === null) {
    return (
      <main className="flex flex-col gap-4">
        <Link to="/compras" className="text-link min-h-12 font-bold">
          {copy.back}
        </Link>
        <p>{copy.listGone}</p>
      </main>
    );
  }

  return (
    <main data-testid="pull-area" className="flex min-h-[60dvh] flex-col gap-4" {...pull}>
      <div className="flex items-center gap-2">
        <Link
          to="/compras"
          aria-label={copy.back}
          className="text-accent flex size-12 items-center justify-center rounded-full"
        >
          <Icon name="back" className="size-6" />
        </Link>
        <h2 className="font-heading flex-1 text-2xl font-semibold">{list?.name}</h2>
        <button
          type="button"
          aria-label={copy.refresh}
          onClick={refresh}
          className="text-accent flex size-12 items-center justify-center rounded-full"
        >
          <Icon name="refresh" className="size-6" />
        </button>
      </div>
      <FrequentItems
        items={frequentItems(items, new Date())}
        onAdd={(template) => void addFrequent(template)}
      />
      {visible.length === 0 ? (
        <p className="text-muted">{copy.empty}</p>
      ) : (
        <>
          <ul
            aria-label={copy.items}
            className="bg-surface shadow-card rounded-card flex flex-col overflow-hidden"
          >
            {visible.map((item) => (
              <ItemRow
                key={item.id}
                item={item}
                onToggle={() =>
                  void setChecked(item.id, item.checked_at === null, memberId, new Date())
                }
                onEdit={() => setForm({ kind: 'edit', item })}
                onDelete={() => void remove(item)}
              />
            ))}
          </ul>
          <p className="text-muted text-xs">{copy.swipeHint}</p>
        </>
      )}
      {boughtCount > 0 && (
        <button
          type="button"
          className="bg-icon-bg text-accent min-h-12 self-start rounded-control px-6 font-bold"
          onClick={() => void clearBought()}
        >
          {copy.clearBought(boughtCount)}
        </button>
      )}
      <UndoToast offer={undo.offer} onUndo={() => undo.offer?.undo?.()} />
      <Fab label={copy.addItem} onClick={() => setForm({ kind: 'add' })} />
      {form.kind === 'add' && (
        <ItemForm
          title={copy.addItem}
          submitLabel={copy.add}
          initial={EMPTY_DRAFT}
          suggest={(typed) => suggestItems(items, typed, new Date())}
          onSubmit={(draft) => void submitNew(draft)}
          onCancel={() => setForm({ kind: 'closed' })}
        />
      )}
      {form.kind === 'edit' && (
        <ItemForm
          title={copy.editTitle}
          submitLabel={copy.save}
          initial={draftOf(form.item)}
          onSubmit={(draft) => void saveEdit(form.item, draft)}
          onCancel={() => setForm({ kind: 'closed' })}
          onDelete={() => void remove(form.item)}
        />
      )}
      {duplicate !== null && (
        <DuplicateNotice
          match={duplicate.match}
          addedQuantity={duplicate.draft.quantity}
          onSum={() => void resolveDuplicate('sum')}
          onAddAnyway={() => void resolveDuplicate('add')}
          onCancel={() => void resolveDuplicate('cancel')}
        />
      )}
    </main>
  );
}
