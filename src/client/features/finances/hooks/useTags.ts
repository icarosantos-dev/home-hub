import { useLiveQuery } from 'dexie-react-hooks';
import type { Tag } from '../../../../shared/tags';
import { db } from '../../../lib/db/database';

/** Every tag on this device, or undefined while the first read is running (FIN-07). */
export function useTags(): Tag[] | undefined {
  return useLiveQuery(async () => (await db.tags.toArray()) as unknown as Tag[], []);
}
