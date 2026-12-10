import type { MEMBER_COLORS } from './member-colors';
import { MAX_SORT_ORDER } from './sync-limits';
import { uuidV5 } from './uuid';

/** A category classifies either expenses or incomes, and never changes sides (FIN-06). */
export const CATEGORY_KINDS = ['expense', 'income'] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

/** The icons a category can have, by meaning; the client decides how each one is drawn. */
export const CATEGORY_ICONS = [
  'market',
  'home',
  'bills',
  'transport',
  'health',
  'leisure',
  'restaurant',
  'shopping',
  'education',
  'pets',
  'subscriptions',
  'salary',
  'extra',
  'yield',
  'other',
] as const;
export type CategoryIconName = (typeof CATEGORY_ICONS)[number];

/** The columns of a category the screens read (docs/04 › categories). */
export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  icon: CategoryIconName;
  color: (typeof MEMBER_COLORS)[number];
  sort_order: number;
  archived_at: string | null;
  deleted_at?: string | null;
}

/** A category every household starts with; `key` identifies it even after a member renames it. */
export interface DefaultCategory {
  kind: CategoryKind;
  key: string;
  name: string;
  icon: CategoryIconName;
  color: (typeof MEMBER_COLORS)[number];
  sort_order: number;
}

/** Builds one default; "Outros" goes to the end of its list, the rest are ordered by name. */
function byDefault(
  kind: CategoryKind,
  [key, name, icon, color]: [string, string, CategoryIconName, DefaultCategory['color']],
): DefaultCategory {
  return { kind, key, name, icon, color, sort_order: key === 'other' ? MAX_SORT_ORDER : 0 };
}

/** The categories of docs/04, in the order they are listed there (FIN-06). */
export const DEFAULT_CATEGORIES: readonly DefaultCategory[] = [
  byDefault('expense', ['market', 'Mercado', 'market', '#00796b']),
  byDefault('expense', ['housing', 'Moradia', 'home', '#1565c0']),
  byDefault('expense', ['bills', 'Contas da casa', 'bills', '#ef6c00']),
  byDefault('expense', ['transport', 'Transporte', 'transport', '#6a1b9a']),
  byDefault('expense', ['health', 'Saúde', 'health', '#c62828']),
  byDefault('expense', ['leisure', 'Lazer', 'leisure', '#c2185b']),
  byDefault('expense', ['restaurants', 'Restaurantes', 'restaurant', '#ef6c00']),
  byDefault('expense', ['shopping', 'Compras', 'shopping', '#c2185b']),
  byDefault('expense', ['education', 'Educação', 'education', '#1565c0']),
  byDefault('expense', ['pets', 'Pets', 'pets', '#558b2f']),
  byDefault('expense', ['subscriptions', 'Assinaturas', 'subscriptions', '#6a1b9a']),
  byDefault('expense', ['other', 'Outros', 'other', '#455a64']),
  byDefault('income', ['salary', 'Salário', 'salary', '#00796b']),
  byDefault('income', ['extra', 'Extra', 'extra', '#558b2f']),
  byDefault('income', ['yield', 'Rendimentos', 'yield', '#1565c0']),
  byDefault('income', ['other', 'Outros', 'other', '#455a64']),
];

/** Fixed namespace of the default category ids; changing it would duplicate them. */
const DEFAULT_CATEGORY_NAMESPACE = '2b7d0c4e-8a31-4f6b-9d52-6c1e7a9f3b08';

/** The id of a default category: the same on every device, so two phones never create it twice. */
export function defaultCategoryId(
  householdId: string,
  category: Pick<DefaultCategory, 'kind' | 'key'>,
): string {
  return uuidV5(DEFAULT_CATEGORY_NAMESPACE, `${householdId}:${category.kind}:${category.key}`);
}

/** By position and then by name as a person would order it. */
function byPositionThenName(a: Category, b: Category): number {
  return a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'pt-BR');
}

/** The categories of a kind that exist, filtered by whether they are archived, in screen order. */
function categoriesWhere(
  categories: readonly Category[],
  kind: CategoryKind,
  archived: boolean,
): Category[] {
  return categories
    .filter((category) => category.kind === kind && (category.deleted_at ?? null) === null)
    .filter((category) => (category.archived_at !== null) === archived)
    .sort(byPositionThenName);
}

/** The categories offered for a kind (FIN-06). */
export function activeCategories(categories: readonly Category[], kind: CategoryKind): Category[] {
  return categoriesWhere(categories, kind, false);
}

/** The categories of a kind put away, which past transactions still use (FIN-06). */
export function archivedCategories(
  categories: readonly Category[],
  kind: CategoryKind,
): Category[] {
  return categoriesWhere(categories, kind, true);
}
