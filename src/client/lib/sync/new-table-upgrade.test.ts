import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeSyncServer } from '../../test/fake-sync-server';
import { HomeHubDatabase, readMeta } from '../db/database';
import { syncOnce } from './sync-engine';

const NAME = 'upgrade-device';
const ACCOUNT = '0192f0a0-0000-7000-8000-0000000000a1';
const LIST = '0192f0a0-0000-7000-8000-0000000000b1';
const NOW = new Date('2026-01-01T12:00:00.000Z');

/** The local database exactly as the app of phase 2 created it, with a cursor and a change still to send. */
async function createPhaseTwoDevice(cursor: number): Promise<void> {
  const old = new Dexie(NAME);
  old.version(1).stores({
    shopping_lists: 'id',
    shopping_items: 'id, list_id',
    outbox: '++seq, id, recordId',
    unsent: 'id',
    meta: 'key',
  });
  await old.table('meta').bulkPut([
    { key: 'cursor', value: cursor },
    { key: 'epoch', value: 'epoca-1' },
  ]);
  await old.table('outbox').add({
    id: '0192f0a0-0000-7000-8000-0000000000c1',
    table: 'shopping_lists',
    op: 'upsert',
    recordId: LIST,
    record: { id: LIST, name: 'Feira', client_updated_at: NOW.toISOString() },
    holdUntil: null,
  });
  old.close();
}

/** A server where another phone already created an account (it takes one sequence number). */
function serverWithAnAccount(): FakeSyncServer {
  const server = new FakeSyncServer();
  server.applyFromOtherDevice([
    {
      id: '0192f0a0-0000-7000-8000-0000000000d1',
      table: 'accounts',
      op: 'upsert',
      record: { id: ACCOUNT, name: 'Carteira', client_updated_at: NOW.toISOString() },
    },
  ]);
  return server;
}

describe('updating an app that is already in use', () => {
  let device: HomeHubDatabase;
  let server: FakeSyncServer;

  /** One sync of the updated app. */
  const sync = () => syncOnce({ database: device, api: server.api, now: () => NOW });

  beforeEach(async () => {
    server = serverWithAnAccount();
    await createPhaseTwoDevice(server.counter);
    device = new HomeHubDatabase(NAME);
  });
  afterEach(async () => {
    await device.delete();
  });

  it('FIN-01: keeps the changes still to be sent when the database gains the accounts', async () => {
    expect(await device.outbox.count()).toBe(1);
    expect(await device.accounts.count()).toBe(0);
  });

  it('SYNC-01: downloads again from the start, so an account the old app skipped arrives', async () => {
    await sync();

    expect(server.gets).toEqual([0]);
    expect(await device.accounts.get(ACCOUNT)).toMatchObject({ name: 'Carteira' });
    expect(await device.shopping_lists.get(LIST)).toBeDefined();
    expect(await device.outbox.count()).toBe(0);
  });

  it('SYNC-01: does it only once; the next sync continues from the cursor', async () => {
    await sync();
    const cursor = await readMeta<number>('cursor', device);

    await sync();

    expect(server.gets).toEqual([0, cursor]);
  });

  it('SYNC-01: a server that does not send a table yet is asked from the start again later', async () => {
    const answer = server.api.getSync;
    server.api.getSync = async (since) => {
      const outcome = await answer(since);
      if (outcome.kind === 'ok') delete outcome.page.changes.accounts;
      return outcome;
    };
    await sync();
    server.api.getSync = answer;

    await sync();

    expect(server.gets).toEqual([0, 0]);
    expect(await device.accounts.get(ACCOUNT)).toBeDefined();
  });
});
