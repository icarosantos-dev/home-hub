import type { AccountType } from '../../../shared/schemas/sync';
import { newId } from '../../lib/db/new-id';
import { saveRecord } from '../../lib/db/outbox';

/** What the account form saves (FIN-01). */
export interface AccountDraft {
  name: string;
  type: AccountType;
  opening_balance_cents: number;
  opening_date: string;
}

/** Creates an account and returns its id; the id is made on the device so it works offline (FIN-01). */
export async function createAccount(draft: AccountDraft, now: Date): Promise<string> {
  const id = newId(now);
  await saveRecord(
    'accounts',
    { id, ...draft, color: null, sort_order: 0, archived_at: null },
    now,
  );
  return id;
}

/** Changes what the form edits (FIN-01). */
export async function editAccount(
  accountId: string,
  draft: AccountDraft,
  now: Date,
): Promise<void> {
  await saveRecord('accounts', { id: accountId, ...draft }, now);
}

/** Puts an account away without losing its history (FIN-01). */
export async function archiveAccount(accountId: string, now: Date): Promise<void> {
  await saveRecord('accounts', { id: accountId, archived_at: now.toISOString() }, now);
}

/** Brings an archived account back (FIN-01). */
export async function unarchiveAccount(accountId: string, now: Date): Promise<void> {
  await saveRecord('accounts', { id: accountId, archived_at: null }, now);
}
