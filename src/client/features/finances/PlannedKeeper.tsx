import { useCallback } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { useAfterEachSync } from '../sync/useAfterEachSync';
import { ensureOccurrences } from './recurring-data';

/** Renders nothing. When a sync finishes, creates the planned transactions this device still lacks (FIN-17). */
export function PlannedKeeper() {
  const { state } = useAuth();
  const timeZone = state.status === 'authenticated' ? state.me.household.timezone : null;
  const ensure = useCallback(
    async (_householdId: string, now: Date) => {
      if (timeZone !== null) await ensureOccurrences(timeZone, now);
    },
    [timeZone],
  );
  useAfterEachSync(ensure);
  return null;
}
