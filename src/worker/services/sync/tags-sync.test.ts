import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MAX_TAG_NAME_LENGTH, tagKey } from '../../../shared/tags';
import { SQL_INJECTION_PAYLOADS } from '../../../../tests/fixtures/attack-payloads';
import {
  accountUpsert,
  categoryUpsert,
  deleteMutation,
  id,
  LATER,
  NOW,
  rowOf,
  seedSyncCounter,
  tagUpsert,
  transactionUpsert,
} from '../../db/sync-test-helpers';
import { applyAllMigrations } from '../../db/test-helpers';
import { resetDatabase, seedMember } from '../../routes/test-helpers';
import { applyMutations } from './apply-mutations';
import { readChanges } from './read-changes';

const ACCOUNT = 20;
const CATEGORY = 30;
const TRIP = 60;
const WORKS = 61;
const OTHER_HOUSEHOLD_TAG = 62;
const TRANSACTION = 50;

/** Applies a batch as a member of a household at the fixed test time. */
function apply(mutations: unknown[], householdId = 'h1', userId = 'u1') {
  return applyMutations(env.DB, { householdId, userId }, mutations, NOW);
}

/** The text a transaction stores in `tag_ids` for the given tag numbers. */
const tagIds = (...numbers: number[]) => JSON.stringify(numbers.map((number) => id(number)));

describe('tags in the sync', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember();
    await seedMember({ id: 'u2', householdId: 'h2', email: 'membro-b@example.com' });
    await seedSyncCounter('h1');
    await seedSyncCounter('h2');
    await apply([
      accountUpsert(1, ACCOUNT),
      categoryUpsert(2, CATEGORY),
      tagUpsert(3, TRIP),
      tagUpsert(4, WORKS, { name: 'Reforma', name_key: 'reforma', color: '#1565c0' }),
    ]);
    await apply([tagUpsert(5, OTHER_HOUSEHOLD_TAG)], 'h2', 'u2');
  });

  it('FIN-07: saves a tag of the household and sends it back', async () => {
    expect(await rowOf('tags', id(TRIP))).toMatchObject({
      household_id: 'h1',
      created_by: 'u1',
      name: 'Viagem',
      name_key: 'viagem',
      color: '#00796b',
      archived_at: null,
    });
    expect((await readChanges(env.DB, 'h1', 0)).changes.tags).toHaveLength(2);
  });

  it('FIN-07: changes the color and the archive date, never the name', async () => {
    const { results } = await apply([
      tagUpsert(10, TRIP, {
        name: 'Outro nome',
        name_key: 'outro nome',
        color: '#c2185b',
        archived_at: LATER,
        client_updated_at: '2026-01-01T11:30:00.000Z',
      }),
    ]);

    expect(results[0]?.status).toBe('applied');
    expect(await rowOf('tags', id(TRIP))).toMatchObject({
      name: 'Viagem',
      name_key: 'viagem',
      color: '#c2185b',
      archived_at: LATER,
    });
  });

  it.each(['VIAGEM', 'Viágem'])(
    'FIN-07: a correction of case or accents, which keeps the key, changes the name to %s',
    async (name) => {
      const { results } = await apply([
        tagUpsert(10, TRIP, { name, client_updated_at: '2026-01-01T11:30:00.000Z' }),
      ]);

      expect(results[0]?.status).toBe('applied');
      expect(await rowOf('tags', id(TRIP))).toMatchObject({ name, name_key: 'viagem' });
    },
  );

  it("SEG-06: a correction of the name never reaches another household's tag", async () => {
    await apply([tagUpsert(10, OTHER_HOUSEHOLD_TAG, { name: 'VIAGEM', client_updated_at: LATER })]);

    expect(await rowOf('tags', id(OTHER_HOUSEHOLD_TAG))).toMatchObject({ name: 'Viagem' });
  });

  it('FIN-07: typing an archived tag again brings it back with the same id', async () => {
    await apply([tagUpsert(10, TRIP, { archived_at: LATER, client_updated_at: LATER })]);

    const { results } = await apply([
      tagUpsert(11, TRIP, { archived_at: null, client_updated_at: '2026-01-01T11:30:00.000Z' }),
    ]);

    expect(results[0]?.status).toBe('applied');
    expect(await rowOf('tags', id(TRIP))).toMatchObject({ archived_at: null });
  });

  it('FIN-07: the second phone that creates the same tag offline changes nothing that matters', async () => {
    const { results } = await apply([tagUpsert(10, TRIP, { client_updated_at: LATER })]);

    expect(results[0]?.status).toBe('ignored');
    expect(await rowOf('tags', id(TRIP))).toMatchObject({ name: 'Viagem', archived_at: null });
  });

  it('FIN-07: a tag is never deleted; the request is ignored', async () => {
    const { results } = await apply([deleteMutation(10, 'tags', TRIP)]);

    expect(results[0]).toMatchObject({ status: 'ignored', current: { id: id(TRIP) } });
    expect(await rowOf('tags', id(TRIP))).toMatchObject({ deleted_at: null });
  });

  it.each(SQL_INJECTION_PAYLOADS)('SEG-01: stores %j as plain text', async (payload) => {
    const name = payload.trim().slice(0, MAX_TAG_NAME_LENGTH).trim();

    const { results } = await apply([tagUpsert(10, 70, { name, name_key: tagKey(name) })]);

    expect(results[0]?.status).toBe('applied');
    expect(await rowOf('tags', id(70))).toMatchObject({ name });
  });

  it("SEG-06: never overwrites or reveals another household's tag with the same id", async () => {
    const { results } = await apply([tagUpsert(10, OTHER_HOUSEHOLD_TAG, { color: '#c62828' })]);

    expect(results).toEqual([{ id: id(10), status: 'ignored', current: null }]);
    expect(await rowOf('tags', id(OTHER_HOUSEHOLD_TAG))).toMatchObject({
      household_id: 'h2',
      color: '#00796b',
    });
  });

  describe('tag_ids of a transaction', () => {
    it('FIN-07: saves a transaction with the tags of the household', async () => {
      const { results } = await apply([
        transactionUpsert(10, TRANSACTION, { tag_ids: tagIds(TRIP, WORKS) }),
      ]);

      expect(results[0]?.status).toBe('applied');
      expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({
        tag_ids: tagIds(TRIP, WORKS),
      });
    });

    it('FIN-07: accepts a tag created earlier in the same batch', async () => {
      const { results } = await apply([
        tagUpsert(10, 71, { name: 'Natal', name_key: 'natal' }),
        transactionUpsert(11, TRANSACTION, { tag_ids: tagIds(71) }),
      ]);

      expect(results.map((each) => each.status)).toEqual(['applied', 'applied']);
    });

    it('FIN-07: still accepts an archived tag, which the other phone may have archived meanwhile', async () => {
      await apply([tagUpsert(10, TRIP, { archived_at: LATER, client_updated_at: LATER })]);

      const { results } = await apply([
        transactionUpsert(11, TRANSACTION, { tag_ids: tagIds(TRIP) }),
      ]);

      expect(results[0]?.status).toBe('applied');
    });

    it.each([
      ['a tag of another household', tagIds(OTHER_HOUSEHOLD_TAG)],
      ['one tag of another household among good ones', tagIds(TRIP, OTHER_HOUSEHOLD_TAG)],
      ['a tag that does not exist', tagIds(99)],
    ])('SEG-06: refuses %s, without saying it exists', async (_label, tag_ids) => {
      const { results } = await apply([transactionUpsert(10, TRANSACTION, { tag_ids })]);

      expect(results[0]).toEqual({
        id: id(10),
        status: 'rejected',
        error: { code: 'REFERENCE_NOT_FOUND' },
        current: null,
      });
      expect(await rowOf('transactions', id(TRANSACTION))).toBeNull();
    });

    it('SEG-06: an edit that cites another household’s tag leaves the record as it was', async () => {
      await apply([
        transactionUpsert(10, TRANSACTION, {
          tag_ids: tagIds(TRIP),
          client_updated_at: '2026-01-01T09:00:00.000Z',
        }),
      ]);

      const { results } = await apply([
        transactionUpsert(11, TRANSACTION, { tag_ids: tagIds(OTHER_HOUSEHOLD_TAG) }),
      ]);

      expect(results[0]?.status).not.toBe('applied');
      expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({
        tag_ids: tagIds(TRIP),
      });
    });
  });
});
