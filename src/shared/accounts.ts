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
 * Whether the household has any account, put away or not. The month summary depends on this and not on the accounts in
 * use: archiving them does not undo what was spent (FIN-10).
 */
export function hasExistingAccounts(accounts: readonly Pick<Account, 'deleted_at'>[]): boolean {
  return accounts.some((account) => (account.deleted_at ?? null) === null);
}
