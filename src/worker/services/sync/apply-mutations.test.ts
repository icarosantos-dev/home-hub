import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyAllMigrations } from '../../db/test-helpers';
import {
  counterValue,
  countingDatabase,
  deleteMutation,
  EARLIER,
  id,
  insertItem,
  insertList,
  installFailingItemTrigger,
  itemUpsert,
  LATER,
  listUpsert,
  NOW,
  rowOf,
  seedSyncCounter,
} from '../../db/sync-test-helpers';
import { resetDatabase, seedMember } from '../../routes/test-helpers';
import { applyMutations } from './apply-mutations';

const MEMBER_A = { householdId: 'h1', userId: 'u1' };

/** Applies a batch as member A of household h1 at the fixed test time. */
function apply(mutations: unknown[], db: D1Database = env.DB) {
  return applyMutations(db, MEMBER_A, mutations, NOW);
}

/** Statuses of a result list, in order. */
function statuses(results: { status: string }[]): string[] {
  return results.map((result) => result.status);
}

describe('applyMutations', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember();
    await seedMember({ id: 'u2', householdId: 'h2', email: 'membro-b@example.com' });
    await seedSyncCounter('h1');
    await seedSyncCounter('h2');
    await installFailingItemTrigger();
  });

  it('SYNC-01: applies a new record with the household, author and sequence set by the server', async () => {
    const { results, epoch } = await apply([listUpsert(1, 10)]);

    expect(results).toEqual([{ id: id(1), status: 'applied' }]);
    expect(epoch).toBe('epoca-1');
    expect(await rowOf('shopping_lists', id(10))).toMatchObject({
      household_id: 'h1',
      created_by: 'u1',
      updated_by: 'u1',
      server_seq: 1,
      name: 'Feira',
      deleted_at: null,
      updated_at: NOW.toISOString(),
    });
    expect(await counterValue('h1')).toBe(1);
  });

  it('SEG-06: ignores a household, author or sequence sent by the client', async () => {
    await apply([
      listUpsert(1, 10, {
        household_id: 'h2',
        created_by: 'u2',
        server_seq: 999,
        updated_by: 'u2',
      }),
    ]);

    expect(await rowOf('shopping_lists', id(10))).toMatchObject({
      household_id: 'h1',
      created_by: 'u1',
      updated_by: 'u1',
      server_seq: 1,
    });
  });

  it('SYNC-01: a resend of the same mutation is ignored and answers with the stored record', async () => {
    await apply([listUpsert(1, 10)]);

    const { results } = await apply([listUpsert(2, 10)]);

    expect(results[0]).toMatchObject({ status: 'ignored', current: { id: id(10), name: 'Feira' } });
  });

  it('SYNC-01: the most recent edit wins and an old edit sent late is ignored', async () => {
    await apply([listUpsert(1, 10, { client_updated_at: LATER, name: 'Nova' })]);

    const old = await apply([listUpsert(2, 10, { client_updated_at: EARLIER, name: 'Velha' })]);
    expect(old.results[0]).toMatchObject({ status: 'ignored', current: { name: 'Nova' } });

    const newer = await apply([
      listUpsert(3, 10, { client_updated_at: '2026-01-01T11:30:00.000Z', name: 'Mais nova' }),
    ]);
    expect(newer.results[0]?.status).toBe('applied');
    expect(await rowOf('shopping_lists', id(10))).toMatchObject({ name: 'Mais nova' });
  });

  it('SYNC-01: an edit never changes who created the record or the kind of a list', async () => {
    await apply([listUpsert(1, 10)]);

    await apply([
      listUpsert(2, 10, {
        client_updated_at: '2026-01-01T11:30:00.000Z',
        kind: 'fixed',
        fixed_key: 'market',
        created_at: '2020-01-01T00:00:00.000Z',
      }),
    ]);

    expect(await rowOf('shopping_lists', id(10))).toMatchObject({
      kind: 'custom',
      fixed_key: null,
      created_at: EARLIER,
    });
  });

  it('SYNC-01: a record deleted on the server stays deleted: an upsert is ignored', async () => {
    await insertList({ id: id(10), deletedAt: EARLIER, serverSeq: 3 });

    const { results } = await apply([listUpsert(1, 10, { name: 'Volta' })]);

    expect(results[0]).toMatchObject({ status: 'ignored', current: { deleted_at: EARLIER } });
    expect(await rowOf('shopping_lists', id(10))).toMatchObject({ name: 'Lista' });
  });

  it('SYNC-01: a future client time is stored as the server time, never refused', async () => {
    const { results } = await apply([
      listUpsert(1, 10, { client_updated_at: '2030-01-01T00:00:00.000Z' }),
    ]);

    expect(results[0]?.status).toBe('applied');
    expect(await rowOf('shopping_lists', id(10))).toMatchObject({
      client_updated_at: NOW.toISOString(),
    });
  });

  it('SYNC-01: two edits of one record in the same batch from a clock far ahead are both applied, the last one wins', async () => {
    await insertList({ id: id(10), serverSeq: 1 });

    const { results } = await apply([
      listUpsert(1, 10, { client_updated_at: '2030-01-01T00:00:00.000Z', name: 'Primeira' }),
      listUpsert(2, 10, { client_updated_at: '2030-01-01T00:00:01.000Z', name: 'Segunda' }),
    ]);

    expect(statuses(results)).toEqual(['applied', 'applied']);
    expect(await rowOf('shopping_lists', id(10))).toMatchObject({ name: 'Segunda' });
  });

  it('SYNC-01: a fixed list and 3 items created offline in one batch are all applied', async () => {
    const { results } = await apply([
      listUpsert(1, 10, { kind: 'fixed', fixed_key: 'market', name: 'Mercado' }),
      itemUpsert(2, 20, 10, { name: 'Arroz' }),
      itemUpsert(3, 21, 10, { name: 'Feijão', name_key: 'feijao' }),
      itemUpsert(4, 22, 10, { name: 'Leite', name_key: 'leite' }),
    ]);

    expect(statuses(results)).toEqual(['applied', 'applied', 'applied', 'applied']);
    expect(await counterValue('h1')).toBe(4);
  });

  it('SYNC-01: an item added to a list the other member deleted is ignored, not rejected', async () => {
    await insertList({ id: id(10), deletedAt: EARLIER, serverSeq: 3 });

    const { results } = await apply([itemUpsert(1, 20, 10)]);

    expect(results).toEqual([{ id: id(1), status: 'ignored', current: null }]);
    expect(await rowOf('shopping_items', id(20))).toBeNull();
  });

  it('SYNC-01: an item whose list was deleted earlier in the same batch is ignored', async () => {
    await insertList({ id: id(10) });

    const { results } = await apply([
      deleteMutation(1, 'shopping_lists', 10),
      itemUpsert(2, 20, 10),
    ]);

    expect(statuses(results)).toEqual(['applied', 'ignored']);
  });

  it('SEG-06: an item that points to a list of another household or to none is rejected', async () => {
    await insertList({ id: id(10), householdId: 'h2' });

    const { results } = await apply([itemUpsert(1, 20, 10), itemUpsert(2, 21, 11)]);

    expect(results).toEqual([
      { id: id(1), status: 'rejected', error: { code: 'REFERENCE_NOT_FOUND' }, current: null },
      { id: id(2), status: 'rejected', error: { code: 'REFERENCE_NOT_FOUND' }, current: null },
    ]);
    expect(await rowOf('shopping_items', id(20))).toBeNull();
  });

  it('SEG-06: an item checked by a user that is not in the household is rejected', async () => {
    await insertList({ id: id(10) });

    const { results } = await apply([
      itemUpsert(1, 20, 10, { checked_by: 'u2', checked_at: LATER }),
      itemUpsert(2, 21, 10, { checked_by: 'u1', checked_at: LATER }),
    ]);

    expect(statuses(results)).toEqual(['rejected', 'applied']);
    expect(await rowOf('shopping_items', id(20))).toBeNull();
  });

  it('SEG-02: an invalid mutation is rejected alone and the error never repeats its data', async () => {
    const { results } = await apply([
      listUpsert(1, 10),
      listUpsert(2, 11, { name: 'Segredo do lar   ', kind: 'weird' }),
      itemUpsert(3, 20, 10),
    ]);

    expect(statuses(results)).toEqual(['applied', 'rejected', 'applied']);
    expect(results[1]).toMatchObject({ error: { code: 'VALIDATION_ERROR' }, current: null });
    expect(JSON.stringify(results[1])).not.toContain('Segredo');
  });

  it('SYNC-01: an invalid edit of an existing record answers with the stored version', async () => {
    await insertList({ id: id(10), name: 'Guardada' });

    const { results } = await apply([listUpsert(1, 10, { name: '' })]);

    expect(results[0]).toMatchObject({ status: 'rejected', current: { name: 'Guardada' } });
  });

  it('SYNC-01: a batch of 10 with one database failure in the middle gives 9 normal results and 1 rejected', async () => {
    await apply([listUpsert(100, 10)]);
    const mutations = Array.from({ length: 10 }, (_, index) =>
      itemUpsert(index + 1, 20 + index, 10, index === 4 ? { name: 'Explode' } : {}),
    );

    const { results } = await apply(mutations);

    expect(statuses(results)).toEqual([
      ...Array<string>(4).fill('applied'),
      'rejected',
      ...Array<string>(5).fill('applied'),
    ]);
    expect(results[4]).toMatchObject({ error: { code: 'WRITE_FAILED' } });
    expect(await rowOf('shopping_items', id(24))).toBeNull();
    expect(await rowOf('shopping_items', id(25))).not.toBeNull();
  });

  it('SYNC-01: a delete marks the record deleted with a new sequence number', async () => {
    await insertList({ id: id(10), serverSeq: 1 });
    await seedSyncCounter('h1', 5);

    const { results } = await apply([deleteMutation(1, 'shopping_lists', 10)]);

    expect(results).toEqual([{ id: id(1), status: 'applied' }]);
    expect(await rowOf('shopping_lists', id(10))).toMatchObject({
      deleted_at: NOW.toISOString(),
      server_seq: 6,
      updated_by: 'u1',
    });
  });

  it('SEG-06: deleting an id of another household or one that does not exist changes nothing', async () => {
    await insertList({ id: id(10), householdId: 'h2' });

    const { results } = await apply([
      deleteMutation(1, 'shopping_lists', 10),
      deleteMutation(2, 'shopping_lists', 11),
    ]);

    expect(results).toEqual([
      { id: id(1), status: 'ignored', current: null },
      { id: id(2), status: 'ignored', current: null },
    ]);
    expect(await rowOf('shopping_lists', id(10))).toMatchObject({ deleted_at: null });
  });

  it('SEG-06: an upsert with the id of a record of another household changes nothing', async () => {
    await insertList({ id: id(10), householdId: 'h2', name: 'Do outro lar' });

    const { results } = await apply([listUpsert(1, 10, { name: 'Invasão' })]);

    expect(results).toEqual([{ id: id(1), status: 'ignored', current: null }]);
    expect(await rowOf('shopping_lists', id(10))).toMatchObject({
      household_id: 'h2',
      name: 'Do outro lar',
    });
  });

  it('COMP-01: a fixed list can be neither renamed nor deleted', async () => {
    await insertList({ id: id(10), kind: 'fixed', fixedKey: 'market', name: 'Mercado' });

    const renamed = await apply([
      listUpsert(1, 10, { kind: 'fixed', fixed_key: 'market', name: 'Outro' }),
    ]);
    const deleted = await apply([deleteMutation(2, 'shopping_lists', 10)]);

    expect(statuses(renamed.results)).toEqual(['ignored']);
    expect(statuses(deleted.results)).toEqual(['ignored']);
    expect(await rowOf('shopping_lists', id(10))).toMatchObject({
      name: 'Mercado',
      deleted_at: null,
    });
  });

  it('SYNC-01: a duplicate creation of a fixed list is ignored, so two devices never make two', async () => {
    const fixed = (mutation: number) =>
      listUpsert(mutation, 10, {
        kind: 'fixed',
        fixed_key: 'market',
        name: 'Mercado',
        client_updated_at: '1970-01-01T00:00:00.000Z',
      });

    const first = await apply([fixed(1)]);
    const second = await apply([fixed(2)]);

    expect(statuses(first.results)).toEqual(['applied']);
    expect(statuses(second.results)).toEqual(['ignored']);
  });

  it('SYNC-01: deleting a custom list deletes its items too, each with its own sequence number', async () => {
    await insertList({ id: id(10), serverSeq: 1 });
    await insertItem({ id: id(20), listId: id(10), serverSeq: 2 });
    await insertItem({ id: id(21), listId: id(10), serverSeq: 3 });
    await insertItem({ id: id(22), listId: id(10), serverSeq: 4, deletedAt: EARLIER });
    await insertList({ id: id(11), serverSeq: 5 });
    await insertItem({ id: id(23), listId: id(11), serverSeq: 6 });
    await seedSyncCounter('h1', 10);

    await apply([deleteMutation(1, 'shopping_lists', 10)]);

    const list = await rowOf('shopping_lists', id(10));
    const itemA = await rowOf('shopping_items', id(20));
    const itemB = await rowOf('shopping_items', id(21));
    expect(list).toMatchObject({ deleted_at: NOW.toISOString(), server_seq: 11 });
    expect(itemA).toMatchObject({ deleted_at: NOW.toISOString(), updated_by: 'u1' });
    expect(itemB).toMatchObject({ deleted_at: NOW.toISOString() });
    const seqs = [list?.server_seq, itemA?.server_seq, itemB?.server_seq];
    expect(new Set(seqs).size).toBe(3);
    expect(Math.max(...(seqs as number[]))).toBe(await counterValue('h1'));
    expect(await rowOf('shopping_items', id(22))).toMatchObject({
      deleted_at: EARLIER,
      server_seq: 4,
    });
    expect(await rowOf('shopping_items', id(23))).toMatchObject({
      deleted_at: null,
      server_seq: 6,
    });
  });

  it('SYNC-01: sequence numbers never repeat, even with concurrent batches', async () => {
    const batches = Array.from({ length: 6 }, (_, batch) =>
      apply([
        listUpsert(batch * 10 + 1, batch * 10 + 100),
        listUpsert(batch * 10 + 2, batch * 10 + 101),
      ]),
    );

    await Promise.all(batches);

    const rows = await env.DB.prepare('SELECT server_seq FROM shopping_lists').all<{
      server_seq: number;
    }>();
    const seqs = rows.results.map((row) => row.server_seq);
    expect(seqs).toHaveLength(12);
    expect(new Set(seqs).size).toBe(12);
    expect(Math.max(...seqs)).toBe(await counterValue('h1'));
  });

  it('SYNC-01: a batch of 10 uses far fewer than the 50 queries of the free plan, even when it must retry one by one', async () => {
    await apply([listUpsert(100, 10)]);
    const mutations = Array.from({ length: 10 }, (_, index) =>
      itemUpsert(index + 1, 20 + index, 10, index === 4 ? { name: 'Explode' } : {}),
    );
    const { db, count } = countingDatabase(env.DB);

    await apply(mutations, db);

    expect(count()).toBeLessThanOrEqual(25);
  });

  it('SYNC-01: a clean batch of 10 takes about 5 queries', async () => {
    await apply([listUpsert(100, 10)]);
    const { db, count } = countingDatabase(env.DB);

    await apply(
      Array.from({ length: 10 }, (_, index) => itemUpsert(index + 1, 20 + index, 10)),
      db,
    );

    expect(count()).toBeLessThanOrEqual(6);
  });
});
