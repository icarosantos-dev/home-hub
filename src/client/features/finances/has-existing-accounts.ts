import type { Account } from '../../../shared/accounts';

/**
 * Whether the household has any account, put away or not. The month summary depends on this and not on the accounts in
 * use: archiving them does not undo what was spent (FIN-10).
 */
export function hasExistingAccounts(accounts: readonly Account[]): boolean {
  return accounts.some((account) => (account.deleted_at ?? null) === null);
}
