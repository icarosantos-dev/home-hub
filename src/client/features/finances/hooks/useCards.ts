import { useLiveQuery } from 'dexie-react-hooks';
import type { Card } from '../../../../shared/cards';
import { db } from '../../../lib/db/database';

/** Every card on this device, or undefined while the first read is running (FIN-11). */
export function useCards(): Card[] | undefined {
  return useLiveQuery(async () => (await db.credit_cards.toArray()) as unknown as Card[], []);
}
