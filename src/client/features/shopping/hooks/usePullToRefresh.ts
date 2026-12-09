import { useRef, type TouchEvent } from 'react';

/** How far down the member must drag, in pixels, for the pull to count as a refresh (COMP-10). */
export const PULL_DISTANCE_PX = 80;

/** Touch handlers that call `onRefresh` when the screen is pulled down from the top (COMP-10). */
export function usePullToRefresh(onRefresh: () => void) {
  const startY = useRef<number | null>(null);
  const lastY = useRef(0);
  return {
    /** Starts tracking a drag, only from the very top of the page. */
    onTouchStart(event: TouchEvent): void {
      startY.current = window.scrollY <= 0 ? (event.touches[0]?.clientY ?? null) : null;
      lastY.current = startY.current ?? 0;
    },
    /** Remembers where the finger is. */
    onTouchMove(event: TouchEvent): void {
      lastY.current = event.touches[0]?.clientY ?? lastY.current;
    },
    /** Refreshes when the drag was long enough, then forgets it. */
    onTouchEnd(): void {
      const start = startY.current;
      startY.current = null;
      if (start !== null && lastY.current - start >= PULL_DISTANCE_PX) onRefresh();
    },
  };
}
