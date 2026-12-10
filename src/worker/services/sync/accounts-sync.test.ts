import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SQL_INJECTION_PAYLOADS } from '../../../../tests/fixtures/attack-payloads';
import { applyAllMigrations } from '../../db/test-helpers';
import {
  accountUpsert,
  counterValue,
  deleteMutation,
  EARLIER,
  id,
  insertAccount,
  LATER,
  NOW,
  rowOf,
  seedSyncCounter,
} from '../../db/sync-test-helpers';
import { resetDatabase, seedMember } from '../../routes/test-helpers';
import { applyMutations } from './apply-mutations';
import { readChanges } from './read-changes';

/** Applies a batch as member A of household h1 at the fixed test time. */
function apply(mutations: unknown[]) {
  return applyMutations(env.DB, { householdId: 'h1', userId: 'u1' }, mutations, NOW);
}

describe('accounts in the sync', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember();
    await seedMember({ id: 'u2', householdId: 'h2', email: 'membro-b@example.com' });
    await seedSyncCounter('h1');
    await seedSyncCounter('h2');
  });

  it('FIN-01: saves an account with the household and author set by the server, and sends it back', async () => {
    const { results } = await apply([
      accountUpsert(1, 10, { opening_balance_cents: -2550, household_id: 'h2' }),
    ]);

    expect(results).toEqual([{ id: id(1), status: 'applied' }]);
    expect(await rowOf('accounts', id(10))).toMatchObject({
      household_id: 'h1',
      created_by: 'u1',
      name: 'Carteira',
      type: 'wallet',
      opening_balance_cents: -2550,
      opening_date: '2026-01-01',
      color: null,
      sort_order: 0,
      archived_at: null,
      server_seq: 1,
    });
    const page = await readChanges(env.DB, 'h1', 0);
    expect(page.changes.accounts.map((row) => row.id)).toEqual([id(10)]);
  });

  it('FIN-01: the newest edit wins and archiving keeps the account', async () => {
    await apply([accountUpsert(1, 10, { client_updated_at: LATER })]);

    const stale = await apply([
      accountUpsert(2, 10, { client_updated_at: EARLIER, name: 'Velha' }),
    ]);
    const archive = await apply([
      accountUpsert(3, 10, { client_updated_at: NOW.toISOString(), archived_at: LATER }),
    ]);

    expect(stale.results[0]).toMatchObject({ status: 'ignored', current: { name: 'Carteira' } });
    expect(archive.results[0]).toMatchObject({ status: 'applied' });
    expect(await rowOf('accounts', id(10))).toMatchObject({
      archived_at: LATER,
      deleted_at: null,
    });
  });

  it('FIN-01: an account is never deleted; the request is ignored and nothing blocks the device', async () => {
    await insertAccount({ id: id(10), serverSeq: 1 });

    const { results } = await apply([deleteMutation(1, 'accounts', 10)]);

    expect(results[0]).toMatchObject({ status: 'ignored', current: { id: id(10) } });
    expect(await rowOf('accounts', id(10))).toMatchObject({ deleted_at: null, server_seq: 1 });
    expect(await counterValue('h1')).toBe(0);
  });

  it("SEG-06: never overwrites or reveals another household's account", async () => {
    await insertAccount({ id: id(10), householdId: 'h2', name: 'Do outro lar' });

    const { results } = await apply([
      accountUpsert(1, 10, { name: 'Invasão' }),
      deleteMutation(2, 'accounts', 10),
    ]);

    expect(results).toEqual([
      { id: id(1), status: 'ignored', current: null },
      { id: id(2), status: 'ignored', current: null },
    ]);
    expect(await rowOf('accounts', id(10))).toMatchObject({
      household_id: 'h2',
      name: 'Do outro lar',
      deleted_at: null,
    });
    expect((await readChanges(env.DB, 'h1', 0)).changes.accounts).toEqual([]);
  });

  it.each(SQL_INJECTION_PAYLOADS)('SEG-01: stores %j as plain text', async (payload) => {
    const { results } = await apply([accountUpsert(1, 10, { name: payload })]);

    expect(results[0]?.status).toBe('applied');
    expect(await rowOf('accounts', id(10))).toMatchObject({ name: payload.trim() });
  });

  it('SEG-02: refuses an invalid account alone and applies the rest of the batch', async () => {
    const { results } = await apply([
      accountUpsert(1, 10, { opening_balance_cents: 1.5 }),
      accountUpsert(2, 11),
    ]);

    expect(results.map((result) => result.status)).toEqual(['rejected', 'applied']);
    expect(await rowOf('accounts', id(10))).toBeNull();
  });
});
