import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { occurrenceId } from '../../../shared/recurring';
import { GENERATED_CLIENT_UPDATED_AT } from '../../../shared/sync-clock';
import { HomeHubDatabase } from '../../lib/db/database';
import { deleteRecord, saveRecord } from '../../lib/db/outbox';
import { syncOnce } from '../../lib/sync/sync-engine';
import { FakeSyncServer } from '../../test/fake-sync-server';
import {
  createRule,
  editRule,
  ensureOccurrences,
  pauseRule,
  removeRule,
  resumeRule,
  type RuleDraft,
} from './recurring-data';

const TIME_ZONE = 'America/Sao_Paulo';
const NOW = new Date('2026-03-05T15:00:00.000Z');
const LATER = new Date('2026-03-05T15:05:00.000Z');
const DRAFT: RuleDraft = {
  kind: 'expense',
  description: 'Internet',
  amount_cents: 10_000,
  category_id: '0192f0a0-0000-7000-8000-0000000000c1',
  account_id: '0192f0a0-0000-7000-8000-0000000000a1',
  card_id: null,
  member_id: 'u1',
  frequency: 'monthly',
  day_of_month: 10,
  month_of_year: null,
  start_date: '2026-03-01',
  end_date: null,
};

let server: FakeSyncServer;
let phoneA: HomeHubDatabase;
let phoneB: HomeHubDatabase;
let number = 0;

/** One sync of a phone. */
const sync = (database: HomeHubDatabase) =>
  syncOnce({ database, api: server.api, now: () => LATER });
/** What the app does after a finished sync. */
const ensure = (database: HomeHubDatabase, now = NOW) =>
  ensureOccurrences(TIME_ZONE, now, database);
/** The generated transactions of a phone, by date. */
const occurrences = async (database: HomeHubDatabase) =>
  (await database.transactions.toArray()).sort((a, b) =>
    String(a.date).localeCompare(String(b.date)),
  );
/** A synced phone A with the rule and its occurrences; returns the id of the rule. */
async function ruleOnPhoneA(draft: RuleDraft = DRAFT): Promise<string> {
  await sync(phoneA);
  await createRule(draft, NOW, phoneA);
  await ensure(phoneA);
  const [rule] = await phoneA.recurring_rules.toArray();
  if (!rule) throw new Error('the rule was not saved');
  return rule.id;
}

describe('FIN-17: planned occurrences on the device', () => {
  beforeEach(() => {
    server = new FakeSyncServer();
    number += 1;
    phoneA = new HomeHubDatabase(`recurring-a-${number}`);
    phoneB = new HomeHubDatabase(`recurring-b-${number}`);
  });
  afterEach(async () => {
    await phoneA.delete();
    await phoneB.delete();
  });

  it('creates nothing before a download that included rules and transactions', async () => {
    await createRule(DRAFT, NOW, phoneA);

    await ensure(phoneA);

    expect(await phoneA.transactions.count()).toBe(0);
  });

  it('creates one planned transaction per month, with the old generated time', async () => {
    const ruleId = await ruleOnPhoneA();

    expect(await occurrences(phoneA)).toMatchObject(
      ['2026-03', '2026-04'].map((month) => ({
        id: occurrenceId(ruleId, month),
        date: `${month}-10`,
        status: 'planned',
        recurring_rule_id: ruleId,
        to_account_id: null,
        client_updated_at: GENERATED_CLIENT_UPDATED_AT,
      })),
    );
  });

  it('queues the rule before the occurrences that cite it', async () => {
    await ruleOnPhoneA();

    expect((await phoneA.outbox.toArray()).map((entry) => entry.table)).toEqual([
      'recurring_rules',
      'transactions',
      'transactions',
    ]);
  });

  it('running again creates nothing and queues nothing', async () => {
    await ruleOnPhoneA();
    const queued = await phoneA.outbox.count();

    await ensure(phoneA);

    expect(await phoneA.outbox.count()).toBe(queued);
  });

  it('adds the next month as time passes', async () => {
    await ruleOnPhoneA();

    await ensure(phoneA, new Date('2026-03-10T15:00:00.000Z'));

    expect((await occurrences(phoneA)).map((each) => each.date)).toEqual([
      '2026-03-10',
      '2026-04-10',
      '2026-05-10',
    ]);
  });

  it('takes "today" from the clock of the household', async () => {
    await ruleOnPhoneA();

    // 01:00 UTC on the 10th is still the 9th in São Paulo, so May 10th is beyond the two months.
    await ensure(phoneA, new Date('2026-03-10T01:00:00.000Z'));

    expect(await phoneA.transactions.count()).toBe(2);
  });

  it('both phones generating the same months offline end up with one of each', async () => {
    await ruleOnPhoneA();
    const [rule] = await phoneA.recurring_rules.toArray();
    await sync(phoneA);
    await sync(phoneB);
    await phoneB.transactions.clear();
    await phoneB.outbox.clear();
    await ensure(phoneB);

    await sync(phoneB);
    await sync(phoneA);

    expect(rule).toBeDefined();
    expect(await phoneA.transactions.count()).toBe(2);
    expect(await phoneA.unsent.count()).toBe(0);
    expect(await phoneB.unsent.count()).toBe(0);
  });

  it('a payment confirmed on one phone survives the other generating the month later', async () => {
    const ruleId = await ruleOnPhoneA();
    const march = occurrenceId(ruleId, '2026-03');
    await sync(phoneA);
    await saveRecord(
      'transactions',
      { id: march, status: 'confirmed', amount_cents: 10_990 },
      NOW,
      phoneA,
    );
    await sync(phoneA);
    await sync(phoneB);
    await phoneB.transactions.clear();
    await phoneB.outbox.clear();
    await ensure(phoneB);

    await sync(phoneB);
    await sync(phoneA);

    expect(await phoneA.transactions.get(march)).toMatchObject({
      status: 'confirmed',
      amount_cents: 10_990,
    });
  });

  it('does not bring back an occurrence that was deleted', async () => {
    const ruleId = await ruleOnPhoneA();
    const march = occurrenceId(ruleId, '2026-03');
    await sync(phoneA);
    await deleteRecord('transactions', march, NOW, phoneA);
    const before = await phoneA.transactions.get(march);

    await ensure(phoneA);

    expect(await phoneA.transactions.get(march)).toEqual(before);
  });

  it('editing the rule changes the occurrences still ahead', async () => {
    const ruleId = await ruleOnPhoneA();

    await editRule(ruleId, { ...DRAFT, amount_cents: 12_000, day_of_month: 15 }, NOW, phoneA);
    await ensure(phoneA);

    expect(await occurrences(phoneA)).toMatchObject([
      { date: '2026-03-15', amount_cents: 12_000 },
      { date: '2026-04-15', amount_cents: 12_000 },
    ]);
  });

  it('editing the rule leaves alone an occurrence whose day has passed and one already paid', async () => {
    const ruleId = await ruleOnPhoneA();
    await saveRecord(
      'transactions',
      { id: occurrenceId(ruleId, '2026-04'), status: 'confirmed' },
      NOW,
      phoneA,
    );

    await editRule(ruleId, { ...DRAFT, amount_cents: 12_000 }, NOW, phoneA);
    await ensure(phoneA, new Date('2026-03-11T15:00:00.000Z'));

    expect(await occurrences(phoneA)).toMatchObject([
      { date: '2026-03-10', amount_cents: 10_000 },
      { date: '2026-04-10', amount_cents: 10_000 },
      { date: '2026-05-10', amount_cents: 12_000 },
    ]);
  });

  it('a rule on a card puts each occurrence on its invoice', async () => {
    await phoneA.credit_cards.put({
      id: '0192f0a0-0000-7000-8000-0000000000d1',
      closing_day: 5,
      due_day: 15,
      created_at: NOW.toISOString(),
      client_updated_at: NOW.toISOString(),
    });

    await ruleOnPhoneA({ ...DRAFT, card_id: '0192f0a0-0000-7000-8000-0000000000d1' });

    expect(await occurrences(phoneA)).toMatchObject([
      { invoice_month: '2026-04' },
      { invoice_month: '2026-05' },
    ]);
  });

  it('a paused rule generates nothing new', async () => {
    const ruleId = await ruleOnPhoneA();
    await pauseRule(ruleId, NOW, phoneA);

    await ensure(phoneA, new Date('2026-06-10T15:00:00.000Z'));

    expect(await phoneA.transactions.count()).toBe(2);
  });

  it('resuming a rule does not generate the months it was paused for', async () => {
    const ruleId = await ruleOnPhoneA();
    await pauseRule(ruleId, NOW, phoneA);
    const june = new Date('2026-06-20T15:00:00.000Z');

    await resumeRule(ruleId, TIME_ZONE, june, phoneA);
    await ensure(phoneA, june);

    expect((await occurrences(phoneA)).map((each) => each.date)).toEqual([
      '2026-03-10',
      '2026-04-10',
      '2026-07-10',
      '2026-08-10',
    ]);
  });

  it('resuming a rule that has not started yet keeps its start', async () => {
    const ruleId = await ruleOnPhoneA({ ...DRAFT, start_date: '2026-09-01' });
    await pauseRule(ruleId, NOW, phoneA);

    await resumeRule(ruleId, TIME_ZONE, NOW, phoneA);

    expect((await phoneA.recurring_rules.get(ruleId))?.start_date).toBe('2026-09-01');
  });

  it('a rule whose end passed while it was paused is not resumed, so the paused months do not appear as overdue', async () => {
    const ruleId = await ruleOnPhoneA({ ...DRAFT, end_date: '2026-06-30' });
    await pauseRule(ruleId, NOW, phoneA);
    const december = new Date('2026-12-05T15:00:00.000Z');

    await resumeRule(ruleId, TIME_ZONE, december, phoneA);
    await ensure(phoneA, december);

    expect((await phoneA.recurring_rules.get(ruleId))?.active).toBe(0);
    expect(await phoneA.transactions.count()).toBe(2);
  });

  it('a correction a person made to a month still planned is not reverted by the next generation', async () => {
    const ruleId = await ruleOnPhoneA();
    const april = occurrenceId(ruleId, '2026-04');
    await saveRecord('transactions', { id: april, amount_cents: 13_742 }, LATER, phoneA);

    await ensure(phoneA, LATER);

    expect((await phoneA.transactions.get(april))?.amount_cents).toBe(13_742);
  });

  it('a rule edited after that correction wins over it', async () => {
    const ruleId = await ruleOnPhoneA();
    const april = occurrenceId(ruleId, '2026-04');
    await saveRecord('transactions', { id: april, amount_cents: 13_742 }, LATER, phoneA);

    const afterwards = new Date(LATER.getTime() + 60_000);
    await editRule(ruleId, { ...DRAFT, amount_cents: 12_000 }, afterwards, phoneA);
    await ensure(phoneA, afterwards);

    expect((await phoneA.transactions.get(april))?.amount_cents).toBe(12_000);
  });

  it('pausing and resuming a rule does not undo a correction a person made to a month', async () => {
    const ruleId = await ruleOnPhoneA();
    const april = occurrenceId(ruleId, '2026-04');
    await saveRecord('transactions', { id: april, amount_cents: 13_742 }, LATER, phoneA);
    const pausedAt = new Date(LATER.getTime() + 60_000);
    const resumedAt = new Date(LATER.getTime() + 120_000);

    await pauseRule(ruleId, pausedAt, phoneA);
    await resumeRule(ruleId, TIME_ZONE, resumedAt, phoneA);
    await ensure(phoneA, resumedAt);

    expect((await phoneA.transactions.get(april))?.amount_cents).toBe(13_742);
  });

  it('pausing a rule alone does not undo a correction either', async () => {
    const ruleId = await ruleOnPhoneA();
    const april = occurrenceId(ruleId, '2026-04');
    await saveRecord('transactions', { id: april, amount_cents: 13_742 }, LATER, phoneA);

    await pauseRule(ruleId, new Date(LATER.getTime() + 60_000), phoneA);
    await resumeRule(ruleId, TIME_ZONE, NOW, phoneA);
    await ensure(phoneA, new Date(LATER.getTime() + 120_000));

    expect((await phoneA.transactions.get(april))?.amount_cents).toBe(13_742);
  });

  it('pausing and resuming does not bring back a month a person deleted', async () => {
    const ruleId = await ruleOnPhoneA();
    const april = occurrenceId(ruleId, '2026-04');
    await deleteRecord('transactions', april, LATER, phoneA);
    const resumedAt = new Date(LATER.getTime() + 120_000);

    await pauseRule(ruleId, new Date(LATER.getTime() + 60_000), phoneA);
    await resumeRule(ruleId, TIME_ZONE, resumedAt, phoneA);
    await ensure(phoneA, resumedAt);

    expect((await phoneA.transactions.get(april))?.deleted_at).toBeTruthy();
  });

  it('pausing re-saves nothing but what a person had edited', async () => {
    const ruleId = await ruleOnPhoneA();
    const april = occurrenceId(ruleId, '2026-04');
    await saveRecord('transactions', { id: april, amount_cents: 13_742 }, LATER, phoneA);
    await phoneA.outbox.clear();

    await pauseRule(ruleId, new Date(LATER.getTime() + 60_000), phoneA);

    expect((await phoneA.outbox.toArray()).map((entry) => entry.recordId)).toEqual([ruleId, april]);
  });

  it('resuming a rule this phone does not have does nothing', async () => {
    await resumeRule('gone', TIME_ZONE, NOW, phoneA);

    expect(await phoneA.outbox.count()).toBe(0);
  });

  it('a deleted rule generates nothing new', async () => {
    const ruleId = await ruleOnPhoneA();
    await removeRule(ruleId, NOW, phoneA);

    await ensure(phoneA, new Date('2026-06-10T15:00:00.000Z'));

    expect(await phoneA.transactions.count()).toBe(2);
  });
});
