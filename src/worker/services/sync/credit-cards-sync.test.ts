import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SQL_INJECTION_PAYLOADS } from '../../../../tests/fixtures/attack-payloads';
import {
  accountUpsert,
  cardUpsert,
  counterValue,
  deleteMutation,
  EARLIER,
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

const ACCOUNT = 20;
const OTHER_HOUSEHOLD_ACCOUNT = 22;
const CARD = 40;

/** Applies a batch as a member of a household at the fixed test time. */
function apply(mutations: unknown[], householdId = 'h1', userId = 'u1') {
  return applyMutations(env.DB, { householdId, userId }, mutations, NOW);
}

describe('credit cards in the sync', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember();
    await seedMember({ id: 'u2', householdId: 'h2', email: 'membro-b@example.com' });
    await seedSyncCounter('h1');
    await seedSyncCounter('h2');
    await apply([accountUpsert(1, ACCOUNT)]);
    await apply([accountUpsert(2, OTHER_HOUSEHOLD_ACCOUNT)], 'h2', 'u2');
  });

  it('FIN-11: saves a card with the household and author set by the server, and sends it back', async () => {
    const { results } = await apply([
      cardUpsert(10, CARD, { limit_cents: 500_000, household_id: 'h2' }),
    ]);

    expect(results).toEqual([{ id: id(10), status: 'applied' }]);
    expect(await rowOf('credit_cards', id(CARD))).toMatchObject({
      household_id: 'h1',
      created_by: 'u1',
      name: 'Cartão A',
      closing_day: 10,
      due_day: 20,
      payment_account_id: id(ACCOUNT),
      limit_cents: 500_000,
      color: null,
      sort_order: 0,
      archived_at: null,
    });
    const page = await readChanges(env.DB, 'h1', 0);
    expect(page.changes.credit_cards.map((row) => row.id)).toEqual([id(CARD)]);
  });

  it('FIN-11: the newest edit wins and archiving keeps the card', async () => {
    await apply([cardUpsert(10, CARD, { client_updated_at: LATER })]);

    const stale = await apply([
      cardUpsert(11, CARD, { client_updated_at: EARLIER, name: 'Velho', closing_day: 3 }),
    ]);
    const archive = await apply([
      cardUpsert(12, CARD, { client_updated_at: NOW.toISOString(), archived_at: LATER }),
    ]);

    expect(stale.results[0]).toMatchObject({ status: 'ignored', current: { name: 'Cartão A' } });
    expect(archive.results[0]).toMatchObject({ status: 'applied' });
    expect(await rowOf('credit_cards', id(CARD))).toMatchObject({
      archived_at: LATER,
      deleted_at: null,
      closing_day: 10,
    });
  });

  it('FIN-11: a card is never deleted; the request is ignored and nothing blocks the device', async () => {
    await apply([cardUpsert(10, CARD)]);
    const before = await counterValue('h1');

    const { results } = await apply([deleteMutation(11, 'credit_cards', CARD)]);

    expect(results[0]).toMatchObject({ status: 'ignored', current: { id: id(CARD) } });
    expect(await rowOf('credit_cards', id(CARD))).toMatchObject({ deleted_at: null });
    expect(await counterValue('h1')).toBe(before);
  });

  it('FIN-11: a card can use an account created in the same batch', async () => {
    const { results } = await apply([
      accountUpsert(10, 23),
      cardUpsert(11, CARD, { payment_account_id: id(23) }),
    ]);

    expect(results.map((each) => each.status)).toEqual(['applied', 'applied']);
  });

  it('FIN-11: accepts a card whose payment account the other phone archived meanwhile', async () => {
    await apply([accountUpsert(10, ACCOUNT, { archived_at: LATER, client_updated_at: LATER })]);

    const { results } = await apply([cardUpsert(11, CARD, { client_updated_at: LATER })]);

    expect(results[0]?.status).toBe('applied');
  });

  it.each([
    ['an account of another household', { payment_account_id: id(OTHER_HOUSEHOLD_ACCOUNT) }],
    ['an account that does not exist', { payment_account_id: id(99) }],
  ])(
    'SEG-06: refuses %s as the payment account, without saying it exists',
    async (_label, overrides) => {
      const { results } = await apply([cardUpsert(10, CARD, overrides)]);

      expect(results[0]).toEqual({
        id: id(10),
        status: 'rejected',
        error: { code: 'REFERENCE_NOT_FOUND' },
        current: null,
      });
      expect(await rowOf('credit_cards', id(CARD))).toBeNull();
    },
  );

  it('SEG-06: an edit that points the card to another household’s account leaves it as it was', async () => {
    await apply([cardUpsert(10, CARD, { client_updated_at: '2026-01-01T09:00:00.000Z' })]);

    const { results } = await apply([
      cardUpsert(11, CARD, { payment_account_id: id(OTHER_HOUSEHOLD_ACCOUNT) }),
    ]);

    expect(results[0]?.status).not.toBe('applied');
    expect(await rowOf('credit_cards', id(CARD))).toMatchObject({
      payment_account_id: id(ACCOUNT),
    });
  });

  it("SEG-06: never overwrites or reveals another household's card with the same id", async () => {
    await apply(
      [
        cardUpsert(10, CARD, {
          name: 'Do outro lar',
          payment_account_id: id(OTHER_HOUSEHOLD_ACCOUNT),
        }),
      ],
      'h2',
      'u2',
    );

    const { results } = await apply([
      cardUpsert(11, CARD, { name: 'Invasão' }),
      deleteMutation(12, 'credit_cards', CARD),
    ]);

    expect(results.map((each) => each.status)).toEqual(['rejected', 'ignored']);
    expect(results).toMatchObject([{ current: null }, { current: null }]);
    expect(await rowOf('credit_cards', id(CARD))).toMatchObject({
      household_id: 'h2',
      name: 'Do outro lar',
    });
    expect((await readChanges(env.DB, 'h1', 0)).changes.credit_cards).toEqual([]);
  });

  it.each(SQL_INJECTION_PAYLOADS)('SEG-01: stores %j as plain text', async (payload) => {
    const { results } = await apply([cardUpsert(10, CARD, { name: payload })]);

    expect(results[0]?.status).toBe('applied');
    expect(await rowOf('credit_cards', id(CARD))).toMatchObject({ name: payload.trim() });
  });

  it('SEG-02: refuses an invalid card alone and applies the rest of the batch', async () => {
    const { results } = await apply([
      cardUpsert(10, CARD, { closing_day: 32 }),
      cardUpsert(11, CARD + 1),
    ]);

    expect(results.map((result) => result.status)).toEqual(['rejected', 'applied']);
    expect(await rowOf('credit_cards', id(CARD))).toBeNull();
  });
});
