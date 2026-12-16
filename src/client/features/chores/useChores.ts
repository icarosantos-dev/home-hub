import { useLiveQuery } from 'dexie-react-hooks';
import { choresToDo, type Chore } from '../../../shared/chores';
import { db } from '../../lib/db/database';

/** The chores still to do, in list order, kept up to date; undefined until the local database answers (AF-03). */
export function useChoresToDo(): Chore[] | undefined {
  return useLiveQuery(
    async () => choresToDo((await db.chores.toArray()) as unknown as Chore[]),
    [],
  );
}
