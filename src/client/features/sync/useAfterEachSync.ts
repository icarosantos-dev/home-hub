import { useEffect } from 'react';
import { appSync } from '../../lib/sync/app-sync';
import { useAuth } from '../auth/AuthProvider';

/** Runs a local task; a local database failure just means the next sync tries again, with nothing lost. */
async function attempt(task: () => Promise<void>): Promise<void> {
  try {
    await task();
  } catch {
    // Tried again after the next finished sync.
  }
}

/** Runs `task` for the signed-in household every time a sync finishes. `task` must be a stable function. */
export function useAfterEachSync(task: (householdId: string, now: Date) => Promise<void>): void {
  const { state } = useAuth();
  const householdId = state.status === 'authenticated' ? state.me.household.id : null;
  useEffect(() => {
    if (householdId === null) return undefined;
    return appSync.subscribe((status) => {
      if (status === 'idle') void attempt(() => task(householdId, new Date()));
    });
  }, [householdId, task]);
}
