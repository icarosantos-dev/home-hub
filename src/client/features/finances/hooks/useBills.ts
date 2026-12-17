import { useLiveQuery } from 'dexie-react-hooks';
import { countAttention, payables, type BillAttention } from '../../../../shared/payables';
import { useToday } from '../../../hooks/useToday';
import { db } from '../../../lib/db/database';
import { hasDownloaded } from '../../../lib/sync/sync-engine';
import { usePlanned } from './usePlanned';
import { useRules } from './useRules';

/** Whether this device has downloaded the rules and the transactions, so an empty list really means nothing is planned. */
export function useBillsDownloaded(): boolean {
  return (
    useLiveQuery(
      async () =>
        (await hasDownloaded('recurring_rules', db)) && (await hasDownloaded('transactions', db)),
      [],
    ) ?? false
  );
}

/** How many bills are overdue and how many are due soon, or undefined while the first read is running (FIN-21). */
export function useBillAttention(timeZone: string): BillAttention | undefined {
  const planned = usePlanned();
  const rules = useRules();
  const today = useToday(timeZone);
  if (planned === undefined || rules === undefined) return undefined;
  return countAttention(payables(planned, rules, today));
}
