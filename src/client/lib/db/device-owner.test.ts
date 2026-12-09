import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HomeHubDatabase, readMeta, writeMeta } from './database';
import { claimDevice, clearDeviceForSignOut } from './device-owner';
import { saveRecord } from './outbox';

const NOW = new Date('2026-01-01T12:00:00.000Z');
let database: HomeHubDatabase;
let databaseNumber = 0;

/** Puts a change in the queue, as a member's edit would. */
function queueAnEdit() {
  return saveRecord(
    'shopping_lists',
    { id: '0192f0a0-0000-7000-8000-000000000001', name: 'Feira', kind: 'custom', fixed_key: null },
    NOW,
    database,
  );
}

/** Puts a refused change in the not-sent list. */
function addUnsent() {
  return database.unsent.put({
    id: 'm1',
    table: 'shopping_items',
    op: 'upsert',
    recordId: 'x',
    code: 'VALIDATION_ERROR',
    recordedAt: NOW.toISOString(),
  });
}

describe('claimDevice', () => {
  beforeEach(() => {
    databaseNumber += 1;
    database = new HomeHubDatabase(`owner-${databaseNumber}`);
  });
  afterEach(() => database.delete());

  it('AUTH-03: the first member to sign in becomes the owner of this device', async () => {
    expect(await claimDevice('u1', database)).toEqual({ kind: 'ok' });
    expect(await readMeta('ownerUserId', database)).toBe('u1');
  });

  it('AUTH-03: the same member signing in again keeps everything, even with a full queue', async () => {
    await claimDevice('u1', database);
    await queueAnEdit();

    expect(await claimDevice('u1', database)).toEqual({ kind: 'ok' });
    expect(await database.outbox.count()).toBe(1);
  });

  it('AUTH-03: another member is refused while changes wait in the queue, and nothing is discarded', async () => {
    await claimDevice('u1', database);
    await queueAnEdit();
    await queueAnEdit();

    expect(await claimDevice('u2', database)).toEqual({ kind: 'blocked', pending: 2 });

    expect(await readMeta('ownerUserId', database)).toBe('u1');
    expect(await database.outbox.count()).toBe(2);
    expect(await database.shopping_lists.count()).toBe(1);
  });

  it('AUTH-03: the not-sent list also blocks another member', async () => {
    await claimDevice('u1', database);
    await addUnsent();

    expect(await claimDevice('u2', database)).toEqual({ kind: 'blocked', pending: 1 });
    expect(await database.unsent.count()).toBe(1);
  });

  it('AUTH-03: another member with nothing pending starts with a clean copy', async () => {
    await claimDevice('u1', database);
    await database.shopping_lists.put({
      id: 'l1',
      created_at: NOW.toISOString(),
      client_updated_at: NOW.toISOString(),
    });
    await writeMeta('cursor', 12, database);
    await writeMeta('epoch', 'e1', database);

    expect(await claimDevice('u2', database)).toEqual({ kind: 'ok' });

    expect(await readMeta('ownerUserId', database)).toBe('u2');
    expect(await database.shopping_lists.count()).toBe(0);
    expect(await readMeta('cursor', database)).toBeUndefined();
    expect(await readMeta('epoch', database)).toBeUndefined();
  });
});

describe('clearDeviceForSignOut', () => {
  beforeEach(() => {
    databaseNumber += 1;
    database = new HomeHubDatabase(`signout-${databaseNumber}`);
  });
  afterEach(() => database.delete());

  it('AUTH-03: with nothing pending it clears the member data and the owner', async () => {
    await claimDevice('u1', database);
    await database.shopping_lists.put({
      id: 'l1',
      created_at: NOW.toISOString(),
      client_updated_at: NOW.toISOString(),
    });
    await writeMeta('cursor', 3, database);

    expect(await clearDeviceForSignOut(database)).toEqual({ kind: 'cleared' });

    expect(await database.shopping_lists.count()).toBe(0);
    expect(await readMeta('ownerUserId', database)).toBeUndefined();
    expect(await readMeta('cursor', database)).toBeUndefined();
  });

  it('AUTH-03: with changes in the queue it clears nothing and says how many wait', async () => {
    await claimDevice('u1', database);
    await queueAnEdit();
    await addUnsent();

    expect(await clearDeviceForSignOut(database)).toEqual({ kind: 'blocked', pending: 2 });

    expect(await database.outbox.count()).toBe(1);
    expect(await database.unsent.count()).toBe(1);
    expect(await database.shopping_lists.count()).toBe(1);
    expect(await readMeta('ownerUserId', database)).toBe('u1');
  });
});
