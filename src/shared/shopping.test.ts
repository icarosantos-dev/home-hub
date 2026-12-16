import { describe, expect, it } from 'vitest';
import { GENERATED_CLIENT_UPDATED_AT } from './sync-clock';
import {
  FREQUENT_LIMIT,
  HISTORY_DAYS,
  SUGGESTED_UNITS,
  SUGGESTION_LIMIT,
  findDuplicate,
  formatAmount,
  fixedListId,
  frequentItems,
  parseQuantity,
  pendingCount,
  sortItems,
  sortLists,
  suggestItems,
  sumQuantity,
  type ShoppingItem,
  type ShoppingList,
} from './shopping';
import { normalizeName } from './names';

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

  it('COMP-03: orders several items of the same name by id, whatever order they come in', () => {
    const ids = (order: string[]) =>
      sortItems(order.map((id) => item({ id, name: 'leite' }))).map((entry) => entry.id);

    expect(ids(['c', 'a', 'b'])).toEqual(['a', 'b', 'c']);
    expect(ids(['a', 'b', 'c'])).toEqual(['a', 'b', 'c']);
    expect(ids(['b', 'c', 'a'])).toEqual(['a', 'b', 'c']);
  });

  it('COMP-03: names that differ only by case or accent are equal for ordering, so the id decides', () => {
    const sorted = sortItems([item({ id: 'b', name: 'Pão' }), item({ id: 'a', name: 'pao' })]);

    expect(sorted.map((entry) => entry.id)).toEqual(['a', 'b']);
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

const NOW = new Date('2026-06-30T12:00:00.000Z');

/** A cleared item (bought and removed) `daysAgo` days before NOW. */
function bought(
  name: string,
  daysAgo: number,
  overrides: Partial<ShoppingItem> = {},
): ShoppingItem {
  const clearedAt = new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString();
  return item({
    id: `${name}-${daysAgo}`,
    name,
    checked_at: clearedAt,
    cleared_at: clearedAt,
    created_at: clearedAt,
    ...overrides,
  });
}

describe('suggestItems', () => {
  it('COMP-06: suggests names that start with the typed text, ignoring case and accents', () => {
    const history = [bought('Pão de forma', 3), bought('Leite', 3), bought('Pastel', 5)];

    expect(suggestItems(history, 'PA', NOW).map((entry) => entry.name)).toEqual([
      'Pão de forma',
      'Pastel',
    ]);
  });

  it('COMP-06: also matches a word that starts with the typed text', () => {
    const history = [bought('Pão de forma', 3), bought('Queijo prato', 4)];

    expect(suggestItems(history, 'for', NOW).map((entry) => entry.name)).toEqual(['Pão de forma']);
    expect(suggestItems(history, 'ato', NOW)).toEqual([]);
  });

  it('COMP-06: suggests nothing for empty or blank text', () => {
    expect(suggestItems([bought('Leite', 1)], '   ', NOW)).toEqual([]);
  });

  it('COMP-06: orders by purchases in the last 90 days, then A-Z', () => {
    const history = [
      bought('Banana', 1),
      bought('Banana', 8),
      bought('Bolo', 2),
      bought('Biscoito', 3),
      bought('Biscoito', 10),
      bought('Beterraba', 4),
      bought('Beterraba', 11),
      bought('Beterraba', 18),
    ];

    expect(suggestItems(history, 'b', NOW).map((entry) => entry.name)).toEqual([
      'Beterraba',
      'Banana',
      'Biscoito',
      'Bolo',
    ]);
  });

  it('COMP-06: gives at most 5 suggestions', () => {
    const history = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7'].map((name) => bought(name, 2));

    expect(SUGGESTION_LIMIT).toBe(5);
    expect(suggestItems(history, 'a', NOW)).toHaveLength(5);
  });

  it('COMP-06: fills quantity, unit and note with the ones used last', () => {
    const history = [
      bought('Arroz', 20, { quantity: 1, unit: 'kg', note: 'integral' }),
      bought('Arroz', 5, { quantity: 2, unit: 'pct', note: null }),
    ];

    expect(suggestItems(history, 'arr', NOW)).toEqual([
      { name: 'Arroz', name_key: 'arroz', quantity: 2, unit: 'pct', note: null },
    ]);
  });

  it('COMP-06: still suggests a name bought only before the last 90 days, with zero count', () => {
    const history = [bought('Mel', HISTORY_DAYS + 5), bought('Mamão', 2)];

    expect(suggestItems(history, 'm', NOW).map((entry) => entry.name)).toEqual(['Mamão', 'Mel']);
  });

  it('COMP-06: ignores deleted items', () => {
    const history = [bought('Mel', 2, { deleted_at: '2026-06-29T00:00:00.000Z' })];

    expect(suggestItems(history, 'mel', NOW)).toEqual([]);
  });

  it('COMP-06: counts a purchase made exactly 90 days ago and not one a day older', () => {
    const history = [
      bought('Sal', HISTORY_DAYS),
      bought('Sal', HISTORY_DAYS),
      bought('Sagu', HISTORY_DAYS + 1),
      bought('Sagu', HISTORY_DAYS + 1),
      bought('Sagu', HISTORY_DAYS + 1),
    ];

    expect(suggestItems(history, 's', NOW).map((entry) => entry.name)).toEqual(['Sal', 'Sagu']);
  });
});

describe('frequentItems', () => {
  it('COMP-07: lists the most bought items of the last 90 days, by name key', () => {
    const history = [
      bought('Café', 1),
      bought('cafe', 9),
      bought('Leite', 2),
      bought('Leite', 12),
      bought('Leite', 22),
      bought('Mel', HISTORY_DAYS + 1),
    ];

    expect(frequentItems(history, NOW).map((entry) => entry.name_key)).toEqual(['leite', 'cafe']);
  });

  it('COMP-07: leaves out what is already pending on the list', () => {
    const history = [bought('Leite', 2), bought('Café', 3), item({ name: 'leite' })];

    expect(frequentItems(history, NOW).map((entry) => entry.name)).toEqual(['Café']);
  });

  it('COMP-07: counts only items removed by "limpar comprados", not pending or just checked ones', () => {
    const history = [
      item({ name: 'Pera' }),
      item({ name: 'Uva', checked_at: '2026-06-29T00:00:00.000Z' }),
      bought('Figo', 2),
    ];

    expect(frequentItems(history, NOW).map((entry) => entry.name)).toEqual(['Figo']);
  });

  it('COMP-07: breaks ties A-Z and shows 12 at most', () => {
    const names = 'abcdefghijklmn'.split('').map((letter) => `item ${letter}`);
    const history = names.map((name) => bought(name, 4));

    const frequent = frequentItems(history, NOW);

    expect(FREQUENT_LIMIT).toBe(12);
    expect(frequent).toHaveLength(12);
    expect(frequent[0]?.name).toBe('item a');
    expect(frequent[11]?.name).toBe('item l');
  });

  it('COMP-07: an item that is only checked (bought, not cleared yet) is not pending, so its name still shows', () => {
    const history = [
      bought('Ovo', 5),
      item({ id: 'ovo-now', name: 'Ovo', checked_at: '2026-06-29T00:00:00.000Z' }),
    ];

    expect(frequentItems(history, NOW).map((entry) => entry.name)).toEqual(['Ovo']);
  });

  it('COMP-07: a cleared item always leaves the pending state, even without a checked time', () => {
    const history = [
      bought('Ovo', 5),
      item({ id: 'ovo-gone', name: 'Ovo', cleared_at: '2026-06-28T00:00:00.000Z' }),
    ];

    expect(frequentItems(history, NOW).map((entry) => entry.name)).toEqual(['Ovo']);
  });

  it('COMP-07: ignores deleted items and brings back the last quantity, unit and note', () => {
    const history = [
      bought('Ovo', 30, { quantity: 6, unit: 'un' }),
      bought('Ovo', 3, { quantity: 12, unit: 'un', note: 'caipira' }),
      bought('Ovo', 1, { deleted_at: '2026-06-29T00:00:00.000Z', quantity: 99 }),
    ];

    expect(frequentItems(history, NOW)).toEqual([
      { name: 'Ovo', name_key: 'ovo', quantity: 12, unit: 'un', note: 'caipira' },
    ]);
  });
});

describe('findDuplicate', () => {
  const candidate = (name: string, quantity: number | null, unit: string | null) => ({
    name_key: normalizeName(name),
    quantity,
    unit,
  });

  it('COMP-08: finds nothing when no pending item has the same name key', () => {
    const items = [item({ name: 'Leite' }), bought('Café', 2)];

    expect(findDuplicate(items, candidate('Café', null, null))).toBeNull();
  });

  it('COMP-08: offers to sum when both have a quantity and the same unit', () => {
    const existing = item({ name: 'Leite', quantity: 2, unit: 'L' });

    expect(findDuplicate([existing], candidate('LEITE', 3, 'l'))).toEqual({
      kind: 'sum',
      item: existing,
    });
  });

  it('COMP-08: only warns when a quantity is missing or the units differ', () => {
    const existing = item({ name: 'Leite', quantity: 2, unit: 'L' });
    const noQuantity = item({ name: 'Pão', quantity: null, unit: null });

    expect(findDuplicate([existing], candidate('Leite', 500, 'ml'))?.kind).toBe('present');
    expect(findDuplicate([existing], candidate('Leite', null, 'L'))?.kind).toBe('present');
    expect(findDuplicate([noQuantity], candidate('Pão', 2, null))?.kind).toBe('present');
  });

  it('COMP-08: treats two quantities without unit as the same unit', () => {
    const existing = item({ name: 'Ovo', quantity: 6, unit: null });

    expect(findDuplicate([existing], candidate('Ovo', 6, null))?.kind).toBe('sum');
  });

  it('COMP-08: ignores items already bought, deleted or on other lists', () => {
    const items = [
      item({ name: 'Leite', checked_at: '2026-06-29T00:00:00.000Z' }),
      item({ id: 'x', name: 'Leite', deleted_at: '2026-06-29T00:00:00.000Z' }),
    ];

    expect(findDuplicate(items, candidate('Leite', null, null))).toBeNull();
  });

  it('COMP-08: skips the item being edited', () => {
    const editing = item({ id: 'edit', name: 'Leite' });

    expect(findDuplicate([editing], candidate('Leite', null, null), 'edit')).toBeNull();
  });
});

describe('sumQuantity', () => {
  it('COMP-08: adds the quantities without floating point noise', () => {
    expect(String(sumQuantity(0.1, 0.2))).toBe('0.3');
    expect(sumQuantity(2, 3)).toBe(5);
  });

  it('COMP-08: never goes above the largest quantity the server accepts', () => {
    expect(sumQuantity(999_999, 5)).toBe(1_000_000);
  });
});

describe('parseQuantity', () => {
  it('COMP-02: reads a number with a decimal point or comma', () => {
    expect(parseQuantity('2')).toEqual({ ok: true, value: 2 });
    expect(parseQuantity('0,5')).toEqual({ ok: true, value: 0.5 });
    expect(parseQuantity(' 1.25 ')).toEqual({ ok: true, value: 1.25 });
  });

  it('COMP-02: treats an empty field as no quantity', () => {
    expect(parseQuantity('')).toEqual({ ok: true, value: null });
    expect(parseQuantity('   ')).toEqual({ ok: true, value: null });
  });

  it('COMP-02: refuses text, negatives and numbers above the largest the server accepts', () => {
    expect(parseQuantity('abc').ok).toBe(false);
    expect(parseQuantity('1,2,3').ok).toBe(false);
    expect(parseQuantity('-1').ok).toBe(false);
    expect(parseQuantity('1000001').ok).toBe(false);
    expect(parseQuantity('Infinity').ok).toBe(false);
    expect(parseQuantity('1e3').ok).toBe(false);
  });

  it('COMP-02: accepts zero and the largest quantity', () => {
    expect(parseQuantity('0')).toEqual({ ok: true, value: 0 });
    expect(parseQuantity('1000000')).toEqual({ ok: true, value: 1_000_000 });
  });
});

describe('formatAmount', () => {
  it('COMP-02: shows quantity and unit, with a decimal comma', () => {
    expect(formatAmount(2, 'cx')).toBe('2 cx');
    expect(formatAmount(0.5, 'kg')).toBe('0,5 kg');
  });

  it('COMP-02: shows only the quantity when there is no unit, and nothing without a quantity', () => {
    expect(formatAmount(6, null)).toBe('6');
    expect(formatAmount(null, 'kg')).toBe('');
    expect(formatAmount(null, null)).toBe('');
  });

  it('COMP-02: keeps up to three decimals and groups no thousands', () => {
    expect(formatAmount(1.2345, null)).toBe('1,235');
    expect(formatAmount(1500, 'g')).toBe('1500 g');
  });
});

describe('FIN-10: how many items are still to buy', () => {
  /** An item waiting on the market list, with whatever a case changes. */
  const waiting = (overrides: Partial<ShoppingItem>) =>
    ({
      list_id: 'market',
      checked_at: null,
      cleared_at: null,
      deleted_at: null,
      ...overrides,
    }) as ShoppingItem;
  const at = '2026-03-10T10:00:00.000Z';

  it.each<[string, Partial<ShoppingItem>, number]>([
    ['a waiting item', {}, 1],
    ['an item without the deleted column', { deleted_at: undefined }, 1],
    ['a bought item', { checked_at: at }, 0],
    ['a cleared item', { cleared_at: at }, 0],
    ['a deleted item', { deleted_at: at }, 0],
    ['an item of a list that is not asked for', { list_id: 'pharmacy' }, 0],
  ])('%s counts %i', (_name, overrides, expected) => {
    expect(pendingCount([waiting(overrides)], ['market'])).toBe(expected);
  });

  it('adds up the lists asked for', () => {
    const items = [waiting({}), waiting({ list_id: 'pharmacy' }), waiting({ list_id: 'gone' })];
    expect(pendingCount(items, ['market', 'pharmacy'])).toBe(2);
  });
});
