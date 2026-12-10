import type { AccountType } from './schemas/sync';

/** The columns of an account the screens read (docs/04 › accounts). */
export interface Account {
  id: string;
  name: string;
  type: AccountType;
  opening_balance_cents: number;
  opening_date: string;
  sort_order: number;
  archived_at: string | null;
  deleted_at?: string | null;
}

/** By manual position and then by name as a person would order it. */
function byPositionThenName(a: Account, b: Account): number {
  return a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'pt-BR');
}

/** The accounts that exist, filtered by whether they are archived, in screen order. */
function accountsWhere(accounts: readonly Account[], archived: boolean): Account[] {
  return accounts
    .filter((account) => (account.deleted_at ?? null) === null)
    .filter((account) => (account.archived_at !== null) === archived)
    .sort(byPositionThenName);
}

/** The accounts in use (FIN-01). */
export function activeAccounts(accounts: readonly Account[]): Account[] {
  return accountsWhere(accounts, false);
}

/** The accounts put away, whose history stays (FIN-01). */
export function archivedAccounts(accounts: readonly Account[]): Account[] {
  return accountsWhere(accounts, true);
}

/**
 * What the active accounts hold together. With no transactions yet, an account's balance is its opening balance;
 * movements and adjustments enter with FIN-02 and FIN-08.
 */
export function totalBalanceCents(accounts: readonly Account[]): number {
  return activeAccounts(accounts).reduce(
    (total, account) => total + account.opening_balance_cents,
    0,
  );
}
