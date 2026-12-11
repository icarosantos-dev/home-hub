import { beforeEach, describe, expect, it } from 'vitest';
import { GENERATED_CLIENT_UPDATED_AT } from '../../../shared/sync-clock';
import { fixedListId, type ShoppingItem } from '../../../shared/shopping';
import { normalizeName } from '../../../shared/names';
import { UNDO_WINDOW_MS } from '../../../shared/sync-limits';
import { db, writeMeta } from '../../lib/db/database';
import { resetLocalDatabase } from '../../test/reset-local-db';
import {
  addItem,
  clearChecked,
  createList,
  editItem,
  ensureFixedLists,
  removeItem,
  removeList,
  renameList,
  setChecked,
  sumIntoItem,
  undoClear,
  type ItemDraft,
} from './shopping-data';

const HOUSEHOLD = '0192f0a0-0000-7000-8000-0000000000aa';
const MEMBER = '0192f0a0-0000-7000-8000-0000000000bb';
const NOW = new Date('2026-06-30T12:00:00.000Z');

/** A draft with every field present, as the form saves it. */
function draft(overrides: Partial<ItemDraft> = {}): ItemDraft {
  return { name: 'Arroz', quantity: null, unit: null, note: null, ...overrides };
}

/** Reads an item as the screen would. */
async function itemOf(id: string): Promise<ShoppingItem> {
  return (await db.shopping_items.get(id)) as unknown as ShoppingItem;
}

describe('ensureFixedLists', () => {
  beforeEach(async () => {
    await resetLocalDatabase();
    await writeMeta('epoch', 'e1');
  });

  it('COMP-01: waits for the first pull, so the lists another phone made are never competed with', async () => {
    await db.meta.delete('epoch');

    await ensureFixedLists(HOUSEHOLD, NOW);

    expect(await db.shopping_lists.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
  });

  it('COMP-01: makes both lists or none when a sign-out clears the device at the same time', async () => {
    const creating = ensureFixedLists(HOUSEHOLD, NOW);
    await db.transaction('rw', db.tables, async () => {
      await db.meta.delete('epoch');
    });
    await creating;

    expect((await db.shopping_lists.count()) === 0 || (await db.shopping_lists.count()) === 2).toBe(
      true,
    );
    expect(await db.outbox.count()).toBe(await db.shopping_lists.count());
  });

  it('COMP-01: creates Mercado and Farmácia with the ids every phone computes', async () => {
    await ensureFixedLists(HOUSEHOLD, NOW);

    const market = await db.shopping_lists.get(fixedListId(HOUSEHOLD, 'market'));
    const pharmacy = await db.shopping_lists.get(fixedListId(HOUSEHOLD, 'pharmacy'));
    expect(market).toMatchObject({ name: 'Mercado', kind: 'fixed', fixed_key: 'market' });
    expect(pharmacy).toMatchObject({ name: 'Farmácia', kind: 'fixed', fixed_key: 'pharmacy' });
  });

  it('COMP-01: stamps them with the old generated time so a human edit always wins', async () => {
    await ensureFixedLists(HOUSEHOLD, NOW);

    const queue = await db.outbox.toArray();
    expect(queue).toHaveLength(2);
    expect(
      queue.every((entry) => entry.record?.client_updated_at === GENERATED_CLIENT_UPDATED_AT),
    ).toBe(true);
  });

  it('COMP-01: does nothing when the lists are already here, so a synced copy is never overwritten', async () => {
    await ensureFixedLists(HOUSEHOLD, NOW);
    await db.outbox.clear();

    await ensureFixedLists(HOUSEHOLD, new Date(NOW.getTime() + 1000));

    expect(await db.outbox.count()).toBe(0);
  });

  it('COMP-01: creates only the one that is missing', async () => {
    await db.shopping_lists.put({
      id: fixedListId(HOUSEHOLD, 'market'),
      name: 'Mercado',
      kind: 'fixed',
      fixed_key: 'market',
      created_at: NOW.toISOString(),
      client_updated_at: NOW.toISOString(),
    });

    await ensureFixedLists(HOUSEHOLD, NOW);

    expect(await db.outbox.count()).toBe(1);
    expect(await db.shopping_lists.get(fixedListId(HOUSEHOLD, 'pharmacy'))).toBeDefined();
  });
});

describe('lists', () => {
  beforeEach(async () => {
    await resetLocalDatabase();
    await writeMeta('epoch', 'e1');
  });

  it('COMP-01: creates an own list of kind custom without a fixed key', async () => {
    const id = await createList('  Churrasco ', NOW);

    expect(await db.shopping_lists.get(id)).toMatchObject({
      name: 'Churrasco',
      kind: 'custom',
      fixed_key: null,
    });
  });

  it('COMP-01: renames an own list but never a fixed one', async () => {
    const own = await createList('Viagem', NOW);
    await ensureFixedLists(HOUSEHOLD, NOW);
    const marketId = fixedListId(HOUSEHOLD, 'market');

    await renameList(own, 'Praia', NOW);
    await renameList(marketId, 'Outro nome', NOW);

    expect((await db.shopping_lists.get(own))?.name).toBe('Praia');
    expect((await db.shopping_lists.get(marketId))?.name).toBe('Mercado');
  });

  it('COMP-01: deletes an own list but never a fixed one', async () => {
    const own = await createList('Viagem', NOW);
    await ensureFixedLists(HOUSEHOLD, NOW);
    const marketId = fixedListId(HOUSEHOLD, 'market');

    expect(await removeList(own, NOW)).not.toBeNull();
    expect(await removeList(marketId, NOW)).toBeNull();

    expect((await db.shopping_lists.get(own))?.deleted_at).toBe(NOW.toISOString());
    expect((await db.shopping_lists.get(marketId))?.deleted_at ?? null).toBeNull();
  });
});

describe('items', () => {
  const LIST = fixedListId(HOUSEHOLD, 'market');
  beforeEach(resetLocalDatabase);

  it('COMP-02: adds an item with name, quantity, unit and note in separate fields', async () => {
    const id = await addItem(
      LIST,
      draft({ name: ' Arroz  ', quantity: 2, unit: 'cx', note: 'integral' }),
      NOW,
    );

    expect(await itemOf(id)).toMatchObject({
      list_id: LIST,
      name: 'Arroz',
      name_key: 'arroz',
      quantity: 2,
      unit: 'cx',
      note: 'integral',
      checked_at: null,
      cleared_at: null,
    });
  });

  it('COMP-02: keeps the accents in the name but not in its key', async () => {
    const id = await addItem(LIST, draft({ name: 'Pão  Francês' }), NOW);

    const stored = await itemOf(id);
    expect(stored.name).toBe('Pão Francês');
    expect(stored.name_key).toBe(normalizeName('Pão Francês'));
  });

  it('COMP-02: turns blank unit and note into nothing', async () => {
    const id = await addItem(LIST, draft({ unit: '  ', note: '' }), NOW);

    expect(await itemOf(id)).toMatchObject({ unit: null, note: null });
  });

  it('COMP-04: checks with who and when, and unchecks on the next tap', async () => {
    const id = await addItem(LIST, draft(), NOW);

    await setChecked(id, true, MEMBER, NOW);
    expect(await itemOf(id)).toMatchObject({ checked_at: NOW.toISOString(), checked_by: MEMBER });

    await setChecked(id, false, MEMBER, NOW);
    expect(await itemOf(id)).toMatchObject({ checked_at: null, checked_by: null });
  });

  it('COMP-11: edits name, quantity, unit and note and refreshes the name key', async () => {
    const id = await addItem(LIST, draft({ name: 'Leite' }), NOW);

    await editItem(id, draft({ name: 'Café', quantity: 1, unit: 'kg', note: 'moído' }), NOW);

    expect(await itemOf(id)).toMatchObject({
      name: 'Café',
      name_key: 'cafe',
      quantity: 1,
      unit: 'kg',
      note: 'moído',
    });
  });

  it('COMP-11: deletes with a held mutation so it can be undone for 5 seconds', async () => {
    const id = await addItem(LIST, draft(), NOW);
    await db.outbox.clear();

    const mutationId = await removeItem(id, NOW);

    expect(mutationId).not.toBeNull();
    const [entry] = await db.outbox.toArray();
    expect(entry).toMatchObject({
      op: 'delete',
      recordId: id,
      holdUntil: NOW.getTime() + UNDO_WINDOW_MS,
    });
  });

  it('COMP-08: sums a quantity into a pending item', async () => {
    const id = await addItem(LIST, draft({ name: 'Leite', quantity: 2, unit: 'L' }), NOW);

    await sumIntoItem(id, 3, NOW);

    expect((await itemOf(id)).quantity).toBe(5);
  });
});

describe('clearChecked', () => {
  const LIST = fixedListId(HOUSEHOLD, 'market');
  beforeEach(resetLocalDatabase);

  it('COMP-05: clears every bought item of the list, keeps pending ones and other lists', async () => {
    const bought = await addItem(LIST, draft({ name: 'A' }), NOW);
    const pending = await addItem(LIST, draft({ name: 'B' }), NOW);
    const other = await addItem(fixedListId(HOUSEHOLD, 'pharmacy'), draft({ name: 'C' }), NOW);
    await setChecked(bought, true, MEMBER, NOW);
    await setChecked(other, true, MEMBER, NOW);

    const cleared = await clearChecked(LIST, NOW);

    expect(cleared).toEqual([bought]);
    expect((await itemOf(bought)).cleared_at).toBe(NOW.toISOString());
    expect((await itemOf(pending)).cleared_at).toBeNull();
    expect((await itemOf(other)).cleared_at).toBeNull();
  });

  it('COMP-05: keeps the cleared item as history instead of deleting it', async () => {
    const id = await addItem(LIST, draft(), NOW);
    await setChecked(id, true, MEMBER, NOW);

    await clearChecked(LIST, NOW);

    expect((await itemOf(id)).deleted_at ?? null).toBeNull();
  });

  it('COMP-05: undo brings the items back to the bought state', async () => {
    const id = await addItem(LIST, draft(), NOW);
    await setChecked(id, true, MEMBER, NOW);
    const cleared = await clearChecked(LIST, NOW);

    await undoClear(cleared, new Date(NOW.getTime() + 1000));

    expect(await itemOf(id)).toMatchObject({ cleared_at: null, checked_at: NOW.toISOString() });
  });

  it('COMP-05: returns nothing and queues nothing when there is nothing bought', async () => {
    await addItem(LIST, draft(), NOW);
    await db.outbox.clear();

    expect(await clearChecked(LIST, NOW)).toEqual([]);
    expect(await db.outbox.count()).toBe(0);
  });

  it('COMP-05: ignores deleted items', async () => {
    const id = await addItem(LIST, draft(), NOW);
    await setChecked(id, true, MEMBER, NOW);
    await removeItem(id, NOW);

    expect(await clearChecked(LIST, NOW)).toEqual([]);
  });
});
