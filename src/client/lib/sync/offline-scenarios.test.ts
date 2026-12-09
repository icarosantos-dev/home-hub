import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeSyncServer } from '../../test/fake-sync-server';
import { HomeHubDatabase, readMeta } from '../db/database';
import { deleteRecord, saveRecord } from '../db/outbox';
import { syncOnce } from './sync-engine';

const LIST = '0192f0a0-0000-7000-8000-000000000001';
const T0 = new Date('2026-01-01T12:00:00.000Z');

let server: FakeSyncServer;
let phoneA: HomeHubDatabase;
let phoneB: HomeHubDatabase;
let clock = T0;
let databaseNumber = 0;

/** The id of the Nth item used by the scenarios. */
function itemId(index: number): string {
  return `0192f0a0-0000-7000-8000-0000000003${String(index).padStart(2, '0')}`;
}

/** Syncs one phone against the fake server at the current fake time. */
function sync(target: HomeHubDatabase) {
  return syncOnce({ database: target, api: server.api, now: () => clock });
}

/** Saves an item on a phone the way a screen would. */
function saveItem(target: HomeHubDatabase, index: number, name = `Item ${index}`) {
  return saveRecord(
    'shopping_items',
    { id: itemId(index), list_id: LIST, name, name_key: name.toLowerCase() },
    clock,
    target,
  );
}

/** Moves the fake clock forward so the next edit is newer than the previous ones. */
function tick(seconds = 1): void {
  clock = new Date(clock.getTime() + seconds * 1000);
}

/** A new phone of the same household, with its own local database. */
function newPhone(): HomeHubDatabase {
  databaseNumber += 1;
  return new HomeHubDatabase(`scenario-${databaseNumber}`);
}

/** The names of the items a phone holds, sorted, ignoring the ones deleted. */
async function itemNames(target: HomeHubDatabase): Promise<string[]> {
  const rows = await target.shopping_items.toArray();
  return rows
    .filter((row) => !row.deleted_at)
    .map((row) => row.name as string)
    .sort();
}

describe('offline scenarios (docs/09 phase 2)', () => {
  beforeEach(async () => {
    server = new FakeSyncServer();
    phoneA = newPhone();
    phoneB = newPhone();
    clock = T0;
    await saveRecord(
      'shopping_lists',
      { id: LIST, name: 'Mercado', kind: 'custom', fixed_key: null },
      clock,
      phoneA,
    );
    await sync(phoneA);
    await sync(phoneB);
  });
  afterEach(async () => {
    await phoneA.delete();
    await phoneB.delete();
  });

  it('SYNC-01: a trip to the market without signal reaches the other phone afterwards', async () => {
    server.online = false;
    for (let index = 1; index <= 5; index += 1) {
      tick();
      await saveItem(phoneA, index);
    }
    expect((await sync(phoneA)).kind).toBe('offline');
    expect(await phoneA.outbox.count()).toBe(5);
    expect(await itemNames(phoneA)).toHaveLength(5);

    server.online = true;
    await sync(phoneA);
    await sync(phoneB);

    expect(await phoneA.outbox.count()).toBe(0);
    expect(await itemNames(phoneB)).toEqual(await itemNames(phoneA));
    expect(await itemNames(phoneB)).toHaveLength(5);
  });

  it('SYNC-01: a first download with gaps in the sequence (deletes and edits in between) loses and repeats nothing', async () => {
    server.pageSize = 3;
    for (let index = 1; index <= 12; index += 1) {
      tick();
      await saveItem(phoneA, index);
    }
    await sync(phoneA);
    for (const index of [2, 5, 6, 9]) {
      await deleteRecord('shopping_items', itemId(index), clock, phoneA);
    }
    tick(10);
    await saveItem(phoneA, 1, 'Item 1 editado');
    await sync(phoneA);
    clock = new Date(clock.getTime() + 10_000);
    await sync(phoneA);
    const freshPhone = newPhone();

    await sync(freshPhone);

    expect(await itemNames(freshPhone)).toEqual(await itemNames(phoneA));
    expect(await itemNames(freshPhone)).toContain('Item 1 editado');
    expect(await readMeta('cursor', freshPhone)).toBe(server.counter);
    await freshPhone.delete();
  });

  it('SYNC-01: a batch with one write that fails sends the others and parks only that one', async () => {
    for (let index = 1; index <= 10; index += 1) {
      tick();
      await saveItem(phoneA, index);
    }
    const failingId = itemId(7);
    server.failingWrites.add(failingId);

    await sync(phoneA);

    expect(await phoneA.outbox.count()).toBe(0);
    const parked = await phoneA.unsent.toArray();
    expect(parked).toHaveLength(1);
    expect(parked[0]).toMatchObject({ recordId: failingId, code: 'WRITE_FAILED' });
    await sync(phoneB);
    expect(await itemNames(phoneB)).toHaveLength(9);
  });

  it('SEG-08: a 503 and then a 429 in a row lose nothing and the next tries converge without duplicates', async () => {
    for (let index = 1; index <= 3; index += 1) {
      tick();
      await saveItem(phoneA, index);
    }
    server.failures = [503, 429];

    const first = await sync(phoneA);
    const second = await sync(phoneA);
    const third = await sync(phoneA);
    await sync(phoneB);

    expect(first).toMatchObject({ kind: 'offline', status: 503 });
    expect(second).toMatchObject({ kind: 'offline', status: 429 });
    expect(third).toEqual({ kind: 'done' });
    expect(await phoneA.outbox.count()).toBe(0);
    expect(await itemNames(phoneB)).toHaveLength(3);
    expect(server.rows.shopping_items.size).toBe(3);
  });

  it('SYNC-01: edits and deletes made offline on both phones end the same on both', async () => {
    tick();
    await saveItem(phoneA, 1, 'Leite');
    tick();
    await saveItem(phoneA, 2, 'Pão');
    await sync(phoneA);
    await sync(phoneB);
    server.online = false;
    tick();
    await saveItem(phoneA, 1, 'Leite integral');
    tick();
    await deleteRecord('shopping_items', itemId(2), clock, phoneB);
    tick();
    await saveItem(phoneB, 3, 'Café');
    server.online = true;

    await sync(phoneA);
    await sync(phoneB);
    clock = new Date(clock.getTime() + 10_000);
    await sync(phoneA);
    await sync(phoneB);
    await sync(phoneA);

    expect(await itemNames(phoneA)).toEqual(await itemNames(phoneB));
    expect(await itemNames(phoneA)).toEqual(['Café', 'Leite integral']);
  });
});
