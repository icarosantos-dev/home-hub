import { useLiveQuery } from 'dexie-react-hooks';
import { sortLists, type ShoppingItem, type ShoppingList } from '../../../../shared/shopping';
import { db } from '../../../lib/db/database';

/** The lists on this device in screen order, or undefined while the first read is running (COMP-01). */
export function useLists(): ShoppingList[] | undefined {
  return useLiveQuery(async () => {
    const lists = (await db.shopping_lists.toArray()) as unknown as ShoppingList[];
    return sortLists(lists);
  }, []);
}

/** Every item of a list, history included, or undefined while the first read is running (COMP-03..08). */
export function useListItems(listId: string): ShoppingItem[] | undefined {
  return useLiveQuery(
    async () =>
      (await db.shopping_items
        .where('list_id')
        .equals(listId)
        .toArray()) as unknown as ShoppingItem[],
    [listId],
  );
}

/** One list by id: undefined while reading, null when this device does not have it or it was deleted. */
export function useList(listId: string): ShoppingList | null | undefined {
  return useLiveQuery(async () => {
    const list = (await db.shopping_lists.get(listId)) as unknown as ShoppingList | undefined;
    return list === undefined || (list.deleted_at ?? null) !== null ? null : list;
  }, [listId]);
}

/** Every item of every list, to count the pending ones on the lists screen. */
export function useAllItems(): ShoppingItem[] | undefined {
  return useLiveQuery(
    async () => (await db.shopping_items.toArray()) as unknown as ShoppingItem[],
    [],
  );
}
