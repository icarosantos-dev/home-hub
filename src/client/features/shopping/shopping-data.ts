import {
  GENERATED_CLIENT_UPDATED_AT,
  fixedListId,
  normalizeName,
  sumQuantity,
  type FixedListKey,
} from '../../../shared/shopping';
import { uuidV7 } from '../../../shared/uuid';
import { db, type LocalRecord } from '../../lib/db/database';
import { EPOCH_KEY } from '../../lib/sync/sync-engine';
import { deleteRecord, saveGeneratedRecord, saveRecord } from '../../lib/db/outbox';

const UUID_RANDOM_BYTES = 10;

/** What the item form saves: the four fields of COMP-02. */
export interface ItemDraft {
  name: string;
  quantity: number | null;
  unit: string | null;
  note: string | null;
}

/** The fixed lists and the name each one shows (COMP-01). */
const FIXED_LISTS: readonly { key: FixedListKey; name: string }[] = [
  { key: 'market', name: 'Mercado' },
  { key: 'pharmacy', name: 'Farmácia' },
];

/** A new record id: time-ordered and made on the device, so offline records never collide (docs/04). */
function newId(now: Date): string {
  return uuidV7(now.getTime(), crypto.getRandomValues(new Uint8Array(UUID_RANDOM_BYTES)));
}

/** A name without the spaces around it or repeated inside it; accents and case stay as typed. */
function cleanName(name: string): string {
  return name.trim().replaceAll(/\s+/gu, ' ');
}

/** Free text that is only blank becomes nothing. */
function textOrNull(text: string | null): string | null {
  const trimmed = text?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

/** The columns an item form owns, ready to save. */
function itemFields(draft: ItemDraft): Record<string, unknown> {
  const name = cleanName(draft.name);
  return {
    name,
    name_key: normalizeName(name),
    quantity: draft.quantity,
    unit: textOrNull(draft.unit),
    note: textOrNull(draft.note),
  };
}

/**
 * Creates Mercado and Farmácia on this device if they are missing (COMP-01). It does nothing until a pull has
 * finished, so the lists the other phone made are already here, and it runs in one transaction with that check, so a
 * sign-out that clears the device at the same moment is never followed by a stray list.
 */
export async function ensureFixedLists(householdId: string, now: Date): Promise<void> {
  await db.transaction('rw', [db.shopping_lists, db.outbox, db.meta], async () => {
    if ((await db.meta.get(EPOCH_KEY)) === undefined) return;
    for (const { key, name } of FIXED_LISTS) {
      await saveGeneratedRecord(
        'shopping_lists',
        { id: fixedListId(householdId, key), name, kind: 'fixed', fixed_key: key },
        now,
        GENERATED_CLIENT_UPDATED_AT,
      );
    }
  });
}

/** Creates an own list and returns its id (COMP-01). */
export async function createList(name: string, now: Date): Promise<string> {
  const id = newId(now);
  await saveRecord(
    'shopping_lists',
    { id, name: cleanName(name), kind: 'custom', fixed_key: null },
    now,
  );
  return id;
}

/** Whether the list exists here and is one of the member's own (the fixed ones are never changed). */
async function isOwnList(listId: string): Promise<boolean> {
  return (await db.shopping_lists.get(listId))?.kind === 'custom';
}

/** Renames an own list; a fixed list keeps its name (COMP-01). */
export async function renameList(listId: string, name: string, now: Date): Promise<void> {
  if (!(await isOwnList(listId))) return;
  await saveRecord('shopping_lists', { id: listId, name: cleanName(name) }, now);
}

/** Deletes an own list, returning the undo handle, or null for a fixed or unknown list (COMP-01). */
export async function removeList(listId: string, now: Date): Promise<string | null> {
  if (!(await isOwnList(listId))) return null;
  return deleteRecord('shopping_lists', listId, now);
}

/** Adds an item to a list and returns its id (COMP-02). */
export async function addItem(listId: string, draft: ItemDraft, now: Date): Promise<string> {
  const id = newId(now);
  await saveRecord(
    'shopping_items',
    {
      id,
      list_id: listId,
      ...itemFields(draft),
      checked_at: null,
      checked_by: null,
      cleared_at: null,
    },
    now,
  );
  return id;
}

/** Changes the four fields of an item (COMP-11). */
export async function editItem(itemId: string, draft: ItemDraft, now: Date): Promise<void> {
  await saveRecord('shopping_items', { id: itemId, ...itemFields(draft) }, now);
}

/** Marks an item as bought by `memberId`, or puts it back as pending (COMP-04). */
export async function setChecked(
  itemId: string,
  checked: boolean,
  memberId: string,
  now: Date,
): Promise<void> {
  await saveRecord(
    'shopping_items',
    {
      id: itemId,
      checked_at: checked ? now.toISOString() : null,
      checked_by: checked ? memberId : null,
    },
    now,
  );
}

/** Adds `added` to the quantity an item already has (COMP-08). */
export async function sumIntoItem(itemId: string, added: number, now: Date): Promise<void> {
  const item = await db.shopping_items.get(itemId);
  if (item === undefined) return;
  await saveRecord(
    'shopping_items',
    { id: itemId, quantity: sumQuantity(Number(item.quantity ?? 0), added) },
    now,
  );
}

/** Deletes an item; the mutation waits for the undo window. Returns the undo handle (COMP-11). */
export async function removeItem(itemId: string, now: Date): Promise<string | null> {
  return deleteRecord('shopping_items', itemId, now);
}

/** Whether the item is bought but still on the list, waiting for "limpar comprados". */
function isBoughtOnList(item: LocalRecord, listId: string): boolean {
  return (
    item.list_id === listId &&
    item.checked_at != null &&
    item.cleared_at == null &&
    (item.deleted_at ?? null) === null
  );
}

/** Removes the bought items of a list from the screen, keeping them as history. Returns their ids (COMP-05). */
export async function clearChecked(listId: string, now: Date): Promise<string[]> {
  const items = await db.shopping_items.where('list_id').equals(listId).toArray();
  const ids = items.filter((item) => isBoughtOnList(item, listId)).map((item) => item.id);
  for (const id of ids) {
    await saveRecord('shopping_items', { id, cleared_at: now.toISOString() }, now);
  }
  return ids;
}

/** Brings cleared items back as bought, for the 5-second "desfazer" (COMP-05). */
export async function undoClear(itemIds: readonly string[], now: Date): Promise<void> {
  for (const id of itemIds) {
    await saveRecord('shopping_items', { id, cleared_at: null }, now);
  }
}
