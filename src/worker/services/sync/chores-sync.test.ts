import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { completionId } from '../../../shared/chores';
import { MAX_ITEM_NAME_LENGTH } from '../../../shared/schemas/sync';
import { SQL_INJECTION_PAYLOADS } from '../../../../tests/fixtures/attack-payloads';
import {
  choreUpsert,
  completionUpsert,
  deleteMutation,
  id,
  LATER,
  NOW,
  rowOf,
  seedSyncCounter,
} from '../../db/sync-test-helpers';
import { applyAllMigrations } from '../../db/test-helpers';
import { resetDatabase, seedMember } from '../../routes/test-helpers';
import { applyMutations } from './apply-mutations';
import { readChanges } from './read-changes';

const PLANTS = 20;
const OTHER_HOUSEHOLD_CHORE = 21;
const DUE = '2026-03-10';
const MUCH_LATER = '2026-01-01T11:30:00.000Z';
const COMPLETION = completionId(id(PLANTS), DUE);

/** Applies a batch as a member of a household at the fixed test time. */
function apply(mutations: unknown[], householdId = 'h1', userId = 'u1') {
  return applyMutations(env.DB, { householdId, userId }, mutations, NOW);
}

/** How many completions the database holds. */
async function completionCount(): Promise<number> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS total FROM chore_completions').first<{
    total: number;
  }>();
  return row?.total ?? -1;
}

describe('chores in the sync', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember();
    await seedMember({ id: 'u2', householdId: 'h2', email: 'membro-b@example.com' });
    await seedSyncCounter('h1');
    await seedSyncCounter('h2');
    await apply([choreUpsert(1, PLANTS, { due_date: DUE, recurrence: 'weekly' })]);
    await apply([choreUpsert(2, OTHER_HOUSEHOLD_CHORE)], 'h2', 'u2');
  });

  it('AF-01: saves a chore of the household and sends it back', async () => {
    expect(await rowOf('chores', id(PLANTS))).toMatchObject({
      household_id: 'h1',
      created_by: 'u1',
      title: 'Regar as plantas',
      due_date: DUE,
      recurrence: 'weekly',
      done_at: null,
    });
    expect((await readChanges(env.DB, 'h1', 0)).changes.chores).toHaveLength(1);
  });

  it('AF-01: an edit changes the title, the date and the repetition', async () => {
    const { results } = await apply([
      choreUpsert(10, PLANTS, { title: 'Regar a horta', client_updated_at: MUCH_LATER }),
    ]);

    expect(results[0]?.status).toBe('applied');
    expect(await rowOf('chores', id(PLANTS))).toMatchObject({
      title: 'Regar a horta',
      due_date: null,
      recurrence: null,
    });
  });

  it('AF-01: deletes a chore and keeps its history', async () => {
    await apply([completionUpsert(10, PLANTS, DUE)]);

    const { results } = await apply([deleteMutation(11, 'chores', PLANTS)]);

    expect(results[0]?.status).toBe('applied');
    expect((await rowOf('chores', id(PLANTS)))?.deleted_at).toBe(
      new Date(NOW.getTime()).toISOString(),
    );
    expect(await rowOf('chore_completions', COMPLETION)).toMatchObject({ deleted_at: null });
  });

  it.each(SQL_INJECTION_PAYLOADS)('SEG-01: stores %j as plain text', async (payload) => {
    const title = payload.trim().slice(0, MAX_ITEM_NAME_LENGTH).trim();

    const { results } = await apply([choreUpsert(10, 70, { title })]);

    expect(results[0]?.status).toBe('applied');
    expect(await rowOf('chores', id(70))).toMatchObject({ title });
  });

  it("SEG-06: never overwrites or reveals another household's chore with the same id", async () => {
    const { results } = await apply([choreUpsert(10, OTHER_HOUSEHOLD_CHORE, { title: 'Minha' })]);

    expect(results).toEqual([{ id: id(10), status: 'ignored', current: null }]);
    expect(await rowOf('chores', id(OTHER_HOUSEHOLD_CHORE))).toMatchObject({
      household_id: 'h2',
      title: 'Regar as plantas',
    });
  });

  it("SEG-06: does not delete another household's chore", async () => {
    await apply([deleteMutation(10, 'chores', OTHER_HOUSEHOLD_CHORE)]);

    expect(await rowOf('chores', id(OTHER_HOUSEHOLD_CHORE))).toMatchObject({ deleted_at: null });
  });

  describe('completions', () => {
    it('AF-04: saves who did which occurrence and sends it back', async () => {
      const { results } = await apply([completionUpsert(10, PLANTS, DUE)]);

      expect(results[0]?.status).toBe('applied');
      expect(await rowOf('chore_completions', COMPLETION)).toMatchObject({
        household_id: 'h1',
        chore_id: id(PLANTS),
        completed_by: 'u1',
        due_date: DUE,
        undone_at: null,
      });
      expect((await readChanges(env.DB, 'h1', 0)).changes.chore_completions).toHaveLength(1);
    });

    it('AF-04: marking, undoing and marking again leaves exactly one completion, which counts', async () => {
      await apply([completionUpsert(10, PLANTS, DUE)]);
      await apply([
        completionUpsert(11, PLANTS, DUE, {
          undone_at: LATER,
          client_updated_at: '2026-01-01T11:10:00.000Z',
        }),
      ]);

      const { results } = await apply([
        completionUpsert(12, PLANTS, DUE, { undone_at: null, client_updated_at: MUCH_LATER }),
      ]);

      expect(results[0]?.status).toBe('applied');
      expect(await completionCount()).toBe(1);
      expect(await rowOf('chore_completions', COMPLETION)).toMatchObject({ undone_at: null });
    });

    it('AF-04: two phones that mark the same occurrence offline make one completion and the same next date', async () => {
      const next = { due_date: '2026-03-17', recurrence: 'weekly' };
      await apply([
        completionUpsert(10, PLANTS, DUE),
        choreUpsert(11, PLANTS, { ...next, client_updated_at: '2026-01-01T11:10:00.000Z' }),
      ]);

      await apply([
        completionUpsert(12, PLANTS, DUE, { client_updated_at: MUCH_LATER }),
        choreUpsert(13, PLANTS, { ...next, client_updated_at: MUCH_LATER }),
      ]);

      expect(await completionCount()).toBe(1);
      expect(await rowOf('chores', id(PLANTS))).toMatchObject(next);
    });

    it('AF-04: accepts a chore created and done offline, in one batch', async () => {
      const { results } = await apply([choreUpsert(10, 30), completionUpsert(11, 30, null)]);

      expect(results.map((each) => each.status)).toEqual(['applied', 'applied']);
    });

    it('AF-04: a completion of a chore the other member deleted is ignored, not refused', async () => {
      await apply([deleteMutation(10, 'chores', PLANTS)]);

      const { results } = await apply([completionUpsert(11, PLANTS, DUE)]);

      expect(results).toEqual([{ id: id(11), status: 'ignored', current: null }]);
      expect(await completionCount()).toBe(0);
    });

    it('AF-04: a completion after its chore was deleted earlier in the same batch is ignored', async () => {
      const { results } = await apply([
        deleteMutation(10, 'chores', PLANTS),
        completionUpsert(11, PLANTS, DUE),
      ]);

      expect(results.map((each) => each.status)).toEqual(['applied', 'ignored']);
      expect(await completionCount()).toBe(0);
    });

    it('AF-04: a completion is never deleted; the request is ignored', async () => {
      await apply([completionUpsert(10, PLANTS, DUE)]);

      const { results } = await apply([
        { id: id(11), table: 'chore_completions', op: 'delete', recordId: COMPLETION },
      ]);

      expect(results[0]).toMatchObject({ status: 'ignored', current: { id: COMPLETION } });
      expect(await rowOf('chore_completions', COMPLETION)).toMatchObject({ deleted_at: null });
    });

    it.each([
      ['a chore of another household', completionUpsert(10, OTHER_HOUSEHOLD_CHORE, DUE)],
      ['a chore that does not exist', completionUpsert(10, 99, DUE)],
      ['a member of another household', completionUpsert(10, PLANTS, DUE, { completed_by: 'u2' })],
      ['a member that does not exist', completionUpsert(10, PLANTS, DUE, { completed_by: 'u9' })],
    ])('SEG-06: refuses %s, without saying it exists', async (_label, mutation) => {
      const { results } = await apply([mutation]);

      expect(results[0]).toEqual({
        id: id(10),
        status: 'rejected',
        error: { code: 'REFERENCE_NOT_FOUND' },
        current: null,
      });
      expect(await completionCount()).toBe(0);
    });
  });
});
