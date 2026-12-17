import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SQL_INJECTION_PAYLOADS } from '../../../../tests/fixtures/attack-payloads';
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
  seedSyncCounter,
  transactionUpsert,
} from '../../db/sync-test-helpers';
import { applyAllMigrations } from '../../db/test-helpers';
import { resetDatabase, seedMember } from '../../routes/test-helpers';
import { applyMutations } from './apply-mutations';
import { readChanges } from './read-changes';

const ACCOUNT = 20;
const SECOND_ACCOUNT = 21;
const OTHER_HOUSEHOLD_ACCOUNT = 22;
const EXPENSE_CATEGORY = 30;
const INCOME_CATEGORY = 31;
const OTHER_HOUSEHOLD_CATEGORY = 32;
const CARD = 40;
const OTHER_HOUSEHOLD_CARD = 41;
const TRANSACTION = 50;

/** Applies a batch as a member of a household at the fixed test time. */
function apply(mutations: unknown[], householdId = 'h1', userId = 'u1') {
  return applyMutations(env.DB, { householdId, userId }, mutations, NOW);
}

/** Two households, each with accounts and categories, so every reference can be tried against the wrong one. */
async function seedAccountsAndCategories() {
  await apply([
    accountUpsert(1, ACCOUNT),
    accountUpsert(2, SECOND_ACCOUNT, { name: 'Poupança' }),
    categoryUpsert(3, EXPENSE_CATEGORY),
    categoryUpsert(4, INCOME_CATEGORY, { kind: 'income', name: 'Salário', icon: 'salary' }),
    cardUpsert(7, CARD),
  ]);
  await apply(
    [accountUpsert(5, OTHER_HOUSEHOLD_ACCOUNT), categoryUpsert(6, OTHER_HOUSEHOLD_CATEGORY)],
    'h2',
    'u2',
  );
  await apply(
    [cardUpsert(8, OTHER_HOUSEHOLD_CARD, { payment_account_id: id(OTHER_HOUSEHOLD_ACCOUNT) })],
    'h2',
    'u2',
  );
}

describe('transactions in the sync', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember();
    await seedMember({ id: 'u2', householdId: 'h2', email: 'membro-b@example.com' });
    await seedMember({ id: 'u3', householdId: 'h1', email: 'membro-c@example.com' });
    await seedSyncCounter('h1');
    await seedSyncCounter('h2');
    await seedAccountsAndCategories();
  });

  it('FIN-02: saves an expense of the household and sends it back', async () => {
    const { results } = await apply([transactionUpsert(10, TRANSACTION)]);

    expect(results).toEqual([{ id: id(10), status: 'applied' }]);
    expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({
      household_id: 'h1',
      created_by: 'u1',
      kind: 'expense',
      amount_cents: 2590,
      date: '2026-03-15',
      account_id: id(ACCOUNT),
      to_account_id: null,
      category_id: id(EXPENSE_CATEGORY),
      member_id: 'u1',
      description: 'Feira',
      status: 'confirmed',
      tag_ids: '[]',
      card_id: null,
    });
    expect((await readChanges(env.DB, 'h1', 0)).changes.transactions).toHaveLength(1);
  });

  it('FIN-03: saves an income with an income category, received by another member of the household', async () => {
    const income = transactionUpsert(10, TRANSACTION, {
      kind: 'income',
      category_id: id(INCOME_CATEGORY),
      member_id: 'u3',
    });

    const { results } = await apply([income]);

    expect(results[0]?.status).toBe('applied');
    expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({
      kind: 'income',
      member_id: 'u3',
    });
  });

  it('FIN-04: saves a transfer between two accounts of the household', async () => {
    const transfer = transactionUpsert(10, TRANSACTION, {
      kind: 'transfer',
      to_account_id: id(SECOND_ACCOUNT),
      category_id: null,
    });

    const { results } = await apply([transfer]);

    expect(results[0]?.status).toBe('applied');
    expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({
      to_account_id: id(SECOND_ACCOUNT),
      category_id: null,
    });
  });

  describe('FIN-14: installments', () => {
    const GROUP = 60;
    const part = {
      card_id: id(CARD),
      invoice_month: '2026-04',
      installment_group_id: id(GROUP),
      installment_number: 3,
      installment_count: 10,
    };
    const stored = {
      installment_group_id: id(GROUP),
      installment_number: 3,
      installment_count: 10,
    };

    it('saves the group, the number and the count and sends them back', async () => {
      const { results } = await apply([transactionUpsert(10, TRANSACTION, part)]);

      expect(results).toEqual([{ id: id(10), status: 'applied' }]);
      expect((await readChanges(env.DB, 'h1', 0)).changes.transactions).toMatchObject([stored]);
    });

    it('keeps them when an app that does not know them edits the installment', async () => {
      await apply([transactionUpsert(10, TRANSACTION, { ...part, client_updated_at: EARLIER })]);

      const edit = transactionUpsert(11, TRANSACTION, {
        card_id: id(CARD),
        invoice_month: '2026-04',
        description: 'Editada no app antigo',
        client_updated_at: LATER,
      });
      const { results } = await apply([edit]);

      expect(results[0]?.status).toBe('applied');
      expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({
        ...stored,
        description: 'Editada no app antigo',
      });
    });

    it('never changes them after the installment was created', async () => {
      await apply([transactionUpsert(10, TRANSACTION, { ...part, client_updated_at: EARLIER })]);

      const edit = transactionUpsert(11, TRANSACTION, {
        ...part,
        installment_number: 4,
        installment_count: 12,
        client_updated_at: LATER,
      });
      const { results } = await apply([edit]);

      expect(results[0]?.status).toBe('applied');
      expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject(stored);
    });

    it('ignores an app that does not know them moving the installment to an account', async () => {
      await apply([transactionUpsert(10, TRANSACTION, { ...part, client_updated_at: EARLIER })]);

      const move = transactionUpsert(11, TRANSACTION, { client_updated_at: LATER });
      const { results } = await apply([move]);

      expect(results[0]).toMatchObject({ status: 'ignored', current: { card_id: id(CARD) } });
      expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({
        ...stored,
        card_id: id(CARD),
      });
    });

    it('SEG-06: refuses an installment on a card of another household', async () => {
      const { results } = await apply([
        transactionUpsert(10, TRANSACTION, { ...part, card_id: id(OTHER_HOUSEHOLD_CARD) }),
      ]);

      expect(results[0]?.status).toBe('rejected');
      expect(await rowOf('transactions', id(TRANSACTION))).toBeNull();
    });
  });

  describe('FIN-08: adjustments', () => {
    const adjustment = {
      kind: 'adjustment',
      amount_cents: 0,
      reported_balance_cents: -2_500,
      category_id: null,
      description: null,
    };

    it('saves the reported balance and sends it back', async () => {
      const { results } = await apply([transactionUpsert(10, TRANSACTION, adjustment)]);

      expect(results).toEqual([{ id: id(10), status: 'applied' }]);
      expect((await readChanges(env.DB, 'h1', 0)).changes.transactions).toMatchObject([
        { kind: 'adjustment', amount_cents: 0, reported_balance_cents: -2_500, category_id: null },
      ]);
    });

    it('is deleted like any transaction', async () => {
      await apply([transactionUpsert(10, TRANSACTION, adjustment)]);

      const { results } = await apply([deleteMutation(11, 'transactions', TRANSACTION)]);

      expect(results[0]?.status).toBe('applied');
    });

    it.each([
      [
        'an adjustment is not changed',
        adjustment,
        { ...adjustment, reported_balance_cents: 70_000 },
      ],
      ['an adjustment is not turned into an expense', adjustment, {}],
      ['an expense is not turned into an adjustment', {}, adjustment],
    ])('by a later upsert: %s', async (_label, stored, edit) => {
      await apply([
        transactionUpsert(10, TRANSACTION, {
          ...stored,
          client_updated_at: '2026-01-01T09:00:00.000Z',
        }),
      ]);
      const before = await rowOf('transactions', id(TRANSACTION));

      const { results } = await apply([transactionUpsert(11, TRANSACTION, edit)]);

      expect(results[0]).toMatchObject({ status: 'ignored', current: { id: id(TRANSACTION) } });
      expect(await rowOf('transactions', id(TRANSACTION))).toEqual(before);
    });

    it('SEG-02: refuses one with a category', async () => {
      const { results } = await apply([
        transactionUpsert(10, TRANSACTION, { ...adjustment, category_id: id(EXPENSE_CATEGORY) }),
      ]);

      expect(results[0]).toMatchObject({ status: 'rejected', error: { code: 'VALIDATION_ERROR' } });
      expect(await rowOf('transactions', id(TRANSACTION))).toBeNull();
    });

    it('SEG-06: refuses one on the account of another household, without saying it exists', async () => {
      const { results } = await apply([
        transactionUpsert(10, TRANSACTION, {
          ...adjustment,
          account_id: id(OTHER_HOUSEHOLD_ACCOUNT),
        }),
      ]);

      expect(results[0]).toEqual({
        id: id(10),
        status: 'rejected',
        error: { code: 'REFERENCE_NOT_FOUND' },
        current: null,
      });
      expect(await rowOf('transactions', id(TRANSACTION))).toBeNull();
    });
  });

  it('FIN-05: the latest edit wins, and an older one is ignored with the current record', async () => {
    await apply([
      transactionUpsert(10, TRANSACTION, { client_updated_at: '2026-01-01T09:00:00.000Z' }),
    ]);

    const newer = await apply([
      transactionUpsert(11, TRANSACTION, { amount_cents: 9900, client_updated_at: LATER }),
    ]);
    const older = await apply([
      transactionUpsert(12, TRANSACTION, {
        amount_cents: 100,
        client_updated_at: '2026-01-01T08:00:00.000Z',
      }),
    ]);

    expect(newer.results[0]?.status).toBe('applied');
    expect(older.results[0]).toMatchObject({
      status: 'ignored',
      current: { amount_cents: 9900 },
    });
    expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({ amount_cents: 9900 });
  });

  it('FIN-05: deletes a transaction for good, and the change reaches the other phone', async () => {
    await apply([transactionUpsert(10, TRANSACTION)]);
    const before = (await readChanges(env.DB, 'h1', 0)).cursor;

    const { results } = await apply([deleteMutation(11, 'transactions', TRANSACTION)]);

    expect(results[0]?.status).toBe('applied');
    expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({
      deleted_at: expect.any(String),
    });
    const changes = (await readChanges(env.DB, 'h1', before)).changes.transactions;
    expect(changes).toMatchObject([{ id: id(TRANSACTION), deleted_at: expect.any(String) }]);
  });

  it('FIN-05: an edit made offline after the other phone deleted it is ignored, not revived', async () => {
    await apply([
      transactionUpsert(10, TRANSACTION, { client_updated_at: '2026-01-01T09:00:00.000Z' }),
    ]);
    await apply([deleteMutation(11, 'transactions', TRANSACTION)]);

    const { results } = await apply([transactionUpsert(12, TRANSACTION, { amount_cents: 1 })]);

    expect(results[0]).toMatchObject({
      status: 'ignored',
      current: { deleted_at: expect.any(String) },
    });
    expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({ amount_cents: 2590 });
  });

  it('FIN-01: accepts a transaction on an account or category the other phone has archived since', async () => {
    await apply([
      accountUpsert(7, ACCOUNT, {
        archived_at: LATER,
        client_updated_at: '2026-01-01T11:30:00.000Z',
      }),
      categoryUpsert(8, EXPENSE_CATEGORY, {
        archived_at: LATER,
        client_updated_at: '2026-01-01T11:30:00.000Z',
      }),
    ]);

    const { results } = await apply([transactionUpsert(10, TRANSACTION)]);

    expect(results[0]?.status).toBe('applied');
  });

  it('FIN-02: a transaction can use an account created in the same batch', async () => {
    const batch = [accountUpsert(7, 23), transactionUpsert(8, TRANSACTION, { account_id: id(23) })];

    const { results } = await apply(batch);

    expect(results.map((each) => each.status)).toEqual(['applied', 'applied']);
  });

  it.each([
    ['an expense with an income category', { category_id: id(31) }],
    ['an income with an expense category', { kind: 'income' }],
  ])('FIN-06: refuses %s', async (_label, overrides) => {
    const { results } = await apply([transactionUpsert(10, TRANSACTION, overrides)]);

    expect(results[0]).toMatchObject({
      status: 'rejected',
      error: { code: 'REFERENCE_NOT_FOUND' },
    });
    expect(await rowOf('transactions', id(TRANSACTION))).toBeNull();
  });

  it.each([
    ['an account', { account_id: id(OTHER_HOUSEHOLD_ACCOUNT) }],
    [
      'a transfer destination',
      { kind: 'transfer', category_id: null, to_account_id: id(OTHER_HOUSEHOLD_ACCOUNT) },
    ],
    ['a category', { category_id: id(OTHER_HOUSEHOLD_CATEGORY) }],
    ['a member', { member_id: 'u2' }],
    ['an account that does not exist', { account_id: id(99) }],
    ['a member that does not exist', { member_id: 'nobody' }],
  ])(
    'SEG-06: refuses %s of another household, without saying it exists',
    async (_label, overrides) => {
      const { results } = await apply([transactionUpsert(10, TRANSACTION, overrides)]);

      expect(results[0]).toEqual({
        id: id(10),
        status: 'rejected',
        error: { code: 'REFERENCE_NOT_FOUND' },
        current: null,
      });
      expect(await rowOf('transactions', id(TRANSACTION))).toBeNull();
    },
  );

  it('SEG-06: an edit that points to another household’s account leaves the record as it was', async () => {
    await apply([
      transactionUpsert(10, TRANSACTION, { client_updated_at: '2026-01-01T09:00:00.000Z' }),
    ]);

    const { results } = await apply([
      transactionUpsert(11, TRANSACTION, { account_id: id(OTHER_HOUSEHOLD_ACCOUNT) }),
    ]);

    expect(results[0]?.status).not.toBe('applied');
    expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({ account_id: id(ACCOUNT) });
  });

  it('SEG-06: never overwrites or reveals a transaction of another household with the same id', async () => {
    await apply(
      [
        transactionUpsert(10, TRANSACTION, {
          account_id: id(OTHER_HOUSEHOLD_ACCOUNT),
          category_id: id(OTHER_HOUSEHOLD_CATEGORY),
          member_id: 'u2',
        }),
      ],
      'h2',
      'u2',
    );

    const { results } = await apply([transactionUpsert(11, TRANSACTION, { amount_cents: 1 })]);
    const deletion = await apply([deleteMutation(12, 'transactions', TRANSACTION)]);

    expect(results[0]).toMatchObject({ status: 'rejected', current: null });
    expect(deletion.results[0]).toMatchObject({ status: 'ignored', current: null });
    expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({
      household_id: 'h2',
      amount_cents: 2590,
      deleted_at: null,
    });
    expect((await readChanges(env.DB, 'h1', 0)).changes.transactions).toEqual([]);
  });

  it.each(SQL_INJECTION_PAYLOADS)('SEG-01: stores %j as plain text', async (payload) => {
    const { results } = await apply([transactionUpsert(10, TRANSACTION, { description: payload })]);

    expect(results[0]?.status).toBe('applied');
    expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({
      description: payload.trim(),
    });
    expect(await env.DB.prepare('SELECT COUNT(*) AS total FROM accounts').first()).toMatchObject({
      total: 3,
    });
  });

  it('SEG-02: rejects a record out of bounds without losing the good ones of the batch', async () => {
    const { results } = await apply([
      transactionUpsert(10, TRANSACTION, { amount_cents: 1_000_000_001 }),
      transactionUpsert(11, TRANSACTION + 1),
    ]);

    expect(results[0]).toMatchObject({ status: 'rejected', error: { code: 'VALIDATION_ERROR' } });
    expect(results[1]?.status).toBe('applied');
  });

  describe('cards (FIN-11, FIN-12, FIN-15)', () => {
    const purchase = { card_id: id(CARD), invoice_month: '2026-04' };
    const payment = {
      kind: 'card_payment',
      card_id: id(CARD),
      invoice_month: '2026-04',
      category_id: null,
    };

    it('FIN-12: saves a card purchase with its invoice month and the card payment account', async () => {
      const { results } = await apply([transactionUpsert(10, TRANSACTION, purchase)]);

      expect(results[0]?.status).toBe('applied');
      expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({
        kind: 'expense',
        account_id: id(ACCOUNT),
        card_id: id(CARD),
        invoice_month: '2026-04',
        invoice_corrected: 0,
      });
    });

    it('FIN-11: keeps the mark of an invoice a person picked by hand', async () => {
      await apply([transactionUpsert(10, TRANSACTION, { ...purchase, invoice_corrected: 1 })]);

      expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({ invoice_corrected: 1 });
    });

    it('FIN-11: accepts a queued write of an older app, which has no correction mark', async () => {
      const { results } = await apply([transactionUpsert(10, TRANSACTION)]);

      expect(results[0]?.status).toBe('applied');
      expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({ invoice_corrected: 0 });
    });

    it('FIN-11: an edit can move a purchase to another invoice or take it off the card', async () => {
      await apply([
        transactionUpsert(10, TRANSACTION, {
          ...purchase,
          client_updated_at: '2026-01-01T09:00:00.000Z',
        }),
      ]);

      await apply([
        transactionUpsert(11, TRANSACTION, {
          ...purchase,
          invoice_month: '2026-05',
          invoice_corrected: 1,
        }),
      ]);
      expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({
        invoice_month: '2026-05',
        invoice_corrected: 1,
      });
      await apply([
        transactionUpsert(12, TRANSACTION, { client_updated_at: '2026-01-01T11:30:00.000Z' }),
      ]);
      expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({
        card_id: null,
        invoice_month: null,
        invoice_corrected: 0,
      });
    });

    it('FIN-15: saves an invoice payment from an account to the invoice of a card', async () => {
      const { results } = await apply([transactionUpsert(10, TRANSACTION, payment)]);

      expect(results[0]?.status).toBe('applied');
      expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({
        kind: 'card_payment',
        account_id: id(ACCOUNT),
        card_id: id(CARD),
        invoice_month: '2026-04',
        category_id: null,
      });
    });

    it('FIN-11: accepts a purchase and a payment on a card the other phone archived meanwhile', async () => {
      await apply([
        cardUpsert(9, CARD, { archived_at: LATER, client_updated_at: '2026-01-01T11:30:00.000Z' }),
      ]);

      const { results } = await apply([
        transactionUpsert(10, TRANSACTION, purchase),
        transactionUpsert(11, TRANSACTION + 1, payment),
      ]);

      expect(results.map((each) => each.status)).toEqual(['applied', 'applied']);
    });

    it('FIN-11: a purchase can use a card created in the same batch', async () => {
      const { results } = await apply([
        cardUpsert(9, 43),
        transactionUpsert(10, TRANSACTION, { ...purchase, card_id: id(43) }),
      ]);

      expect(results.map((each) => each.status)).toEqual(['applied', 'applied']);
    });

    it.each([
      [
        'a purchase on a card of another household',
        purchase,
        { card_id: id(OTHER_HOUSEHOLD_CARD) },
      ],
      ['a purchase on a card that does not exist', purchase, { card_id: id(99) }],
      ['a payment to a card of another household', payment, { card_id: id(OTHER_HOUSEHOLD_CARD) }],
      ['a payment to a card that does not exist', payment, { card_id: id(99) }],
      [
        'a payment from an account of another household',
        payment,
        { account_id: id(OTHER_HOUSEHOLD_ACCOUNT) },
      ],
    ])('SEG-06: refuses %s, without saying it exists', async (_label, base, overrides) => {
      const { results } = await apply([
        transactionUpsert(10, TRANSACTION, { ...base, ...overrides }),
      ]);

      expect(results[0]).toEqual({
        id: id(10),
        status: 'rejected',
        error: { code: 'REFERENCE_NOT_FOUND' },
        current: null,
      });
      expect(await rowOf('transactions', id(TRANSACTION))).toBeNull();
    });

    it('SEG-06: an edit that points to another household’s card leaves the record as it was', async () => {
      await apply([
        transactionUpsert(10, TRANSACTION, {
          ...purchase,
          client_updated_at: '2026-01-01T09:00:00.000Z',
        }),
      ]);

      const { results } = await apply([
        transactionUpsert(11, TRANSACTION, { ...purchase, card_id: id(OTHER_HOUSEHOLD_CARD) }),
      ]);

      expect(results[0]?.status).not.toBe('applied');
      expect(await rowOf('transactions', id(TRANSACTION))).toMatchObject({ card_id: id(CARD) });
    });
  });
});
