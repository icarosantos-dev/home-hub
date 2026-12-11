import { useLiveQuery } from 'dexie-react-hooks';
import type { Transaction } from '../../../../shared/transactions';
import { db } from '../../../lib/db/database';

/** Every transaction on this device, or undefined while the first read is running (FIN-02). */
export function useTransactions(): Transaction[] | undefined {
  return useLiveQuery(
    async () => (await db.transactions.toArray()) as unknown as Transaction[],
    [],
  );
}
