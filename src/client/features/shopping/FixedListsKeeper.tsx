import { useEffect } from 'react';
import { readMeta } from '../../lib/db/database';
import { appSync } from '../../lib/sync/app-sync';
import { useAuth } from '../auth/AuthProvider';
import { ensureFixedLists } from './shopping-data';

/** Meta key under which the sync engine stores the epoch it last pulled from (set once a pull finished). */
const EPOCH_KEY = 'epoch';

/**
 * Renders nothing. When a sync finishes, creates Mercado and Farmácia if this device still lacks them, so the lists
 * the other phone made are already here and the app never makes a competing copy (COMP-01, docs/04).
 */
export function FixedListsKeeper() {
  const { state } = useAuth();
  const householdId = state.status === 'authenticated' ? state.me.household.id : null;
  useEffect(() => {
    if (householdId === null) return undefined;
    return appSync.subscribe((status) => {
      if (status === 'idle') void createWhenPulled(householdId);
    });
  }, [householdId]);
  return null;
}

/** Creates the fixed lists once a pull has finished; a local database failure just means the next sync tries again. */
async function createWhenPulled(householdId: string): Promise<void> {
  try {
    if ((await readMeta<string>(EPOCH_KEY)) !== undefined) {
      await ensureFixedLists(householdId, new Date());
    }
  } catch {
    // Nothing is lost: the lists are made after the next finished sync.
  }
}
