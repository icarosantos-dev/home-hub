import { useLiveQuery } from 'dexie-react-hooks';
import {
  attentionCount,
  choresToDo,
  doneHistory,
  type Chore,
  type ChoreCompletion,
  type DoneEntry,
} from '../../../shared/chores';
import { useToday } from '../../hooks/useToday';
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

/** How many chores are overdue or due today, kept up to date; undefined until the local database answers (AF-06). */
export function useAttentionCount(timeZone: string): number | undefined {
  const today = useToday(timeZone);
  const chores = useChoresToDo();
  return chores === undefined ? undefined : attentionCount(chores, today);
}

/** What was done, most recent first, kept up to date; undefined until the local database answers (AF-05). */
export function useDoneHistory(): DoneEntry[] | undefined {
  return useLiveQuery(async () => {
    const [completions, chores] = await Promise.all([
      db.chore_completions.toArray(),
      db.chores.toArray(),
    ]);
    return doneHistory(completions as unknown as ChoreCompletion[], chores as unknown as Chore[]);
  }, []);
}

/**
 * Whether this device has downloaded the household's chores, so an empty list means there are none. A finished first
 * sync is not enough: it may be from before the app knew this table.
 */
export function useChoresDownloaded(table: 'chores' | 'chore_completions' = 'chores'): boolean {
  const covered = useLiveQuery(() => hasDownloaded(table, db), [table]) ?? false;
  return useFirstSyncDone() && covered;
}
