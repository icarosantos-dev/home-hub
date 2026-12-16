import { useSyncExternalStore } from 'react';
import { todayInTimeZone } from '../../shared/date';

/** How often the clock is checked while the app stays on the screen. */
const CLOCK_CHECK_MS = 60_000;

/** Calls back when the day may have changed: the app comes back to the screen, or a minute passed; returns how to stop. */
function onPossibleNewDay(callback: () => void): () => void {
  document.addEventListener('visibilitychange', callback);
  const timer = setInterval(callback, CLOCK_CHECK_MS);
  return () => {
    document.removeEventListener('visibilitychange', callback);
    clearInterval(timer);
  };
}

/**
 * Today's date on the household's clock, read on every render, every minute and when the app comes back to the screen,
 * so one left open over midnight shows the new day. An external store and not an effect, because React reads it again on
 * subscribing, so no change falls in between.
 */
export function useToday(timeZone: string): string {
  return useSyncExternalStore(onPossibleNewDay, () => todayInTimeZone(new Date(), timeZone));
}
