import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SQL_INJECTION_PAYLOADS } from '../../../../tests/fixtures/attack-payloads';
import { applyAllMigrations } from '../../db/test-helpers';
import {
  categoryUpsert,
  deleteMutation,
  id,
  LATER,
  NOW,
  rowOf,
  seedSyncCounter,
} from '../../db/sync-test-helpers';
import { resetDatabase, seedMember } from '../../routes/test-helpers';
import { applyMutations } from './apply-mutations';
import { readChanges } from './read-changes';

/** Applies a batch as a member of a household at the fixed test time. */
function apply(mutations: unknown[], householdId = 'h1', userId = 'u1') {
  return applyMutations(env.DB, { householdId, userId }, mutations, NOW);
}

describe('categories in the sync', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember();
    await seedMember({ id: 'u2', householdId: 'h2', email: 'membro-b@example.com' });
    await seedSyncCounter('h1');
    await seedSyncCounter('h2');
  });

  it('FIN-06: saves a category of the household and sends it back', async () => {
    const { results } = await apply([categoryUpsert(1, 10)]);

    expect(results).toEqual([{ id: id(1), status: 'applied' }]);
    expect(await rowOf('categories', id(10))).toMatchObject({
      household_id: 'h1',
      created_by: 'u1',
      name: 'Mercado',
      kind: 'expense',
      icon: 'market',
      color: '#00796b',
      sort_order: 0,
      archived_at: null,
    });
    expect((await readChanges(env.DB, 'h1', 0)).changes.categories).toHaveLength(1);
  });

  it('FIN-06: changes name, icon, color and archive date, but never the kind', async () => {
    await apply([categoryUpsert(1, 10, { client_updated_at: '2026-01-01T09:00:00.000Z' })]);

    await apply([
      categoryUpsert(2, 10, {
        name: 'Feira',
        icon: 'shopping',
        color: '#1565c0',
        kind: 'income',
        archived_at: LATER,
      }),
    ]);

    expect(await rowOf('categories', id(10))).toMatchObject({
      name: 'Feira',
      icon: 'shopping',
      color: '#1565c0',
      kind: 'expense',
      archived_at: LATER,
    });
  });

  it('FIN-06: a category is never deleted; the request is ignored', async () => {
    await apply([categoryUpsert(1, 10)]);

    const { results } = await apply([deleteMutation(2, 'categories', 10)]);

    expect(results[0]).toMatchObject({ status: 'ignored', current: { id: id(10) } });
    expect(await rowOf('categories', id(10))).toMatchObject({ deleted_at: null });
  });

  it.each(SQL_INJECTION_PAYLOADS)('SEG-01: stores %j as plain text', async (payload) => {
    const { results } = await apply([categoryUpsert(1, 10, { name: payload })]);

    expect(results[0]?.status).toBe('applied');
    expect(await rowOf('categories', id(10))).toMatchObject({ name: payload.trim() });
  });

  it("SEG-06: never overwrites or reveals another household's category", async () => {
    await apply([categoryUpsert(1, 10)], 'h2', 'u2');

    const { results } = await apply([categoryUpsert(2, 10, { name: 'Invasão' })]);

    expect(results).toEqual([{ id: id(2), status: 'ignored', current: null }]);
    expect(await rowOf('categories', id(10))).toMatchObject({
      household_id: 'h2',
      name: 'Mercado',
    });
    expect((await readChanges(env.DB, 'h1', 0)).changes.categories).toEqual([]);
  });
});
