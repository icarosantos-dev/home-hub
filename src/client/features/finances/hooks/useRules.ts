import { useLiveQuery } from 'dexie-react-hooks';
import type { RecurringRule } from '../../../../shared/recurring';
import { db } from '../../../lib/db/database';

/** The recurring rules on this device that were not deleted, or undefined while the first read is running (FIN-16). */
export function useRules(): RecurringRule[] | undefined {
  return useLiveQuery(async () => {
    const stored = (await db.recurring_rules.toArray()) as unknown as RecurringRule[];
    return stored
      .filter((rule) => (rule.deleted_at ?? null) === null)
      .sort((a, b) => a.description.localeCompare(b.description, 'pt-BR'));
  }, []);
}
