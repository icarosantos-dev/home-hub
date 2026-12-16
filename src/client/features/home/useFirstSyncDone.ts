import { useLiveQuery } from 'dexie-react-hooks';
import { db, DOWNLOAD_COMPLETE_KEY } from '../../lib/db/database';

/**
 * Whether this device has finished a first sync. Until then an empty local database says nothing about the household,
 * so no screen should claim there is nothing yet.
 */
export function useFirstSyncDone(): boolean {
  return (
    useLiveQuery(async () => (await db.meta.get(DOWNLOAD_COMPLETE_KEY)) !== undefined, []) ?? false
  );
}
