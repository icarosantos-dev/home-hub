import { describe, expect, it } from 'vitest';
import type { Account } from './accounts';
import { monthForecast } from './forecast';
import type { RecurringRule } from './recurring';
import type { Transaction } from './transactions';

const TODAY = '2026-03-10';
const TIME_ZONE = 'America/Sao_Paulo';

const account: Account = {
  id: 'a1',
  name: 'Conta',
  type: 'checking',
  opening_balance_cents: 100_000,
  opening_date: '2026-01-01',
  sort_order: 0,
  archived_at: null,
};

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
const salaryRule: RecurringRule = { ...rule, id: 'r2', kind: 'income' };
const rules = [rule, salaryRule];

let made = 0;

/** A confirmed expense of R$ 100,00 today from the account, with whatever a case changes. */
function movement(overrides: Partial<Transaction> = {}): Transaction {
  made += 1;
  return {
    id: `t${made}`,
    kind: 'expense',
    amount_cents: 10_000,
    date: TODAY,
    account_id: 'a1',
    to_account_id: null,
    category_id: 'c1',
    member_id: 'u1',
    description: null,
    status: 'confirmed',
    created_at: '2026-03-10T12:00:00.000Z',
    ...overrides,
  };
}

/** A bill the rule expects, still waiting. */
const bill = (overrides: Partial<Transaction> = {}) =>
  movement({ status: 'planned', recurring_rule_id: 'r1', date: '2026-03-20', ...overrides });
/** An income the salary rule expects, still waiting. */
const income = (overrides: Partial<Transaction> = {}) =>
  bill({ kind: 'income', recurring_rule_id: 'r2', ...overrides });
/** A confirmed purchase on a card, on the invoice due in a month. */
const purchase = (month: string, overrides: Partial<Transaction> = {}) =>
  movement({ card_id: 'k1', invoice_month: month, ...overrides });
/** A payment of the invoice due in a month. */
const payment = (month: string, overrides: Partial<Transaction> = {}) =>
  movement({
    kind: 'card_payment',
    category_id: null,
    card_id: 'k1',
    invoice_month: month,
    ...overrides,
  });

/** The forecast of March seen on the 10th. */
const forecastOf = (transactions: Transaction[], expectedBy = rules) =>
  monthForecast({
    accounts: [account],
    transactions,
    rules: expectedBy,
    today: TODAY,
    timeZone: TIME_ZONE,
  });

describe('FIN-20: the forecast for the end of the month', () => {
  it('with nothing planned is the balance of today', () => {
    expect(forecastOf([])).toEqual({
      balanceCents: 100_000,
      scheduledCents: 0,
      incomeCents: 0,
      billsCents: 0,
      invoicesCents: 0,
      totalCents: 100_000,
    });
  });

  it('adds what is still to come in and takes off what is still to pay', () => {
    expect(forecastOf([income({ amount_cents: 500_000 }), bill()])).toMatchObject({
      incomeCents: 500_000,
      billsCents: 10_000,
      totalCents: 590_000,
    });
  });

  it.each([
    ['a bill on the last day of the month', bill({ date: '2026-03-31' }), 10_000],
    ['an overdue bill of last month', bill({ date: '2026-02-10' }), 10_000],
    ['a bill of next month, already generated', bill({ date: '2026-04-01' }), 0],
    ['a skipped bill', bill({ deleted_at: '2026-03-02T00:00:00.000Z' }), 0],
  ])('counts %s as %i', (_what, transaction, expected) => {
    expect(forecastOf([transaction]).billsCents).toBe(expected);
  });

  it('leaves out the bills of a paused rule', () => {
    expect(forecastOf([bill()], [{ ...rule, active: 0 }]).billsCents).toBe(0);
  });

  it.each([
    ['of this month', income({ date: '2026-03-31' }), 10_000],
    ['of next month', income({ date: '2026-04-01' }), 0],
    ['late since last month', income({ date: '2026-02-28' }), 0],
  ])('counts an income %s as %i', (_what, transaction, expected) => {
    expect(forecastOf([transaction]).incomeCents).toBe(expected);
  });

  it.each([
    ['dated later this month', '2026-03-28', -10_000],
    ['dated next month', '2026-04-02', 0],
    ['dated today, already in the balance', TODAY, 0],
  ])('counts a confirmed expense %s as %i scheduled', (_what, date, expected) => {
    expect(forecastOf([movement({ date })]).scheduledCents).toBe(expected);
  });
});

describe('FIN-20: what is planned for an account put away', () => {
  const putAway: Account = { ...account, id: 'old', archived_at: '2026-03-01T00:00:00.000Z' };

  it.each([
    ['an income', income({ account_id: 'old', amount_cents: 500_000 })],
    ['a bill', bill({ account_id: 'old' })],
  ])('does not count %s, because that account is not in the balance', (_what, transaction) => {
    const forecast = monthForecast({
      accounts: [account, putAway],
      transactions: [transaction],
      rules,
      today: TODAY,
      timeZone: TIME_ZONE,
    });

    expect(forecast.totalCents).toBe(100_000);
  });
});

describe('FIN-20: the invoices due in the month', () => {
  it.each([
    ['nothing paid yet', [purchase('2026-03', { amount_cents: 30_000 })], 30_000],
    [
      'partly paid, so only what is left',
      [purchase('2026-03', { amount_cents: 30_000 }), payment('2026-03')],
      20_000,
    ],
    [
      'paid beyond its total',
      [purchase('2026-03'), payment('2026-03', { amount_cents: 15_000 })],
      0,
    ],
    ['due next month', [purchase('2026-04')], 0],
    ['due last month', [purchase('2026-02')], 0],
    [
      'with a deleted purchase',
      [purchase('2026-03', { deleted_at: '2026-03-02T00:00:00.000Z' })],
      0,
    ],
  ])('an invoice %s counts %s', (_what, transactions, expected) => {
    expect(forecastOf(transactions).invoicesCents).toBe(expected);
  });

  it('a payment scheduled for next month takes nothing off what this month still owes', () => {
    const transactions = [purchase('2026-03'), payment('2026-03', { date: '2026-04-02' })];

    expect(forecastOf(transactions)).toMatchObject({ invoicesCents: 10_000, totalCents: 90_000 });
  });

  it('a card paid beyond its total takes nothing off another card', () => {
    const transactions = [
      purchase('2026-03'),
      payment('2026-03', { amount_cents: 50_000 }),
      purchase('2026-03', { card_id: 'k2' }),
    ];

    expect(forecastOf(transactions).invoicesCents).toBe(10_000);
  });

  it('a subscription on a card not confirmed yet counts on its invoice, not as a bill', () => {
    const subscription = bill({ card_id: 'k1', invoice_month: '2026-03' });

    expect(forecastOf([subscription])).toMatchObject({ billsCents: 0, invoicesCents: 10_000 });
  });

  it('a subscription on a card whose invoice is due next month does not count', () => {
    const subscription = bill({ card_id: 'k1', invoice_month: '2026-04' });

    expect(forecastOf([subscription]).invoicesCents).toBe(0);
  });
});

describe('FIN-20: nothing is counted twice', () => {
  const waiting = bill();
  const confirmed = (amountCents: number, date = TODAY): Transaction => ({
    ...waiting,
    status: 'confirmed',
    amount_cents: amountCents,
    date,
    confirmed_at: '2026-03-10T13:00:00.000Z',
  });

  it.each([
    ['at the estimate, today', confirmed(10_000), 90_000],
    ['at the estimate, dated later this month', confirmed(10_000, '2026-03-25'), 90_000],
    ['R$ 25,00 dearer', confirmed(12_500), 87_500],
  ])('a bill paid %s leaves the forecast at %i', (_how, paid, expected) => {
    expect(forecastOf([waiting]).totalCents).toBe(90_000);
    expect(forecastOf([paid]).totalCents).toBe(expected);
  });

  it.each([
    ['today', TODAY],
    ['with a date later this month', '2026-03-28'],
  ])('paying an invoice %s leaves the forecast as it was', (_when, date) => {
    const bought = purchase('2026-03');

    expect(forecastOf([bought]).totalCents).toBe(90_000);
    expect(forecastOf([bought, payment('2026-03', { date })]).totalCents).toBe(90_000);
  });
});
