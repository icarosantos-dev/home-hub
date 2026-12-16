import { useSyncExternalStore } from 'react';
import { todayInTimeZone } from '../../../../shared/date';
import { monthOf } from '../../../../shared/statement';

/** Calls back when the app leaves or comes back to the screen; returns how to stop. */
function onVisibilityChange(callback: () => void): () => void {
  document.addEventListener('visibilitychange', callback);
  return () => document.removeEventListener('visibilitychange', callback);
}

/**
 * The current month on the household's clock, read on every render and when the app comes back to the screen, so one
 * left open over the turn of the month shows the new one. An external store and not an effect, because React reads it
 * again on subscribing, so no change falls in between.
 */
export function useCurrentMonth(timeZone: string): string {
  return useSyncExternalStore(onVisibilityChange, () =>
    monthOf(todayInTimeZone(new Date(), timeZone)),
  );
}
