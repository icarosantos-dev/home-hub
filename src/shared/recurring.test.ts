import { describe, expect, it } from 'vitest';
import {
  nextOccurrenceDate,
  occurrenceDates,
  occurrenceId,
  occurrenceUpdate,
  plannedOccurrences,
  type RecurringRule,
} from './recurring';
import type { Transaction } from './transactions';
import { uuidV5 } from './uuid';

/** A monthly bill due on the 10th, with whatever a case changes. */
function rule(overrides: Partial<RecurringRule> = {}): RecurringRule {
  return {
    id: '0197a000-0000-7000-8000-000000000001',
    kind: 'expense',
    description: 'Internet',
    amount_cents: 10_000,
    category_id: 'category-1',
    account_id: 'account-1',
    card_id: null,
    member_id: 'member-1',
    tag_ids: '[]',
    frequency: 'monthly',
    day_of_month: 10,
    month_of_year: null,
    start_date: '2026-03-01',
    end_date: null,
    active: 1,
    ...overrides,
  };
}

const TODAY = '2026-03-17';

describe('FIN-17: the dates a rule falls on', () => {
  it('goes from the start of the rule to two months after today', () => {
    expect(occurrenceDates(rule(), TODAY)).toEqual(['2026-03-10', '2026-04-10', '2026-05-10']);
  });

  it.each([
    ['2026-05-17', ['2026-03-17', '2026-04-17', '2026-05-17']],
    ['2026-05-18', ['2026-03-18', '2026-04-18']],
  ])('the horizon includes its own day: first one on %s', (last, expected) => {
    const day = Number(expected[0]?.slice(-2));
    const dates = occurrenceDates(rule({ day_of_month: day }), TODAY);

    expect(dates).toEqual(expected);
    expect(dates.includes(last)).toBe(last <= '2026-05-17');
  });

  it('does not make one before the start date', () => {
    expect(occurrenceDates(rule({ start_date: '2026-03-11' }), TODAY)).toEqual([
      '2026-04-10',
      '2026-05-10',
    ]);
  });

  it('makes one on the start date itself', () => {
    expect(occurrenceDates(rule({ start_date: '2026-03-10' }), TODAY)[0]).toBe('2026-03-10');
  });

  it.each([
    ['2026-04-10', ['2026-03-10', '2026-04-10']],
    ['2026-04-09', ['2026-03-10']],
  ])('stops at the end date, which is included: %s', (end, expected) => {
    expect(occurrenceDates(rule({ end_date: end }), TODAY)).toEqual(expected);
  });

  it('catches up on every month a phone was away for', () => {
    expect(occurrenceDates(rule(), '2026-07-02')).toEqual([
      '2026-03-10',
      '2026-04-10',
      '2026-05-10',
      '2026-06-10',
      '2026-07-10',
      '2026-08-10',
    ]);
  });

  it('uses the last day of a shorter month and goes back to the day of the rule afterwards', () => {
    const monthly = rule({ day_of_month: 31, start_date: '2027-01-01' });

    expect(occurrenceDates(monthly, '2027-02-28')).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
    ]);
  });

  it('crosses the turn of the year', () => {
    expect(occurrenceDates(rule({ start_date: '2026-11-01' }), '2026-11-15')).toEqual([
      '2026-11-10',
      '2026-12-10',
      '2027-01-10',
    ]);
  });

  it('makes a yearly one only in its month', () => {
    const yearly = rule({ frequency: 'yearly', month_of_year: 5 });

    expect(occurrenceDates(yearly, TODAY)).toEqual(['2026-05-10']);
    expect(occurrenceDates(yearly, '2027-04-01')).toEqual(['2026-05-10', '2027-05-10']);
  });

  it.each([
    ['2027-01-15', '2027-02-28'],
    ['2028-01-15', '2028-02-29'],
  ])('a yearly one on 29/02 seen from %s falls on %s', (today, expected) => {
    const yearly = rule({
      frequency: 'yearly',
      month_of_year: 2,
      day_of_month: 29,
      start_date: today,
    });

    expect(occurrenceDates(yearly, today)).toEqual([expected]);
  });

  it('makes none while the rule is paused', () => {
    expect(occurrenceDates(rule({ active: 0 }), TODAY)).toEqual([]);
  });

  it('makes none for a deleted rule', () => {
    expect(occurrenceDates(rule({ deleted_at: '2026-03-02T00:00:00.000Z' }), TODAY)).toEqual([]);
  });

  it('makes none when it only starts after the horizon', () => {
    expect(occurrenceDates(rule({ start_date: '2026-06-01' }), TODAY)).toEqual([]);
  });
});

describe('FIN-16: when a rule comes next', () => {
  it.each([
    ['2026-03-09', '2026-03-10'],
    ['2026-03-10', '2026-03-10'],
    ['2026-03-11', '2026-04-10'],
  ])('seen from %s it is %s', (today, expected) => {
    expect(nextOccurrenceDate(rule(), today)).toBe(expected);
  });

  it('looks past the horizon for a yearly rule', () => {
    const yearly = rule({ frequency: 'yearly', month_of_year: 1 });

    expect(nextOccurrenceDate(yearly, TODAY)).toBe('2027-01-10');
  });

  it('looks ahead to a rule that has not started', () => {
    expect(nextOccurrenceDate(rule({ start_date: '2027-06-05' }), TODAY)).toBe('2027-06-10');
  });

  it('has none after the end date', () => {
    expect(nextOccurrenceDate(rule({ end_date: '2026-03-16' }), TODAY)).toBeNull();
  });

  it('has none while paused', () => {
    expect(nextOccurrenceDate(rule({ active: 0 }), TODAY)).toBeNull();
  });
});

describe('FIN-17: the id of an occurrence', () => {
  it('is the same on every device for the same rule and month', () => {
    expect(occurrenceId(rule().id, '2026-03')).toBe(occurrenceId(rule().id, '2026-03'));
  });

  it('changes with the month and with the rule', () => {
    const id = occurrenceId(rule().id, '2026-03');

    expect(occurrenceId(rule().id, '2026-04')).not.toBe(id);
    expect(occurrenceId('0197a000-0000-7000-8000-000000000002', '2026-03')).not.toBe(id);
  });

  it('is a UUID v5 of the rule and the month, which must never change', () => {
    expect(occurrenceId(rule().id, '2026-03')).toBe(
      uuidV5('9b1f4c62-3a7e-4d15-8c2b-6e0a5f3d7b91', `${rule().id}:2026-03`),
    );
  });
});

describe('FIN-17: the planned transactions of a rule', () => {
  it('copies the rule into a planned transaction on each date', () => {
    const occurrences = plannedOccurrences(rule({ end_date: '2026-03-31' }), TODAY, null);

    expect(occurrences).toEqual([
      {
        id: occurrenceId(rule().id, '2026-03'),
        recurring_rule_id: rule().id,
        status: 'planned',
        kind: 'expense',
        amount_cents: 10_000,
        date: '2026-03-10',
        account_id: 'account-1',
        card_id: null,
        invoice_month: null,
        invoice_corrected: 0,
        category_id: 'category-1',
        member_id: 'member-1',
        tag_ids: '[]',
        description: 'Internet',
      },
    ]);
  });

  it.each([
    [5, '2026-03'],
    [25, '2026-04'],
  ])('on a card, the one of day %i goes on the invoice of %s', (day, invoiceMonth) => {
    const onCard = rule({ card_id: 'card-1', day_of_month: day, end_date: '2026-03-31' });

    const [first] = plannedOccurrences(onCard, TODAY, { closing_day: 20, due_day: 28 });

    expect(first?.invoice_month).toBe(invoiceMonth);
  });

  it('makes none for a card this device does not have, since it cannot tell the invoice', () => {
    expect(plannedOccurrences(rule({ card_id: 'card-1' }), TODAY, null)).toEqual([]);
  });
});

describe('FIN-17: what editing a rule changes on an occurrence', () => {
  const card = { closing_day: 20, due_day: 28 };

  /** The stored occurrence of March of a rule, with whatever a case changes. */
  function stored(of: RecurringRule, overrides: Partial<Transaction> = {}): Transaction {
    const [fields] = plannedOccurrences(of, '2026-03-01', card);
    if (!fields) throw new Error('the rule has no occurrence');
    return { ...fields, to_account_id: null, created_at: '2026-03-01T12:00:00.000Z', ...overrides };
  }

  it('is nothing when the occurrence already says what the rule says', () => {
    expect(occurrenceUpdate(stored(rule()), rule(), '2026-03-05', null)).toBeNull();
  });

  it.each<[string, Partial<RecurringRule>, Partial<Transaction>]>([
    ['amount', { amount_cents: 12_000 }, { amount_cents: 12_000 }],
    ['description', { description: 'Fibra' }, { description: 'Fibra' }],
    ['category', { category_id: 'category-2' }, { category_id: 'category-2' }],
    ['account', { account_id: 'account-2' }, { account_id: 'account-2' }],
    ['person', { member_id: 'member-2' }, { member_id: 'member-2' }],
    ['tags', { tag_ids: '["tag-1"]' }, { tag_ids: '["tag-1"]' }],
    ['day', { day_of_month: 20 }, { date: '2026-03-20' }],
    ['card', { card_id: 'card-1' }, { card_id: 'card-1', invoice_month: '2026-03' }],
  ])('follows a change of %s', (_name, change, expected) => {
    expect(occurrenceUpdate(stored(rule()), rule(change), '2026-03-05', card)).toMatchObject(
      expected,
    );
  });

  it('keeps the invoice when neither the date nor the card changed, even if the card closes on another day now', () => {
    const onCard = rule({ card_id: 'card-1' });
    const update = occurrenceUpdate(
      stored(onCard),
      { ...onCard, amount_cents: 12_000 },
      '2026-03-05',
      { closing_day: 5, due_day: 15 },
    );

    expect(update?.invoice_month).toBe('2026-03');
  });

  it('recalculates the invoice when the day changes', () => {
    const onCard = rule({ card_id: 'card-1' });
    const update = occurrenceUpdate(
      stored(onCard),
      { ...onCard, day_of_month: 25 },
      '2026-03-05',
      card,
    );

    expect(update?.invoice_month).toBe('2026-04');
  });

  it('keeps the date when the new day of the rule has already passed this month, so the bill is not born overdue', () => {
    const edited = rule({ day_of_month: 3, amount_cents: 12_000 });

    expect(occurrenceUpdate(stored(rule()), edited, '2026-03-05', null)).toMatchObject({
      date: '2026-03-10',
      amount_cents: 12_000,
    });
  });

  it('is nothing when the only change would move the date into the past', () => {
    expect(
      occurrenceUpdate(stored(rule()), rule({ day_of_month: 3 }), '2026-03-05', null),
    ).toBeNull();
  });

  it('leaves alone an occurrence whose day has passed', () => {
    const edited = rule({ amount_cents: 12_000 });

    expect(occurrenceUpdate(stored(rule()), edited, '2026-03-11', null)).toBeNull();
  });

  it('still changes one that is due today', () => {
    const edited = rule({ amount_cents: 12_000 });

    expect(occurrenceUpdate(stored(rule()), edited, '2026-03-10', null)).not.toBeNull();
  });

  it('leaves alone one that was confirmed', () => {
    const edited = rule({ amount_cents: 12_000 });
    const paid = stored(rule(), { status: 'confirmed' });

    expect(occurrenceUpdate(paid, edited, '2026-03-05', null)).toBeNull();
  });

  it('leaves alone one that was deleted', () => {
    const edited = rule({ amount_cents: 12_000 });
    const gone = stored(rule(), { deleted_at: '2026-03-02T00:00:00.000Z' });

    expect(occurrenceUpdate(gone, edited, '2026-03-05', null)).toBeNull();
  });

  it('leaves alone one whose month is no longer in the schedule', () => {
    const edited = rule({ frequency: 'yearly', month_of_year: 4, amount_cents: 12_000 });

    expect(occurrenceUpdate(stored(rule()), edited, '2026-03-05', null)).toBeNull();
  });
});
