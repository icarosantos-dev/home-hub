import { useLiveQuery } from 'dexie-react-hooks';
import type { Transaction } from '../../../../shared/transactions';
import { db } from '../../../lib/db/database';

/**
 * The transactions on this device that already happened, or undefined while the first read is running (FIN-02). Planned
 * ones are left out: they are not spending yet, so no statement, total or default may see them (FIN-17).
 */
export function useTransactions(): Transaction[] | undefined {
  return useLiveQuery(async () => {
    const stored = (await db.transactions.toArray()) as unknown as Transaction[];
    return stored.filter((transaction) => transaction.status !== 'planned');
  }, []);
}
