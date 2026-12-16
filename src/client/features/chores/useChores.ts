import { useLiveQuery } from 'dexie-react-hooks';
import { choresToDo, type Chore } from '../../../shared/chores';
import { useFirstSyncDone } from '../../hooks/useFirstSyncDone';
import { db } from '../../lib/db/database';
import { hasDownloaded } from '../../lib/sync/sync-engine';

/** The chores still to do, in list order, kept up to date; undefined until the local database answers (AF-03). */
export function useChoresToDo(): Chore[] | undefined {
  return useLiveQuery(
    async () => choresToDo((await db.chores.toArray()) as unknown as Chore[]),
    [],
  );
}

/**
 * Whether this device has downloaded the household's chores, so an empty list means there are none. A finished first
 * sync is not enough: it may be from before the app knew this table.
 */
export function useChoresDownloaded(): boolean {
  const covered = useLiveQuery(() => hasDownloaded('chores', db), []) ?? false;
  return useFirstSyncDone() && covered;
}
