import { describe, expect, it } from 'vitest';
import { activeAccounts, archivedAccounts, type Account, hasExistingAccounts } from './accounts';
import { totalBalanceCents } from './balances';

/** An account with the given fields replaced. */
function account(overrides: Partial<Account>): Account {
  return {
    id: 'a',
    name: 'Conta',
    type: 'checking',
    opening_balance_cents: 0,
    opening_date: '2026-01-01',
    sort_order: 0,
    archived_at: null,
    ...overrides,
  };
}

const ACCOUNTS = [
  account({ id: '1', name: 'poupança', opening_balance_cents: 500 }),
  account({ id: '2', name: 'Carteira', opening_balance_cents: -200 }),
  account({ id: '3', name: 'Água', opening_balance_cents: 30 }),
  account({ id: '4', name: 'Zeta', sort_order: 1 }),
  account({
    id: '5',
    name: 'Antiga',
    opening_balance_cents: 9000,
    archived_at: '2026-02-01T00:00:00.000Z',
  }),
  account({ id: '6', name: 'Apagada', deleted_at: '2026-02-01T00:00:00.000Z' }),
  account({
    id: '7',
    name: 'Banco velho',
    archived_at: '2026-02-01T00:00:00.000Z',
    deleted_at: null,
  }),
];

const names = (accounts: Account[]) => accounts.map((each) => each.name);

describe('FIN-01: accounts of the household', () => {
  it('lists the active ones by position and then by name, ignoring accents and case', () => {
    expect(names(activeAccounts(ACCOUNTS))).toEqual(['Água', 'Carteira', 'poupança', 'Zeta']);
  });

  it('puts a smaller position first, whatever the names', () => {
    const ordered = activeAccounts([
      account({ name: 'A', sort_order: 3 }),
      account({ name: 'B', sort_order: 2 }),
    ]);
    expect(names(ordered)).toEqual(['B', 'A']);
  });

  it('keeps the archived ones apart, also in order', () => {
    expect(names(archivedAccounts(ACCOUNTS))).toEqual(['Antiga', 'Banco velho']);
  });

  it('does not change the list it receives', () => {
    const before = names(ACCOUNTS);
    activeAccounts(ACCOUNTS);
    expect(names(ACCOUNTS)).toEqual(before);
  });

  it('adds up only the active accounts', () => {
    expect(totalBalanceCents(ACCOUNTS, [], '2026-12-10', 'America/Sao_Paulo')).toBe(330);
    expect(totalBalanceCents([], [], '2026-12-10', 'America/Sao_Paulo')).toBe(0);
  });
});

describe('FIN-10: whether the household has any account', () => {
  const deleted_at = '2026-03-11T00:00:00.000Z';

  it.each([
    ['none', [], false],
    ['one in use', [{ deleted_at: null }], true],
    ['one without the deleted column', [{}], true],
    ['only a deleted one', [{ deleted_at }], false],
    ['a deleted one and one in use', [{ deleted_at }, { deleted_at: null }], true],
  ])('%s: %s', (_name, accounts, expected) => {
    expect(hasExistingAccounts(accounts)).toBe(expected);
  });
});
