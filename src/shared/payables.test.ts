import { describe, expect, it } from 'vitest';
import { payables } from './payables';
import type { RecurringRule } from './recurring';
import type { Transaction } from './transactions';

const TODAY = '2026-03-10';

const rule: RecurringRule = {
  id: 'r1',
  kind: 'expense',
  description: 'Internet',
  amount_cents: 10_000,
  category_id: 'c1',
  account_id: 'a1',
  card_id: null,
  member_id: 'u1',
  tag_ids: '[]',
  frequency: 'monthly',
  day_of_month: 10,
  month_of_year: null,
  start_date: '2026-01-01',
  end_date: null,
  active: 1,
};

/** A planned occurrence of the rule on a date. */
function planned(date: string, overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: `t-${date}`,
    kind: 'expense',
    amount_cents: 10_000,
    date,
    account_id: 'a1',
    to_account_id: null,
    category_id: 'c1',
    member_id: 'u1',
    description: 'Internet',
    status: 'planned',
    recurring_rule_id: 'r1',
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('FIN-18: the status of a planned transaction', () => {
  it.each([
    ['2026-02-10', 'overdue'],
    ['2026-03-09', 'overdue'],
    ['2026-03-10', 'due_soon'],
    ['2026-03-13', 'due_soon'],
    ['2026-03-14', 'upcoming'],
    ['2026-05-10', 'upcoming'],
  ])('on %s, seen on 2026-03-10, is %s', (date, status) => {
    expect(payables([planned(date)], [rule], TODAY).map((each) => each.status)).toEqual([status]);
  });

  it('counts the three days across the end of a month', () => {
    const [item] = payables([planned('2026-03-02')], [rule], '2026-02-27');

    expect(item?.status).toBe('due_soon');
  });
});

describe('FIN-18, FIN-19: what is listed', () => {
  it('has incomes as well as expenses, the oldest date first', () => {
    const income = planned('2026-03-05', { id: 'income', kind: 'income' });
    const listed = payables([planned('2026-04-10'), income], [rule], TODAY);

    expect(listed.map((each) => each.transaction.id)).toEqual(['income', 't-2026-04-10']);
  });

  it.each([
    ['what already happened', planned(TODAY, { status: 'confirmed' })],
    ['a skipped month', planned(TODAY, { deleted_at: '2026-03-01T00:00:00.000Z' })],
    ['a row with no rule', planned(TODAY, { recurring_rule_id: null })],
    ['a row of a rule this device does not have', planned(TODAY, { recurring_rule_id: 'other' })],
  ])('leaves out %s', (_what, transaction) => {
    expect(payables([transaction], [rule], TODAY)).toEqual([]);
  });

  it.each([
    ['is paused', { active: 0 as const }],
    ['was deleted', { deleted_at: '2026-03-01T00:00:00.000Z' }],
    ['now ends before the date', { end_date: '2026-03-09' }],
  ])('leaves out the months of a rule that %s', (_what, change) => {
    expect(payables([planned(TODAY)], [{ ...rule, ...change }], TODAY)).toEqual([]);
  });

  it('keeps a month from before the start of the rule: resuming moves the start, and an unpaid bill from before the pause is still owed', () => {
    const resumed = { ...rule, start_date: '2026-03-10' };

    expect(payables([planned('2026-01-10')], [resumed], TODAY)).toHaveLength(1);
  });

  it('keeps the first and the last day of the period of the rule', () => {
    const bounded = { ...rule, start_date: TODAY, end_date: TODAY };

    expect(payables([planned(TODAY)], [bounded], TODAY)).toHaveLength(1);
  });
});
