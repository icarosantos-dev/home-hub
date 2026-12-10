import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, defaultCategoryId } from '../../../shared/categories';
import { GENERATED_CLIENT_UPDATED_AT } from '../../../shared/sync-clock';
import { HomeHubDatabase } from '../../lib/db/database';
import { clearDeviceForSignOut } from '../../lib/db/device-owner';
import { saveRecord } from '../../lib/db/outbox';
import { syncOnce } from '../../lib/sync/sync-engine';
import { FakeSyncServer } from '../../test/fake-sync-server';
import { ensureDefaultCategories } from './categories-data';

const HOUSEHOLD = 'h1';
const NOW = new Date('2026-01-01T12:00:00.000Z');
const LATER = new Date('2026-01-01T12:05:00.000Z');
const MARKET = defaultCategoryId(HOUSEHOLD, { kind: 'expense', key: 'market' });
const PETS = defaultCategoryId(HOUSEHOLD, { kind: 'expense', key: 'pets' });

let server: FakeSyncServer;
let phoneA: HomeHubDatabase;
let phoneB: HomeHubDatabase;
let number = 0;

/** One sync of a phone. */
const sync = (database: HomeHubDatabase) =>
  syncOnce({ database, api: server.api, now: () => LATER });
/** What the app does after a finished sync. */
const ensure = (database: HomeHubDatabase) => ensureDefaultCategories(HOUSEHOLD, NOW, database);

describe('FIN-06: default categories on the device', () => {
  beforeEach(() => {
    server = new FakeSyncServer();
    number += 1;
    phoneA = new HomeHubDatabase(`categories-a-${number}`);
    phoneB = new HomeHubDatabase(`categories-b-${number}`);
  });
  afterEach(async () => {
    await phoneA.delete();
    await phoneB.delete();
  });

  it('creates nothing before a download that included the categories', async () => {
    await ensure(phoneA);

    expect(await phoneA.categories.count()).toBe(0);
    expect(await phoneA.outbox.count()).toBe(0);
  });

  it('creates all of them once, with the old generated time', async () => {
    await sync(phoneA);

    await ensure(phoneA);
    await ensure(phoneA);

    const queue = await phoneA.outbox.toArray();
    expect(queue).toHaveLength(DEFAULT_CATEGORIES.length);
    expect(
      queue.every((entry) => entry.record?.client_updated_at === GENERATED_CLIENT_UPDATED_AT),
    ).toBe(true);
    expect(await phoneA.categories.get(MARKET)).toMatchObject({
      name: 'Mercado',
      kind: 'expense',
      sort_order: 0,
      archived_at: null,
    });
  });

  it('two phones creating them at once end with one set and nothing refused', async () => {
    await sync(phoneA);
    await sync(phoneB);
    await ensure(phoneA);
    await ensure(phoneB);

    await sync(phoneA);
    await sync(phoneB);

    expect(server.rows.categories.size).toBe(DEFAULT_CATEGORIES.length);
    expect(await phoneB.categories.count()).toBe(DEFAULT_CATEGORIES.length);
    expect(await phoneB.unsent.count()).toBe(0);
  });

  it('never undoes a rename or an archive made by a member', async () => {
    await sync(phoneA);
    await sync(phoneB);
    await ensure(phoneA);
    await saveRecord('categories', { id: MARKET, name: 'Feira' }, LATER, phoneA);
    await saveRecord('categories', { id: PETS, archived_at: LATER.toISOString() }, LATER, phoneA);
    await sync(phoneA);

    await ensure(phoneB);
    await sync(phoneB);
    await ensure(phoneB);
    await sync(phoneB);

    expect(await phoneB.categories.get(MARKET)).toMatchObject({ name: 'Feira' });
    expect((await phoneB.categories.get(PETS))?.archived_at).toBe(LATER.toISOString());
    expect(server.row('categories', MARKET)).toMatchObject({ name: 'Feira' });
  });

  it('does not create again one the server refused, which would loop forever', async () => {
    await sync(phoneA);
    for (const each of DEFAULT_CATEGORIES) {
      server.failingWrites.add(defaultCategoryId(HOUSEHOLD, each));
    }
    await ensure(phoneA);
    await sync(phoneA);

    await ensure(phoneA);

    expect(await phoneA.outbox.count()).toBe(0);
    expect(await phoneA.unsent.count()).toBe(DEFAULT_CATEGORIES.length);
  });

  it('after signing out, waits for a new download before creating them', async () => {
    await sync(phoneA);
    await clearDeviceForSignOut(phoneA);

    await ensure(phoneA);

    expect(await phoneA.categories.count()).toBe(0);
  });
});
