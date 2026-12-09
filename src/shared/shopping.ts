import { uuidV5 } from './uuid';

/** `client_updated_at` of a record the app generates, so any human edit of it wins (docs/04). */
export const GENERATED_CLIENT_UPDATED_AT = '1970-01-01T00:00:00Z';

/** Units offered while typing an item; the field also takes free text (COMP-02). */
export const SUGGESTED_UNITS = ['un', 'kg', 'g', 'L', 'ml', 'cx', 'pct', 'dz'] as const;

/** Key of a list that always exists and cannot be renamed or deleted (COMP-01). */
export type FixedListKey = 'market' | 'pharmacy';

/** The part of a list the rules need. */
export interface ShoppingList {
  id: string;
  name: string;
  kind: 'fixed' | 'custom';
  fixed_key: FixedListKey | null;
  deleted_at?: string | null;
}

/** The part of an item the rules need. */
export interface ShoppingItem {
  id: string;
  list_id: string;
  name: string;
  name_key: string;
  quantity: number | null;
  unit: string | null;
  note: string | null;
  checked_at: string | null;
  cleared_at: string | null;
  created_at: string;
  client_updated_at: string;
  deleted_at?: string | null;
}

/** Position of each fixed list on the screen: Mercado first, then Farmácia (COMP-01). */
const FIXED_LIST_ORDER: Record<FixedListKey, number> = { market: 0, pharmacy: 1 };

/** Namespace of the ids of the fixed lists: a constant of the app, not a secret. */
const FIXED_LIST_NAMESPACE = '9c1f6d5e-3b7a-4c58-8f0e-2a6d4b1e7c93';

/** The name as compared: lower case, without accents, spaces trimmed and collapsed (COMP-06, COMP-07, COMP-08). */
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replaceAll(/\p{M}/gu, '')
    .toLowerCase()
    .split(/\s+/u)
    .filter((word) => word !== '')
    .join(' ');
}

/** Compares two texts by their normalized form, so "Árvore" sorts as "arvore". */
function compareNormalized(left: string, right: string): number {
  const a = normalizeName(left);
  const b = normalizeName(right);
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/** Whether the item is on the list screen: not deleted and not removed by "limpar comprados" (COMP-05). */
function isOnList(item: ShoppingItem): boolean {
  return (item.deleted_at ?? null) === null && item.cleared_at === null;
}

/** The items to show: pending ones A-Z, then the bought ones A-Z (COMP-03). Does not change its input. */
export function sortItems(items: readonly ShoppingItem[]): ShoppingItem[] {
  return items
    .filter(isOnList)
    .toSorted(
      (left, right) =>
        Number(left.checked_at !== null) - Number(right.checked_at !== null) ||
        compareNormalized(left.name, right.name) ||
        (left.id < right.id ? -1 : Number(left.id > right.id)),
    );
}

/** Where a list goes on the screen: the fixed ones first, in their order, then every other list (COMP-01). */
function listRank(list: ShoppingList): number {
  return list.fixed_key === null
    ? Object.keys(FIXED_LIST_ORDER).length
    : FIXED_LIST_ORDER[list.fixed_key];
}

/** The lists to show: Mercado, Farmácia, then the others A-Z (COMP-01). Does not change its input. */
export function sortLists(lists: readonly ShoppingList[]): ShoppingList[] {
  return lists
    .filter((list) => (list.deleted_at ?? null) === null)
    .toSorted(
      (left, right) => listRank(left) - listRank(right) || compareNormalized(left.name, right.name),
    );
}

/** Id of a fixed list: the same on every phone of the household, so two phones never create it twice (COMP-01). */
export function fixedListId(householdId: string, key: FixedListKey): string {
  return uuidV5(FIXED_LIST_NAMESPACE, `${householdId}:${key}`);
}
