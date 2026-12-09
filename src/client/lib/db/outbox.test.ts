import { beforeEach, describe, expect, it } from 'vitest';
import { UNDO_WINDOW_MS } from '../../../shared/sync-limits';
import { resetLocalDatabase } from '../../test/reset-local-db';
import { db } from './database';
import { deleteRecord, pendingCount, saveRecord, undoDelete } from './outbox';

const LIST_ID = '0192f0a0-0000-7000-8000-000000000001';
const ITEM_ID = '0192f0a0-0000-7000-8000-000000000002';
const NOW = new Date('2026-01-01T12:00:00.000Z');

/** The fields of an item a screen would save. */
function itemFields(overrides: Record<string, unknown> = {}) {
  return { id: ITEM_ID, list_id: LIST_ID, name: 'Arroz', name_key: 'arroz', ...overrides };
}

describe('saveRecord', () => {
  beforeEach(resetLocalDatabase);

  it('SYNC-01: writes the record and its mutation together', async () => {
    await saveRecord('shopping_items', itemFields(), NOW);

    const stored = await db.shopping_items.get(ITEM_ID);
    const queue = await db.outbox.toArray();
    expect(stored).toMatchObject({ name: 'Arroz', created_at: NOW.toISOString() });
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({
      table: 'shopping_items',
      op: 'upsert',
      recordId: ITEM_ID,
      holdUntil: null,
    });
  });

  it('SYNC-01: the queued record has only the fields a client sends, never server columns', async () => {
    await db.shopping_items.put({
      id: ITEM_ID,
      household_id: 'h1',
      server_seq: 9,
      updated_by: 'u1',
      created_by: 'u1',
      created_at: '2025-12-01T00:00:00.000Z',
      client_updated_at: '2025-12-01T00:00:00.000Z',
      list_id: LIST_ID,
      name: 'Arroz',
      name_key: 'arroz',
    });

    await saveRecord('shopping_items', { id: ITEM_ID, name: 'Arroz integral' }, NOW);

    const [entry] = await db.outbox.toArray();
    expect(Object.keys(entry?.record ?? {}).sort()).toEqual(
      ['id', 'created_at', 'client_updated_at', 'list_id', 'name', 'name_key'].sort(),
    );
    expect(entry?.record).toMatchObject({
      name: 'Arroz integral',
      created_at: '2025-12-01T00:00:00.000Z',
      client_updated_at: NOW.toISOString(),
    });
    expect(await db.shopping_items.get(ITEM_ID)).toMatchObject({
      household_id: 'h1',
      server_seq: 9,
    });
  });

  it('SYNC-01: an edit is always later than the edit the device already knows, even with the clock behind', async () => {
    await saveRecord('shopping_items', itemFields(), new Date('2026-01-01T13:00:00.000Z'));

    await saveRecord('shopping_items', itemFields({ name: 'Feijão' }), NOW);

    const stored = await db.shopping_items.get(ITEM_ID);
    expect(stored?.client_updated_at).toBe('2026-01-01T13:00:00.001Z');
  });

  it('SYNC-01: keeps the mutations in the order they were made', async () => {
    await saveRecord(
      'shopping_lists',
      { id: LIST_ID, name: 'Feira', kind: 'custom', fixed_key: null },
      NOW,
    );
    await saveRecord('shopping_items', itemFields(), NOW);
    await saveRecord('shopping_items', itemFields({ name: 'Arroz 2' }), NOW);

    const queue = await db.outbox.orderBy('seq').toArray();

    expect(queue.map((entry) => entry.table)).toEqual([
      'shopping_lists',
      'shopping_items',
      'shopping_items',
    ]);
  });

  it('SYNC-01: nothing is written when the queue cannot be written (one transaction)', async () => {
    const original = db.outbox.add.bind(db.outbox);
    db.outbox.add = () => Promise.reject(new Error('disk full'));

    await expect(saveRecord('shopping_items', itemFields(), NOW)).rejects.toThrow();
    db.outbox.add = original;

    expect(await db.shopping_items.get(ITEM_ID)).toBeUndefined();
  });
});

describe('deleteRecord and undoDelete', () => {
  beforeEach(async () => {
    await resetLocalDatabase();
    await saveRecord('shopping_items', itemFields(), NOW);
    await db.outbox.clear();
  });

  it('COMP-11: hides the record at once and holds the delete for the undo window', async () => {
    await deleteRecord('shopping_items', ITEM_ID, NOW);

    expect(await db.shopping_items.get(ITEM_ID)).toMatchObject({ deleted_at: NOW.toISOString() });
    const [entry] = await db.outbox.toArray();
    expect(entry).toMatchObject({
      op: 'delete',
      recordId: ITEM_ID,
      holdUntil: NOW.getTime() + UNDO_WINDOW_MS,
    });
  });

  it('COMP-11: undoing inside the window brings the record back and sends nothing', async () => {
    const mutationId = await deleteRecord('shopping_items', ITEM_ID, NOW);

    const undone = await undoDelete(mutationId as string, new Date(NOW.getTime() + 4_999));

    expect(undone).toBe(true);
    expect(await db.outbox.count()).toBe(0);
    expect((await db.shopping_items.get(ITEM_ID))?.deleted_at).toBeNull();
  });

  it('COMP-11: after the window it is too late to undo', async () => {
    const mutationId = await deleteRecord('shopping_items', ITEM_ID, NOW);

    const undone = await undoDelete(mutationId as string, new Date(NOW.getTime() + UNDO_WINDOW_MS));

    expect(undone).toBe(false);
    expect(await db.outbox.count()).toBe(1);
    expect((await db.shopping_items.get(ITEM_ID))?.deleted_at).toBe(NOW.toISOString());
  });

  it('COMP-11: undoing a delete that was already sent does nothing', async () => {
    const mutationId = await deleteRecord('shopping_items', ITEM_ID, NOW);
    await db.outbox.clear();

    expect(await undoDelete(mutationId as string, NOW)).toBe(false);
    expect((await db.shopping_items.get(ITEM_ID))?.deleted_at).toBe(NOW.toISOString());
  });

  it('COMP-11: deleting a record the device does not have queues nothing', async () => {
    expect(await deleteRecord('shopping_items', 'desconhecido', NOW)).toBeNull();
    expect(await db.outbox.count()).toBe(0);
  });
});

describe('pendingCount', () => {
  beforeEach(resetLocalDatabase);

  it('AUTH-03: counts the queue and the not-sent list together', async () => {
    await saveRecord('shopping_items', itemFields(), NOW);
    await db.unsent.put({
      id: 'm1',
      table: 'shopping_items',
      op: 'upsert',
      recordId: 'x',
      code: 'VALIDATION_ERROR',
      recordedAt: NOW.toISOString(),
    });

    expect(await pendingCount()).toEqual({ queued: 1, unsent: 1, total: 2 });
  });

  it('AUTH-03: is empty on a fresh database', async () => {
    expect(await pendingCount()).toEqual({ queued: 0, unsent: 0, total: 0 });
  });
});
