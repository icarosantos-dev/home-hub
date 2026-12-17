import { useLiveQuery } from 'dexie-react-hooks';
import type { Transaction } from '../../../../shared/transactions';
import { db } from '../../../lib/db/database';

/** The planned transactions on this device, or undefined while the first read is running (FIN-18). */
export function usePlanned(): Transaction[] | undefined {
  return useLiveQuery(async () => {
    const stored = (await db.transactions.toArray()) as unknown as Transaction[];
    return stored.filter((transaction) => transaction.status === 'planned');
  }, []);
}
