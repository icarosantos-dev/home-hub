import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyAllMigrations } from '../../db/test-helpers';
import {
  countingDatabase,
  id,
  insertItem,
  insertList,
  seedSyncCounter,
} from '../../db/sync-test-helpers';
import { resetDatabase, seedMember } from '../../routes/test-helpers';
import { ApiError } from '../../errors';
import { readChanges, type ChangesPage } from './read-changes';

/** Ids of every row of a page, lists first. */
function idsOf(page: ChangesPage): string[] {
  return [...page.changes.shopping_lists, ...page.changes.shopping_items].map((row) => row.id);
}

/** Reads every page like the client does and returns them all. */
async function readAllPages(since: number, pageSize: number): Promise<ChangesPage[]> {
  const pages: ChangesPage[] = [];
  let cursor = since;
  for (;;) {
    const page = await readChanges(env.DB, 'h1', cursor, { pageSize: pageSize });
    pages.push(page);
    if (!page.hasMore) return pages;
    cursor = page.cursor;
    if (pages.length > 50) throw new Error('the pages never end');
  }
}

describe('readChanges', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember();
    await seedMember({ id: 'u2', householdId: 'h2', email: 'membro-b@example.com' });
    await seedSyncCounter('h1', 10, 'epoca-7');
    await seedSyncCounter('h2', 10);
  });

  it('SYNC-01: returns what changed after the cursor, deleted rows included, with the new cursor and the epoch', async () => {
    await insertList({ id: id(1), serverSeq: 1 });
    await insertList({ id: id(2), serverSeq: 4, deletedAt: '2026-01-01T09:00:00.000Z' });
    await insertItem({ id: id(3), listId: id(1), serverSeq: 6 });

    const page = await readChanges(env.DB, 'h1', 1);

    expect(idsOf(page)).toEqual([id(2), id(3)]);
    expect(page.changes.shopping_lists[0]).toMatchObject({
      deleted_at: '2026-01-01T09:00:00.000Z',
    });
    expect(page).toMatchObject({ cursor: 10, epoch: 'epoca-7', hasMore: false });
  });

  it('SEG-06: never returns rows of another household', async () => {
    await insertList({ id: id(1), serverSeq: 1 });
    await insertList({ id: id(2), householdId: 'h2', serverSeq: 2 });
    await insertItem({ id: id(3), householdId: 'h2', listId: id(2), serverSeq: 3 });

    const page = await readChanges(env.DB, 'h1', 0);

    expect(idsOf(page)).toEqual([id(1)]);
  });

  it('SYNC-01: with nothing new it keeps the cursor at the counter and has no more pages', async () => {
    const page = await readChanges(env.DB, 'h1', 10);

    expect(page).toEqual({
      cursor: 10,
      epoch: 'epoca-7',
      changes: {
        shopping_lists: [],
        shopping_items: [],
        accounts: [],
        categories: [],
        credit_cards: [],
        tags: [],
        recurring_rules: [],
        transactions: [],
        chores: [],
        chore_completions: [],
      },
      hasMore: false,
    });
  });

  it('SYNC-01: a cursor ahead of the counter asks for a full resync (409 RESYNC_REQUIRED)', async () => {
    const error = await readChanges(env.DB, 'h1', 11).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: 'RESYNC_REQUIRED' });
  });

  it('SYNC-01: a new household without a counter row is an error, not an empty sync', async () => {
    await expect(readChanges(env.DB, 'h-sem-contador', 0)).rejects.toThrow();
  });

  it('SYNC-01: an initial load with large gaps in the numbering takes at most ceil(N / page) + 1 pages', async () => {
    await insertList({ id: id(1), serverSeq: 1000 });
    for (let index = 0; index < 6; index += 1) {
      await insertItem({ id: id(10 + index), listId: id(1), serverSeq: 2000 + index * 1000 });
    }
    await seedSyncCounter('h1', 50_000, 'epoca-7');

    const pages = await readAllPages(0, 3);

    const everyId = pages.flatMap(idsOf);
    expect(everyId).toHaveLength(7);
    expect(new Set(everyId).size).toBe(7);
    expect(pages.length).toBeLessThanOrEqual(Math.ceil(7 / 3) + 1);
    expect(pages.at(-1)?.cursor).toBe(50_000);
  });

  it('SYNC-01: with one full table and another not, no row is skipped or repeated', async () => {
    await insertList({ id: id(1), serverSeq: 1 });
    await insertList({ id: id(2), serverSeq: 50 });
    for (let index = 0; index < 5; index += 1) {
      await insertItem({ id: id(10 + index), listId: id(1), serverSeq: 2 + index });
    }

    const pages = await readAllPages(0, 5);

    expect(pages[0]?.hasMore).toBe(true);
    expect(pages[0]?.cursor).toBe(6);
    expect(idsOf(pages[0] as ChangesPage)).not.toContain(id(2));
    const everyId = pages.flatMap(idsOf);
    expect(everyId.sort()).toEqual([id(1), id(2), id(10), id(11), id(12), id(13), id(14)].sort());
  });

  it('SYNC-01: pages are ordered by sequence number', async () => {
    await insertList({ id: id(1), serverSeq: 3 });
    await insertList({ id: id(2), serverSeq: 1 });
    await insertList({ id: id(3), serverSeq: 2 });

    const page = await readChanges(env.DB, 'h1', 0);

    expect(page.changes.shopping_lists.map((row) => row.id)).toEqual([id(2), id(3), id(1)]);
  });

  it('SYNC-01: a page costs a single batch', async () => {
    const { db, count } = countingDatabase(env.DB);

    await readChanges(db, 'h1', 0);

    expect(count()).toBe(1);
  });
});
