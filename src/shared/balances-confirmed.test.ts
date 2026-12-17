import { describe, expect, it } from 'vitest';
import { accountBalanceCents } from './balances';
import type { Transaction } from './transactions';

const ACCOUNT = { id: 'a1', opening_balance_cents: 100_000, opening_date: '2026-01-01' };
const TIME_ZONE = 'America/Sao_Paulo';
const TODAY = '2026-03-10';

/** "At this moment today the account held R$ 500,00." */
const adjustment: Transaction = {
  id: 'adjustment',
  kind: 'adjustment',
  amount_cents: 0,
  reported_balance_cents: 50_000,
  date: TODAY,
  account_id: 'a1',
  to_account_id: null,
  category_id: null,
  member_id: 'u1',
  description: null,
  status: 'confirmed',
  created_at: '2026-03-10T15:00:00.000Z',
};

/** A bill of R$ 100,00 generated weeks ago and paid today, at the given moment. */
function billPaidAt(confirmedAt: string): Transaction {
  return {
    ...adjustment,
    id: 'bill',
    kind: 'expense',
    amount_cents: 10_000,
    reported_balance_cents: null,
    category_id: 'c1',
    recurring_rule_id: 'r1',
    created_at: '2026-02-01T12:00:00.000Z',
    confirmed_at: confirmedAt,
  };
}

describe('FIN-08, FIN-18: a planned bill paid on the day of an adjustment', () => {
  it.each([
    [
      'after the adjustment, so it comes off the reported balance',
      '2026-03-10T16:00:00.000Z',
      40_000,
    ],
    [
      'before the adjustment, so the reported balance already has it',
      '2026-03-10T14:00:00.000Z',
      50_000,
    ],
  ])('is paid %s', (_when, confirmedAt, expected) => {
    const balance = accountBalanceCents(
      ACCOUNT,
      [adjustment, billPaidAt(confirmedAt)],
      TODAY,
      TIME_ZONE,
    );

    expect(balance).toBe(expected);
  });
});
