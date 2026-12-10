import { useLiveQuery } from 'dexie-react-hooks';
import type { Category } from '../../../../shared/categories';
import { db } from '../../../lib/db/database';

/** Every category on this device, or undefined while the first read is running (FIN-06). */
export function useCategories(): Category[] | undefined {
  return useLiveQuery(async () => (await db.categories.toArray()) as unknown as Category[], []);
}
