import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { accountBalanceCents } from '../../../shared/balances';
import { occurrenceId } from '../../../shared/recurring';
import type { Transaction } from '../../../shared/transactions';
import { HomeHubDatabase } from '../../lib/db/database';
import { deleteRecord } from '../../lib/db/outbox';
import { syncOnce } from '../../lib/sync/sync-engine';
import { FakeSyncServer } from '../../test/fake-sync-server';
import { confirmPlanned, skipPlanned } from './payables-data';
import { createRule, editRule, ensureOccurrences, type RuleDraft } from './recurring-data';
import type { TransactionDraft } from './transactions-data';

const TIME_ZONE = 'America/Sao_Paulo';
const NOW = new Date('2026-03-05T15:00:00.000Z');
const LATER = new Date('2026-03-05T15:05:00.000Z');
const LATEST = new Date('2026-03-05T15:10:00.000Z');
const ACCOUNT = '0192f0a0-0000-7000-8000-0000000000a1';
const RULE: RuleDraft = {
  kind: 'expense',
  description: 'Internet',
  amount_cents: 10_000,
  category_id: '0192f0a0-0000-7000-8000-0000000000c1',
  account_id: ACCOUNT,
  card_id: null,
  member_id: 'u1',
  frequency: 'monthly',
  day_of_month: 10,
  month_of_year: null,
  start_date: '2026-03-01',
  end_date: null,
};

/** What the confirmation form hands over for the March bill. */
function paid(amountCents: number): TransactionDraft {
  return {
    kind: 'expense',
    amount_cents: amountCents,
    date: '2026-03-05',
    account_id: ACCOUNT,
    to_account_id: null,
    category_id: RULE.category_id,
    member_id: 'u1',
    description: 'Internet',
    card_id: null,
    invoice_month: null,
    invoice_corrected: 0,
    tag_names: [],
    kept_tag_ids: [],
  };
}

let server: FakeSyncServer;
let phoneA: HomeHubDatabase;
let phoneB: HomeHubDatabase;
let march: string;
let number = 0;

/** One sync of a phone. */
const sync = (database: HomeHubDatabase) =>
  syncOnce({ database, api: server.api, now: () => LATEST });
/** Marks the March bill as paid on a phone. */
const pay = (database: HomeHubDatabase, amountCents: number, now: Date) =>
  confirmPlanned(march, paid(amountCents), 'h1', now, database);

describe('FIN-18: paying a planned bill', () => {
  beforeEach(async () => {
    server = new FakeSyncServer();
    number += 1;
    phoneA = new HomeHubDatabase(`payables-a-${number}`);
    phoneB = new HomeHubDatabase(`payables-b-${number}`);
    await sync(phoneA);
    await createRule(RULE, NOW, phoneA);
    await ensureOccurrences(TIME_ZONE, NOW, phoneA);
    const [rule] = await phoneA.recurring_rules.toArray();
    march = occurrenceId(rule?.id ?? '', '2026-03');
    await sync(phoneA);
    await sync(phoneB);
  });
  afterEach(async () => {
    await phoneA.delete();
    await phoneB.delete();
  });

  it('turns it into a real transaction with the amount and date paid, and says when', async () => {
    expect(await pay(phoneA, 10_990, LATER)).toBe(true);

    expect(await phoneA.transactions.get(march)).toMatchObject({
      status: 'confirmed',
      confirmed_at: LATER.toISOString(),
      amount_cents: 10_990,
      date: '2026-03-05',
    });
  });

  it('reaches the other phone as the same record', async () => {
    await pay(phoneA, 10_990, LATER);
    await sync(phoneA);
    await sync(phoneB);

    expect(await phoneB.transactions.get(march)).toMatchObject({
      status: 'confirmed',
      confirmed_at: LATER.toISOString(),
    });
  });

  it('paid on both phones without signal, with different amounts, counts once', async () => {
    await pay(phoneA, 10_990, LATER);
    await pay(phoneB, 11_500, LATEST);
    await sync(phoneA);
    await sync(phoneB);
    await sync(phoneA);

    const stored = (await phoneA.transactions.toArray()) as unknown as Transaction[];
    const confirmed = stored.filter((each) => each.status === 'confirmed');
    expect(confirmed).toHaveLength(1);
    const account = { id: ACCOUNT, opening_balance_cents: 100_000, opening_date: '2026-01-01' };
    expect(accountBalanceCents(account, confirmed, '2026-03-05', TIME_ZONE)).toBe(88_500);
  });

  it('stays paid when the other phone generates the month again after its rule changed', async () => {
    await pay(phoneA, 10_990, LATER);
    await sync(phoneA);
    const [rule] = await phoneB.recurring_rules.toArray();
    await editRule(rule?.id ?? '', { ...RULE, amount_cents: 12_000 }, LATEST, phoneB);
    await ensureOccurrences(TIME_ZONE, LATEST, phoneB);
    await sync(phoneB);
    await sync(phoneA);

    expect(await phoneA.transactions.get(march)).toMatchObject({ status: 'confirmed' });
  });

  it('stays paid when the other phone rewrote the month after the payment and synced first', async () => {
    await pay(phoneA, 10_990, LATER);
    const [rule] = await phoneB.recurring_rules.toArray();
    await editRule(rule?.id ?? '', { ...RULE, amount_cents: 12_000 }, LATEST, phoneB);
    await ensureOccurrences(TIME_ZONE, LATEST, phoneB);
    await sync(phoneB);
    await sync(phoneA);
    await sync(phoneB);

    const payment = { status: 'confirmed', amount_cents: 10_990 };
    expect(await phoneA.transactions.get(march)).toMatchObject(payment);
    expect(await phoneB.transactions.get(march)).toMatchObject(payment);
  });

  it('skipping deletes the month while it is still planned', async () => {
    expect(await skipPlanned(march, LATER, phoneA)).toHaveLength(1);

    expect((await phoneA.transactions.get(march))?.deleted_at).toBeTruthy();
  });

  it('skipping does nothing to a month that was paid meanwhile', async () => {
    await pay(phoneA, 10_990, LATER);

    expect(await skipPlanned(march, LATEST, phoneA)).toEqual([]);

    expect((await phoneA.transactions.get(march))?.deleted_at ?? null).toBeNull();
  });

  it('FIN-07: a confirmation that saves nothing creates no tag either', async () => {
    await pay(phoneA, 10_990, LATER);

    await confirmPlanned(march, { ...paid(1), tag_names: ['viagem'] }, 'h1', LATEST, phoneA);

    expect(await phoneA.tags.count()).toBe(0);
  });

  it('does nothing when it was already paid, so a form left open does not overwrite the payment', async () => {
    await pay(phoneA, 10_990, LATER);

    expect(await pay(phoneA, 99_999, LATEST)).toBe(false);

    expect((await phoneA.transactions.get(march))?.amount_cents).toBe(10_990);
  });

  it('does nothing when the month was skipped meanwhile', async () => {
    await deleteRecord('transactions', march, LATER, phoneA);

    expect(await pay(phoneA, 10_990, LATEST)).toBe(false);
  });
});
