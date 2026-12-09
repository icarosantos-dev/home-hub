import { describe, expect, it } from 'vitest';
import {
  GENERATED_CLIENT_UPDATED_AT,
  SUGGESTED_UNITS,
  fixedListId,
  normalizeName,
  sortItems,
  sortLists,
  type ShoppingItem,
  type ShoppingList,
} from './shopping';

const HOUSEHOLD = '0192f0a0-0000-7000-8000-000000000001';

/** A pending item; each test overrides what it cares about. */
function item(overrides: Partial<ShoppingItem> & { name: string }): ShoppingItem {
  return {
    id: overrides.id ?? overrides.name,
    list_id: 'list-1',
    name_key: normalizeName(overrides.name),
    quantity: null,
    unit: null,
    note: null,
    checked_at: null,
    cleared_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    client_updated_at: '2026-01-01T00:00:00.000Z',
    deleted_at: null,
    ...overrides,
  };
}

describe('normalizeName', () => {
  it('COMP-08: ignores case, accents and extra spaces', () => {
    expect(normalizeName('  Café   Integral ')).toBe('cafe integral');
    expect(normalizeName('AÇAÍ')).toBe('acai');
  });

  it('COMP-08: makes names that differ only by case or accent the same key', () => {
    expect(normalizeName('Pão')).toBe(normalizeName('pao'));
  });

  it('COMP-08: treats tabs and line breaks as spaces', () => {
    expect(normalizeName('leite\t\n  desnatado')).toBe('leite desnatado');
  });
});

describe('sortItems', () => {
  it('COMP-03: lists pending items A-Z ignoring case and accents', () => {
    const sorted = sortItems([
      item({ name: 'banana' }),
      item({ name: 'Árvore' }),
      item({ name: 'Abacate' }),
    ]);

    expect(sorted.map((entry) => entry.name)).toEqual(['Abacate', 'Árvore', 'banana']);
  });

  it('COMP-03: puts bought items after the pending ones, also A-Z', () => {
    const sorted = sortItems([
      item({ name: 'zebra' }),
      item({ name: 'cebola', checked_at: '2026-01-02T00:00:00.000Z' }),
      item({ name: 'alho', checked_at: '2026-01-02T00:00:00.000Z' }),
      item({ name: 'arroz' }),
    ]);

    expect(sorted.map((entry) => entry.name)).toEqual(['arroz', 'zebra', 'alho', 'cebola']);
  });

  it('COMP-03: keeps a stable order for equal names and does not change the input', () => {
    const input = [item({ id: 'b', name: 'leite' }), item({ id: 'a', name: 'leite' })];

    expect(sortItems(input).map((entry) => entry.id)).toEqual(['a', 'b']);
    expect(input.map((entry) => entry.id)).toEqual(['b', 'a']);
  });

  it('COMP-05: hides cleared and deleted items from the list', () => {
    const sorted = sortItems([
      item({ name: 'a', cleared_at: '2026-01-03T00:00:00.000Z' }),
      item({ name: 'b', deleted_at: '2026-01-03T00:00:00.000Z' }),
      item({ name: 'c' }),
    ]);

    expect(sorted.map((entry) => entry.name)).toEqual(['c']);
  });
});

describe('sortLists', () => {
  const list = (name: string, fixedKey: ShoppingList['fixed_key'] = null): ShoppingList => ({
    id: name,
    name,
    kind: fixedKey === null ? 'custom' : 'fixed',
    fixed_key: fixedKey,
    deleted_at: null,
  });

  it('COMP-01: shows Mercado, then Farmácia, then the others A-Z, whatever their names', () => {
    const sorted = sortLists([
      list('Viagem'),
      list('Farmácia', 'pharmacy'),
      list('Churrasco'),
      list('Mercado', 'market'),
    ]);

    expect(sorted.map((entry) => entry.name)).toEqual([
      'Mercado',
      'Farmácia',
      'Churrasco',
      'Viagem',
    ]);
  });

  it('COMP-01: sorts own lists ignoring case and accents, and skips deleted ones', () => {
    const sorted = sortLists([
      list('Éter'),
      list('abril'),
      { ...list('Antiga'), deleted_at: '2026-01-01T00:00:00.000Z' },
    ]);

    expect(sorted.map((entry) => entry.name)).toEqual(['abril', 'Éter']);
  });
});

describe('fixedListId', () => {
  it('COMP-01: is the same for the same household and key, so two phones never duplicate a list', () => {
    expect(fixedListId(HOUSEHOLD, 'market')).toBe(fixedListId(HOUSEHOLD, 'market'));
  });

  it('COMP-01: differs by key and by household', () => {
    expect(fixedListId(HOUSEHOLD, 'market')).not.toBe(fixedListId(HOUSEHOLD, 'pharmacy'));
    expect(fixedListId(HOUSEHOLD, 'market')).not.toBe(
      fixedListId('0192f0a0-0000-7000-8000-000000000002', 'market'),
    );
  });

  it('COMP-01: is a valid id for the sync schemas', async () => {
    const { mutationSchema } = await import('./schemas/sync');

    const parsed = mutationSchema.safeParse({
      id: fixedListId(HOUSEHOLD, 'pharmacy'),
      table: 'shopping_lists',
      op: 'delete',
      recordId: fixedListId(HOUSEHOLD, 'pharmacy'),
    });

    expect(parsed.success).toBe(true);
  });
});

describe('constants', () => {
  it('COMP-02: suggests the units of the spec', () => {
    expect(SUGGESTED_UNITS).toEqual(['un', 'kg', 'g', 'L', 'ml', 'cx', 'pct', 'dz']);
  });

  it('COMP-01: stamps generated lists with an old time so any human edit wins', () => {
    expect(GENERATED_CLIENT_UPDATED_AT).toBe('1970-01-01T00:00:00Z');
  });
});
