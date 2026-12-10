import { describe, expect, it } from 'vitest';
import {
  CATEGORY_ICONS,
  DEFAULT_CATEGORIES,
  activeCategories,
  archivedCategories,
  defaultCategoryId,
  type Category,
} from './categories';
import { MEMBER_COLORS } from './member-colors';

/** A category with the given fields replaced. */
function category(overrides: Partial<Category>): Category {
  return {
    id: 'c',
    name: 'Categoria',
    kind: 'expense',
    icon: 'other',
    color: '#455a64',
    sort_order: 0,
    archived_at: null,
    ...overrides,
  };
}

/** The id of Mercado for household h1, as first released. */
const PINNED_MARKET_ID = '8c8e1a6e-4a8f-5c99-949f-22698d1d559b';
const names = (list: readonly { name: string }[]) => list.map((each) => each.name);
const defaultsOf = (kind: string) => DEFAULT_CATEGORIES.filter((each) => each.kind === kind);

describe('FIN-06: default categories', () => {
  it('are the ones of docs/04, split by kind', () => {
    expect(names(defaultsOf('expense'))).toEqual([
      'Mercado',
      'Moradia',
      'Contas da casa',
      'Transporte',
      'Saúde',
      'Lazer',
      'Restaurantes',
      'Compras',
      'Educação',
      'Pets',
      'Assinaturas',
      'Outros',
    ]);
    expect(names(defaultsOf('income'))).toEqual(['Salário', 'Extra', 'Rendimentos', 'Outros']);
  });

  it('keep their keys forever: the id comes from them, so a changed key would duplicate the category', () => {
    expect(DEFAULT_CATEGORIES.map((each) => `${each.kind}:${each.key}`)).toEqual([
      'expense:market',
      'expense:housing',
      'expense:bills',
      'expense:transport',
      'expense:health',
      'expense:leisure',
      'expense:restaurants',
      'expense:shopping',
      'expense:education',
      'expense:pets',
      'expense:subscriptions',
      'expense:other',
      'income:salary',
      'income:extra',
      'income:yield',
      'income:other',
    ]);
    expect(defaultCategoryId('h1', { kind: 'expense', key: 'market' })).toBe(PINNED_MARKET_ID);
  });

  it('put "Outros" at the end and leave the rest to the alphabet', () => {
    for (const each of DEFAULT_CATEGORIES) {
      expect(each.sort_order).toBe(each.name === 'Outros' ? 10_000 : 0);
    }
  });

  it('use only known icons and colors', () => {
    for (const each of DEFAULT_CATEGORIES) {
      expect(CATEGORY_ICONS).toContain(each.icon);
      expect(MEMBER_COLORS).toContain(each.color);
    }
  });

  it('have an id of their own per household, kind and key, equal on every phone', () => {
    const ids = DEFAULT_CATEGORIES.map((each) => defaultCategoryId('h1', each));
    expect(new Set(ids).size).toBe(DEFAULT_CATEGORIES.length);
    expect(defaultCategoryId('h1', { kind: 'expense', key: 'market' })).toBe(
      defaultCategoryId('h1', { kind: 'expense', key: 'market' }),
    );
    expect(defaultCategoryId('h2', { kind: 'expense', key: 'market' })).not.toBe(
      defaultCategoryId('h1', { kind: 'expense', key: 'market' }),
    );
    expect(defaultCategoryId('h1', { kind: 'income', key: 'other' })).not.toBe(
      defaultCategoryId('h1', { kind: 'expense', key: 'other' }),
    );
  });
});

describe('FIN-06: listing categories', () => {
  const CATEGORIES = [
    category({ id: '1', name: 'Outros', sort_order: 10_000 }),
    category({ id: '2', name: 'saúde' }),
    category({ id: '3', name: 'Água' }),
    category({ id: '4', name: 'Salário', kind: 'income' }),
    category({ id: '5', name: 'Pets', archived_at: '2026-01-01T00:00:00.000Z' }),
    category({ id: '6', name: 'Apagada', deleted_at: '2026-01-01T00:00:00.000Z' }),
  ];

  it('gives the active ones of a kind, by position and then name', () => {
    expect(names(activeCategories(CATEGORIES, 'expense'))).toEqual(['Água', 'saúde', 'Outros']);
    expect(names(activeCategories(CATEGORIES, 'income'))).toEqual(['Salário']);
  });

  it('keeps the archived ones apart', () => {
    expect(names(archivedCategories(CATEGORIES, 'expense'))).toEqual(['Pets']);
    expect(archivedCategories(CATEGORIES, 'income')).toEqual([]);
  });
});
