import { monthOf } from '../../../../shared/statement';
import { useToday } from '../../../hooks/useToday';

/** The current month on the household's clock; it turns with the day, even with the app left open. */
export function useCurrentMonth(timeZone: string): string {
  return monthOf(useToday(timeZone));
}
