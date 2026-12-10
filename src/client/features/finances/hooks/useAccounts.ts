import { useLiveQuery } from 'dexie-react-hooks';
import type { Account } from '../../../../shared/accounts';
import { db } from '../../../lib/db/database';

/** Every account on this device, or undefined while the first read is running (FIN-01). */
export function useAccounts(): Account[] | undefined {
  return useLiveQuery(async () => (await db.accounts.toArray()) as unknown as Account[], []);
}
