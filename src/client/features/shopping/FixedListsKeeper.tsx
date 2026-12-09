import { useEffect } from 'react';
import { appSync } from '../../lib/sync/app-sync';
import { useAuth } from '../auth/AuthProvider';
import { ensureFixedLists } from './shopping-data';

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
    await ensureFixedLists(householdId, new Date());
  } catch {
    // Nothing is lost: the lists are made after the next finished sync.
  }
}
