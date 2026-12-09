import { MAX_QUANTITY } from './schemas/sync';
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

/** How far back purchases count for suggestions and frequent items, in days (COMP-06, COMP-07). */
export const HISTORY_DAYS = 90;
/** Most suggestions shown while typing (COMP-06). */
export const SUGGESTION_LIMIT = 5;
/** Most items in the frequent area (COMP-07). */
export const FREQUENT_LIMIT = 12;

const MS_PER_DAY = 86_400_000;
const QUANTITY_DECIMALS = 1000;

/** What an item remembers of its last use, to fill a new one with a tap (COMP-06, COMP-07). */
export interface ItemTemplate {
  name: string;
  name_key: string;
  quantity: number | null;
  unit: string | null;
  note: string | null;
}

/** A new item as typed: what is compared with the pending ones (COMP-08). */
export interface ItemCandidate {
  name_key: string;
  quantity: number | null;
  unit: string | null;
}

/** What the notice about a repeated item offers (COMP-08). */
export type DuplicateMatch = { kind: 'sum' | 'present'; item: ShoppingItem };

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
    .trim()
    .split(/\s+/u)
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

/** The items of one list that exist for the history: everything not deleted, bought or not (COMP-06, COMP-07). */
function liveItems(items: readonly ShoppingItem[]): ShoppingItem[] {
  return items.filter((item) => (item.deleted_at ?? null) === null);
}

/** Groups items by name key. */
function groupByNameKey(items: readonly ShoppingItem[]): Map<string, ShoppingItem[]> {
  const groups = new Map<string, ShoppingItem[]>();
  for (const item of items) groups.set(item.name_key, [...(groups.get(item.name_key) ?? []), item]);
  return groups;
}

/** How many items of the group were bought and cleared inside the history window. */
function recentPurchases(group: readonly ShoppingItem[], now: Date): number {
  const since = now.getTime() - HISTORY_DAYS * MS_PER_DAY;
  const clearedTimes = group.flatMap((item) =>
    item.cleared_at === null ? [] : [Date.parse(item.cleared_at)],
  );
  return clearedTimes.filter((time) => time >= since).length;
}

/** The template of a group: the item added last, so quantity, unit and note are the ones used last. */
function lastUsed(group: readonly ShoppingItem[]): ItemTemplate {
  const [latest] = group.toSorted(
    (left, right) =>
      right.created_at.localeCompare(left.created_at) || right.id.localeCompare(left.id),
  ) as [ShoppingItem];
  return {
    name: latest.name,
    name_key: latest.name_key,
    quantity: latest.quantity,
    unit: latest.unit,
    note: latest.note,
  };
}

/** Ranks groups by purchases in the window, then A-Z, and returns the template of each (COMP-06, COMP-07). */
function rankGroups(
  groups: Map<string, ShoppingItem[]>,
  now: Date,
): { template: ItemTemplate; purchases: number }[] {
  return [...groups.values()]
    .map((group) => ({ template: lastUsed(group), purchases: recentPurchases(group, now) }))
    .toSorted(
      (left, right) =>
        right.purchases - left.purchases ||
        compareNormalized(left.template.name, right.template.name),
    );
}

/** Whether the text starts the name or one of its words (COMP-06). */
function matchesTyped(nameKey: string, typedKey: string): boolean {
  return nameKey.split(' ').some((word) => word.startsWith(typedKey));
}

/**
 * Suggestions while typing: names already used on this list that start with the text or have a word that does,
 * most bought in the last 90 days first, at most 5 (COMP-06). `items` are the items of one list, history included.
 */
export function suggestItems(
  items: readonly ShoppingItem[],
  typed: string,
  now: Date,
): ItemTemplate[] {
  const typedKey = normalizeName(typed);
  if (typedKey === '') return [];
  const matching = liveItems(items).filter((item) => matchesTyped(item.name_key, typedKey));
  return rankGroups(groupByNameKey(matching), now)
    .slice(0, SUGGESTION_LIMIT)
    .map((entry) => entry.template);
}

/**
 * The 12 items most bought on this list in the last 90 days that are not pending now: one tap adds them (COMP-07).
 * "Bought" is checked and then cleared, counted by name key.
 */
export function frequentItems(items: readonly ShoppingItem[], now: Date): ItemTemplate[] {
  const live = liveItems(items);
  const pending = new Set(
    live
      .filter((item) => item.checked_at === null && item.cleared_at === null)
      .map((item) => item.name_key),
  );
  const groups = groupByNameKey(live.filter((item) => !pending.has(item.name_key)));
  return rankGroups(groups, now)
    .filter((entry) => entry.purchases > 0)
    .slice(0, FREQUENT_LIMIT)
    .map((entry) => entry.template);
}

/** Whether two units are the same, ignoring case and accents; no unit equals no unit. */
function sameUnit(left: string | null, right: string | null): boolean {
  return normalizeName(left ?? '') === normalizeName(right ?? '');
}

/**
 * The pending item with the same name key, if any, and what to offer: sum the quantities when both have one and
 * the same unit, otherwise only warn (COMP-08). `ignoreId` is the item being edited, which never repeats itself.
 */
export function findDuplicate(
  items: readonly ShoppingItem[],
  candidate: ItemCandidate,
  ignoreId?: string,
): DuplicateMatch | null {
  const existing = liveItems(items).find(
    (item) =>
      item.id !== ignoreId &&
      item.name_key === candidate.name_key &&
      item.checked_at === null &&
      item.cleared_at === null,
  );
  if (existing === undefined) return null;
  const canSum =
    existing.quantity !== null &&
    candidate.quantity !== null &&
    sameUnit(existing.unit, candidate.unit);
  return { kind: canSum ? 'sum' : 'present', item: existing };
}

/** The quantity after adding another: rounded to thousandths and never above what the server accepts (COMP-08). */
export function sumQuantity(existing: number, added: number): number {
  return Math.min(
    Math.round((existing + added) * QUANTITY_DECIMALS) / QUANTITY_DECIMALS,
    MAX_QUANTITY,
  );
}

const QUANTITY_TEXT = /^\d+(?:[.,]\d+)?$/u;
const AMOUNT_FORMAT = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 3,
  useGrouping: false,
});

/** The result of reading the quantity field: a number (or none) or a refusal. */
export type QuantityReading = { ok: true; value: number | null } | { ok: false };

/** Reads the quantity field: empty means none; a decimal point or comma is accepted (COMP-02). */
export function parseQuantity(text: string): QuantityReading {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (!QUANTITY_TEXT.test(trimmed)) return { ok: false };
  const value = Number(trimmed.replace(',', '.'));
  return value <= MAX_QUANTITY ? { ok: true, value } : { ok: false };
}

/** Quantity and unit as the list shows them ("2 cx", "0,5 kg"); empty when there is no quantity (COMP-02). */
export function formatAmount(quantity: number | null, unit: string | null): string {
  if (quantity === null) return '';
  const number = AMOUNT_FORMAT.format(quantity);
  return unit === null || unit === '' ? number : `${number} ${unit}`;
}
