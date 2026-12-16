import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MAX_MUTATIONS_PER_BATCH, UNDO_WINDOW_MS } from '../../../shared/sync-limits';
import { FakeSyncServer } from '../../test/fake-sync-server';
import { HomeHubDatabase, readMeta, writeMeta } from '../db/database';
import { deleteRecord, saveRecord, undoDelete } from '../db/outbox';
import { syncOnce } from './sync-engine';

const LIST = '0192f0a0-0000-7000-8000-000000000001';
const ITEM = '0192f0a0-0000-7000-8000-000000000002';
const T0 = new Date('2026-01-01T12:00:00.000Z');

let server: FakeSyncServer;
let device: HomeHubDatabase;
let clock = T0;
let databaseNumber = 0;

/** Syncs the device against the fake server at the current fake time. */
function sync(options?: { batchSize?: number }, target: HomeHubDatabase = device) {
  return syncOnce({ database: target, api: server.api, now: () => clock }, options);
}

/** Saves an item the way a screen would. */
function saveItem(overrides: Record<string, unknown> = {}, target: HomeHubDatabase = device) {
  return saveRecord(
    'shopping_items',
    { id: ITEM, list_id: LIST, name: 'Arroz', name_key: 'arroz', ...overrides },
    clock,
    target,
  );
}

/** Saves the list the items live in. */
function saveList(target: HomeHubDatabase = device) {
  return saveRecord(
    'shopping_lists',
    { id: LIST, name: 'Feira', kind: 'custom', fixed_key: null },
    clock,
    target,
  );
}

/** A second phone of the same household. */
function newDevice(): HomeHubDatabase {
  databaseNumber += 1;
  return new HomeHubDatabase(`device-${databaseNumber}`);
}

describe('syncOnce', () => {
  beforeEach(() => {
    server = new FakeSyncServer();
    device = newDevice();
    clock = T0;
  });
  afterEach(async () => {
    await device.delete();
  });

  it('SYNC-01: sends the queue in order, empties it and keeps the cursor and the epoch', async () => {
    await saveList();
    await saveItem();

    const result = await sync();

    expect(result).toEqual({ kind: 'done' });
    expect(server.posts).toHaveLength(1);
    expect(server.posts[0]?.map((mutation) => mutation.table)).toEqual([
      'shopping_lists',
      'shopping_items',
    ]);
    expect(await device.outbox.count()).toBe(0);
    expect(await readMeta('epoch', device)).toBe('epoca-1');
    expect(await readMeta('cursor', device)).toBe(2);
  });

  it('SYNC-01: sends the queue in batches of 10', async () => {
    await saveList();
    for (let index = 0; index < 24; index += 1) {
      await saveItem({ id: `0192f0a0-0000-7000-8000-0000000001${String(index).padStart(2, '0')}` });
    }

    await sync();

    expect(server.posts.map((batch) => batch.length)).toEqual([MAX_MUTATIONS_PER_BATCH, 10, 5]);
    expect(await device.outbox.count()).toBe(0);
  });

  it('SYNC-01: a smaller batch size is honoured (one by one after repeated server errors)', async () => {
    await saveList();
    await saveItem();

    await sync({ batchSize: 1 });

    expect(server.posts.map((batch) => batch.length)).toEqual([1, 1]);
  });

  it('SYNC-01: downloads what other devices did, page by page, saving the cursor as it goes', async () => {
    server.pageSize = 2;
    server.applyFromOtherDevice(
      Array.from({ length: 5 }, (_, index) => ({
        id: `m${index}`,
        table: 'shopping_lists' as const,
        op: 'upsert' as const,
        record: {
          id: `0192f0a0-0000-7000-8000-0000000002${index}0`,
          created_at: T0.toISOString(),
          client_updated_at: T0.toISOString(),
          name: `Lista ${index}`,
          kind: 'custom',
          fixed_key: null,
        },
      })),
    );

    await sync();

    expect(await device.shopping_lists.count()).toBe(5);
    expect(server.gets).toEqual([0, 2, 4]);
    expect(await readMeta('cursor', device)).toBe(5);
  });

  it('SEG-08: with the server away the queue stays whole and the next try sends it', async () => {
    await saveList();
    await saveItem();
    server.online = false;

    const offline = await sync();
    server.online = true;
    const back = await sync();

    expect(offline).toEqual({ kind: 'offline', failedOn: 'push' });
    expect(back).toEqual({ kind: 'done' });
    expect(server.row('shopping_items', ITEM)).toMatchObject({ name: 'Arroz' });
    expect(await device.outbox.count()).toBe(0);
  });

  it.each([429, 503, 500, 502])(
    'SEG-08: an answer %i is treated as offline and loses nothing',
    async (status) => {
      await saveItem();
      server.failures = [status];

      const result = await sync();

      expect(result).toEqual({ kind: 'offline', failedOn: 'push', status });
      expect(await device.outbox.count()).toBe(1);
      expect(await device.shopping_items.get(ITEM)).toMatchObject({ name: 'Arroz' });
    },
  );

  it('SEG-08: a failure while downloading keeps the pages already saved', async () => {
    server.pageSize = 1;
    server.applyFromOtherDevice(
      [1, 2, 3].map((number) => ({
        id: `m${number}`,
        table: 'shopping_lists' as const,
        op: 'upsert' as const,
        record: {
          id: `0192f0a0-0000-7000-8000-00000000030${number}`,
          created_at: T0.toISOString(),
          client_updated_at: T0.toISOString(),
          name: `Lista ${number}`,
          kind: 'custom',
          fixed_key: null,
        },
      })),
    );
    server.failures = [];
    let calls = 0;
    const flaky = {
      ...server.api,
      getSync: (since: number) =>
        ++calls === 2
          ? Promise.resolve({ kind: 'offline' as const, status: 503 })
          : server.api.getSync(since),
    };

    const result = await syncOnce({ database: device, api: flaky, now: () => clock });

    expect(result).toEqual({ kind: 'offline', failedOn: 'pull', status: 503 });
    expect(await device.shopping_lists.count()).toBe(1);
    expect(await readMeta('cursor', device)).toBe(1);
    expect(await readMeta('downloadComplete', device)).toBeUndefined();
  });

  it('FIN-10: a download is only marked complete when its last page has arrived', async () => {
    await sync();

    expect(await readMeta('downloadComplete', device)).toBe(true);
  });

  it('FIN-10: a restore takes the mark back until everything has been downloaded again', async () => {
    await sync();
    server.restore(0);
    let calls = 0;
    const cutOff = {
      ...server.api,
      getSync: (since: number) =>
        ++calls === 1
          ? server.api.getSync(since)
          : Promise.resolve({ kind: 'offline' as const, status: 503 }),
    };

    await syncOnce({ database: device, api: cutOff, now: () => clock });

    expect(await readMeta('downloadComplete', device)).toBeUndefined();
  });

  it('SYNC-01: a delete waits for the undo window and is then sent', async () => {
    await saveItem();
    await sync();
    await deleteRecord('shopping_items', ITEM, clock, device);

    await sync();
    expect(server.row('shopping_items', ITEM)?.deleted_at).toBeNull();
    expect(await device.outbox.count()).toBe(1);

    clock = new Date(T0.getTime() + UNDO_WINDOW_MS);
    await sync();
    expect(server.row('shopping_items', ITEM)?.deleted_at).toBeTruthy();
    expect(await device.outbox.count()).toBe(0);
  });

  it('COMP-11: an item deleted during the undo window does not come back when a sync runs', async () => {
    await saveItem();
    await sync();
    await deleteRecord('shopping_items', ITEM, clock, device);

    await sync();

    expect((await device.shopping_items.get(ITEM))?.deleted_at).toBeTruthy();
  });

  it('COMP-11: undoing during a sync leaves the server untouched and the item in place', async () => {
    await saveItem();
    await sync();
    const mutationId = await deleteRecord('shopping_items', ITEM, clock, device);
    await sync();
    await undoDelete(mutationId as string, clock, device);

    clock = new Date(T0.getTime() + 60_000);
    await sync();

    expect(server.row('shopping_items', ITEM)?.deleted_at).toBeNull();
    expect((await device.shopping_items.get(ITEM))?.deleted_at).toBeNull();
  });

  it('SYNC-01: an edit made while a sync is running is not undone by what the server sends back', async () => {
    await saveItem({ name: 'Primeira' });
    let edited = false;
    const editedDuringDownload = {
      ...server.api,
      getSync: async (since: number) => {
        const answer = await server.api.getSync(since);
        if (!edited) {
          edited = true;
          clock = new Date('2026-01-01T12:00:05.000Z');
          await saveItem({ name: 'Minha edição' });
        }
        return answer;
      },
    };

    await syncOnce({ database: device, api: editedDuringDownload, now: () => clock });

    expect((await device.shopping_items.get(ITEM))?.name).toBe('Minha edição');
    expect(await device.outbox.count()).toBe(1);
    await sync();
    expect(server.row('shopping_items', ITEM)).toMatchObject({ name: 'Minha edição' });
  });

  it('SYNC-01: when the server ignores an old edit, the device takes the server version', async () => {
    await saveItem();
    await sync();
    server.applyFromOtherDevice([
      {
        id: 'o1',
        table: 'shopping_items',
        op: 'upsert',
        record: {
          ...(server.row('shopping_items', ITEM) as object),
          name: 'Mais nova',
          client_updated_at: '2026-01-01T13:00:00.000Z',
        },
      },
    ]);
    clock = new Date('2026-01-01T12:30:00.000Z');
    await saveItem({ name: 'Velha' }, device);
    await device.shopping_items.update(ITEM, { client_updated_at: '2026-01-01T12:30:00.000Z' });
    await device.outbox.clear();
    await device.outbox.add({
      id: 'm-velha',
      table: 'shopping_items',
      op: 'upsert',
      recordId: ITEM,
      record: {
        ...(await device.shopping_items.get(ITEM)),
        name: 'Velha',
        client_updated_at: '2026-01-01T12:30:00.000Z',
      },
      holdUntil: null,
    });

    await sync();

    expect((await device.shopping_items.get(ITEM))?.name).toBe('Mais nova');
    expect(await device.unsent.count()).toBe(0);
  });

  it('SYNC-01: a mutation the server rejects leaves the queue and goes to the not-sent list', async () => {
    await saveItem();
    const rejecting = {
      ...server.api,
      postSync: (mutations: { id: string }[]) =>
        Promise.resolve({
          kind: 'ok' as const,
          epoch: 'epoca-1',
          results: mutations.map((mutation) => ({
            id: mutation.id,
            status: 'rejected' as const,
            error: { code: 'REFERENCE_NOT_FOUND' },
            current: null,
          })),
        }),
    };

    await syncOnce({ database: device, api: rejecting, now: () => clock });

    expect(await device.outbox.count()).toBe(0);
    const [unsent] = await device.unsent.toArray();
    expect(unsent).toMatchObject({
      table: 'shopping_items',
      op: 'upsert',
      recordId: ITEM,
      code: 'REFERENCE_NOT_FOUND',
      // What was typed stays on the device: the local record is removed, this copy is what is left of it.
      record: { name: 'Arroz' },
    });
    expect(await device.shopping_items.get(ITEM)).toBeUndefined();
  });

  it('SYNC-01: an item added offline to a list the other member deleted disappears and is not an error', async () => {
    await saveList();
    await sync();
    server.applyFromOtherDevice([
      { id: 'o1', table: 'shopping_lists', op: 'delete', recordId: LIST },
    ]);
    await saveItem();

    await sync();

    expect(await device.unsent.count()).toBe(0);
    expect(await device.outbox.count()).toBe(0);
  });

  it('SYNC-01: a pair created offline (list and its items) arrives in one go', async () => {
    await saveList();
    await saveItem();
    await saveItem({
      id: '0192f0a0-0000-7000-8000-000000000009',
      name: 'Leite',
      name_key: 'leite',
    });

    await sync();

    expect(server.posts).toHaveLength(1);
    expect(server.rows.shopping_items.size).toBe(2);
  });

  it('AUTH-02: an expired session keeps the queue and asks to sign in again', async () => {
    await saveItem();
    server.signedOut = true;

    const result = await sync();

    expect(result).toEqual({ kind: 'unauthorized' });
    expect(await device.outbox.count()).toBe(1);
    expect(await device.shopping_items.get(ITEM)).toBeDefined();
  });

  it('SYNC-01: an app that is too old keeps the queue and asks to be updated', async () => {
    await saveItem();
    server.outdated = true;

    const result = await sync();

    expect(result).toEqual({ kind: 'outdated' });
    expect(await device.outbox.count()).toBe(1);
  });

  it('SYNC-01: a new epoch sends the queue, clears the synced data and downloads everything again', async () => {
    await saveItem();
    await sync();
    await writeMeta('cursor', 1, device);
    server.restore(0);
    server.rows.shopping_items.clear();
    server.applyFromOtherDevice([
      {
        id: 'o1',
        table: 'shopping_lists',
        op: 'upsert',
        record: {
          id: LIST,
          created_at: T0.toISOString(),
          client_updated_at: T0.toISOString(),
          name: 'Depois do backup',
          kind: 'custom',
          fixed_key: null,
        },
      },
    ]);
    clock = new Date('2026-01-01T12:10:00.000Z');
    await saveItem({ id: '0192f0a0-0000-7000-8000-000000000008', name: 'Feito offline' });
    server.online = true;

    const result = await sync();

    expect(result).toEqual({ kind: 'done' });
    expect(await device.shopping_items.get(ITEM)).toBeUndefined();
    expect(await device.shopping_lists.get(LIST)).toMatchObject({ name: 'Depois do backup' });
    expect(server.row('shopping_items', '0192f0a0-0000-7000-8000-000000000008')).toBeDefined();
    expect(await readMeta('epoch', device)).toBe(server.epoch);
    expect(await device.outbox.count()).toBe(0);
  });

  it('SYNC-01: a cursor ahead of the server (409) also starts over, never touching the queue', async () => {
    await saveItem();
    await sync();
    await writeMeta('cursor', 999, device);
    clock = new Date('2026-01-01T12:10:00.000Z');
    await saveItem({ name: 'Pendente' });
    server.online = true;

    const result = await sync();

    expect(result).toEqual({ kind: 'done' });
    expect(await readMeta('cursor', device)).toBe(server.counter);
    expect(server.row('shopping_items', ITEM)).toMatchObject({ name: 'Pendente' });
  });

  it('SYNC-01: a restore never wipes a delete still held for the undo window', async () => {
    await saveItem();
    await sync();
    await deleteRecord('shopping_items', ITEM, clock, device);
    server.restore(0);

    await sync();

    expect(await device.outbox.count()).toBe(1);
    expect(await device.shopping_items.get(ITEM)).toMatchObject({ deleted_at: expect.any(String) });
  });

  it('SYNC-01: two devices end with the same data', async () => {
    const other = newDevice();
    await saveList();
    await saveItem();
    await sync();
    await sync(undefined, other);
    clock = new Date('2026-01-01T12:05:00.000Z');
    await saveItem({ name: 'Arroz integral' }, other);
    await sync(undefined, other);

    await sync();

    expect((await device.shopping_items.get(ITEM))?.name).toBe('Arroz integral');
    expect(await device.shopping_lists.count()).toBe(await other.shopping_lists.count());
    await other.delete();
  });

  it('SYNC-01: the most recent edit wins when two devices edit the same record offline', async () => {
    const other = newDevice();
    await saveItem();
    await sync();
    await sync(undefined, other);
    clock = new Date('2026-01-01T12:05:00.000Z');
    await saveItem({ name: 'Edição A' });
    clock = new Date('2026-01-01T12:06:00.000Z');
    await saveItem({ name: 'Edição B' }, other);

    await sync(undefined, other);
    await sync();
    await sync(undefined, other);

    expect((await device.shopping_items.get(ITEM))?.name).toBe('Edição B');
    expect((await other.shopping_items.get(ITEM))?.name).toBe('Edição B');
    await other.delete();
  });

  it('SYNC-01: an edit sent late with an old time never overwrites a newer one', async () => {
    const other = newDevice();
    await saveItem();
    await sync();
    await sync(undefined, other);
    clock = new Date('2026-01-01T12:05:00.000Z');
    await saveItem({ name: 'Antiga, enviada tarde' });
    clock = new Date('2026-01-01T12:09:00.000Z');
    await saveItem({ name: 'Nova' }, other);
    await sync(undefined, other);

    await sync();

    expect(server.row('shopping_items', ITEM)).toMatchObject({ name: 'Nova' });
    expect((await device.shopping_items.get(ITEM))?.name).toBe('Nova');
  });

  it('SYNC-01: a device with the clock far ahead or behind still converges', async () => {
    const other = newDevice();
    await saveItem();
    await sync();
    await sync(undefined, other);
    clock = new Date('2025-06-01T00:00:00.000Z');
    await saveItem({ name: 'Relógio atrasado' }, other);
    await sync(undefined, other);
    await sync();
    clock = new Date('2026-01-01T12:20:00.000Z');
    await saveItem({ name: 'Normal depois' });
    await sync();
    await sync(undefined, other);

    expect((await other.shopping_items.get(ITEM))?.name).toBe('Normal depois');
  });

  it('SYNC-01: does not spin when the server answers a batch without the mutations asked', async () => {
    await saveItem();
    const silent = {
      ...server.api,
      postSync: () => Promise.resolve({ kind: 'ok' as const, epoch: 'epoca-1', results: [] }),
    };

    const result = await syncOnce({ database: device, api: silent, now: () => clock });

    expect(result).toEqual({ kind: 'offline', failedOn: 'push' });
    expect(await device.outbox.count()).toBe(1);
  });
});
