import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SQL_INJECTION_PAYLOADS } from '../../../../tests/fixtures/attack-payloads';
import { occurrenceId } from '../../../shared/recurring';
import { GENERATED_CLIENT_UPDATED_AT } from '../../../shared/sync-clock';
import {
  accountUpsert,
  cardUpsert,
  categoryUpsert,
  deleteMutation,
  EARLIER,
  id,
  LATER,
  NOW,
  rowOf,
  ruleUpsert,
  seedSyncCounter,
  transactionUpsert,
} from '../../db/sync-test-helpers';
import { applyAllMigrations } from '../../db/test-helpers';
import { resetDatabase, seedMember } from '../../routes/test-helpers';
import { applyMutations } from './apply-mutations';
import { readChanges } from './read-changes';

const ACCOUNT = 20;
const OTHER_HOUSEHOLD_ACCOUNT = 22;
const EXPENSE_CATEGORY = 30;
const INCOME_CATEGORY = 31;
const OTHER_HOUSEHOLD_CATEGORY = 32;
const OTHER_HOUSEHOLD_CARD = 41;
const RULE = 70;
const OTHER_HOUSEHOLD_RULE = 71;
const UNKNOWN_TAG = 99;

/** Applies a batch as a member of a household at the fixed test time. */
function apply(mutations: unknown[], householdId = 'h1', userId = 'u1') {
  return applyMutations(env.DB, { householdId, userId }, mutations, NOW);
}

/** The id of the occurrence of the household's rule in March. */
const MARCH = occurrenceId(id(RULE), '2026-03');

/** An upsert of the occurrence of March of the rule, as a phone generates it, with whatever a case changes. */
function occurrence(mutationNumber: number, overrides: Record<string, unknown> = {}) {
  return transactionUpsert(mutationNumber, 1, {
    id: MARCH,
    client_updated_at: GENERATED_CLIENT_UPDATED_AT,
    date: '2026-03-10',
    amount_cents: 10000,
    description: 'Internet',
    status: 'planned',
    recurring_rule_id: id(RULE),
    ...overrides,
  });
}

describe('recurring rules in the sync', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember();
    await seedMember({ id: 'u2', householdId: 'h2', email: 'membro-b@example.com' });
    await seedSyncCounter('h1');
    await seedSyncCounter('h2');
    await apply([
      accountUpsert(1, ACCOUNT),
      categoryUpsert(2, EXPENSE_CATEGORY),
      categoryUpsert(3, INCOME_CATEGORY, { kind: 'income', name: 'Salário', icon: 'salary' }),
    ]);
    await apply(
      [
        accountUpsert(4, OTHER_HOUSEHOLD_ACCOUNT),
        categoryUpsert(5, OTHER_HOUSEHOLD_CATEGORY),
        cardUpsert(6, OTHER_HOUSEHOLD_CARD, { payment_account_id: id(OTHER_HOUSEHOLD_ACCOUNT) }),
        ruleUpsert(7, OTHER_HOUSEHOLD_RULE, {
          account_id: id(OTHER_HOUSEHOLD_ACCOUNT),
          category_id: id(OTHER_HOUSEHOLD_CATEGORY),
          member_id: 'u2',
        }),
      ],
      'h2',
      'u2',
    );
  });

  it('FIN-16: saves a rule of the household and sends it back', async () => {
    const { results } = await apply([ruleUpsert(10, RULE)]);

    expect(results).toEqual([{ id: id(10), status: 'applied' }]);
    expect(await rowOf('recurring_rules', id(RULE))).toMatchObject({
      household_id: 'h1',
      created_by: 'u1',
      kind: 'expense',
      description: 'Internet',
      amount_cents: 10000,
      category_id: id(EXPENSE_CATEGORY),
      account_id: id(ACCOUNT),
      card_id: null,
      member_id: 'u1',
      tag_ids: '[]',
      frequency: 'monthly',
      day_of_month: 10,
      month_of_year: null,
      start_date: '2026-03-01',
      end_date: null,
      active: 1,
    });
    expect((await readChanges(env.DB, 'h1', 0)).changes.recurring_rules).toHaveLength(1);
  });

  it('FIN-16: saves a yearly income', async () => {
    const rule = ruleUpsert(10, RULE, {
      kind: 'income',
      category_id: id(INCOME_CATEGORY),
      frequency: 'yearly',
      month_of_year: 12,
    });

    expect((await apply([rule])).results[0]?.status).toBe('applied');
  });

  it('FIN-16: an edit changes the rule, except its kind', async () => {
    await apply([ruleUpsert(10, RULE, { client_updated_at: EARLIER })]);

    await apply([ruleUpsert(11, RULE, { amount_cents: 12000, active: 0, day_of_month: 15 })]);

    expect(await rowOf('recurring_rules', id(RULE))).toMatchObject({
      amount_cents: 12000,
      active: 0,
      day_of_month: 15,
    });
  });

  it('FIN-16: deletes a rule, and an edit that arrives later does not revive it', async () => {
    await apply([ruleUpsert(10, RULE, { client_updated_at: EARLIER })]);
    await apply([deleteMutation(11, 'recurring_rules', RULE)]);

    const { results } = await apply([ruleUpsert(12, RULE)]);

    expect(results[0]?.status).toBe('ignored');
    expect((await rowOf('recurring_rules', id(RULE)))?.deleted_at).not.toBeNull();
  });

  it.each([
    ['another household’s account', { account_id: id(OTHER_HOUSEHOLD_ACCOUNT) }],
    ['another household’s category', { category_id: id(OTHER_HOUSEHOLD_CATEGORY) }],
    ['a category of the other kind', { category_id: id(INCOME_CATEGORY) }],
    ['another household’s card', { card_id: id(OTHER_HOUSEHOLD_CARD) }],
    ['another household’s member', { member_id: 'u2' }],
    ['a tag the household does not have', { tag_ids: JSON.stringify([id(UNKNOWN_TAG)]) }],
  ])('SEG-06: refuses a rule that points to %s', async (_what, overrides) => {
    const { results } = await apply([ruleUpsert(10, RULE, overrides)]);

    expect(results[0]).toMatchObject({
      status: 'rejected',
      error: { code: 'REFERENCE_NOT_FOUND' },
    });
    expect(await rowOf('recurring_rules', id(RULE))).toBeNull();
  });

  it('SEG-06: never overwrites, deletes or reveals a rule of another household', async () => {
    const { results } = await apply([
      ruleUpsert(10, OTHER_HOUSEHOLD_RULE, { description: 'Invasão' }),
      deleteMutation(11, 'recurring_rules', OTHER_HOUSEHOLD_RULE),
    ]);

    expect(results[0]).toMatchObject({ status: 'rejected', current: null });
    expect(await rowOf('recurring_rules', id(OTHER_HOUSEHOLD_RULE))).toMatchObject({
      household_id: 'h2',
      description: 'Internet',
      deleted_at: null,
    });
  });

  it.each([
    ['day 0', { day_of_month: 0 }],
    ['day 32', { day_of_month: 32 }],
    ['month 13', { frequency: 'yearly', month_of_year: 13 }],
    ['a yearly rule with no month', { frequency: 'yearly' }],
    ['a monthly rule with a month', { month_of_year: 3 }],
    ['an end before the start', { end_date: '2026-02-28' }],
    ['a start before 2000', { start_date: '1999-12-31' }],
    ['an amount of zero', { amount_cents: 0 }],
    ['an income on a card', { kind: 'income', category_id: id(INCOME_CATEGORY), card_id: id(40) }],
    ['a transfer', { kind: 'transfer' }],
    ['a blank description', { description: '   ' }],
    ['another frequency', { frequency: 'weekly' }],
  ])('SEG-02: rejects a rule with %s', async (_what, overrides) => {
    const { results } = await apply([ruleUpsert(10, RULE, overrides)]);

    expect(results[0]).toMatchObject({ status: 'rejected', error: { code: 'VALIDATION_ERROR' } });
  });

  it.each(SQL_INJECTION_PAYLOADS)('SEG-01: stores %j as plain text', async (payload) => {
    await apply([ruleUpsert(10, RULE, { description: payload })]);

    expect((await rowOf('recurring_rules', id(RULE)))?.description).toBe(payload.trim());
  });

  describe('FIN-17: occurrences', () => {
    beforeEach(async () => {
      await apply([ruleUpsert(10, RULE)]);
    });

    it('saves a planned transaction of a rule', async () => {
      const { results } = await apply([occurrence(11)]);

      expect(results[0]?.status).toBe('applied');
      expect(await rowOf('transactions', MARCH)).toMatchObject({
        status: 'planned',
        recurring_rule_id: id(RULE),
      });
    });

    it('a rule and its occurrence can arrive in the same batch', async () => {
      const other = id(72);

      const { results } = await apply([
        ruleUpsert(12, 72),
        occurrence(13, { id: occurrenceId(other, '2026-03'), recurring_rule_id: other }),
      ]);

      expect(results.map((each) => each.status)).toEqual(['applied', 'applied']);
    });

    it('the same month generated by the other phone is one record', async () => {
      await apply([occurrence(11)]);

      const { results } = await apply([occurrence(12)]);

      expect(results[0]?.status).toBe('ignored');
    });

    it('a generated occurrence never overwrites one a person confirmed', async () => {
      await apply([occurrence(11)]);
      await apply([
        occurrence(12, { status: 'confirmed', amount_cents: 10990, client_updated_at: LATER }),
      ]);

      await apply([occurrence(13)]);

      expect(await rowOf('transactions', MARCH)).toMatchObject({
        status: 'confirmed',
        amount_cents: 10990,
      });
    });

    it('a confirmed occurrence never goes back to planned, even with a newer edit', async () => {
      await apply([occurrence(11)]);
      await apply([occurrence(12, { status: 'confirmed', client_updated_at: EARLIER })]);

      const { results } = await apply([
        occurrence(13, { amount_cents: 12000, client_updated_at: LATER }),
      ]);

      expect(results[0]).toMatchObject({ status: 'ignored', current: { status: 'confirmed' } });
      expect(await rowOf('transactions', MARCH)).toMatchObject({
        status: 'confirmed',
        amount_cents: 10000,
      });
    });

    it('a generated occurrence does not come back after it was deleted', async () => {
      await apply([occurrence(11)]);
      await apply([{ id: id(12), table: 'transactions', op: 'delete', recordId: MARCH }]);

      const { results } = await apply([occurrence(13)]);

      expect(results[0]?.status).toBe('ignored');
    });

    it('the rule of a transaction never changes, not even when an edit leaves it out', async () => {
      await apply([occurrence(11)]);

      await apply([
        transactionUpsert(12, 1, { id: MARCH, status: 'confirmed', client_updated_at: LATER }),
      ]);

      expect(await rowOf('transactions', MARCH)).toMatchObject({ recurring_rule_id: id(RULE) });
    });

    it('SEG-06: refuses an occurrence of another household’s rule', async () => {
      const foreign = id(OTHER_HOUSEHOLD_RULE);

      const { results } = await apply([
        occurrence(11, { id: occurrenceId(foreign, '2026-03'), recurring_rule_id: foreign }),
      ]);

      expect(results[0]).toMatchObject({
        status: 'rejected',
        error: { code: 'REFERENCE_NOT_FOUND' },
      });
    });

    it.each([
      ['a planned transaction with no rule', { recurring_rule_id: null }],
      ['a planned transfer', { kind: 'transfer', category_id: null, to_account_id: id(21) }],
      ['an unknown status', { status: 'maybe' }],
    ])('SEG-02: rejects %s', async (_what, overrides) => {
      const { results } = await apply([occurrence(11, overrides)]);

      expect(results[0]).toMatchObject({ status: 'rejected', error: { code: 'VALIDATION_ERROR' } });
    });
  });

  describe('FIN-18: when a planned transaction was paid', () => {
    const PAID_AT = '2026-01-01T10:30:00.000Z';
    const paid = { status: 'confirmed', confirmed_at: PAID_AT, client_updated_at: EARLIER };

    beforeEach(async () => {
      await apply([ruleUpsert(10, RULE), occurrence(11)]);
    });

    it('is stored and sent back', async () => {
      await apply([occurrence(12, paid)]);

      expect((await readChanges(env.DB, 'h1', 0)).changes.transactions).toMatchObject([
        { status: 'confirmed', confirmed_at: PAID_AT },
      ]);
    });

    it('is kept when an app that does not know the column edits the transaction', async () => {
      await apply([occurrence(12, paid)]);

      const { results } = await apply([
        occurrence(13, { status: 'confirmed', amount_cents: 11000, client_updated_at: LATER }),
      ]);

      expect(results[0]?.status).toBe('applied');
      expect(await rowOf('transactions', MARCH)).toMatchObject({
        amount_cents: 11000,
        confirmed_at: PAID_AT,
      });
    });

    it('is written over the month still planned even when that was rewritten later, by a phone that edited the rule', async () => {
      await apply([occurrence(12, { amount_cents: 12000, client_updated_at: LATER })]);

      const { results } = await apply([occurrence(13, { ...paid, amount_cents: 10990 })]);

      expect(results[0]?.status).toBe('applied');
      expect(await rowOf('transactions', MARCH)).toMatchObject({
        status: 'confirmed',
        amount_cents: 10990,
        confirmed_at: PAID_AT,
      });
    });

    it('an older edit that does not say when it was paid still loses to the month rewritten later', async () => {
      await apply([occurrence(12, { amount_cents: 12000, client_updated_at: LATER })]);

      const { results } = await apply([
        occurrence(13, { status: 'confirmed', client_updated_at: EARLIER }),
      ]);

      expect(results[0]?.status).toBe('ignored');
    });

    it.each([
      ['on a transaction that is still planned', occurrence(12, { confirmed_at: PAID_AT })],
      ['on a transaction no rule generated', transactionUpsert(12, 50, { confirmed_at: PAID_AT })],
      ['that is not a time', occurrence(12, { ...paid, confirmed_at: 'ontem' })],
    ])('SEG-02: is refused %s', async (_what, mutation) => {
      const { results } = await apply([mutation]);

      expect(results[0]).toMatchObject({ status: 'rejected', error: { code: 'VALIDATION_ERROR' } });
    });
  });

  describe('FIN-17: an app from before planned transactions', () => {
    beforeEach(async () => {
      await apply([ruleUpsert(10, RULE), occurrence(11), transactionUpsert(12, 50)]);
    });

    it('does not receive them, since it would show them as real spending', async () => {
      const page = await readChanges(env.DB, 'h1', 0, { clientSchema: 1 });

      expect(page.changes.transactions.map((row) => row.id)).toEqual([id(50)]);
    });

    it('still moves its cursor past them', async () => {
      const current = await readChanges(env.DB, 'h1', 0);

      const old = await readChanges(env.DB, 'h1', 0, { clientSchema: 1 });

      expect(old.cursor).toBe(current.cursor);
    });

    it('gets one once it was confirmed', async () => {
      await apply([occurrence(13, { status: 'confirmed', client_updated_at: LATER })]);

      const page = await readChanges(env.DB, 'h1', 0, { clientSchema: 1 });

      expect(page.changes.transactions.map((row) => row.id)).toContain(MARCH);
    });

    it('a current app receives them', async () => {
      const page = await readChanges(env.DB, 'h1', 0, { clientSchema: 2 });

      expect(page.changes.transactions.map((row) => row.id)).toContain(MARCH);
    });
  });
});
